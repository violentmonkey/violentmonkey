import { reactive } from 'vue';
import { isValidHttpUrl } from '@/common';
import { isTouch } from '@/common/ui/util';

export const emptyStore = () => ({
  /** [top, frames] */
  [SCRIPTS]: [[], []],
  cache: {},
  domain: '',
  injectionFailure: null,
  injectable: true,
});

export const isTouchFullscreenWidth = isTouch && innerWidth > .8 * screen.availWidth;
export const nextPaint = () => new Promise(requestAnimationFrame);
/**
 * @typedef {{}} VMPopupStore
 * @prop {{}} cache
 * @prop {string} [blacklisted]
 * @prop {boolean} [discard]
 * @prop {string} [domain]
 * @prop {string} [failure]
 * @prop {string} [failureText]
 * @prop {string} [infoUrl]
 * @prop {boolean} injectable
 * @prop {boolean} [injected] - isApplied at the time of GetInjected
 * @prop {{}} [injectionFailure]
 * @prop {[UIScriptPopup[], UIScriptPopup[]]} scripts - [top, frames]
 * @prop {string} [style]
 * @prop {chrome.tabs.Tab} [tab]
 * @prop {{ [id: string]: UIScriptPopup }} [updatableScripts]
 * @prop {boolean} isApplied - from options
 * @prop {{}} filtersPopup - from options
 * @prop {string} findUrls - from options
 * @prop {number} popupWidth - from options
 * @prop {boolean} updateEnabledScriptsOnly - from options
 */
export const store = /**@type{VMPopupStore}*/reactive(emptyStore());

/**
 * @param {URL} url
 * @returns {string}
 */
export function getFaviconUrl(url) {
  if (IS_FIREFOX) {
    return `https://icons.duckduckgo.com/ip3/${url.hostname}.ico`;
  }
  const size = Math.round(16 * Math.max(1, devicePixelRatio));
  return __.MV3
    ? `/_favicon/?size=${size}&pageUrl=${encodeURIComponent(url.origin)}`
    : `chrome://favicon/size/${size}@1x/${url.origin}`;
}

/**
 * Parses newline-delimited script search URL templates for a target domain.
 * @param {string} raw
 * @param {string} domain
 * @returns {FindUrlItem[] | void}
 */
export function parseFindUrls(raw, domain) {
  if (!raw || !domain) return;
  domain = encodeURIComponent(domain);
  const res = new Map();
  for (const line of raw.split(/\r?\n/)) {
    const href = line.trim().replace(/%s/g, domain);
    const u = href && !res.has(href) && isValidHttpUrl(href);
    if (u) res.set(href, /** @namespace FindUrlItem */ {
      url: href,
      icon: getFaviconUrl(u),
      text: [u.host, u.pathname + u.search],
    });
  }
  if (res.size) return [...res.values()];
}
