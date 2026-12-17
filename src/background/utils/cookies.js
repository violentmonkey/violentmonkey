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
    // `domain` also returns cookies of its subdomains, so each one must match the script
    const byDomain = !data.url && !!data.domain;
    const httpOnlyEnabled = checkCookieOpts(data, src, FIRST_PARTY);
    const res = await browser.cookies.getAll(data);
    return res.filter(c => (httpOnlyEnabled || !c.httpOnly)
      && (!byDomain || isCookieMatched(c, script)));
  },

  /**
   * @param {browser.cookies._SetDetails} data
   * @param {VMMessageSender} src
   */
  async CookieSet(data, src) {
    const script = scriptMap[data.scriptId];
    const httpOnlyEnabled = checkCookieOpts(data, src, false, true);
    if (!data.url) {
      throw 'Invalid URL for cookie';
    }
    let url = data.domain;
    if (url
    && !testScript('https' + (url = `://${url.replace(/^\./, '')}/`), script)
    // `secure` is false by default in the browser.cookies API
    && (data.secure || !testScript('http' + url, script))) {
      throw MUST_MATCH + (data.secure ? 'https' : '*') + url;
    }
    if (!httpOnlyEnabled && data.httpOnly) {
      throw 'HTTP-only cookie access is not allowed in settings';
    }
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
 * A domain cookie (not hostOnly) is tested against its bare domain: testScript can't take `*.`
 * and @include can be a regex, so a script that matches only www.example.com doesn't get
 * `.example.com` cookies, while `*://*.example.com/*` does as it also matches example.com.
 * @param {browser.cookies.Cookie} c
 * @param {VMScript} script
 * @return {boolean}
 */
function isCookieMatched(c, script) {
  const host = c.domain.replace(/^\./, '');
  return testScript(`https://${host}/`, script)
    || !c.secure && testScript(`http://${host}/`, script);
}

/**
 * @param {Object} data
 * @param {VMMessageSender} src
 * @param {boolean} [addFirstParty]
 * @param {boolean} [fallbackToSrcUrl]
 * @return {boolean}
 */
function checkCookieOpts(data, src, addFirstParty, fallbackToSrcUrl) {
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
  }
  if (addFirstParty) data.firstPartyDomain ??= null;
  data.storeId ??= src.tab?.cookieStoreId;
  data.url = targetUrl;
  delete data.scriptId;
  return script.config.httpOnly && getOption(kGmCookieHttpOnly);
}
