export const BROWSER_ACTION = __.MV3 ? 'action' : 'browser_action';
/** @type {'c' | 'o' | 'p'} confirm | options | popup */
export const VM_PAGE = !__.BG && location.pathname[1];
export const extensionRoot = chrome.runtime.getURL('/');
export const extensionOrigin = extensionRoot.slice(0, -1);
export const extensionManifest = chrome.runtime.getManifest();
export const extensionManifestAction = extensionManifest[BROWSER_ACTION];
// Using getURL because in Firefox manifest contains resolved (full) URLs
export const extensionOptionsPage = chrome.runtime.getURL(extensionManifest.options_ui.page)
  .split('#', 1)[0];
export const ICON_PREFIX = chrome.runtime.getURL(extensionManifest.icons[16].replace('16.png', ''));
