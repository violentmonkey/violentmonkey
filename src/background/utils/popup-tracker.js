import { executeScript, extensionDetailsUrl, registerInjector } from '@/common/browser-scripts-api';
import { getActiveTab, i18n, noop } from '@/common';
import browser from '@/common/browser';
import { kMainFrame, kDiscard } from '@/common/consts';
import { sendTabCmd } from '@/common/messaging';
import cache from './cache';
import { getData, getScriptsByURL } from './db';
import { onRuntimeConnect } from './events';
import { getFailureReason } from './icon';
import { addOwnCommands, addPublicCommands, commands, inIncognitoContext } from './init';
import { setMenus } from './page-menu-commands';
import { badges } from './session-data';
import { getFrameArea } from './tabs';

/** @type {{[tabId: string]: chrome.runtime.Port}} */
export const popupTabs = {};
const getCacheKey = tabId => 'SetPopup' + tabId;

export async function initPopup() {
  const tab = await getActiveTab() || {};
  const { url = '', id: tabId } = tab;
  const data = commands.GetTabDomain(url);
  const badgeData = badges[tabId] || {};
  let failure = getFailureReason(url, badgeData, '');
  // FF injects content scripts after update/install/reload
  let reset = !IS_FIREFOX && !failure[0] && badgeData[INJECT] === undefined;
  let cachedSetPopup = cache.pop(getCacheKey(tabId));
  if (reset && (cachedSetPopup ? !cachedSetPopup[0] : cachedSetPopup = {})) {
    cachedSetPopup[0] = await augmentSetPopup(
      { [IDS]: {}, menus: {} },
      { tab, url, [kFrameId]: 0, [kTop]: 1 },
    );
  }
  if (!failure[0] && badgeData[INJECT] == null) {
    let state = badgeData[INJECT]
      && await sendTabCmd(tabId, VIOLENTMONKEY, null, { [kFrameId]: 0 }).catch(noop);
    if (__.MV3 && !(
      state ||= await registerInjector()
    ) && !(
      state = await executeScript(tabId, '!!chrome.runtime.onMessage', 'document_start').catch(noop)
    )) {
      failure = [i18n('vivaldiRuntimeBug'), kDiscard, true];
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
    setMenus(data.menus, src);
    if (popupTabs[tabId]) {
      return; // allowing the visible popup's onMessage to handle this message
    }
    augmentSetPopup(data, src, key);
  }
});

browser.webRequest.onBeforeRequest.addListener(prefetchSetPopup, {
  urls: [chrome.runtime.getURL(extensionManifest[BROWSER_ACTION].default_popup)],
  types: [kMainFrame],
});

async function augmentSetPopup(data, src, key) {
  data[MORE] = true;
  const ids = data[IDS];
  const area = getFrameArea(src.tab, src[kTop]);
  const moreIds = getScriptsByURL(src.url, area, null, ids);
  Object.assign(ids, moreIds);
  Object.assign(data, await getData({ ids: Object.keys(ids) }));
  data = [data, src];
  if (!key) return data;
  (cache.get(key) || cache.put(key, {}))[src[kFrameId]] = data;
}

onRuntimeConnect.Popup = (arg, port) => {
  const [cached, tabId] = arg.split(':');
  if (!cached) notifyTab(+tabId, true);
  popupTabs[tabId] = port;
  port.onDisconnect.addListener(() => {
    delete popupTabs[tabId];
    notifyTab(+tabId, false);
  });
};

function prefetchSetPopup() {
  getActiveTab().then(t => t && notifyTab(t.id, true));
}

function notifyTab(tabId, data) {
  if (badges[tabId]) {
    sendTabCmd(tabId, 'PopupShown', data);
  }
}
