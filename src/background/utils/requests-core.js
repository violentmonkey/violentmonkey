import { isEmpty, noop } from '@/common';
import browser from '@/common/browser';
import { extensionOrigin } from '@/common/consts-ext';
import { forEachEntry } from '@/common/object';
import { buffer2string } from '@/common/util';
import {
  getCookiesForRequest, headerIsSetCookie, headerNotSetCookie, kCookie, mergeCookies,
  setCookieInStore, trimCookieValue,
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
/** Chrome leaks empty dynamic registrations, https://crbug.com/526929792 */
const CHROME_REG_LEAK_BUG = __.MV3 && CHROME >= 146;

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
  const headersMap = { __proto__: null };
  const headers2 = headersToInject[reqId];
  const cookieOrigin = req[kCookie];
  const isCookieOrigin = cookieOrigin && new URL(url).origin === cookieOrigin;
  if (IS_FIREFOX && cookieOrigin) {
    for (const h of headers) {
      const name = h.name.toLowerCase();
      if (name !== kCookie && (name !== 'origin' || h.value !== extensionOrigin)) {
        headersMap[name] = h;
      }
    }
    if (headers2) delete Object.assign(headersMap, headers2)[kCookie];
    return getCookiesForRequest(url, req.storeId, req.cookiePartition).then(cookies => {
      const userCookie = isCookieOrigin && headers2?.[kCookie]?.value || '';
      const merged = cookies && mergeCookies(cookies, userCookie) || userCookie;
      if (merged) headersMap[kCookie] = { name: kCookie, value: merged };
      req.cookieErr = (req.cookieErrMap ||= {})[url.split('#', 1)[0]] = !cookies;
      return { [kRequestHeaders]: Object.values(headersMap) };
    });
  }
  let cookieParts;
  let h2 = !headers2;
  for (const h of headers) {
    const name = h.name.toLowerCase();
    if (name === 'origin' && h.value === extensionOrigin
      || !cookieOrigin && name === kCookie) {
      continue;
    }
    if (!h2 && isCookieOrigin && name === kCookie && (h2 = headers2[name])) {
      (cookieParts ||= new Set([trimCookieValue(h)])).add(trimCookieValue(h2));
    } else {
      headersMap[name] = h;
    }
  }
  if (cookieParts) {
    headersMap[kCookie] = { name: kCookie, value: [...cookieParts].join('; ') };
  }
  let extraHeaders = headers2;
  // The script's Cookie is either already merged above or must not leave the starting origin
  if (headers2 && (kCookie in headers2) && (cookieParts || cookieOrigin && !isCookieOrigin)) {
    extraHeaders = { ...headers2 };
    delete extraHeaders[kCookie];
  }
  // The script's own headers win over the browser's, same as in the Firefox branch
  return {
    [kRequestHeaders]: Object.values({ ...headersMap, ...extraHeaders }),
  };
}

export function toggleHeaderInjector(reqId, headers) {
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
