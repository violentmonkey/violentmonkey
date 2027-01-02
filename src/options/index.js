import { makePause } from '@/common';
import { getLocaleString, trueJoin } from '@/common/string';
import {
  FMT_SIZE_KB_MB, FMT_SIZE_TIGHT, INFERRED, kOrigTag, kTag, pgOptions, ROUTE_NEW_SCRIPT,
} from '@/common/consts';
import handlers from '@/common/handlers';
import { loadScriptIcon } from '@/common/load-script-icon';
import { sendCmdDirectly } from '@/common/messaging';
import { bgData } from '@/common/options';
import { route } from '@/common/router';
import {
  getScriptNewVersion, getScriptsTags, getScriptTags, getScriptUpdateUrl, isAllSitesScript,
} from '@/common/script';
import { render } from '@/common/ui';
import '@/common/ui/favicon';
import '@/common/ui/style';
import { formatByteLength, makeOptionsDataQuery } from '@/common/util';
import {
  ALL, filtersShowAllSites, formatSizesStr, kComment, kDescription, kName, kStorageSize,
  SIZE_TITLES, store, updateTags,
} from './utils';
import App from './views/app';

const NON_WS_RE = /\S/;
let updateThrottle;
let allData = bgData[pgOptions];
delete bgData[pgOptions];

loadData();
render(App);

/**
 * @param {UIScript} script
 * @param {number[]} sizes
 * @param {string} [code]
 * @param {boolean} [showAllSites] cached value to skip value access tracking in Vue
 */
function initScript(script, sizes, code, showAllSites = filtersShowAllSites.value) {
  // Calculating everything eagerly now while the object is raw and not a multilayered Vue Proxy
  const $cache = /**@type{UIScriptCache}*/script.$cache ||= {};
  const { custom, meta } = script;
  const localeName = getLocaleString(meta, kName);
  const desc = [
    meta[kName],
    localeName,
    meta[kDescription],
    getLocaleString(meta, kDescription),
    custom[kName],
    custom[kDescription],
    custom[kComment],
  ]::trueJoin('\n');
  const name = custom[kName] || localeName;
  let total = 0;
  let str = '';
  sizes.forEach((val, i) => {
    total += val;
    if (val) str += `${SIZE_TITLES[i]}: ${formatByteLength(val, FMT_SIZE_KB_MB)}\n`;
  });
  $cache.allSites = showAllSites ? isAllSitesScript(script) : null;
  $cache.desc = desc;
  $cache.name = name;
  $cache.size = formatByteLength(total, FMT_SIZE_TIGHT);
  $cache.sizes = formatSizesStr(str);
  $cache.sizeNum = total;
  $cache.sizesNum = sizes;
  $cache[kStorageSize] = sizes[2];
  $cache[kTag] = getUniqTags(script, custom, meta);
  if (code) $cache.code = code;
  script.$canUpdate = getScriptUpdateUrl(script)
    && (script.config.shouldUpdate ? 1 : -1 /* manual */);
  script.$newVersion = script.$canUpdate && getScriptNewVersion(script, script.$newVersion);
  loadScriptIcon(script, store, true, $cache);
}

export function loadData(id) {
  id ||= +route.paths[1];
  return (id || store.loaded !== ALL)
    && requestData(id).catch(id && (() => requestData()));
  /* Catching in order to retry without an id if the id is invalid.
   * Errors will be shown in showUnhandledError. */
}

/** @return {Promise<VMScript|void>} */
async function requestData(id) {
  let res;
  const query = makeOptionsDataQuery(route.paths[0], id);
  const data = allData ||
    await sendCmdDirectly('GetData', query, { retry: true });
  const { [SCRIPTS]: allScripts, sizes, updatedVersions, ...auxData } = data;
  const tags = [];
  const scripts = [];
  const removedScripts = [];
  const showAllSites = filtersShowAllSites.value;
  Object.assign(store, auxData); // initScripts needs `cache` in store
  allData = null;
  if (!allScripts) return;
  // modifying scripts without triggering reactivity
  for (let i = 0; i < allScripts.length; i++) {
    const script = allScripts[i];
    const scriptId = script.props.id;
    if (!id || id === scriptId) {
      script.$newVersion = updatedVersions?.[scriptId];
      initScript(script, sizes[i], '', showAllSites);
      if (id) res = script; else getScriptTags(script, tags);
      (script.config.removed ? removedScripts : scripts).push(script);
    }
  }
  if (!id) store.tags = getScriptsTags([], tags);
  // now we can render
  if (store.loaded !== ALL) {
    store.loaded = !!id || query.num || route.paths[1] === ROUTE_NEW_SCRIPT || ALL;
  }
  store.scripts = scripts;
  store.removedScripts = removedScripts;
  if (!query.num) delete store.numbers;
  return res;
}

/**
 * @param {VMScript} script
 * @param {VMScript['custom']} [custom]
 * @param {VMScript['meta']} [meta]
 * when omitted, author @tag is always used and a joined single string is returned
 * @return {string[] | string}
 */
function getUniqTags(script, custom = script.custom, meta) {
  const authorTags = (!meta || custom[kOrigTag]) && (meta || script.meta)[kTag] || [];
  const userTags = custom[kTag] || [];
  const tags = !authorTags.length ? userTags
    : !userTags.length ? authorTags
      : [...authorTags, ...userTags];
  const uniqTags = tags.length ? [...new Set(tags.filter(NON_WS_RE.test, NON_WS_RE))] : tags;
  return meta ? uniqTags : uniqTags.join('\n');
}

Object.assign(handlers, {
  ScriptsSorted(changes) {
    for (const { props } of /**@type{VMScript[]}*/store.scripts) {
      const pos = changes[props.id];
      if (pos != null) props.position = pos;
    }
  },
  SetPermissions(data) {
    Object.assign(store, data);
  },
  UpdateSync(data) {
    store.sync = data;
  },
  async UpdateScript({ update, where, code } = {}) {
    if (!update) return;
    if (updateThrottle
    || (updateThrottle = store.batch)
    && (updateThrottle = Promise.race([updateThrottle, makePause(500)]))) {
      await updateThrottle;
      updateThrottle = null;
    }
    const i1 = store.scripts.findIndex(item => item.props.id === where.id);
    const i2 = store.removedScripts.findIndex(item => item.props.id === where.id);
    // JS engines like V8 deoptimize when accessing an array element out of bounds
    const oldScript = i1 >= 0 ? store.scripts[i1] : i2 >= 0 ? store.removedScripts[i2] : null;
    const script = oldScript
      || update.meta && store.loaded === ALL && {}; // a new script was just saved or installed
    if (!script) return; // We're in editor that doesn't have data for all scripts
    const removed = update.config?.removed;
    const oldTags = oldScript ? getUniqTags(oldScript) : '';
    const [sizes] = await sendCmdDirectly('GetSizes', [where.id]);
    Object.assign(script, update);
    if (script.error && !update.error) script.error = null;
    initScript(script, sizes, code);
    if (removed != null) {
      if (removed) {
        // Note that we don't update store.scripts even if a script is removed,
        // because we want to keep the removed script there to allow the user
        // to undo an accidental removal.
        // We will update store.scripts when the installed list is rerendered.
        (store.removedIds ||= new Set()).add(where.id);
      } else {
        // Restored from the recycle bin.
        store.removedScripts = store.removedScripts.filter(rs => rs.props.id !== where.id);
      }
    }
    // Update the new list
    const i = script.config.removed ? i2 : i1;
    const area = script.config.removed ? 'removedScripts' : SCRIPTS;
    const list = [...store[area]];
    if (i < 0) {
      script.message = '';
      list.push(script);
    }
    store[area] = list;
    if (store.tags && (removed != null ? oldTags : oldTags !== getUniqTags(script))) {
      updateTags();
    }
  },
  RemoveScripts(ids) {
    store.removedScripts = store.removedScripts.filter(script => !ids.includes(script.props.id));
  },
  Visited(data) {
    if (store.loaded !== ALL) return;
    let dirty;
    for (const list of [store.scripts, store.removedScripts]) {
      for (const /** @type {VMScript} */ scr of list) {
        const val = data[scr.props.id];
        if (val) dirty = scr[INFERRED].visit = val;
      }
    }
    if (dirty) store.visited = dirty;
  },
});
