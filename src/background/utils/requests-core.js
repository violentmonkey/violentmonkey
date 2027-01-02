import { isEmpty, noop } from '@/common';
import browser from '@/common/browser';
import { extensionOrigin } from '@/common/consts-ext';
import { ALIVE_CAUSES } from '@/common/keep-alive';
import { forEachEntry } from '@/common/object';
import { buffer2string } from '@/common/util';
import {
  cookieToPair, getCookiesForRequest, headerIsSetCookie, headerNotSetCookie, kCookie, mergeCookies,
  setCookieInStore, splitCookiePairs,
} from './requests-cookie';
import { CHROME } from './ua';

let encoder;

/** @type {Object<string,GMReq.BG>} */
export const requests = { __proto__: null };
export const verify = { __proto__: null };
export const FORBIDDEN_HEADER_RE = regex('i')`
^(
  # prefix matches
  proxy-|
  sec-
)|^(
  # whole name matches
  # https://developer.mozilla.org/en-US/docs/Glossary/Forbidden_header_name
  # https://cs.chromium.org/?q=file:cc+symbol:IsForbiddenHeader%5Cb
  accept-(charset|encoding)|
  access-control-request-(headers|method)|
  connection|
  content-length|
  cookie2?|
  date|
  dnt|
  expect|
  host|
  keep-alive|
  origin|
  referer|
  te|
  trailer|
  transfer-encoding|
  upgrade|
  via
)$`;
/** @type {chrome.webRequest.RequestFilter} */
const API_FILTER = {
  urls: ['<all_urls>'],
  types: ['xmlhttprequest'],
};
const EXTRA_HEADERS = [
  !__.MV3 && 'blocking',
  browser.webRequest.OnBeforeSendHeadersOptions.EXTRA_HEADERS,
].filter(Boolean);
const headersToInject = {};
export const kRequestHeaders = 'requestHeaders';
const API_EVENTS = {
  onBeforeSendHeaders: [onBeforeSendHeaders, kRequestHeaders, ...EXTRA_HEADERS],
  onHeadersReceived: [onHeadersReceived, kResponseHeaders, ...EXTRA_HEADERS],
};
/** Chrome leaks empty dynamic registrations, https://crbug.com/526929792
 * @see ALIVE_CAUSES.allTabsXhr */
const CHROME_REG_LEAK_BUG = __.MV3 && CHROME >= 146 && CHROME < 152;

/** @param {chrome.webRequest.WebRequestDetails} details */
function onHeadersReceived({ fromCache, [kResponseHeaders]: headers, requestId, tabId, url }) {
  const req = (!CHROME_REG_LEAK_BUG || tabId === -1) && requests[verify[requestId]];
  // Populate responseHeaders for GM_xhr's `response`
  if (req) req[kResponseHeaders] = headers.map(encodeWebRequestHeader).join('');
  if (!req || __.MV3) return;
  let res, promiseChainer;
  let dropSetCookie = !req[kCookie]; // drop Set-Cookie headers if anonymous
  if (!dropSetCookie) {
    const { cookiePartition, storeId } = req;
    if (IS_FIREFOX) {
      const hopKey = url.split('#', 1)[0];
      const map = req.cookieErrMap;
      const err = map?.[hopKey] ?? req.cookieErr;
      // Firefox joins multiple Set-Cookie headers of one response into a single value with \n
      const setCookies = headers.filter(headerIsSetCookie).flatMap(h => h.value.split('\n'));
      if (map) delete map[hopKey];
      req.cookieErr = false;
      if (!setCookies.length || fromCache) {
        dropSetCookie = storeId && setCookies.length;
      } else if (!(dropSetCookie = err)) {
        promiseChainer = async passthru => {
          for (let v of setCookies) {
            v = setCookieInStore(v, storeId, url, cookiePartition);
            if (v) await v;
          }
          return passthru;
        };
        dropSetCookie = storeId;
      }
    } else if (storeId) {
      for (const h of headers) {
        if (headerIsSetCookie(h)) {
          setCookieInStore(h.value, storeId, url, cookiePartition);
          dropSetCookie = true;
        }
      }
    }
  }
  if (dropSetCookie) res = headers.filter(headerNotSetCookie);
  res &&= { [kResponseHeaders]: res };
  return IS_FIREFOX && promiseChainer?.(res) || res;
}

/** @param {chrome.webRequest.WebRequestDetails} details */
function onBeforeSendHeaders({ [kRequestHeaders]: headers, requestId, tabId, url }) {
  if (CHROME_REG_LEAK_BUG && tabId !== -1) return;
  let req;
  let reqId = verify[requestId];
  if (reqId) {
    req = requests[reqId];
  } else {
    reqId = url.split('#')[1];
    req = requests[reqId];
    if (req) {
      verify[requestId] = reqId;
      req.coreId = requestId;
    }
  }
  // remember redirected URL with #hash as it's stripped in XHR.responseURL
  // browsers re-append our #reqId to redirected URL if the server didn't redirect to a new #hash
  if (req && url !== req.xhrUrl) req.url = url.replace('#' + reqId, '');
  if (!req || __.MV3) {
    return;
  }
  const blockingResponse = { [kRequestHeaders]: headers };
  const cookieOrigin = req[kCookie];
  const userHeaders = headersToInject[reqId] || false;
  /** @type {chrome.webRequest.HttpHeader|false} */
  const userCookie = cookieOrigin && cookieOrigin === new URL(url).origin && userHeaders[kCookie];
  /** @type {chrome.webRequest.HttpHeader} */
  let cookie;
  let len = 0;
  // Cookie scenario 1: preserving cookie in headers if no userCookie and not anonymous
  for (let i = 0; i < headers.length; i++) {
    const h = headers[i];
    const name = h.name.toLowerCase();
    if (name === kCookie) {
      if (IS_FIREFOX/*getCookiesForRequest*/ || !cookieOrigin/*anonymous*/ || userCookie/*merge*/) {
        cookie = h;
        continue;
      }
    } else if (name === 'origin' && h.value === extensionOrigin
      || userHeaders && name in userHeaders) {
      continue;
    }
    if (len < i) headers[len] = h;
    len++;
  }
  headers.length = len;
  // Cookie scenario 2: copying userCookie if anonymous or no browser cookie to merge
  for (const h in userHeaders) {
    if (h !== kCookie
    || !cookieOrigin/*anonymous*/ || !IS_FIREFOX && !cookie/*nothing to merge*/ && userCookie) {
      headers.push(userHeaders[h]);
    }
  }
  if (IS_FIREFOX && cookieOrigin) {
    return getCookiesForRequest(url, req.storeId, req.cookiePartition).then(cookies => {
      mergeCookies(headers, cookies?.map(cookieToPair), userCookie);
      req.cookieErr = (req.cookieErrMap ||= {})[url.split('#', 1)[0]] = !cookies;
      return blockingResponse;
    });
  }
  // Cookie scenario 3: merging
  if (cookie && userCookie) {
    mergeCookies(headers, splitCookiePairs(cookie.value, true), userCookie);
  }
  return blockingResponse;
}

export function toggleHeaderInjector(reqId, headers) {
  if (CHROME_REG_LEAK_BUG && !ALIVE_CAUSES.allTabsXhr) return;
  if (headers) {
    if (isEmpty(headersToInject)) {
      API_EVENTS::forEachEntry(([name, [listener, ...options]]) => {
        browser.webRequest[name].addListener(listener, API_FILTER, options);
      });
    }
    // Adding even if empty so that the toggle-off `if` runs just once even when called many times
    headersToInject[reqId] = headers;
  } else if (reqId in headersToInject) {
    delete headersToInject[reqId];
    if (!CHROME_REG_LEAK_BUG && isEmpty(headersToInject)) {
      API_EVENTS::forEachEntry(([name, [listener]]) => {
        browser.webRequest[name].removeListener(listener);
      });
    }
  }
}

/**
 * Imitating https://developer.mozilla.org/docs/Web/API/XMLHttpRequest/getAllResponseHeaders
 * Per the specification https://tools.ietf.org/html/rfc7230 the header name is within ASCII,
 * but we'll try encoding it, if necessary, to handle invalid server responses.
 */
function encodeWebRequestHeader({ name, value, binaryValue }) {
  return `${string2byteString(name)}: ${
    binaryValue
      ? buffer2string(binaryValue)
      : string2byteString(value)
  }\r\n`;
}

/**
 * Returns a UTF8-encoded binary string i.e. one byte per character.
 * Returns the original string in case it was already within ASCII.
 */
function string2byteString(str) {
  if (!/[\u0080-\uFFFF]/.test(str)) return str;
  if (!encoder) encoder = new TextEncoder();
  return buffer2string(encoder.encode(str));
}

// Chrome 74-91 needs an extraHeaders listener at tab load start, https://crbug.com/1074282
// We're attaching a no-op in non-blocking mode so it's very lightweight and fast.
if (!__.MV3 && CHROME >= 74 && CHROME <= 91) {
  browser.webRequest.onBeforeSendHeaders.addListener(noop, API_FILTER, EXTRA_HEADERS);
}
// Attaching globally will see all XHRs in all tabs because tabId:-1 in addListener is ignored
if (CHROME_REG_LEAK_BUG) toggleHeaderInjector('', []);
