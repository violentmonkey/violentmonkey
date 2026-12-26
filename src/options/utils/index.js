import { reactive, ref } from 'vue';
import { i18n, noop } from '@/common';
import { TAB_SCRIPTS } from '@/common/consts';
import hookSetting from '@/common/hook-setting';
import { sendCmdDirectly } from '@/common/messaging';
import { route } from '@/common/router';
import { getScriptsTags } from '@/common/script';
import { insertTextWithUndo } from '@/common/ui/util';

export const filtersShowAllSites = ref();
/**
 * @typedef {} VMOptionsStore
 * @prop {?Promise | false} [batch]
 * @prop {{}} [cache]
 * @prop {boolean} [downloads]
 * @prop {boolean} [incognito] - whether incognito is allowed
 * @prop {boolean} [needRefresh] - whether removed scripts need to be filtered from `store.scripts`
 * @prop {boolean | 'all'} [loaded]
 * @prop {number} [now]
 * @prop {{}} [numbers]
 * @prop {UIScript} [script]
 * @prop {UIScript[]} scripts
 * @prop {UIScript[]} removedScripts
 * @prop {boolean} [showSync] - scroll to the sync section when the settings tab is opened
 * @prop {{}[]} [sync]
 * @prop {?string[]} [tags]
 * @prop {?string} [title]
 * @prop {?number} [visited]
 */
export const store = /**@type{VMOptionsStore}*/ reactive({
  scripts: [],
  removedScripts: [],
  now: Date.now(),
});

export const ALL = 'all';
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
export const kShowRecycle = 'showRecycle';
export const kStorageSize = 'storageSize';
export const kUpdateURL = 'updateURL';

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
const scrollPos = {};
/** Prevent wrapping for big space-separated numbers */
export const formatSizesStr = str => str.trim().replace(/\x20/g, '\xA0');
export let K_SAVE; // deduced from the current CodeMirror keymap

export function inferSaveHotKey(hotkeys) {
  K_SAVE = hotkeys.find(([, cmd]) => cmd === 'save')?.[0];
  if (!K_SAVE) {
    K_SAVE = 'Ctrl-S';
    hotkeys.unshift([K_SAVE, 'save']);
  }
}

export function processScrollTop(remember) {
  const el = document.scrollingElement;
  const { paths } = route;
  const key = paths.length === 1 && (paths[0] || TAB_SCRIPTS);
  if (key) {
    if (remember) scrollPos[key] = el.scrollTop;
    else el.scrollTop = scrollPos[key] || 0;
  }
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

export function setShowAllSites(val) {
  filtersShowAllSites.value = val;
}

export function toggleBoolean(event) {
  const el = /** @type {HTMLTextAreaElement} */ event.target;
  const end = el.selectionEnd;
  // Ignoring double-clicks outside of <textarea>
  const value = end && el.value.slice(el.selectionStart, end);
  const toggled = value === 'false' ? 'true' : value === 'true' ? 'false' : '';
  if (toggled) insertTextWithUndo(el, toggled);
}

export async function updateTags() {
  store.tags = store.loaded !== ALL
    ? await sendCmdDirectly('GetTags')
    : getScriptsTags(store.scripts);
}

if (!__.TEST) hookSetting('filters.showAllSites', setShowAllSites);
else setShowAllSites(true);
