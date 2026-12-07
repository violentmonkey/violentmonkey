import { i18n } from '@/common/util';

/**
 * Detects scripts that run on every website, so the UI can flag them.
 * A pattern counts when its host is `*` and it has no specific path.
 * Excludes are ignored on purpose: a script with a few excludes still
 * runs on almost every site.
 */

/** Built-in tag of the scripts that run on all sites, shown when its option is on */
export const ALL_SITES_TAG = i18n('allSitesTag');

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
  if (this === true && str.charCodeAt(0) === 47/*"/"*/ && str.length > 2 && str.endsWith('/')) {
    str = str.slice(1, -1);
    return str === '.*' ||
      str === '^.*$' ||
      str === '^https?://.*' ||
      str === '^https?:\\/\\/.*' ||
      str === 'https?://.*';
  }
  const [,, host, path] = str.split('/', 4);
  return host === '*' && (!path || path === '*'); // specific paths like /recaptcha don't apply to all sites
}

/**
 * @param {VMScript} script
 * @return {boolean}
 */
export function runsOnAllSites({ meta, custom = {} }) {
  return !!(
    custom.origMatch !== false && meta.match?.some(isAllSitesPattern)
    || custom.match?.some(isAllSitesPattern)
    || custom.origInclude !== false && meta.include?.some(isAllSitesPattern, true)
    || custom.include?.some(isAllSitesPattern, true)
  );
}
