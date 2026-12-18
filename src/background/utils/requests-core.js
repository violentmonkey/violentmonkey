import { isEmpty, noop } from '@/common';
import browser from '@/common/browser';
import { extensionOrigin } from '@/common/consts-ext';
import { forEachEntry } from '@/common/object';
import { buffer2string } from '@/common/util';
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
export const kCookie = 'cookie';
export const kSetCookie = 'set-cookie';
const trimCookieValue = header => header.value.replace(/;\s*$/, '').trim();
const SAME_SITE_MAP = {
  strict: 'strict',
  lax: 'lax',
  none: 'no_restriction',
};
export const kRequestHeaders = 'requestHeaders';
const API_EVENTS = {
  onBeforeSendHeaders: [onBeforeSendHeaders, kRequestHeaders, ...EXTRA_HEADERS],
  onHeadersReceived: [onHeadersReceived, kResponseHeaders, ...EXTRA_HEADERS],
};
/** Chrome leaks empty dynamic registrations, https://crbug.com/526929792 */
const CHROME_REG_LEAK_BUG = __.MV3 && CHROME >= 146;

/** @param {chrome.webRequest.WebRequestDetails} details */
function onHeadersReceived({ fromCache, [kResponseHeaders]: headers, requestId, tabId, url }) {
  if (CHROME_REG_LEAK_BUG && tabId !== -1) return;
  const req = requests[verify[requestId]];
  if (req) {
    // Populate responseHeaders for GM_xhr's `response`
    req[kResponseHeaders] = headers.map(encodeWebRequestHeader).join('');
    if (__.MV3) return;
    const { cookiePartition, storeId } = req;
    // Drop Set-Cookie headers if anonymous
    if (!req[kCookie]) {
      return {
        [kResponseHeaders]: headers.filter(h => h.name.toLowerCase() !== kSetCookie),
      };
    }
    if (!IS_FIREFOX) {
      if (storeId) {
        const filtered = [];
        for (const h of headers) {
          if (h.name.toLowerCase() !== kSetCookie) {
            filtered.push(h);
          } else {
            Promise.resolve(setCookieInStore(h.value, storeId, url, cookiePartition)).catch(noop);
          }
        }
        return { [kResponseHeaders]: filtered };
      }
      return;
    }
    const hopKey = url.split('#', 1)[0];
    const lookupFailed = !!(
      req.cookieLookupFailedByUrl && (hopKey in req.cookieLookupFailedByUrl)
        ? req.cookieLookupFailedByUrl[hopKey]
        : req.cookieLookupFailed
    );
    if (req.cookieLookupFailedByUrl) delete req.cookieLookupFailedByUrl[hopKey];
    req.cookieLookupFailed = false;
    const setCookies = headers.filter(h => h.name.toLowerCase() === kSetCookie);
    if (!setCookies.length || fromCache) {
      if (storeId && setCookies.length) {
        return {
          [kResponseHeaders]: headers.filter(h => h.name.toLowerCase() !== kSetCookie),
        };
      }
      return;
    }
    if (lookupFailed) {
      return {
        [kResponseHeaders]: headers.filter(h => h.name.toLowerCase() !== kSetCookie),
      };
    }
    let chain = Promise.resolve();
    for (const h of setCookies) {
      chain = chain
        .then(() => setCookieInStore(h.value, storeId, url, cookiePartition))
        .catch(err => console.warn('[GM_xhr] failed to save cookie', err));
    }
    const out = storeId
      ? { [kResponseHeaders]: headers.filter(h => h.name.toLowerCase() !== kSetCookie) }
      : {};
    return chain.then(() => out);
  }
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
  if (req) {
    // remember redirected URL with #hash as it's stripped in XHR.responseURL
    // browsers re-append our #reqId to redirected URL if the server didn't redirect to a new #hash
    if (url !== req.xhrUrl) req.url = url.replace('#' + reqId, '');
    if (__.MV3) return;
    const headersMap = {};
    const headers2 = headersToInject[reqId];
    const cookieOrigin = req[kCookie];
    let urlOrigin;
    try { urlOrigin = new URL(url).origin; } catch { /* ignore invalid url */ }
    const isCookieOrigin = !!cookieOrigin && urlOrigin === cookieOrigin;
    if (IS_FIREFOX && cookieOrigin) {
      for (const h of headers) {
        const name = h.name.toLowerCase();
        if (name === 'origin' && h.value === extensionOrigin || name === kCookie) {
          continue;
        }
        headersMap[name] = h;
      }
      if (headers2) {
        for (const [name, h] of Object.entries(headers2)) {
          if (name !== kCookie) headersMap[name] = h;
        }
      }
      const userCookie = isCookieOrigin && headers2?.[kCookie]?.value || '';
      const hopKey = url.split('#', 1)[0];
      const setLookupFailed = failed => {
        req.cookieLookupFailed = failed;
        (req.cookieLookupFailedByUrl ||= { __proto__: null })[hopKey] = failed;
      };
      return browser.cookies.getAll({
        url,
        storeId: req.storeId,
        firstPartyDomain: null,
        ...req.cookiePartition && { partitionKey: req.cookiePartition },
      }).then(list => {
        const now = Date.now() / 1000;
        const cookies = (list || []).filter(c => c.session || c.expirationDate > now);
        const cookieVal = mergeCookies(cookies, userCookie);
        if (cookieVal) headersMap[kCookie] = { name: kCookie, value: cookieVal };
        setLookupFailed(false);
        return { [kRequestHeaders]: Object.values(headersMap) };
      }, err => {
        console.warn('[GM_xhr] cookie lookup failed for', urlOrigin || url, err);
        const fallback = mergeCookies([], userCookie);
        if (fallback) headersMap[kCookie] = { name: kCookie, value: fallback };
        setLookupFailed(true);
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
    if (headers2 && cookieOrigin && !isCookieOrigin && (kCookie in headers2)) {
      extraHeaders = { ...headers2 };
      delete extraHeaders[kCookie];
    }
    return {
      [kRequestHeaders]: Object.values({ ...extraHeaders, ...headersMap }),
    };
  }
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

function mergeCookies(browserCookies, userCookieStr) {
  const list = browserCookies || [];
  if (!userCookieStr) {
    return list.map(c => `${c.name}=${c.value}`).join('; ');
  }
  const userMap = new Map();
  for (const seg of String(userCookieStr).split(';')) {
    const trimmed = seg.trim();
    const eq = trimmed.indexOf('=');
    if (eq <= 0) continue;
    const cookieName = trimmed.slice(0, eq).trim();
    if (!cookieName) continue;
    const cookieVal = trimmed.slice(eq + 1).trim();
    if (userMap.has(cookieName)) userMap.delete(cookieName);
    userMap.set(cookieName, cookieVal);
  }
  if (!userMap.size) {
    return list.map(c => `${c.name}=${c.value}`).join('; ');
  }
  const parts = [];
  for (const c of list) {
    if (!userMap.has(c.name)) parts.push(`${c.name}=${c.value}`);
  }
  for (const [k, v] of userMap) {
    parts.push(`${k}=${v}`);
  }
  return parts.join('; ');
}

function domainMatches(host, domain) {
  const h = host.toLowerCase();
  const d = domain.toLowerCase().replace(/^\.+/, '');
  if (!d) return false;
  if (h === d) return true;
  if (/^(?:\d{1,3}\.){3}\d{1,3}$/.test(h) || h.includes(':')) return false;
  return h.endsWith(`.${d}`);
}

/**
 * @param {string} headerValue
 * @param {string} [storeId]
 * @param {string} url
 * @param {{ topLevelSite?: string }} [partitionKey]
 */
function setCookieInStore(headerValue, storeId, url, partitionKey) {
  if (!headerValue) return false;
  const semi = headerValue.indexOf(';');
  const pair = (semi < 0 ? headerValue : headerValue.slice(0, semi)).trim();
  const rest = semi < 0 ? '' : headerValue.slice(semi + 1);
  const eq = pair.indexOf('=');
  if (eq <= 0) return false;
  const name = pair.slice(0, eq).trim();
  const value = pair.slice(eq + 1).trim();
  if (!name) return false;
  let parsedUrl;
  try { parsedUrl = new URL(url); } catch { return false; }
  const prefix = name.startsWith('__Host-') ? 'Host'
    : name.startsWith('__Secure-') ? 'Secure'
      : '';
  const opt = { __proto__: null };
  for (const part of rest.split(';')) {
    const i = part.indexOf('=');
    const k = (i < 0 ? part : part.slice(0, i)).trim().toLowerCase();
    if (k) opt[k] = i < 0 ? '' : part.slice(i + 1).trim().replace(/^"|"$/g, '');
  }
  const isHttps = parsedUrl.protocol === 'https:';
  const isSecureOrigin = isHttps
    || parsedUrl.protocol === 'http:' && /^(localhost|127\.0\.0\.1|\[::1\])$/i.test(parsedUrl.hostname);
  const hasSecure = 'secure' in opt;
  if (prefix === 'Secure' && !(isSecureOrigin && hasSecure)) return false;
  if (prefix === 'Host' && !(isSecureOrigin && hasSecure && !('domain' in opt) && opt.path === '/')) {
    return false;
  }
  const domain = opt.domain || undefined;
  if (domain && !domainMatches(parsedUrl.hostname, domain)) return false;
  const cookiePath = opt.path?.startsWith('/') ? opt.path : undefined;
  const sameSite = opt.samesite?.toLowerCase();
  const details = {
    url,
    name,
    value,
    domain: prefix === 'Host' ? undefined : domain,
    httpOnly: 'httponly' in opt,
    path: prefix === 'Host' ? '/' : cookiePath,
    sameSite: SAME_SITE_MAP[sameSite],
    secure: isSecureOrigin && (!!prefix || sameSite === 'none' || hasSecure),
    ...storeId && { storeId },
    ...IS_FIREFOX && { firstPartyDomain: '' },
    ...partitionKey && { partitionKey },
  };
  const now = Date.now() / 1000;
  const rawMaxAge = opt['max-age'];
  if (rawMaxAge != null && /^-?\d+$/.test(rawMaxAge)) {
    const maxAge = +rawMaxAge;
    details.expirationDate = maxAge <= 0 ? 0 : now + maxAge;
  } else if (opt.expires) {
    const t = Date.parse(opt.expires);
    if (!Number.isNaN(t)) details.expirationDate = t / 1000;
  }
  if (details.expirationDate != null && details.expirationDate <= now) {
    const rm = new URL(url);
    rm.search = '';
    rm.hash = '';
    if (details.domain) rm.hostname = details.domain.replace(/^\.+/, '');
    if (details.path) rm.pathname = details.path;
    return browser.cookies.remove({
      url: rm.href,
      name,
      ...storeId && { storeId },
      ...IS_FIREFOX && { firstPartyDomain: '' },
      ...partitionKey && { partitionKey },
    });
  }
  return browser.cookies.set(details);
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
