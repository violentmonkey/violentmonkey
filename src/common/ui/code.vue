<template>
  <div class="flex flex-col" @focus="cm?.focus()">
    <div class="editor-code flex-auto" ref="$cmWrapper"/>
    <div class="frame-block editor-search flex" v-show="search.show"
         @keydown.esc.exact.stop="clearSearch">
      <form @submit.prevent="goToLine()">
        <span v-text="i18n('labelLineNumber')"></span>
        <input type="text" class="w-1" v-model="jumpPos" style="max-width: 9ch">
      </form>
      <form class="flex-1 fit" @submit.prevent="findNext()">
        <span v-text="i18n('labelSearch')"></span>
        <span v-tooltip="tooltips.find" class="flex-1 fit">
          <!-- id is required for the built-in autocomplete using entered values -->
          <input
            :class="{ 'is-error': !search.num }"
            :title="search.error"
            type="search"
            id="editor-search"
            ref="$search"
            v-model="search.query"
          />
        </span>
        <span class="mx-1" v-text="search.num"/>
        <span v-tooltip.end="tooltips.findPrev">
          <button type="button" @click="findNext(1)" :disabled="!search.num">&lt;</button>
        </span>
        <span v-tooltip.end="tooltips.findNext">
          <button type="submit" :disabled="!search.num">&gt;</button>
        </span>
      </form>
      <form class="flex-1" @submit.prevent="replace()" v-if="!readOnly" style="max-width: 100%">
        <span v-text="i18n('labelReplace')"></span>
        <!-- id is required for the built-in autocomplete using entered values -->
        <input class="flex-1" type="search" id="editor-replace" v-model="search.replace">
        <button type="submit" v-text="i18n('buttonReplace')" v-tooltip.end="tooltips.replace"/>
        <button type="button" v-text="i18n('buttonReplaceAll')" @click="replace(1)"
                v-tooltip.end="tooltips.replaceAll"/>
      </form>
      <div>
        <toggle-button v-model="search.options.useRegex"
                       v-tooltip.end="i18n('searchUseRegex')">.*</toggle-button>
        <toggle-button v-model="search.options.caseSensitive"
                       v-tooltip.end="i18n('searchCaseSensitive')">Aa</toggle-button>
        <button @click="clearSearch" class="ml-1" v-tooltip.end="'Esc'">&times;</button>
      </div>
    </div>
  </div>
</template>

<script>
import 'codemirror/lib/codemirror.css';
import 'codemirror/addon/comment/continuecomment';
import 'codemirror/addon/comment/comment';
import 'codemirror/addon/edit/matchbrackets';
import 'codemirror/addon/edit/closebrackets';
import 'codemirror/addon/fold/foldcode';
import 'codemirror/addon/fold/foldgutter';
import 'codemirror/addon/fold/foldgutter.css';
import 'codemirror/addon/fold/brace-fold';
import 'codemirror/addon/fold/comment-fold';
import 'codemirror/addon/search/match-highlighter';
import 'codemirror/addon/search/searchcursor';
import 'codemirror/addon/selection/active-line';
import 'codemirror/keymap/sublime';
import 'codemirror/addon/hint/show-hint.css';
import 'codemirror/addon/hint/show-hint';
import 'codemirror/addon/hint/javascript-hint';
import 'codemirror/addon/hint/anyword-hint';
import { debounce, getUniqId, i18n } from '@/common';
import { ESC_STR_RE, GM4_ALIAS } from '@/common/consts';
import hookSetting from '@/common/hook-setting';
import { sendCmdDirectly } from '@/common/messaging';
import { deepEqual, forEachEntry, objectPick } from '@/common/object';
import './code-autocomplete';
import CodeMirror from 'codemirror';
import cmDefaults from './code-defaults';
import './code-js-mixed-mode';
import { getUserScriptMetaHint, GM_API_NAMES } from './code-userscript-hint';
import { killTrailingSpaces } from './code-trailing-spaces';

const CTRL_OPEN = getUniqId('\x02', false, 32);
const CTRL_CLOSE = getUniqId('\x03', false, 32);
const CTRL_RE = new RegExp(`${CTRL_OPEN}(\\d+)${CTRL_CLOSE}`, 'g');
const PLACEHOLDER_CLS = 'too-long-placeholder';
// To identify our CodeMirror markers we're using a Symbol since it's always unique
const PLACEHOLDER_SYM = Symbol(PLACEHOLDER_CLS);
const cmCommands = CodeMirror.commands;
const cmOrigCommands = Object.assign({}, cmCommands);
const { insertTab, insertSoftTab } = cmCommands;
/** Using space prefix to show the command at the top of Help list */
const Esc = ' back / cancel / close / singleSelection';
const GM4_API_NAMES = GM_API_NAMES.map(s => GM4_ALIAS[s = s.slice(3)] || s);
Object.assign(CodeMirror.keyMap.sublime, {
  'Shift-Ctrl-/': 'commentSelection',
});
CodeMirror.registerHelper('hint', 'autoHintWithFallback', (cm, ...args) => {
  let result = getUserScriptMetaHint(cm) || cm.getHelper(cm.getCursor(), 'hint')?.(cm, ...args);
  // fallback to anyword if default returns nothing (or no default)
  result = result?.list.length ? result : CodeMirror.hint.anyword(cm, ...args);
  if (result) {
    const { from: { ch, line }, list } = result;
    const prev = cm.getRange({ch: ch < 3 ? ch : ch - 3, line}, result.to);
    const prefix = ch < 3 ? prev : prev.slice(3);
    const v4 = ch >= 3 && prev.startsWith('GM.');
    if (v4) list.length = 0;
    for (const s of v4 ? GM4_API_NAMES : GM_API_NAMES) {
      if (s.startsWith(prefix) && (v4 || !list.includes(s))) {
        list.push(s);
      }
    }
  }
  return result;
});
</script>

<script setup>
import {
  nextTick, onActivated, onDeactivated, onMounted, reactive, ref, watch, watchEffect,
} from 'vue';
import { vTooltip } from '@/common/ui/tooltip';
import ToggleButton from '@/common/ui/toggle-button';
import { HINT_OPTIONS } from './code-autocomplete';

let cm;
let mounting;
let theme, userOpts;
let maxDisplayLength;
let placeholders = new Map();
let placeholderId = 0;
// Non-reactive vars outside of reactive() search state to avoid a meaningless Vue proxy
let searchQueryFilled, searchPrevQuery, searchPrevRe, searchPrevGen, searchCursor;

const props = defineProps({
  active: Boolean,
  readOnly: {
    type: Boolean,
    default: false,
  },
  value: {
    type: String,
    default: '',
  },
  /** forcefully set the editor's contents to `value` even if the prop is unchanged */
  reset: Number,
  mode: String,
  commands: {
    type: Object,
    default: null,
  },
  cmOptions: Object,
});
const emit = defineEmits(['code-dirty', 'ready']);
// TODO: watch cmOptions and move cm.setOption() from values.vue here?
const internalOpts = props.cmOptions || {};

const $cmWrapper = ref();
const $search = ref();
const jumpPos = ref('');
const search = reactive({
  show: false,
  query: '',
  replace: '',
  num: 0,
  options: {
    useRegex: false,
    caseSensitive: false,
  },
});
const saveSearchLater = debounce(() => {
  sendCmdDirectly('Storage', [
    'base', 'setOne', 'editorSearch',
    objectPick(search, ['query', 'replace', 'options']),
  ]);
}, 500);
const tooltips = reactive({
  find: '',
  findPrev: '',
  findNext: '',
  replace: '',
  replaceAll: '',
});
/**
 * Whether the selection starts inside an HTML string template in the
 * javascript-mixed mode. The innermost mode there is xml, whose comment
 * tokens (<!-- -->) the comment commands would insert into the JavaScript
 * string instead of commenting the code (#1992).
 */
function selectionStartsInHtmlTemplate() {
  const mode = cm.getOption('mode');
  const modeName = typeof mode === 'string' ? mode : mode?.name;
  return modeName === 'javascript-mixed'
    && cm.getModeAt(cm.getCursor('from'))?.blockCommentStart === '<!--';
}

const customCommands = Object.assign({
  // call own methods explicitly to strip `cm` parameter passed by CodeMirror
  find: () => find(),
  findNext: () => findNext(),
  findPrev: () => findNext(1),
  replace: () => replace(),
  replaceAll: () => replace(1),
  autocomplete() {
    cm.showHint({ hint: CodeMirror.hint.autoHintWithFallback });
  },
  [Esc]: () => {
    if (search.show) {
      clearSearch();
    } else {
      cm.execCommand(cm.listSelections()[1] ? 'singleSelection' : 'close');
    }
  },
  commentSelection() {
    const options = { fullLines: false };
    if (selectionStartsInHtmlTemplate()) {
      options.blockCommentStart = '/*';
      options.blockCommentEnd = '*/';
    }
    cm.blockComment(cm.getCursor('from'), cm.getCursor('to'), options);
  },
  toggleComment() {
    if (selectionStartsInHtmlTemplate()) {
      cm.toggleComment({ lineComment: '//' });
    } else {
      cm.toggleComment();
    }
  },
  insertTab() {
    // pressing Tab key inside a line with no selection will reuse indent type (tabs/spaces)
    (cm.options.indentWithTabs ? insertTab : insertSoftTab)(cm);
  },
}, props.commands);
const reroutedKeys = {};
const disposers = [];

defineExpose({
  get cm() {
    return cm;
  },
  getRealContent,
  expandKeyMap,
});

function updateValue(val = [props.value]) {
  cm?.operation(() => {
    cm.setValue(val[0]);
    cm.clearHistory();
    cm.markClean();
  });
}
function onBeforeChange(cm, change) {
  if (createPlaceholders(change)) {
    cm.on('change', onChange); // triggered before DOM is updated
    change.update?.(null, null, change.text);
  }
  // TODO: remove placeholders that belong to a change beyond `undoDepth`
}
function onChange(cm) {
  cm.off('change', onChange);
  renderPlaceholders();
}
function onChanges(cm, [{ origin }]) {
  // No need to report if changed externally via props.value
  if (origin !== 'setValue') {
    emit('code-dirty', !cm.isClean());
  }
}
function createPlaceholders(change) {
  const { line, ch } = change.from;
  let res = false;
  let len;
  let prefix;
  change.text.forEach((textLine, i) => {
    if (textLine.includes(CTRL_OPEN)) {
      textLine = getRealContent(textLine);
    }
    len = textLine.length - maxDisplayLength;
    prefix = len > 0 ? textLine.match(/^\s*/)[0] : '';
    len -= prefix.length;
    if (len > 0 && len - textLine.match(/\s*$/)[0].length > 0) {
      res = true;
      placeholderId += 1;
      const id = placeholderId;
      const body = textLine.slice(prefix.length);
      const replaced = `${CTRL_OPEN}${id}${CTRL_CLOSE}`;
      placeholders.set(id, {
        body,
        el: null,
        line: line + i,
        ch: ch + prefix.length,
        length: replaced.length,
      });
      change.text[i] = `${prefix}${replaced}`;
    }
  });
  return res;
}
function renderPlaceholders() {
  placeholders.forEach(p => {
    if (!p.el) {
      const { line, ch, body, length } = p;
      const el = document.createElement('span');
      const marker = cm.markText({ line, ch }, { line, ch: ch + length }, { replacedWith: el });
      marker[PLACEHOLDER_SYM] = true;
      el.className = PLACEHOLDER_CLS;
      el.title = i18n('editLongLineTooltip');
      el.textContent = `${body.slice(0, maxDisplayLength)}...[${i18n('editLongLine')}]`;
      el.onclick = () => {
        if (!`${window.getSelection()}`) {
          cm.setCursor(marker.find().from);
          cm.focus();
        }
      };
      p.el = el;
    }
  });
}
function initialize() {
  maxDisplayLength = cm.options.maxDisplayLength;
  watchEffect(() => cm.setOption('readOnly', props.readOnly));
  // these are active in all nav tabs
  cm.setOption('extraKeys', {
    Esc,
    F1: 'showHelp',
    'Ctrl-Space': 'autocomplete',
  });
  cm.on('keyHandled', (_cm, _name, e) => {
    e.stopPropagation();
  });
  cm.on('changes', onChanges);
  cm.on('beforeChange', onBeforeChange);
  if (props.value) updateValue();
  emit('ready', cm);
}
function onActive(state) {
  const onOff = state ? 'on' : 'off';
  cm[onOff]('blur', onKeyDownToggler);
  cm[onOff]('focus', onKeyDownToggler);
  if (state) {
    Object.assign(cmCommands, customCommands);
  } else {
    for (const id in customCommands) {
      // DANGER! Checking first as another code component may have activated already
      if (cmCommands[id] === customCommands[id]) {
        cmCommands[id] = cmOrigCommands[id];
      }
    }
  }
  onKeyDownToggler(cm, { type: state ? 'blur' : '' });
}
/* reroute hotkeys back to CM when it isn't focused,
   but ignore `window` blur (`evt` param is absent) */
function onKeyDownToggler(cm, evt) {
  if (evt) {
    /* DANGER! Using body to precede KeyboardService's target in the bubbling phase.
     * Mainly to prioritize our custom Esc handler. */
    document.body::(evt.type === 'blur' ? addEventListener : removeEventListener)(
      'keydown', onKeyDown);
  }
}
function onKeyDown(e) {
  const cmd = reroutedKeys[CodeMirror.keyName(e)];
  if (cmd && cmCommands[cmd]) {
    e.preventDefault();
    e.stopPropagation();
    cm.execCommand(cmd);
  }
}
function findFillQuery(force) {
  if (!search.query || force) {
    const sel = cm.listSelections();
    // use the currently selected text if it's within one line
    if (sel?.length === 1 && sel[0].anchor.line === sel[0].head.line && !sel[0].empty()) {
      const query = cm.getSelection();
      searchQueryFilled = !!query;
      search.query = query;
    }
    search.show = true;
  }
}
/** @param {VMSearchOptions} opts */
function doSearch(opts) {
  if (!doSearchInternal({ ...opts, wrapAround: true })) {
    search.num = 0;
  }
}
/**
 * @param {VMSearchOptions} opts
 * @returns {true | void}
 */
function doSearchInternal({ reversed, wrapAround, pos } = {}) {
  const { caseSensitive, useRegex } = search.options;
  const gen = cm.doc.history.generation;
  const hasPos = pos;
  let retry = wrapAround ? 2 : 1;
  let { query } = search;
  let error;
  if (!query) {
    searchPrevQuery = query;
    return;
  }
  if (!pos || typeof pos === 'string') {
    pos = cm.getCursor(pos || (reversed ? 'from' : 'to'));
  }
  do {
    const queryChanged = query !== searchPrevQuery;
    if (queryChanged) {
      if (useRegex) {
        try {
          query = searchPrevRe = RegExp(query.normalize('NFD'), (caseSensitive ? '' : 'i') + 'gu');
        } catch (err) {
          error = err;
        }
      }
      search.error = error;
      if (error) return;
      searchCursor = cm.getSearchCursor(query, pos, { caseFold: !caseSensitive });
      searchPrevQuery = query;
    } else if (useRegex) {
      query = searchPrevRe;
    }
    // An explicit pos starts a new search from there instead of continuing from the current match
    if (hasPos) {
      searchCursor.pos = { from: pos, to: pos };
    }
    if (queryChanged || gen !== searchPrevGen) {
      searchPrevGen = gen;
      search.num = getRealContent().normalize('NFD').match(
        useRegex ? query : RegExp(query.normalize('NFD').replace(ESC_STR_RE, '\\$&'), (caseSensitive ? '' : 'i') + 'gu')
      )?.length || 0;
    }
    if (searchCursor.find(reversed)) {
      const from = searchCursor.from();
      const to = searchCursor.to();
      reveal(from, to);
      if (!cm.findMarks(from, to, m => m[PLACEHOLDER_SYM]).length) {
        cm.setSelection(from, to, { scroll: false });
      }
      return true;
    }
    retry -= 1;
    if (retry) {
      pos = {
        line: reversed ? cm.doc.size : 0,
        ch: 0,
      };
      searchCursor.pos = { from: pos, to: pos };
    }
  } while (retry);
}
function searchAgain() {
  saveSearchLater();
  doSearch({ pos: 'from' });
}
async function find() {
  findFillQuery(true);
  doSearch({ pos: 'from' });
  await nextTick();
  const el = $search.value;
  el.select();
  el.focus();
}
function findNext(reversed) {
  const refocus = !search.query || !cm.hasFocus();
  findFillQuery();
  doSearch({ reversed });
  if (refocus) nextTick(() => $search.value.focus());
}
function clearSearch() {
  search.show = false;
  cm.focus();
}
function replace(all) {
  if (props.readOnly) return; // in case this was invoked via hotkey
  const { replace, query } = search;
  if (!query || !search.show) {
    search.show = true;
    find();
    return;
  }
  if (all) {
    let opts = { pos: { line: 0, ch: 0 } };
    cm.operation(() => {
      while (doSearchInternal(opts)) {
        searchCursor.replace(replace);
        opts = undefined;
      }
    });
    if (!opts) doSearch();
  } else {
    const { sel } = cm.doc;
    doSearch({ pos: 'from' });
    if (sel.somethingSelected() && sel.equals(cm.doc.sel)) {
      cm.replaceSelection(replace);
      doSearch({ pos: 'to' });
    }
  }
}
/** Centers the selection if it's outside of viewport so the surrounding context is visible */
function reveal(from, to) {
  const vpm = cm.options.viewportMargin;
  const { viewFrom, viewTo } = cm.display;
  const inView = from.line >= viewFrom + vpm
    && (to.line < viewTo - Math.min(cm.doc.size - viewTo, vpm));
  cm.scrollIntoView({ from, to },
    inView ? cm.defaultTextHeight() * 2 : cm.display.wrapper.clientHeight / 2);
}
function goToLine() {
  let [line, ch] = jumpPos.value.split(':').map(Number) || [];
  if (line) {
    line -= 1;
    ch = ch ? ch - 1 : 0;
    cm.operation(() => {
      reveal({ line, ch }, { line, ch });
      cm.setCursor(line, ch, { scroll: false });
    });
    search.show = false;
    cm.focus();
  }
}
function onCopy(e) {
  // CM already prepared the correct text in DOM selection, which is particularly
  // important when using its lineWiseCopyCut option (on by default)
  const sel = `${getSelection()}` || cm?.getSelection();
  if (!sel) return;
  const text = getRealContent(sel);
  e.clipboardData.setData('text', text);
  e.preventDefault();
  e.stopImmediatePropagation();
}
function getRealContent(text) {
  if (text == null) {
    text = killTrailingSpaces(cm, placeholders);
  }
  if (placeholders.size) {
    text = text.replace(CTRL_RE, (_, id) => placeholders.get(+id)?.body || '');
  }
  return text;
}
function expandKeyMap(res, ...maps) {
  if (!res) {
    const { keyMap, extraKeys } = cm.options;
    maps = [extraKeys, keyMap];
    res = {};
  }
  maps.forEach((map) => {
    if (typeof map === 'string') map = CodeMirror.keyMap[map];
    map::forEachEntry(([key, value]) => {
      if (!res[key] && CodeMirror.commands[value]) {
        res[key] = value;
      }
    });
    if (map.fallthrough) expandKeyMap(res, map.fallthrough);
  });
  delete res.fallthrough;
  return res;
}
function setupOptionHooks() {
  disposers.push(
    hookSetting('editor', newUserOpts => {
      // Use defaults for keys that were present in the old userOpts but got deleted in newUserOpts
      if (cm) ({ ...cmDefaults, ...newUserOpts })::forEachEntry(([key, val]) => {
        if ((key in newUserOpts || key in userOpts)
          && !(key in internalOpts)
          && !deepEqual(cm.getOption(key), val)) {
          cm.setOption(key, val);
        }
      });
      userOpts = newUserOpts;
    }),
    hookSetting('editorThemeName', function (val) {
      if (cm && val != null && val !== cm.options.theme) {
        cm.setOption('theme', val);
      }
      theme = val;
    }),
  );
}
function watchSearch() {
  disposers.push(
    watch(() => search.query, () => {
      if (!searchQueryFilled) searchAgain();
      else searchQueryFilled = null;
    }),
    watch(() => search.options, searchAgain, { deep: true }),
    watch(() => search.replace, saveSearchLater),
  );
}

watch(() => props.active, onActive);
watch(() => props.mode, value => {
  cm.setOption('mode', value || cmDefaults.mode);
});
watch(() => [props.value, props.reset], updateValue);

onMounted(async () => {
  mounting = true;
  setupOptionHooks(); // sets `theme` and `userOpts`
  const opts = {
    ...cmDefaults,
    ...userOpts,
    ...theme && { theme },
    ...internalOpts, // internal options passed via `props` have the highest priority
    mode: props.mode || userOpts.mode || cmDefaults.mode,
  };
  const cmWrapper = $cmWrapper.value;
  const ho = opts[HINT_OPTIONS];
  const hoWord = ho?.word;
  if (hoWord) try { ho.word = new RegExp(hoWord); } catch {/**/}
  cm = CodeMirror(cmWrapper, opts);
  initialize();
  onActive(true); // DANGER! Must precede expandKeyMap.
  expandKeyMap()::forEachEntry(([key, cmd]) => {
    if (cmd in tooltips) {
      tooltips[cmd] += `${tooltips[cmd] ? ', ' : ''}${key}`;
      reroutedKeys[key] = cmd;
    }
  });
  // pressing Tab key inside a line with no selection will reuse indent size
  if (!opts.tabSize) cm.options.tabSize = cm.options.indentUnit;
  cmWrapper::addEventListener('copy', onCopy);
  updateValue();
  // Asynchronous section below
  Object.assign(search, await sendCmdDirectly('Storage', ['base', 'getOne', 'editorSearch']));
  watchSearch();
  mounting = false;
});

onActivated(() => {
  // This runs after onMounted's synchronous section on first mount.
  // WARNING!!! Put this component into a <KeepAlive> tree so this hook runs.
  if (mounting) return;
  onActive(true);
  setupOptionHooks();
  watchSearch();
});

onDeactivated(() => {
  onActive(false);
  for (const fn of disposers) fn();
  disposers.length = 0;
});
</script>

<style>
$selectionBg: #d7d4f0; /* copied from codemirror.css */
$selectionDarkBg: rgba(80, 75, 65, .99);

/* compatible with old browsers, e.g. Maxthon 4.4, Chrome 50- */
.editor-code.flex-auto {
  position: relative;
  > div {
    position: absolute;
    width: 100%;
  }
}

.editor-search {
  white-space: pre;
  flex-wrap: wrap; // wrap fields in a narrow window
  gap: .5rem 1rem;
  > form,
  > div {
    display: flex;
    align-items: center;
  }
  input {
    height: 1.5rem; // same as button in @/options/style.css
    min-width: 5ch;
    field-sizing: content;
    width: auto;
  }
  .fit  {
    overflow: hidden;
    min-width: fit-content;
  }
  span > input { // a tooltip'ed input
    width: 100%;
  }
  .is-error, .is-error:focus {
    border-color: #e85600;
    background: #e8560010;
  }
}

.too-long-placeholder {
  font-style: italic;
}

/* CodeMirror show-hints fix to work here */
.CodeMirror-hints {
  z-index: 9999;
}

/* fix contenteditable selection color bug */
.CodeMirror .CodeMirror-line {
  ::selection {
    background: $selectionBg;
  }
  /* must be used separately otherwise the entire rule is ignored in Chrome */
  ::-moz-selection {
    background: $selectionBg;
  }
}

.cm-matchhighlight {
  background-color: hsla(168, 100%, 50%, 0.15);
}
.cm-trailingspace {
  background: radial-gradient(cornflowerblue, transparent 1px) 0 50% / 1ch 1ch repeat-x;
}
div.CodeMirror span.CodeMirror-matchingbracket { /* the same selector used in codemirror.css */
  color: unset;
  background-color: hsla(102, 80%, 50%, 0.3);
}
.cm-s-default {
  .cm-comment {
    color: #918982;
  }
  .cm-string-2 { // template literal: `example`
    color: #870;
  }
  .cm-string-2.cm-regexp {
    color: #d60;
  }
}

@media (prefers-color-scheme: dark) {
  .cm-matchhighlight {
    background-color: hsla(40, 100%, 50%, 0.1);
    border-bottom-color: hsla(40, 100%, 50%, 0.25);
  }
  .CodeMirror-hints {
    background: var(--bg);
  }
  .CodeMirror-hint {
    color: var(--fg);
  }
  li.CodeMirror-hint-active {
    background: var(--fg);
    color: var(--bg);
  }
  .CodeMirror {
    color: var(--fg);
    background: var(--bg);
    & &-scrollbar-filler,
    & &-gutter-filler {
      background: none;
    }
    & &-gutters {
      border-color: var(--fill-2);
      background-color: var(--fill-0-5);
    }
    & &-selected {
      background: $selectionDarkBg;
    }
    & &-line {
      ::selection {
        background: $selectionDarkBg;
      }
      /* must be used separately otherwise the entire rule is ignored in Chrome */
      ::-moz-selection {
        background: $selectionDarkBg;
      }
    }
    & &-guttermarker {
      color: white;
      &-subtle {
        color: #d0d0d0;
      }
    }
    & &-linenumber {
      color: #666;
    }
    & &-cursor {
      border-color: #f8f8f0;
    }
    & &-activeline-background {
      background: #1a1a1a;
    }
    & &-matchingbracket {
      outline: none;
      background: #444;
      color: yellow !important;
    }
  }
  .cm-s-default {
    // mostly copied from Monokai theme
    .cm-comment {
      color: #75715e;
    }
    .cm-atom {
      color: #ae81ff;
    }
    .cm-number {
      color: #ae81ff;
    }
    .cm-comment.cm-attribute {
      color: #97b757;
    }
    .cm-comment.cm-def {
      color: #bc9262;
    }
    .cm-comment.cm-tag {
      color: #bc6283;
    }
    .cm-comment.cm-type {
      color: #5998a6;
    }
    .cm-property,
    .cm-attribute {
      color: #a6e22e;
    }
    .cm-keyword {
      color: #f92672;
    }
    .cm-builtin {
      color: #66d9ef;
    }
    .cm-string {
      color: #e6db74;
    }
    .cm-string-2 {
      color: #bcb149;
    }
    .cm-string-2.cm-regexp {
      color: #ff00f7;
    }
    .cm-variable {
      color: #f8f8f2;
    }
    .cm-variable-2 {
      color: #9effff;
    }
    .cm-variable-3,
    .cm-type {
      color: #66d9ef;
    }
    .cm-def {
      color: #fd971f;
    }
    .cm-bracket {
      color: #f8f8f2;
    }
    .cm-tag {
      color: #f92672;
    }
    .cm-header {
      color: #ae81ff;
    }
    .cm-link {
      color: #ae81ff;
    }
    .cm-error {
      color: #f8f8f0;
      background: #f92672;
    }
    .cm-operator {
      color: #999
    }
  }
}
</style>
