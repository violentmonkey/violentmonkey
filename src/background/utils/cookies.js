import browser from '@/common/browser';
import { kGmCookieHttpOnly } from '@/common/options-defaults';
import { addPublicCommands } from './init';
import { getOption } from './options';
import { scriptMap } from './script';
import { testScript } from './tester';
import { vetUrl } from './url';

const MUST_MATCH = `Script must match/include `;
const FIRST_PARTY = IS_FIREFOX;

addPublicCommands({
  /**
   * @param {browser.cookies._GetAllDetails} data
   * @param {VMMessageSender} src
   * @return {Promise<browser.cookies.Cookie[]>}
   */
  async CookieList(data, src) {
    const script = scriptMap[data.scriptId];
    // `domain` also returns cookies of its subdomains, so instead of requiring the script
    // to match `domain` itself, each returned cookie must be visible to the script
    const byDomain = !data.url && !!data.domain;
    const httpOnlyEnabled = checkCookieOpts(data, src, FIRST_PARTY, false, byDomain);
    const res = await browser.cookies.getAll(data);
    return res.filter(c => (httpOnlyEnabled || !c.httpOnly)
      && (!byDomain || isCookieHostMatched(c, script, src.url)));
  },

  /**
   * @param {browser.cookies._SetDetails} data
   * @param {VMMessageSender} src
   */
  async CookieSet(data, src) {
    const httpOnlyEnabled = checkCookieOpts(data, src, false, true);
    const { url } = data;
    if (!url) {
      throw 'Invalid URL for cookie';
    }
    if (!httpOnlyEnabled && data.httpOnly) {
      throw 'HTTP-only cookie access is not allowed in settings';
    }
    data.secure ??= url.startsWith('https:');
    await browser.cookies.set(data);
  },

  /**
   * @param {browser.cookies._RemoveDetails} data
   * @param {VMMessageSender} src
   */
  async CookieDelete(data, src) {
    checkCookieOpts(data, src, FIRST_PARTY);
    await browser.cookies.remove(data);
  },
});

/**
 * Path is not checked: a script can read any path's cookies via a same-origin iframe.
 * A non-secure cookie is also sent to http pages, so either scheme is enough.
 * A domain cookie (not hostOnly) is also sent to every subdomain, so it's visible
 * to the script's page when that page is under the cookie's domain,
 * e.g. `.google.com` for a script running on www.google.com.
 * @param {browser.cookies.Cookie} c
 * @param {VMScript} script
 * @param {string} [pageUrl]
 * @return {boolean}
 */
function isCookieHostMatched(c, script, pageUrl) {
  const host = c.domain.replace(/^\./, '');
  if (testScript(`https://${host}/`, script)
  || !c.secure && testScript(`http://${host}/`, script)) {
    return true;
  }
  if (c.hostOnly !== false || !pageUrl) {
    return false;
  }
  let page;
  try {
    page = new URL(pageUrl);
  } catch (e) {
    return false;
  }
  return (page.protocol === 'https:' || page.protocol === 'http:' && !c.secure)
    && (page.hostname === host || page.hostname.endsWith(`.${host}`))
    && testScript(page.href, script);
}

/**
 * @param {Object} data
 * @param {VMMessageSender} src
 * @param {boolean} [addFirstParty]
 * @param {boolean} [fallbackToSrcUrl]
 * @param {boolean} [filteredByDomain] - the caller filters the results per cookie,
 *   so `domain` itself doesn't have to match the script
 * @return {boolean}
 */
function checkCookieOpts(data, src, addFirstParty, fallbackToSrcUrl, filteredByDomain) {
  const { url, domain, scriptId } = data;
  const script = scriptMap[scriptId];
  if (!script) {
    throw `Script #${scriptId} not found`;
  }
  let targetUrl = url;
  if (!url && (!domain || fallbackToSrcUrl)) {
    targetUrl = src.url;
  }
  if (targetUrl) {
    targetUrl = vetUrl(targetUrl, src.url, true);
    if (!testScript(targetUrl, script)) {
      throw MUST_MATCH + targetUrl;
    }
  } else if (domain && !filteredByDomain) {
    const checkUrl = `https://${domain.replace(/^\./, '')}/`;
    if (!testScript(checkUrl, script)) {
      throw MUST_MATCH + checkUrl;
    }
  }
  if (addFirstParty) data.firstPartyDomain ??= null;
  data.storeId ??= src.tab?.cookieStoreId;
  data.url = targetUrl;
  delete data.scriptId;
  return script.config.httpOnly && getOption(kGmCookieHttpOnly);
}
