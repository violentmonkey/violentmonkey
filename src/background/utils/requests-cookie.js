import browser from '@/common/browser';

export const kCookie = 'cookie';
export const kSetCookie = 'set-cookie';
export const cookieToPair = c => [c.name, c.value];
export const headerIsSetCookie = h => h.name.toLowerCase() === kSetCookie;
export const headerNotSetCookie = h => h.name.toLowerCase() !== kSetCookie;
const makeDetails = (res, firstPartyDomain, storeId, partitionKey) => {
  if (IS_FIREFOX) res.firstPartyDomain = firstPartyDomain;
  if (partitionKey) res.partitionKey = partitionKey;
  if (storeId) res.storeId = storeId;
  return res;
};

/** Hosts that browsers treat as secure over plain http (localhost, loopback) */
const LOCALHOST_RE = /^(localhost|127(\.\d{1,3}){3}|\[::1\])$|\.localhost$/i;
const IPV4_RE = /^\d{1,3}(\.\d{1,3}){3}$/;
let parsedUrl, parsedUrlStr;

export async function getCookiesForRequest(url, storeId, partitionKey) {
  try {
    const cookies = await browser.cookies.getAll(makeDetails({ url }, null, storeId, partitionKey));
    const now = Date.now() / 1000;
    return cookies.filter(c => c.session || c.expirationDate > now);
  } catch (e) {
    console.warn(e);
  }
}

export function splitCookiePairs(str, asArray) {
  const res = asArray ? [] : { __proto__: null };
  for (str of str.split(';')) {
    const i = str.indexOf('=');
    const k = ~i && str.slice(0, i).trim();
    if (k) {
      str = str.slice(i + 1).trim();
      if (asArray) res.push([k, str]);
      else { delete res[k]; res[k] = str; }
    }
  }
  return res;
}

/**
 * @param {chrome.webRequest.HttpHeader[]} headers
 * @param {browser.cookies.Cookie[] | chrome.webRequest.HttpHeader} [src]
 * @param {chrome.webRequest.HttpHeader|false} [userCookie]
 */
export function mergeCookies(headers, src, userCookie) {
  let res = '';
  if (src?.length) {
    const map = userCookie && splitCookiePairs(userCookie.value);
    for (const [k, v] of src) if (!map || !(k in map)) res += `${res ? '; ' : ''}${k}=${v}`;
    for (const k in map) res += `${res ? '; ' : ''}${k}=${map[k]}`;
  } else {
    res = userCookie?.value;
  }
  if (res) headers.push({ name: kCookie, value: res });
}

/**
 * @param {string} headerValue
 * @param {string} [storeId]
 * @param {string} url
 * @param {chrome.cookies.CookiePartitionKey} [partitionKey]
 * @return {Promise | void}
 */
export function setCookieInStore(headerValue, storeId, url, partitionKey) {
  if (!headerValue) {
    return;
  }
  const semi = headerValue.indexOf(';');
  const pair = (semi < 0 ? headerValue : headerValue.slice(0, semi)).trim();
  const rest = semi < 0 ? '' : headerValue.slice(semi + 1);
  const eq = pair.indexOf('=');
  if (eq <= 0) {
    return;
  }
  const name = pair.slice(0, eq).trim();
  const value = pair.slice(eq + 1).trim();
  if (!name) {
    return;
  }
  const prefixHost = name.startsWith('__Host-');
  const prefixSecure = !prefixHost && name.startsWith('__Secure-');
  const opt = { __proto__: null };
  for (const part of rest.split(';')) {
    const i = part.indexOf('=');
    const k = (i < 0 ? part : part.slice(0, i)).trim().toLowerCase();
    if (k) opt[k] = i < 0 ? '' : part.slice(i + 1).trim().replace(/^"|"$/g, '');
  }
  const { protocol, hostname } = parsedUrlStr === url
    ? parsedUrl
    : parsedUrl = new URL(parsedUrlStr = url);
  const isSecureOrigin = protocol === 'https:'
    || protocol === 'http:' && LOCALHOST_RE.test(hostname);
  const hasSecure = 'secure' in opt;
  if (prefixSecure ? !isSecureOrigin || !hasSecure
    : prefixHost && (!isSecureOrigin || !hasSecure || 'domain' in opt || opt.path !== '/')) {
    return;
  }
  const { domain } = opt;
  let d, h;
  if (domain && (
    !(d = domain.replace(/^\.+/, '').toLowerCase()) ||
    // an IP address (v4 or bracketed v6) only matches itself
    d !== (h = hostname.toLowerCase()) && (IPV4_RE.test(h) || h[0] === '[' || !h.endsWith(`.${d}`))
  )) {
    return;
  }
  const domainToSet = !prefixHost && domain;
  const path = prefixHost ? '/' : opt.path?.[0] === '/' && opt.path;
  const now = Date.now() / 1000;
  const maxAge = opt['max-age'];
  const expirationDate = !maxAge || !/^-?\d+$/.test(maxAge)
    ? Date.parse(opt.expires) / 1000 /* will be NaN for invalid/missing values */
    : +maxAge <= 0 ? 0
      : +maxAge + now;
  const details = makeDetails({ name }, '', storeId, partitionKey);
  let res;
  if (expirationDate <= now) {
    const u = new URL(parsedUrl);
    u.search = '';
    u.hash = '';
    if (domainToSet) u.hostname = domainToSet.replace(/^\.+/, '');
    if (path) u.pathname = path;
    details.url = u.href;
    res = browser.cookies.remove(details);
  } else {
    details.url = url;
    details.value = value;
    const same = opt.samesite?.toLowerCase();
    const sameNone = same === 'none';
    if (domainToSet) details.domain = domainToSet;
    if (expirationDate) details.expirationDate = expirationDate;
    if ('httponly' in opt) details.httpOnly = true;
    if (path) details.path = path;
    if (sameNone || same === 'lax' || same === 'strict') {
      details.sameSite = sameNone ? 'no_restriction' : same;
    }
    details.secure = isSecureOrigin && (prefixHost || prefixSecure || sameNone || hasSecure);
    res = browser.cookies.set(details);
  }
  return res.catch(console.warn);
}
