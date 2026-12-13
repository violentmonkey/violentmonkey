import { makePause } from '@/common';

// prefixes
const pBadges = 'b';
const pDownloads = 'd';
const pNotifications = 'n';
const pPopupTabs = 'p';
const pScriptSizes = 'z';
const pSkippedTabs = 's';
const pTabOpeners = 'o';

const INIT_KEY = 'init';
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
export const popupTabs = (__.MV3 ? makeProxy(pPopupTabs) : {});
export let scriptSizes = /** @type {{ [url:string]: number }} */
  (__.MV3 ? makeProxy(pScriptSizes) : {});
export const skippedTabs = __.MV3 ? makeProxy(pSkippedTabs) : {};
export const tabOpeners = __.MV3 ? makeProxy(pTabOpeners) : {};

let flushing, removing;
let sessionData = __.MV3 && chrome.storage.session.get().then(data => {
  if (!data[INIT_KEY]) chrome.storage.session.set({ [INIT_KEY]: 1 });
  for (const key in data) {
    const val = data[key];
    const type = key[0];
    const obj =
      type === pBadges ? badges :
      type === pDownloads ? downloads :
      type === pNotifications ? notifications :
      type === pPopupTabs ? popupTabs :
      type === pScriptSizes ? scriptSizes :
      type === pSkippedTabs ? skippedTabs :
      type === pTabOpeners && tabOpeners;
    if (obj) obj[key.slice(1)] = val;
    else if (__.DEV && key !== INIT_KEY) console.warn('Unknown key in sessionData', key, val);
  }
  sessionData = data;
  return data;
});

export { sessionData as default };

function flushSession(obj, key, val) {
  if (!flushing) {
    flushing = {};
    makePause(1000).then(delayedWrite);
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
