// SAFETY WARNING! Exports used by `injected` must make ::safe() calls and use __proto__:null

import browser from './browser';
import { memoize } from '@/common/util';
import { U8_fromBase64 } from '@/common/consts';
import { ICON_PREFIX } from '@/common/consts-ext';

/** @type {typeof browser.windows} */
export let browserWindows;
if (__.EXT && (browserWindows = browser.windows)
&& (!isFunction(browserWindows.create) || !isFunction(browserWindows.getAll))) {
  browserWindows = null;
}

export const i18n = /*@__PURE__*/memoize(
  /** @param {string} name
   * @param {string|string[]} [args]
   * @return {string} */
  (name, args) => chrome.i18n.getMessage(name, args) || name
);
export const ignoreChromeErrors = () => chrome.runtime.lastError;
export const defaultImage = __.EXT && `${ICON_PREFIX}128.png`;
export const noop = () => {};
export const promiseResolvers = __.MV3
  ? /*@__PURE__*/Promise.withResolvers.bind(Promise)
  : /** @return {{ promise: Promise, resolve: function, reject: function }} */() => {
    // MV2 polyfill. TODO: remove when strict_min_version>=121 and minimum_chrome_version>=119
    const res = {};
    res.promise = new Promise((resolve, reject) => {
      res.resolve = resolve;
      res.reject = reject;
    });
    return res;
  };
/**
 * @param {string|URL} input
 * @param {string|URL} [base]
 * @return {?URL}
 */
export const tryUrl = !__.INJECTED && (
  URL.parse || !__.MV3 && ((input, base) => {
    try {
      if (input ?? base) {
        return new URL(input, base);
      }
    } catch {
      // undefined
    }
  }));

const isDataUriRe = /^data:/i;
const isHttpOrHttpsRe = /^https?:\/\//i;
const isLocalUrlRe = regex('i')`^(
  file:|
  about:|
  data:|
  https?://
    ([^@\/]*@)?
    (
      localhost|
      127\.0\.0\.1|
      (192\.168|172\.16|10\.0)\.\d+\.\d+|
      \[(::1|(fe80|fc00)::[.:0-9a-f]+)\]|
      [^\/:]+\.(test|example|invalid|localhost)
    )
    (:\d+|/|$)
)`;
/** Cherry-picked from https://greasyfork.org/en/help/cdns */
export const isCdnUrlRe = regex('i')`^https://(
  (\w+-)?cdn(js)?(-\w+)?\.[^\/]+ |
  bundle\.run |
  (www\.)?gitcdn\.\w+ |
  (
    ajax\.aspnetcdn |
    apis\.google |
    apps\.bdimg |
    caiyunapp |
    code\.(bdstatic | jquery) |
    kit\.fontawesome |
    lib\.baomitu |
    libs\.baidu |
    npm\.elemecdn |
    registry\.npmmirror |
    static\.(hdslb | yximgs) |
    uicdn\.toast |
    unpkg |
    www\.(gstatic | layuicdn) |
    \w+\.googleapis
  )\.com |
  (
    bowercdn |
    craig\.global\.ssl\.fastly
  )\.net |
  [^\/.]+\.(
    github\.(io | com) |
    zstatic\.net
  )
)/`;
export const isDataUri = /*@__PURE__*/isDataUriRe.test.bind(isDataUriRe);
/** @return {URL | false | void} */
export const isValidHttpUrl = url => isHttpOrHttpsRe.test(url) && tryUrl(url);
export const isRemote = url => url && !isLocalUrlRe.test(tryDecodeURI(url));
/** decodeURI throws on a stray `%` and on non-UTF8 sequences, both are valid in a URL */
export const tryDecodeURI = (url, isComponent) => {
  try {
    return isComponent ? decodeURIComponent(url) : decodeURI(url);
  } catch {
    return url;
  }
};

/** @type {Set<Promise>} */
const alivePromises = (__.DEV || __.DEBUG) && __.SW && (global.alivePromises = new Set());

let keepAliveTimer;
let keepAliveCount = 0;

export function initHooks() {
  const hooks = new Set();
  return {
    hook(cb) {
      hooks.add(cb);
      return () => hooks.delete(cb);
    },
    fire(...data) {
      // Set#forEach correctly iterates the remainder even if current callback unhooks itself
      hooks.forEach(cb => cb(...data));
    },
  };
}

/** @return {chrome.tabs.Tab | void} */
export async function getTab(tabId) {
  try {
    return await browser.tabs.get(tabId);
  } catch {
    // Also throws synchronously if tabId is not a valid integer.
  }
}

/** @return {Promise<chrome.tabs.Tab | void>} */
export async function getActiveTab(windowId) {
  let res = { active: true };
  if (windowId != null) res.windowId = windowId; // not supported in Kiwi
  else res.currentWindow = true;
  [res] = await browser.tabs.query(res);
  // Chrome bug workaround when an undocked devtools window is focused
  if (!res && browserWindows && (res = await browserWindows.getCurrent().catch(noop))) {
    [res] = await browser.tabs.query({ active: true, windowId: res.id });
  }
  return res;
}

export function debounce(func, time) {
  let startTime;
  let timer;
  let callback;
  time = Math.max(0, +time || 0);
  function checkTime() {
    timer = null;
    if (performance.now() >= startTime) callback();
    else checkTimer();
  }
  function checkTimer() {
    if (!timer) {
      const delta = startTime - performance.now();
      timer = setTimeout(checkTime, delta);
    }
  }
  function debouncedFunction(...args) {
    startTime = performance.now() + time;
    callback = () => {
      callback = null;
      func.apply(this, args);
    };
    checkTimer();
  }
  return debouncedFunction;
}

export function getUniqId(prefix = 'VM', idSafe, randomBytes = 12) {
  let res = crypto.getRandomValues(new Uint8Array(randomBytes));
  if (U8_fromBase64) { // minimum_chrome_version>=140, strict_min_version>=133
    res = res.toBase64({ alphabet: 'base64url', omitPadding: true });
    if (idSafe) res = res.replaceAll('-', '$');
  } else {
    res = btoa(String.fromCharCode(...res));
    // When not idSafe we still replace "+", "/", "=" to match U8_fromBase64 output above
    res = res.replace(/\+/g, idSafe ? '$' : '-').replace(/\//g, '_').replace(/=+/, '');
  }
  return prefix + res;
}

// Used by `injected`
export function isEmpty(obj) {
  for (const key in obj) {
    if (hasOwnProperty(obj, key)) {
      return false;
    }
  }
  return true;
}

/**
 * @template T
 * @param {T} [promise]
 * @return {T | ((v?: any) => void)} original promise or a new promise's resolver
 */
export function keepAlive(promise) {
  // DEV-only workaround for MV2: exiting early because this function is included in DEV build,
  // but Firefox<78 can't load the script due to (?<= in regex below.
  if (!__.MV3) return;
  let res = promise;
  if (!res) ({ promise, resolve: res } = promiseResolvers());
  keepAliveTimer ||= setInterval(chrome.runtime.getPlatformInfo, 25e3);
  keepAliveCount++;
  if (__.DEV || __.DEBUG) {
    alivePromises.add(promise);
    promise.trace = new Error().stack.match(/(?<=^\s*at )\S+/gm).join(' < ');
    if (__.DEBUG) console.trace('%ckeepAlive +1 (%d):',
      'color:green', alivePromises.size, promise);
    promise.finally(() => {
      onKeepAliveSettled();
      alivePromises.delete(promise);
      if (__.DEBUG) console.trace('%ckeepAlive -1 (%d): %o',
        `color:${keepAliveCount ? 'blue' : 'red'}`, keepAliveCount, promise);
    });
  } else {
    promise.finally(onKeepAliveSettled);
  }
  return res;
}

function onKeepAliveSettled() {
  if (!--keepAliveCount) {
    clearInterval(keepAliveTimer);
    keepAliveTimer = 0;
  }
}

/**
 * @template T
 * @param {number} [ms]
 * @param {T} [arg] - resolved value of the Promise
 * @return {Promise<T>}
 */
export function makePause(ms, arg) {
  const res = ms < 0
    ? Promise.resolve(arg)
    : new Promise(resolve => setTimeout(resolve, ms, arg));
  return __.SW && ms > 0 ? keepAlive(res) : res;
}
