import { browserWindows, getActiveTab, i18n, makePause, noop } from '@/common';
import browser from '@/common/browser';
import { AREA_INCOGNITO, AREA_TOP, ROUTE_NEW_SCRIPT, TAB_SCRIPTS } from '@/common/consts';
import { extensionOptionsPage, extensionRoot } from '@/common/consts-ext';
import { sendTabCmd } from '@/common/messaging';
import { addOwnCommands, addPublicCommands, commands, init } from './init';
import { getOption } from './options';
import sessionData, { tabOpeners } from './session-data';
import { testScript } from './tester';
import { getDomain } from './tld';
import { CHROME } from './ua';
import { vetUrl } from './url';

const openerTabIdSupported = !IS_FIREFOX // supported in Chrome
  || !!(global.AbortSignal && browserWindows); // and FF57+ except mobile
const EDITOR_ROUTE = `${extensionOptionsPage}#${TAB_SCRIPTS}/`; // followed by id
export const NEWTAB_URL_RE = regex`
^(
  about:(home|newtab) # Firefox
  | (chrome|edge)://(
    newtab/ # Chrome, Edge
    | startpageshared/ # Opera
    | vivaldi-webui/startpage # Vivaldi
  )
)$
`;
// TODO: implement support for incognito tabs in MV2 which uses spanning incoginito mode
/** @param {
 *  | chrome.webNavigation.WebNavigationTransitionCallbackDetails
 *  | chrome.webRequest.WebRequestDetails
 *  | browser.webRequest._OnSendHeadersDetails
 *  | browser.webRequest._OnHeadersReceivedDetails } info */
export const getArea = info =>
  (!info.frameId || info.frameType === 'outermost_frame' ? AREA_TOP : 0) +
  (IS_FIREFOX && info.incognito ? AREA_INCOGNITO : 0);
/** @param {boolean} isTop
 *  @param {chrome.tabs.Tab} tab */
export const getFrameArea = (tab, isTop) =>
  (isTop ? AREA_TOP : 0) +
  (IS_FIREFOX && tab.incognito ? AREA_INCOGNITO : 0);
/** @returns {string|number} documentId for a pre-rendered top page, frameId otherwise */
export const getFrameDocId = (isTop, docId, frameId) => (
  isTop === 2 && docId || frameId
);
/** @param {VMMessageSender} src */
export const getFrameDocIdFromSrc = src => (
  src[kTop] === 2 && src[kDocumentId] || src[kFrameId]
);
export const getFrameDocIdAsObj = id => +id >= 0
  ? { [kFrameId]: +id }
  : { [kDocumentId]: id };
/**
 * @param {chrome.tabs.Tab} tab
 * @returns {string}
 */
export const getTabUrl = tab => (
  tab.pendingUrl || tab.url || ''
);
export const tabsOnUpdated = browser.tabs.onUpdated;
export const tabsOnRemoved = browser.tabs.onRemoved;
export const tabsOnActivated = browser.tabs.onActivated;
export let injectableRe = /^(https?|file|ftps?):/;
export let fileSchemeRequestable;
let cookieStorePrefix;

try {
  // onUpdated is filterable only in desktop FF 61+
  // but we use a try-catch anyway to detect this feature in nonstandard browsers
  tabsOnUpdated.addListener(noop, { properties: ['status'] });
  tabsOnUpdated.removeListener(noop);
} catch (e) {
  tabsOnUpdated.addListener = new Proxy(tabsOnUpdated.addListener, {
    apply: (fn, thisArg, args) => thisArg::fn(args[0]),
  });
}

/** @namespace Commands */
addOwnCommands({
  GetTabDomain(url) {
    const host = url && new URL(url).hostname;
    return {
      host,
      domain: host && getDomain(host) || host,
    };
  },
  /**
   * @param {string} [pathId] - path or id: added to #scripts/ route in dashboard,
   * falsy: creates a new script for active tab's URL
   * @param {VMMessageSender} [src]
   */
  async OpenEditor(pathId, src) {
    return openDashboard(`${TAB_SCRIPTS}/${
      pathId || `${ROUTE_NEW_SCRIPT}/${src?.tab?.id || (await getActiveTab()).id}`
    }`, src);
  },
  OpenDashboard: openDashboard,
});

/** @namespace Commands */
addPublicCommands({
  TabOpen: tabOpen,
  /** @return {void} */
  TabClose({ id } = {}, src) {
    const tabId = id || src?.tab?.id;
    if (tabId >= 0) browser.tabs.remove(tabId);
  },
  TabFocus(_, src) {
    browser.tabs.update(src.tab.id, { active: true }).catch(noop);
    browserWindows?.update(src.tab[kWindowId], { focused: true }).catch(noop);
  },
});

tabsOnRemoved.addListener(async (id) => {
  if (init) await sessionData;
  const openerId = tabOpeners[id];
  if (openerId >= 0) {
    sendTabCmd(openerId, 'TabClosed', id);
    delete tabOpeners[id];
  }
});

(async () => {
  // FF68+ can't fetch file:// from extension context but it runs content scripts in file:// tabs
  const fileScheme = IS_FIREFOX || await browser.extension.isAllowedFileSchemeAccess();
  fileSchemeRequestable = !IS_FIREFOX && fileScheme;
  // Since users in FF can override UA we detect FF 90 via feature
  if (IS_FIREFOX && [].at || CHROME >= 88 || __.MV3) {
    injectableRe = fileScheme ? /^(https?|file):/ : /^https?:/;
  } else if (!fileScheme) {
    injectableRe = /^(ht|f)tps?:/;
  }
})();

export async function forEachTab(callback, ...args) {
  const tabs = await browser.tabs.query({});
  let i = 0;
  for (const tab of tabs) {
    if (callback === sendTabCmd) callback(tab.id, ...args);
    else callback(tab, ...args);
    i += 1;
    // we'll run at most this many tabs in one event loop cycle
    // because hundreds of tabs would make our extension process unresponsive,
    // the same process used by our own pages like the background page, dashboard, or popups
    if (i % 20 === 0) await new Promise(setTimeout);
  }
}

/**
 * @param {string} [route] without #
 * @param {VMMessageSender} [src]
 */
export async function openDashboard(route, src) {
  const url = extensionOptionsPage + (route ? '#' + route : '');
  for (const tab of await browser.tabs.query({ url: extensionOptionsPage })) {
    const tabUrl = tab.url;
    // query() can't handle #hash so it returns tabs both with #hash and without it
    if (tabUrl === url || !route && tabUrl === `${url}#${TAB_SCRIPTS}`) {
      browserWindows?.update(tab[kWindowId], { focused: true });
      return browser.tabs.update(tab.id, { active: true });
    }
  }
  return tabOpen({ url }, src);
}

/** Reloads the active tab if script matches the URL */
export async function reloadTabForScript(script) {
  const { url, id } = await getActiveTab();
  if (injectableRe.test(url) && testScript(url, script)) {
    return browser.tabs.reload(id);
  }
}

/**
 * @param {{}} _
 * @param {string} _.url
 * @param {boolean} [_.active]
 * @param {number} [_.container]
 * @param {boolean} [_.insert] open next to active tab
 * @param {boolean} [_.pinned]
 * @param {chrome.runtime.MessageSender} [src] absent for internal calls
 * @return {Promise<{ id: number } | chrome.tabs.Tab>} new tab is returned for internal calls
 */
export async function tabOpen({
  url,
  active = true,
  container,
  insert = true,
  pinned,
}, src = {}) {
  const isRemoved = src._removed;
  // src.tab may be absent when invoked from popup (e.g. edit/create buttons)
  const srcTab = !isRemoved && src.tab
    || await getActiveTab(isRemoved && src.tab[kWindowId])
    || {};
  // src.url may be absent when invoked directly as commands.TabOpen
  const srcUrl = src.url;
  const isInternal = !srcUrl || srcUrl.startsWith(extensionRoot);
  // only incognito storeId may be specified when opening in an incognito window
  const { incognito } = srcTab;
  const canOpenIncognito = !incognito || IS_FIREFOX || !/^(chrome[-\w]*):/.test(url);
  const tabOpts = {
    // normalizing as boolean because the API requires strict types
    active: !!active,
    pinned: !!pinned,
  };
  let windowId = srcTab[kWindowId];
  let newTab;
  // Chrome can't open chrome-xxx: URLs in incognito windows
  // TODO: for src._removed maybe create a new window if cookieStoreId of active tab is different
  let storeId = srcTab.cookieStoreId;
  if (storeId && !incognito) {
    if (!cookieStorePrefix) {
      cookieStorePrefix = (await browser.cookies.getAllCookieStores())[0].id.split('-')[0];
    }
    if (isInternal || container === 0) {
      storeId = cookieStorePrefix + '-default';
    } else if (container > 0) {
      storeId = `${cookieStorePrefix}-container-${container}`;
    }
  }
  if (storeId) storeId = { cookieStoreId: storeId };
  // URL needs to be expanded for `canOpenIncognito` below
  if (!/^[-\w]+:/.test(url)) {
    url = isInternal
      ? browser.runtime.getURL(url)
      : vetUrl(url, srcUrl);
  }
  if (isInternal
    && url.startsWith(EDITOR_ROUTE)
    && browserWindows
    && getOption('editorWindow')) {
    const wndOpts = {
      url,
      incognito: canOpenIncognito && incognito,
      ...getOption('editorWindowSimple') && { type: 'popup' },
      ...!IS_FIREFOX && { focused: !!active }, // FF doesn't support this
      ...storeId,
    };
    const pos = getOption('editorWindowPos');
    const hasPos = pos && 'top' in pos;
    const wnd = await browserWindows.create({ ...wndOpts, ...pos }).catch(hasPos && noop)
      || hasPos && await browserWindows.create(wndOpts);
    newTab = wnd.tabs[0];
  } else if (isInternal && canOpenIncognito && NEWTAB_URL_RE.test(getTabUrl(srcTab))) {
    // Replacing the currently focused start tab page for internal commands
    newTab = await browser.tabs.update(srcTab.id, { url, ...tabOpts }).catch(noop);
  }
  for (let retry = 0; !newTab && retry < 2; retry++) try {
    newTab = await browser.tabs.create({
      url,
      ...tabOpts,
      ...storeId,
      ...canOpenIncognito && {
        [kWindowId]: windowId,
        ...insert && srcTab.index != null && { index: srcTab.index + 1 },
        ...openerTabIdSupported && { openerTabId: srcTab.id },
      },
    });
  } catch (err) {
    const m = err.message || '';
    if (m.startsWith('Illegal to set private')) storeId = null;
    else if (m.startsWith('No tab')) srcTab.id = null;
    else if (m.startsWith('No window')) windowId = null;
    else if (m.startsWith('Tabs cannot be edited')) { retry = 0; await makePause(100); }
    else {
      if (__.DEV || __.DEBUG) console.error('[TabOpen error]', err);
      if (!isInternal) commands.Notification({
        text: m || `${err}`,
        title: i18n('extName') + ' - TabOpen error',
      });
      throw err;
    }
  }
  newTab ||= {};
  if (active && newTab[kWindowId] != null && newTab[kWindowId] !== windowId) {
    await browserWindows?.update(newTab[kWindowId], { focused: true });
  }
  if (!isInternal && newTab.id != null && srcTab.id != null) {
    tabOpeners[newTab.id] = srcTab.id;
  }
  return isInternal ? newTab : { id: newTab.id };
}
