import { keepAlive, noop } from '@/common';
import browser from '@/common/browser';
import { kFileName, kXhrType, UA_PROPS, UPLOAD } from '@/common/consts';
import { sendTabCmd } from '@/common/messaging';
import { deepEqual, forEachEntry } from '@/common/object';
import { kGmDownloadViaApi } from '@/common/options-defaults';
import { leaseBlobUrl, string2uint8array } from '@/common/util';
import { initXHR } from '@/offscreen/xhr';
import { DNR, DNR_ID_XHR, updateSessionRules, xhrRules } from './dnr';
import downloadViaApi from './download-via-api';
import { addOwnCommands, addPublicCommands } from './init';
import callOffscreen from './offscreen';
import { getOption } from './options';
import { permissionDownloads } from './permissions';
import { getCookiesForRequest, kCookie, kSetCookie } from './requests-cookie';
import {
  FORBIDDEN_HEADER_RE, kRequestHeaders, requests, toggleHeaderInjector, verify,
} from './requests-core';
import { getFrameDocIdAsObj, getFrameDocIdFromSrc } from './tabs';
import { navUA, navUAD } from './ua';
import { vetUrl } from './url';

if (__.MV3) addOwnCommands({
  XHRNotify: data => requests[data.id].cb(data),
});

addPublicCommands({
  /**
   * @param {GMReq.Message.Web} opts
   * @param {VMMessageSender} src
   * @return {Promise<void>}
   */
  HttpRequest(opts, src) {
    let fileName = opts[kFileName];
    const tabId = src.tab.id;
    const frameId = getFrameDocIdFromSrc(src);
    const { id, events } = opts;
    const dl = fileName != null;
    // browser.downloads API was removed in mobile Firefox 79 and downloads via bg DOM
    // don't show the SaveAs dialog and either save silently into a random name or do nothing
    const dlInTab = dl && IS_FIREFOX && (!permissionDownloads || !browser.downloads?.open);
    const dlInApi = dl && !dlInTab && permissionDownloads && getOption(kGmDownloadViaApi);
    const req = requests[id] = /** @type {GMReq.BG} */ {
      id,
      tabId,
      frameId,
      dl: dlInTab ? 'tab' : dl,
      [kFileName]: fileName,
      frame: getFrameDocIdAsObj(frameId),
    };
    /** @param {GMReq.Message.BGAny} res */
    const cb = async res => {
      if (!requests[id]) return;
      const { data } = res;
      if (__.MV3 && req.url && data?.finalUrl) {
        data.finalUrl = req.url; // from onBeforeSendHeaders
      }
      if (dlInTab && res[kFileName]/*added in xhr.js*/) {
        fileName ||= res[kFileName];
        if (frameId &&
          await sendTabCmd(tabId, 'Download', [data, fileName], { frameId: 0 })
            .catch(console.warn)
        ) delete res[kFileName];
      }
      if (res.type === 'loadend' && !data?.[UPLOAD]) {
        clearRequest(req);
      }
      return sendTabCmd(tabId, 'HttpRequested', res, req.frame);
    };
    const cbError = err => cb({
      id,
      [ERROR]: [err.message || `${err}`, err.name],
      data: null,
      type: ERROR,
    });
    Object.defineProperties(req, { // non-enumerable props won't be messaged
      cb: {value: cb},
      cbe: {value: cbError},
      resolve: {value: __.MV3 ? keepAlive() : noop},
    });
    if (dlInTab) {
      events[0].load = true;
    }
    if (IS_FIREFOX && opts.url instanceof Blob) {
      opts.url = leaseBlobUrl(opts.url);
    }
    return (dlInApi ? downloadViaApi : httpRequest)(opts, events, id, req, src, fileName)
      .catch(cbError);
  },
  AbortRequest: abortRequest,
  // TODO: check if the content script can revoke it
  RevokeBlob: __.MV3 ? callOffscreen : URL.revokeObjectURL,
});

const quoteHeaderValue = str => `"${str.replace(/[\\"]/g, '\\$&')}"`;
const SEC_CH_UA = 'sec-ch-ua';
const UA_GETTERS = {
  __proto__: null,
  'user-agent': val => val,
  /** @param {NavigatorUABrandVersion[]} brands */
  [SEC_CH_UA]: brands => brands.map(b => `${quoteHeaderValue(b.brand)};v="${b.version}"`).join(', '),
  [SEC_CH_UA + '-mobile']: val => `?${val ? 1 : 0}`,
  [SEC_CH_UA + '-platform']: quoteHeaderValue,
};
const UA_HEADERS = Object.keys(UA_GETTERS);

/**
 * @param {GMReq.Message.Web} opts
 * @param {GMReq.EventTypeMap[]} events
 * @param {string} id
 * @param {GMReq.BG} req
 * @param {VMMessageSender} src
 * -@param {string} [fileName]
 */
async function httpRequest(opts, events, id, req, src) {
  const { tab } = src;
  const { incognito } = tab;
  const { anonymous, cookiePartition, overrideMimeType, [kXhrType]: xhrType } = opts;
  const partitioned = cookiePartition?.topLevelSite
    && ((IS_FIREFOX ? 'PartitionKey' : 'getPartitionKey') in browser.cookies);
  const url = vetUrl(opts.url, src.url, true);
  const vmHeaders = __.MV3 ? [] : { __proto__: null };
  const xhrHeaders = {};
  const xhrProps = {};
  // Firefox can send Blob/ArrayBuffer directly
  // TODO: add Chrome when "message_serialization" graduates from Canary into Stable
  const willStringifyBinaries = xhrType && !IS_FIREFOX;
  // Chrome can't fetch Blob URL in incognito so we use chunks
  const chunked = willStringifyBinaries && incognito;
  const blobbed = willStringifyBinaries && !incognito;
  const [body, contentType] = decodeBody(opts.data);
  // Firefox doesn't send cookies, https://github.com/violentmonkey/violentmonkey/issues/606
  // Chrome MV2 & FF need explicit routing of cookies in containers or "spanning" mode incognito
  const shouldSendCookies = !anonymous && (partitioned || !__.MV3 && (incognito || IS_FIREFOX));
  const uaHeaders = [];
  const kOrigin = 'origin';
  let hasOriginHeader;
  let storeId;
  if (!__.MV3 && !anonymous) {
    req[kCookie] = new URL(url).origin;
    if (partitioned) req.cookiePartition = cookiePartition;
  }
  if (contentType) xhrHeaders['Content-Type'] = contentType;
  opts.headers::forEachEntry(([name, value]) => {
    const nameLow = name.toLowerCase();
    const i = UA_HEADERS.indexOf(nameLow);
    if (i >= 0 ? uaHeaders[i] = true : FORBIDDEN_HEADER_RE.test(name)) {
      pushHeader(vmHeaders, name, value, nameLow);
      hasOriginHeader ||= nameLow === kOrigin;
    } else {
      xhrHeaders[name] = value;
    }
  });
  opts.ua.forEach((val, i) => {
    if (!uaHeaders[i] && !deepEqual(val, !i ? navUA : navUAD[UA_PROPS[i]])) {
      const name = UA_HEADERS[i];
      pushHeader(vmHeaders, name, UA_GETTERS[name](val), name);
    }
  });
  xhrProps[kResponseType] = willStringifyBinaries && 'blob' || xhrType || 'text';
  xhrProps.timeout = Math.max(0, Math.min(0x7FFF_FFFF, opts.timeout)) || 0;
  if (shouldSendCookies) { // Cookie routing. For the main store we rely on the browser.
    if (IS_FIREFOX) {
      storeId = (/**@type{browser.tabs.Tab}*/tab).cookieStoreId;
      if (storeId?.endsWith('-default')) storeId = false;
    } else if (tab.incognito) {
      storeId = '1';
    }
    if (storeId && !__.MV3) {
      req.storeId = storeId;
    }
    // In Firefox onBeforeSendHeaders looks up cookies per hop so redirects get the target's jar
    if (__.MV3 || !IS_FIREFOX) {
      const cookies = await getCookiesForRequest(url, storeId, partitioned && cookiePartition);
      if (cookies?.length) {
        pushHeader(vmHeaders, kCookie,
          cookies.map(c => `${c.name}=${c.value};`).join(' '));
      }
    }
  }
  const xhrUrl = req.xhrUrl = url.split('#', 1)[0] + '#' + id;
  const xhrOpts = /** @namespace XHRStartOptions */{
    body,
    events,
    open: [opts.method || 'GET', xhrUrl, true, opts.user || '', opts.password || ''],
    // Sending as params to avoid storing one-time init data in `requests`
    cb: [req, events, blobbed, chunked, opts[kResponseType] === 'json'],
    headers: xhrHeaders,
    mime: overrideMimeType,
    props: xhrProps,
  };
  toggleHeaderInjector(id, vmHeaders);
  if (__.MV3) {
    let responseHeaders;
    let ruleId = DNR_ID_XHR; while (xhrRules[++ruleId]) {/**/}
    req.ruleId = ruleId;
    xhrRules[ruleId] = 1;
    if (anonymous) {
      let cookie;
      let len = 0;
      for (const h of vmHeaders) {
        if (h.header.toLowerCase() === kCookie) {
          cookie = h;
        } else {
          vmHeaders[len++] = h;
        }
      }
      vmHeaders.length = len;
      if (cookie?.value != null) {
        // Set replaces browser cookies; append + remove can still send browser cookies in Chrome DNR.
        cookie.operation = 'set';
        vmHeaders.push(cookie);
      } else {
        pushHeader(vmHeaders, kCookie);
      }
      pushHeader(responseHeaders = [], kSetCookie);
    }
    if (!hasOriginHeader) {
      pushHeader(vmHeaders, kOrigin);
    }
    await DNR.updateSessionRules({
      addRules: [{
        id: ruleId,
        condition: {
          tabIds: [-1/*chrome.tabs.TAB_ID_NONE*/],
          urlFilter: '|' + xhrUrl + '|',
        },
        action: {
          type: 'modifyHeaders',
          [kRequestHeaders]: vmHeaders,
          [kResponseHeaders]: responseHeaders,
        },
      }]
    });
    await callOffscreen('XHRStart', xhrOpts);
  } else {
    initXHR(xhrOpts);
  }
}

function abortRequest(id) {
  const req = requests[id];
  if (req) return req.dlId ? browser.downloads.cancel(req.dlId)
    : __.MV3 ? callOffscreen('XHRStop', id)
      : req.xhr.abort();
}

/** @param {GMReq.BG} req */
function clearRequest({ id, coreId, resolve, ruleId }) {
  delete verify[coreId];
  delete requests[id];
  if (__.MV3) {
    delete xhrRules[ruleId];
    if (ruleId) updateSessionRules([ruleId]);
    resolve();
  }
  toggleHeaderInjector(id, false);
}

export function clearRequestsByTabId(tabId, frameId) {
  for (const req of Object.values(requests)) {
    if ((tabId == null || req.tabId === tabId)
    && (!frameId || req.frameId === frameId)
    && req.dl !== true/* also aborts dlInTab because the tab is closed or navigated */) {
      abortRequest(req.id);
    }
  }
}

export function reifyRequests(tabId, frameId) {
  const frameObj = getFrameDocIdAsObj(0);
  for (const req of Object.values(requests)) {
    if (req.tabId === tabId && req.frameId === frameId) {
      req.frameId = 0;
      req.frame = frameObj;
    }
  }
}

/** Polyfill for browser's inability to send complex types over extension messaging */
function decodeBody([body, type, wasBlob]) {
  if (type === 'fd') {
    // FF supports FormData over messaging
    // Chrome doesn't - we use this code only with an empty FormData just to create the object
    const res = new FormData();
    body.forEach(entry => res.append(...entry));
    body = res;
    type = '';
  } else if (type === 'usp') {
    type = 'application/x-www-form-urlencoded;charset=UTF-8';
  } else if (type != null) {
    const res = string2uint8array(undefined, body.slice(body.indexOf(',') + 1));
    if (!wasBlob) {
      type = body.match(/^data:(.+?);base64/)[1].replace(/(boundary=)[^;]+/,
        // using a function so it runs only if "boundary" was found
        (_, p1) => p1 + String.fromCharCode(...res.slice(2, res.indexOf(13))));
    }
    body = res;
  }
  return [body, type];
}

/**
 * @param {Object|chrome.declarativeNetRequest.ModifyHeaderInfo[]} res
 * @param {string} name
 * @param {string} [value]
 * @param {string} [nameLow]
 */
function pushHeader(res, name, value, nameLow = name) {
  if (__.MV3) {
    res.push({
      value,
      header: name,
      operation: value == null ? 'remove' : nameLow === kCookie ? 'append' : 'set',
    });
  } else {
    res[nameLow] = { name, value };
  }
}
