import { makePause } from '@/common';

// prefixes
const pBadges = 'b';
const pDownloads = 'd';
export const pMSG = 'M';
const pNotifications = 'n';
const pScriptSizes = 'z';
const pSkippedTabs = 's';
const pTabOpeners = 'o';
const pUserScriptRegs = 'u';
const pUpdatedVersions = 'v';

const PREFIX = Symbol();
const proxyHandler = {
  deleteProperty: flushSession,
  set: flushSession,
};
const makeProxy = prefix => new Proxy({ [PREFIX]: prefix }, proxyHandler);

export const badges = /** @type {{ [tabId: string]: VMBadgeData }}*/
  (__.MV3 ? makeProxy(pBadges) : {});
export const downloads = __.MV3 ? makeProxy(pDownloads) : {};
export const notifications = __.MV3 ? makeProxy(pNotifications) : {};
export let scriptSizes = /** @type {{ [url:string]: number }} */
  (__.MV3 ? makeProxy(pScriptSizes) : {});
export const skippedTabs = __.MV3 ? makeProxy(pSkippedTabs) : {};
export const tabOpeners = __.MV3 ? makeProxy(pTabOpeners) : {};
export const userScriptRegs = __.MV3 ? makeProxy(pUserScriptRegs) : {};
/** New versions found by checks that didn't install them */
export const updatedVersions = /** @type {{ [scriptId: string]: string }} */
  (__.MV3 ? makeProxy(pUpdatedVersions) : {});

const sessionDataPromise = __.MV3 && (async () => {
  const data = await chrome.storage.session.get();
  const INIT_KEY = 'init';
  isNewSession = !data[INIT_KEY];
  if (isNewSession) chrome.storage.session.set({ [INIT_KEY]: 1 });
  for (const key in data) {
    const val = data[key];
    const type = key[0];
    const obj =
      type === pBadges ? badges :
      type === pDownloads ? downloads :
      type === pNotifications ? notifications :
      type === pScriptSizes ? scriptSizes :
      type === pSkippedTabs ? skippedTabs :
      type === pTabOpeners ? tabOpeners :
      type === pUserScriptRegs ? userScriptRegs :
      type === pUpdatedVersions && updatedVersions;
    if (obj) obj[key.slice(1)] = val;
  }
})();
export default sessionDataPromise;
/** @type {boolean} make sure to use it after `sessionDataPromise` or `init` settle */
export let isNewSession = !__.MV3;
let flushing, removing;

function flushSession(obj, key, val) {
  if (!flushing) {
    flushing = {};
    makePause(200).then(delayedWrite);
  }
  const prefix = obj[PREFIX];
  if (!key) {
    for (key in obj) {
      flushing[prefix + key] = obj[key];
      if (removing) delete removing[prefix + key];
    }
  } else if (val === undefined) {
    delete obj[key];
    key = prefix + key;
    delete flushing[key];
    (removing ||= {})[key] = 1;
  } else {
    obj[key] = val;
    flushing[key = prefix + key] = val;
    if (removing) delete removing[key];
  }
  return true;
}

function delayedWrite() {
  chrome.storage.session.set(flushing);
  if (removing) chrome.storage.session.remove(Object.keys(removing));
  flushing = removing = null;
}

export function setScriptSizes(val) {
  if (__.MV3) {
    val[PREFIX] = pScriptSizes;
    val = new Proxy(val, proxyHandler);
    flushSession(val);
  }
  scriptSizes = val;
}
