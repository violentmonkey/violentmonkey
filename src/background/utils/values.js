import { isEmpty, makePause } from '@/common';
import { VALUES } from '@/common/consts';
import { keepAlive } from '@/common/keep-alive';
import { sendTabCmd } from '@/common/messaging';
import { forEachEntry, forEachValue } from '@/common/object';
import { isGmStorageGranted } from '@/common/script';
import { getScript } from './db';
import { addOwnCommands, addPublicCommands } from './init';
import { scriptMap } from './script';
import storage, { S_VALUE, S_VALUE_PRE } from './storage';
import { cachedStorageApi } from './storage-cache';
import { getFrameDocIdAsObj, getFrameDocIdFromSrc } from './tabs';

/** @type {{ [scriptId:string]: { [tabId:string]: { [frameId:string]: { [key:string]: ?string}}}}}*/
const openers = {};
/** Keeps the SW alive while a tab has tracked values because `openers` is not persisted */
const keepers = {};
let chain = Promise.resolve();
let toCommit = {};
let toCommitPending;
let toSend = {};

addOwnCommands({
  async GetValueStore(id, { tab }) {
    const frames = (openers[id] ||= {})[tab.id] ||= {};
    const values = frames[0] ||= await storage[S_VALUE].getOne(id) || {};
    return values;
  },
  /**
   * @param {Object} data - key can be an id or a uri
   */
  SetValueStores(data) {
    toCommit = {};
    for (let id in data) {
      id = getScript({ id: +id, uri: id })?.props.id;
      if (id) {
        let store = data[id];
        toCommit[S_VALUE_PRE + id] = store || {};
        toSend[id] = store && !isEmpty(store) ? addDeletedKeys(id, store) : {};
      }
    }
    commit(true);
  },
});

addPublicCommands({
  UpdateValue(what, src) {
    for (const id in what) {
      const values = openers[id]?.[src.tab.id]?.[getFrameDocIdFromSrc(src)];
      // preventing the weird case of message arriving after the page navigated
      if (!values) return;
      const hub = toSend[id] ||= {};
      const data = what[id];
      for (const key in data) {
        const raw = data[key];
        if (raw) values[key] = raw; else delete values[key];
        hub[key] = raw || null;
      }
      toCommit[S_VALUE_PRE + id] = values;
    }
    toCommitPending ??= setTimeout(commit);
  },
});

export function clearValueOpener(tabId, frameId) {
  if (tabId == null) {
    toSend = {};
  }
  openers::forEachEntry(([id, tabs]) => {
    const frames = tabs[tabId];
    if (frames) {
      if (!frameId || (delete frames[frameId], isEmpty(frames))) {
        delete tabs[tabId];
      }
    }
    if (tabId == null || isEmpty(tabs)) {
      delete openers[id];
    }
  });
  if (__.MV3) releaseKeepers();
}

function releaseKeepers() {
  const allTabs = Object.values(openers);
  for (const tabId in keepers) {
    if (!allTabs.some(tabs => tabId in tabs)) {
      keepers[tabId]();
      delete keepers[tabId];
    }
  }
}

/**
 * @param {VMInjection.Script[] | number[]} injectedScripts
 * @param {number} tabId
 * @param {number|string} frameId
 */
export async function addValueOpener(injectedScripts, tabId, frameId) {
  const valuesById = +injectedScripts[0] // restoring storage for page from bfcache
    && await storage[S_VALUE].getMulti(injectedScripts);
  for (const script of injectedScripts) {
    const id = valuesById ? script : script.id;
    const values = valuesById
      ? valuesById[id] || id in scriptMap && isGmStorageGranted(scriptMap[id].meta) && {}
      : script[VALUES];
    if (values) {
      ((openers[id] ||= {})[tabId] ||= {})[frameId] = { ...values };
      if (__.MV3) keepers[tabId] ||= keepAlive('values');
    } else delete openers[id];
  }
}

/** Moves values of a pre-rendered page identified by documentId to frameId:0 */
export function reifyValueOpener(ids, documentId) {
  for (const id of ids) {
    openers[id]::forEachValue(frames => {
      if (documentId in frames) {
        frames[0] = frames[documentId];
        delete frames[documentId];
      }
    });
  }
}

function commit(flushNow) {
  cachedStorageApi.set(toCommit, flushNow);
  chain = chain.catch(console.warn).then(broadcast);
  toCommit = {};
  toCommitPending = null;
}

async function broadcast() {
  const toTabs = {};
  let num = 0;
  groupByTab(toTabs);
  toSend = {};
  for (const [tabId, frames] of Object.entries(toTabs)) {
    for (const [frameId, toFrame] of Object.entries(frames)) {
      if (!isEmpty(toFrame)) {
        // Not awaiting because the tab may be busy/sleeping
        sendTabCmd(+tabId, 'UpdatedValues', toFrame, getFrameDocIdAsObj(frameId));
        if (!(++num % 20)) await makePause(); // throttling
      }
    }
  }
}

function addDeletedKeys(id, store) {
  let res;
  openers[id]::forEachValue(frames => {
    frames::forEachValue(values => {
      for (const key in values) {
        if (!hasOwnProperty(store, key)) {
          res ||= { ...store };
          res[key] = null;
        }
      }
    });
  });
  return res || store;
}

function groupByTab(toTabs) {
  for (const id in toSend) {
    const entriesToSend = Object.entries(toSend[id]);
    if (!entriesToSend.length) continue;
    for (const [tabId, frames] of Object.entries(openers[id])) {
      // Script values editor watches for changes differently, so only its copy is updated here,
      // otherwise its next UpdateValue would write the old values
      const toFrames = tabId < 0 ? {} : toTabs[tabId] ||= {};
      for (const [frameId, last] of Object.entries(frames)) {
        const toScript = (toFrames[frameId] ||= {})[id] ||= {};
        for (const [key, raw] of entriesToSend) {
          if (raw !== last[key]) {
            if (raw) last[key] = raw; else delete last[key];
            toScript[key] = raw;
          }
        }
      }
    }
  }
}
