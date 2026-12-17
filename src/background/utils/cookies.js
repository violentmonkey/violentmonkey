import browser from '@/common/browser';
import { kGmCookieHttpOnly } from '@/common/options-defaults';
import { addPublicCommands } from './init';
import { getOption } from './options';
import { scriptMap } from './script';
import { testerBatch, testScript } from './tester';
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
    // TODO: include `.example.com` cookies for scripts that match only www.example.com.
    const byDomain = !data.url && !!data.domain;
    const httpOnlyEnabled = checkCookieOpts(data, src, FIRST_PARTY);
    const cookies = await browser.cookies.getAll(data);
    const len = cookies.length;
    if (len) {
      testerBatch(true); // because the script may have lots of not-yet-compiled matches
      let ok = 0; // filtering the array in-place
      for (let i = 0, url, urlRes = {}; i < len; i++) {
        const c = cookies[i];
        if ((httpOnlyEnabled || !c.httpOnly) && (
          !byDomain || (
            // Path is not checked: a script can read any path's cookies via a same-origin iframe
            url = `https://${c.domain.replace(/^\./, '')}/`,
            // Caching by URL because all the cookies may have just a few domains, but testScript
            // caches by individual matches as it is used on usually chaotic tab.url
            urlRes[url] ??= testScript(url, script)
          ) ||
          !c.secure && (
            urlRes[url = url.replace('s', '')] ??= testScript(url, script)
          )
        )) {
          if (ok < i) cookies[ok] = c;
          ok++;
        }
      }
      cookies.length = ok;
      testerBatch();
    }
    return cookies;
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
