import { executeScript, extensionDetailsUrl, registerInjector } from '@/common/browser-scripts-api';
import { getActiveTab, i18n, isEmpty, noop, promiseResolvers } from '@/common';
import browser from '@/common/browser';
import { cmdPopup, cmdPopupPort, DOC_TOP, kDiscard, kMainFrame } from '@/common/consts';
import { extensionManifestAction } from '@/common/consts-ext';
import { sendTabCmd } from '@/common/messaging';
import broadcast from './broadcast';
import cache from './cache';
import { getData, getScriptsByURL } from './db';
import { onRuntimeConnect } from './events';
import { getFailureReason } from './icon';
import { addOwnCommands, addPublicCommands, commands, init } from './init';
import { setMenus } from './page-menu-commands';
import { badges } from './session-data';
import { getFrameArea } from './tabs';

/** @type {{[tabId:string]: PromiseWithResolvers<any>}} */
const pending = {};
/** @type {Map<number,chrome.runtime.Port>} */
export const popupPorts = new Map();
const getCacheKey = tabId => 'SetPopup' + tabId;

export async function initPopup() {
  const tab = await getActiveTab() || {};
  const { url = '', id: tabId } = tab;
  if (__.DEBUG) console.log('initPopup', tabId);
  const data = commands.GetTabDomain(url);
  const badgeData = badges[tabId] || {};
  const cacheKey = getCacheKey(tabId);
  let failure = getFailureReason(url, badgeData, '');
  // FF injects content scripts after update/install/reload
  let reset = !IS_FIREFOX && !failure[0] && badgeData[INJECT] === undefined;
  let cachedSetPopup = pending[tabId] && await pending[tabId].promise || cache.pop(cacheKey);
  if (__.DEBUG) console.log('initPopup', tabId, cachedSetPopup);
  if (reset && (cachedSetPopup ? !cachedSetPopup[0] : cachedSetPopup = {})) {
    cachedSetPopup[0] = await augmentSetPopup(
      tabId,
      { ids: {}, menus: {} },
      { tab, url, frameId: 0, [kTop]: DOC_TOP },
    );
  }
  if (!failure[0] && badgeData[INJECT] == null) {
    let state = badgeData[INJECT]
      && await sendTabCmd(tabId, VIOLENTMONKEY, null, { frameId: 0 }).catch(noop)
      || __.MV3 && await registerInjector() /* returns an error object if failed */;
    state ||= await executeScript(tabId, 'chrome.runtime.onMessage ? true : 0', 'document_start')
      .catch(noop);
    if (state === 0/* from executeScript above */) {
      failure = [i18n('failureReasonMisfired'), kDiscard, true];
    } else if (!state && !await browser.permissions.contains({ origins: [url] })) {
      failure = [i18n('failureReasonNotPermitted'), INJECT_INTO];
    } else if (state !== true) {
      failure = __.MV3 && state
        ? [state.stack || state, 'infoUrl', extensionDetailsUrl]
        : getFailureReason('');
    } else if (reset && (reset = cachedSetPopup[0][0])[SCRIPTS].length) {
      /* We also show this after the background script is reloaded inside devtools, which keeps
         the content script connected, but breaks GM_xxxValue, GM_xhr, and so on. */
      failure = [i18n('failureReasonRestarted'), IS_APPLIED];
      reset[INJECT_INTO] = 'off';
    }
  }
  data.tab = tab;
  return [cachedSetPopup, data, failure];
}

addOwnCommands({
  InitPopup: initPopup,
});

addPublicCommands({
  /** Must be synchronous for proper handling of `return;` inside */
  SetPopup(data, src) {
    const tabId = src.tab.id;
    const key = getCacheKey(tabId);
    if (__.DEBUG) console.log('SetPopup', 'init:' + !!init, tabId, popupPorts.has(tabId), pending[tabId]);
    setMenus(data.menus, src);
    if (popupPorts.has(tabId)) {
      return; // allowing the visible popup's onMessage to handle this message
    }
    const pr = pending[tabId] ||= promiseResolvers();
    pr[src.frameId] = true;
    if (src[kTop]) clearTimeout(pr.t); // the top frame will resolve it
    else if (!pr[0]) pr.t ||= setTimeout(resolvePending, 100, tabId); // top may be non-injectable
    augmentSetPopup(tabId, data, src, key);
  }
});

browser.webRequest.onBeforeRequest.addListener(prefetchSetPopup, {
  urls: [chrome.runtime.getURL(extensionManifestAction.default_popup)],
  types: [kMainFrame],
});

if (__.MV3) init.then(() => broadcast(cmdPopupPort, /*cached=*/true, /*split=*/false));

/**
 * @param {number} tabId
 * @param {{}} data
 * @param {chrome.runtime.MessageSender} src
 * @param {string} [key] */
async function augmentSetPopup(tabId, data, src, key) {
  if (__.DEBUG) console.log('augmentSetPopup', 'init:' + !!init, ...arguments);
  data[MORE] = true;
  const ids = data.ids;
  const isTop = src[kTop];
  const area = getFrameArea(src.tab, isTop);
  const moreIds = getScriptsByURL(src.url, area, null, ids);
  Object.assign(ids, moreIds);
  if (!isEmpty(ids)) Object.assign(data, await getData({ ids: Object.keys(ids) }));
  else data[SCRIPTS] ||= [];
  if (__.DEBUG) console.log('augmentSetPopup DONE', data);
  if (isTop) resolvePending(tabId);
  const msg = [data, src];
  if (!key) return msg;
  const port = popupPorts.get(tabId);
  if (port) port.postMessage(msg);
  else (cache.get(key) || cache.put(key, {}))[src.frameId] = msg;
}

function resolvePending(tabId) {
  const pr = pending[tabId];
  if (pr) {
    clearTimeout(pr.t);
    pr.resolve();
    delete pending[tabId];
  }
}

onRuntimeConnect[cmdPopup] = (arg, port) => {
  if (__.DEBUG) console.log(cmdPopup, 'init:' + !!init, arg);
  let [tabId, cached] = arg.split(':');
  tabId = +tabId;
  if (!+cached) notifyTab(tabId, true);
  popupPorts.set(tabId, port);
  // Frames that finished after InitPopup but before this connection
  const missed = cache.pop(getCacheKey(tabId));
  for (const id in missed) port.postMessage(missed[id]);
  port.onDisconnect.addListener(() => {
    popupPorts.delete(tabId);
    notifyTab(tabId, false);
  });
};

function prefetchSetPopup() {
  getActiveTab().then(t => t && notifyTab(t.id, true));
}

function notifyTab(tabId, data) {
  if (__.DEBUG) console.trace('notifyTab', 'init:' + !!init, ...arguments);
  if (init || badges[tabId]) {
    sendTabCmd(tabId, 'PopupShown', data);
  }
}
