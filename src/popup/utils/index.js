import { reactive } from 'vue';
import { isValidHttpUrl } from '@/common';

export const emptyStore = () => ({
  /** [top, frames] */
  [SCRIPTS]: [[], []],
  domain: '',
  injectionFailure: null,
  injectable: true,
});

export const store = reactive(emptyStore());

window.onresize = () => {
  /* The event fires if the popup is auto-sizable i.e. not a smartphone,
   * 600px is the hardcoded limit in API. */
  window.onresize = null;
  store.maxHeight = 600 / devicePixelRatio + 'px';
};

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
 * @returns {Map<string, { favicon: string, message: string }>}
 */
export function parseFindUrls(raw, domain) {
  const res = new Map();
  if (!raw || !domain) return res;
  const query = encodeURIComponent(domain);
  for (let line of raw.split(/\r?\n/)) {
    line = line.trim();
    const u = line && isValidHttpUrl(line.replaceAll('%s', query));
    if (u && !res.has(u.href)) {
      res.set(u.href, {
        favicon: getFaviconUrl(u),
        message: u.href.slice(u.protocol.length + 2),
      });
    }
  }
  return res;
}
