import { i18n, tryUrl } from '.';
import { HOMEPAGE_URL, INFERRED, kTag, RUN_AT_RE, SUPPORT_URL } from './consts';
import { extensionRoot } from './consts-ext';
import { getLocaleString } from './string';
import { compareVersion } from './util';

/** Built-in tag of the scripts that run on all sites, shown when its option is on */
export const ALL_SITES_TAG = /*@__PURE__*/i18n('allSitesTag');
/** Will be encoded to avoid splitting the URL in devtools UI */
const BAD_URL_CHAR = /[#/?]/g;
/** Fullwidth range starts at 0xFF00, normal range starts at space char code 0x20 */
const replaceWithFullWidthForm = s => String.fromCharCode(s.charCodeAt(0) - 0x20 + 0xFF00);
const GMVALUES_RE = /^GM[_.](listValues|([gs]et|delete)Values?)$/;
/** @param {VMScript['meta']} meta */
export const isGmStorageGranted = meta => meta.grant.some(GMVALUES_RE.test, GMVALUES_RE);

/**
 * @param {VMScript} script
 * @returns {string | undefined}
 */
export function getScriptHome(script) {
  let custom, meta;
  return (custom = script.custom)[HOMEPAGE_URL]
    || (meta = script.meta)[HOMEPAGE_URL]
    || script[INFERRED]?.[HOMEPAGE_URL]
    || meta.homepage
    || meta.website
    || meta.source
    || custom.from;
}

/**
 * @param {VMScript} script
 * @returns {string | undefined}
 */
export function getScriptSupportUrl(script) {
  return script.meta[SUPPORT_URL] || script[INFERRED]?.[SUPPORT_URL];
}

/**
 * @param {VMScript} script
 * @returns {string}
 */
export function getScriptIcon(script) {
  return script.custom.icon || script.meta.icon;
}

/**
 * @param {VMScript} script
 * @returns {string}
 */
export function getScriptName(script) {
  return script.custom.name || getLocaleString(script.meta, 'name')
    || `#${script.props.id ?? i18n('labelNoName')}`;
}

/** @returns {VMInjection.RunAt} without "document-" */
export function getScriptRunAt(script) {
  return `${script.custom[RUN_AT] || script.meta[RUN_AT] || ''}`.match(RUN_AT_RE)?.[1] || 'end';
}

/** URL that shows the name of the script and opens in devtools sources or in our editor */
export function getScriptPrettyUrl(script, displayName) {
  return `${
    extensionRoot
  }${
    // When called from prepareScript, adding a space to group scripts in one block visually
    displayName && IS_FIREFOX ? '%20' : ''
  }${
    encodeURIComponent((displayName || getScriptName(script))
    .replace(BAD_URL_CHAR, replaceWithFullWidthForm))
  }.user.js#${
    script.props.id
  }`;
}

/**
 * @param {VMScript} script
 * @param {string[][]} all
 * @return {string[]}
 */
export function getScriptTags(
  { meta: { [kTag]: metaTags }, custom: { [kTag]: customTags } },
  all = [],
) {
  // Collecting all tag arrays in a simple index
  if (metaTags?.length) all.push(metaTags);
  if (customTags?.length) all.push(customTags);
}

/**
 * @param {VMScript[]} scripts
 * @param {string[][]} all
 * @return {string[]}
 */
export function getScriptsTags(scripts, all = []) {
  // Collecting all tag arrays in a simple index
  for (const script of scripts) getScriptTags(script, all);
  return all.length
    // Flattening arrays + deduplicating, both in one super fast native op
    ? [...new Set([].concat(...all))].sort()
    : all;
}

/**
 * @param {VMScript} script
 * @param {Object} [opts]
 * @param {boolean} [opts.all] - to return all two urls [checkUrl, downloadUrl]
 * @param {boolean} [opts.allowedOnly] - check shouldUpdate
 * @param {boolean} [opts.enabledOnly]
 * @return {string[] | string}
 */
export function getScriptUpdateUrl(script, { all, allowedOnly, enabledOnly } = {}) {
  if ((!allowedOnly || script.config.shouldUpdate)
  && (!enabledOnly || script.config.enabled)) {
    const { custom, meta } = script;
    /* URL in meta may be set to an invalid value to enforce disabling of the automatic updates
     * e.g. GreasyFork sets it to `none` when the user installs an old version.
     * We'll show such script as non-updatable. */
    const downloadURL = tryUrl(custom.downloadURL || meta.downloadURL || custom.lastInstallURL);
    const updateURL = tryUrl(custom.updateURL || meta.updateURL) || downloadURL;
    const url = downloadURL || updateURL;
    if (url) return all ? [downloadURL?.href, updateURL?.href] : url.href;
  }
}

/**
 * @param {VMScript} script
 * @param {?string} [version] - found by a check that didn't install it
 * @return {string | void} the version unless it was installed since then
 */
export function getScriptNewVersion({ meta }, version) {
  if (version && compareVersion(meta.version, version) < 0) return version;
}

/**
 * @this {any} `true` for @include
 * @param {string} str - a @match pattern, an @include glob or an @include /regexp/
 * @return {boolean}
 */
export function isAllSitesPattern(str) {
  if (
    str === '<all_urls>' ||
    str === '*' ||
    str === 'http*' ||
    str === 'https*'
  ) return true;
  if (this === true /* @include can be a regex */
  && str.length >= 4 && str.charCodeAt(0) === 47/*"/"*/ && str.endsWith('/')) {
    str = str.slice(1, -1);
    return str === '.*' ||
      str === '^.*$' ||
      str === '^https?://.*' ||
      str === '^https?:\\/\\/.*' ||
      str === 'https?://.*';
  }
  const [, , host, path] = str.split('/', 4);
  return host === '*' && (!path || path === '*'); // specific paths like /recaptcha don't apply to all sites
}

/**
 * Detects scripts that run on every website, so the UI can flag them.
 * A pattern counts when its host is `*` and it has no specific path.
 * Excludes are ignored on purpose: a script with a few excludes still
 * runs on almost every site.
 * @param {VMScript} script
 * @return {boolean}
 */
export function isAllSitesScript({ meta, custom = {} }) {
  return !!(
    custom.origMatch !== false && meta.match?.some(isAllSitesPattern)
    || custom.match?.some(isAllSitesPattern)
    || custom.origInclude !== false && meta.include?.some(isAllSitesPattern, true)
    || custom.include?.some(isAllSitesPattern, true)
  );
}
