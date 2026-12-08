import { reactive, ref } from 'vue';
import { i18n, noop } from '@/common';
import { kTag } from '@/common/consts';
import { sendCmdDirectly } from '@/common/messaging';
import { route } from '@/common/router';
import { ALL_SITES_TAG, getScriptsTags, isAllSitesScript } from '@/common/script';
import { getLocaleString, trueJoin } from '@/common/string';

export * from './search';

export const filteredScripts = ref([]);
export const sortedScripts = ref([]);
export const store = reactive({
  route,
  batch: null,
  /** Speedup and deflicker initial page load by not rendering an invisible script list */
  canRenderScripts: [SCRIPTS, TAB_RECYCLE, ''].includes(route.hash),
  scripts: [],
  removedScripts: [],
  /** @type {'all' | boolean} */
  loaded: false,
  /** Whether removed scripts need to be filtered from `store.scripts`. */
  needRefresh: false,
  now: Date.now(),
  sync: [],
  title: '',
});

export const kComment = 'comment';
export const kInclude = 'include';
export const kMatch = 'match';
export const kExclude = 'exclude';
export const kExcludeMatch = 'excludeMatch';
export const kDescription = 'description';
export const kDownloadURL = 'downloadURL';
export const kHomepageURL = 'homepageURL';
export const kIcon = 'icon';
export const kName = 'name';
export const kOrigExclude = 'origExclude';
export const kOrigExcludeMatch = 'origExcludeMatch';
export const kOrigInclude = 'origInclude';
export const kOrigMatch = 'origMatch';
export const kStorageSize = 'storageSize';
export const kUpdateURL = 'updateURL';
export const TOGGLE_ON = 'toggle-on';
export const TOGGLE_OFF = 'toggle-off';

export const CLICK_TAG = 'clickTag';
export const EDIT = 'edit';
export const REMOVE = 'remove';
export const RESTORE = 'restore';
export const SCROLL_DELTA = 'scrollDelta';
export const TOGGLE = 'toggle';
export const UNDO = 'undo';
export const UPDATE = 'update';

// Same order as getSizes and sizesPrefixRe
export const SIZE_TITLES = [
  i18n('editNavCode'),
  i18n('editNavSettings'),
  i18n('editNavValues'),
  '@require',
  '@resource',
];
export const INCOGNITO_TITLES = [
  /*0*/i18n('toggleIncognitoNot'),
  /*1*/i18n('toggleIncognitoOnly'),
  /*?*/i18n('toggleIncognito'),
];
/** Prevent wrapping for big space-separated numbers */
export const formatSizesStr = str => str.trim().replace(/\x20/g, '\xA0');
export const UIScriptCacheProxyHandler = {
  /**
   * @param {VMScript} script
   * @param {string} key
   * @param {UIScriptCache} me
   */
  get(script, key, me) {
    let res;
    if (key === 'allSites') {
      res = isAllSitesScript(script);
    } else if (key === 'desc') {
      const { custom, meta } = script;
      res = [
        meta[kName],
        me.localeName,
        meta[kDescription],
        getLocaleString(meta, kDescription),
        custom[kName],
        custom[kDescription],
        custom[kComment],
      ]::trueJoin('\n');
    }
    if (res != null) setOwnProp(me, key, res);
    return res;
  },
};

export let K_SAVE; // deduced from the current CodeMirror keymap

export function inferSaveHotKey(hotkeys) {
  K_SAVE = hotkeys.find(([, cmd]) => cmd === 'save')?.[0];
  if (!K_SAVE) {
    K_SAVE = 'Ctrl-S';
    hotkeys.unshift([K_SAVE, 'save']);
  }
}

export function markRemove(script, removed) {
  return sendCmdDirectly('MarkRemoved', {
    id: script.props.id,
    removed,
  });
}

/**
 * @param {UIScript[]} scripts
 * @param {boolean} [allSites] - match the built-in ALL_SITES_TAG too
 */
export function performSearch(scripts, allSites) {
  const rules = store.search.rules;
  if (!rules?.length) return;
  for (const { $cache } of scripts) {
    let show = 0;
    let marks, m, name, isAllSites;
    for (const { re, negative, scope } of rules) {
      const res =
        scope === kTag ? (
          $cache[kTag].some(re.test, re) ||
          allSites && re.test(ALL_SITES_TAG) && (isAllSites ??= $cache.allSites)
        ) && 3 :
        (!scope || scope === 'name') && (m = re.exec(name ||= $cache.name)) &&
          ((marks ||= {})[m.index + 1e9/* padding the key for native sort() */] = m, 4) ||
        (!scope || scope === 'desc') && re.test($cache.desc) && 2 ||
        (!scope || scope === 'code') && re.test($cache.code) && 1;
      if (negative ? res : !res) { show = 0; break; }
      if (res > show) show = res;
    }
    $cache.marks = show && marks && splitNameByMarks(name, marks);
    $cache.show = show;
  }
}

function splitNameByMarks(name, marks) {
  const res = /** @type {UIScriptCache['marks']} */[];
  let prev;
  let prevEnd = 0;
  for (let pos of Object.keys(marks).sort()) {
    const m = marks[pos];
    pos -= 1e9;
    if (pos >= prevEnd) {
      m[1] = name.slice(prevEnd, pos); // preceding nonmatching text
      res.push(m);
      prev = m;
    } else { // overlap
      prev[0] += m[0].slice(prevEnd - pos); // extend prev
    }
    prevEnd = pos + m[0].length;
  }
  res.tail = name.slice(prevEnd);
  return res;
}

export async function runInBatch(fn, ...args) {
  try {
    await (store.batch = Promise.resolve(fn(...args)).catch(noop));
  } finally {
    store.batch = false;
  }
}

export function setLocationHash(hash) {
  location.hash = hash || '';
}

export function toggleBoolean(event) {
  const el = /** @type {HTMLTextAreaElement} */ event.target;
  const { selectionStart: start, selectionEnd: end, value } = el;
  // Ignoring double-clicks outside of <textarea>
  const toggled = end && { false: 'true', true: 'false' }[value.slice(start, end)];
  // FF can't run execCommand on textarea, https://bugzil.la/1220696#c24
  if (toggled && !document.execCommand('insertText', false, toggled)) {
    el.value = value.slice(0, start) + toggled + value.slice(end);
    el.setSelectionRange(start + toggled.length, start + toggled.length);
    el.dispatchEvent(new Event('input'));
    el.onblur = () => el.dispatchEvent(new Event('change'));
  }
}

export async function updateTags() {
  store.tags = store.loaded !== 'all'
    ? await sendCmdDirectly('GetTags')
    : getScriptsTags(store.scripts);
}
