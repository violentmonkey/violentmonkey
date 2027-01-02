import browser from '@/common/browser';
import { noop, promiseResolvers } from '@/common';
import { keepAlive } from '@/common/keep-alive';
import { kMainFrame } from '@/common/consts';
import { DNR_ID_IDENTITY, updateSessionRules } from '../utils/dnr';
import { tabOpen, tabsOnRemoved, tabsOnUpdated } from '../utils/tabs';

const TIMEOUT = 5 * 60e3;
const RESOURCE_TYPES = [kMainFrame, 'xmlhttprequest'];

// ❗Don't log the redirect URLs as they contain the auth code
// Using bind() so devtools attributes the output to the caller
const log = console.info.bind(null, '[sync] auth:');

/**
 * Match patterns can't have a port in Firefox, and without it they match any port.
 * @return {chrome.webRequest.RequestFilter}
 */
const getWRFilter = (redirectUri, tabId) => ({
  urls: [`${redirectUri.replace(/:\d+/, '')}*`],
  types: RESOURCE_TYPES,
  tabId,
});
/**
 * Unlike a webRequest pattern, `urlFilter` is matched literally so it must include the port.
 * @return {chrome.declarativeNetRequest.RuleCondition}
 */
const getDNRFilter = (redirectUri, tabId) => ({
  urlFilter: '|' + redirectUri,
  resourceTypes: RESOURCE_TYPES,
  ...tabId && { tabIds: [tabId] },
});

/** Promise-based with timeout */
export async function openAuthPage(url, redirectUri) {
  log('opening a tab');
  const { promise, resolve } = promiseResolvers();
  // Not activating the tab at first because the server may redirect instantly without prompts
  const aboutBlank = 'about:blank';
  const { id: tabId } = await tabOpen({ url: aboutBlank, active: false });
  const filter = getWRFilter(redirectUri, tabId);
  /** @param {chrome.webRequest.OnBeforeRequestDetails} info */
  const onRequest = (info) => {
    log('onBeforeRequest');
    resolve(info.url);
    if (!__.MV3) return { cancel: true }; // MV3 uses a DNR rule instead
  };
  /** @param {chrome.webRequest.OnBeforeRedirectDetails} info */
  const onRedirect = (info) => {
    log('onBeforeRedirect');
    resolve(info.redirectUrl);
  };
  const onRemoved = (id) => id === tabId && resolve();
  const onTabUpdated = (updId, change, tab) => updId === tabId
    && tab.url !== aboutBlank
    && change.status === 'complete'
    && setTimeout(activate, 100); // activate if it's not redirected immediately on load
  const activate = () => browser.tabs.update(tabId, { active: true }).catch(noop);
  const timerActivate = setTimeout(activate, 1000);
  const timer = setTimeout(resolve, TIMEOUT);
  const { onBeforeRequest, onBeforeRedirect } = browser.webRequest;
  try {
    // Overwriting openAuthPageMV3's initial rule so it'll be unregistered by the awaiting caller
    if (__.MV3) await updateSessionRules(
      DNR_ID_IDENTITY,
      getDNRFilter(redirectUri, tabId),
      { type: 'block' },
    );
    onBeforeRequest.addListener(onRequest, filter, __.MV3 ? [] : ['blocking']);
    onBeforeRedirect.addListener(onRedirect, filter);
    tabsOnRemoved.addListener(onRemoved);
    tabsOnUpdated.addListener(onTabUpdated);
    await browser.tabs.update(tabId, { url });
    return await (__.MV3 ? keepAlive('syncAuth', promise) : promise);
  } finally {
    clearTimeout(timer);
    clearTimeout(timerActivate);
    onBeforeRequest.removeListener(onRequest);
    onBeforeRedirect.removeListener(onRedirect);
    tabsOnRemoved.removeListener(onRemoved);
    tabsOnUpdated.removeListener(onTabUpdated);
    browser.tabs.remove(tabId).catch(noop);
  }
}

export async function openAuthPageMV3(url, redirectUri) {
  log('launchWebAuthFlow');
  try {
    await updateSessionRules(
      DNR_ID_IDENTITY,
      getDNRFilter(redirectUri),
      {
        type: 'redirect',
        redirect: {
          transform: {
            host: browser.identity.getRedirectURL().split('/')[2],
            port: '',
            scheme: 'https',
          },
        },
      },
    );
    return await browser.identity.launchWebAuthFlow({ interactive: true, url });
  } catch (err) {
    log('launchWebAuthFlow failed:', err?.message);
    // Retrying in a tab if the built-in API failed e.g. mobile Edge.
    if (!/couldn't create a browser window|not implemented/i.test(err?.message)) throw err;
    // WARNING! Awaiting to clean up the inner modification of DNR rule without racing it.
    return await openAuthPage(url, redirectUri);
  } finally {
    await updateSessionRules([DNR_ID_IDENTITY]);
  }
}
