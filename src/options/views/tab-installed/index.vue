<template>
  <div class="tab tab-installed" v-show="!store.script">
    <template v-if="canRenderScripts">
      <header class="flex">
        <div v-if="!showRecycle">
          <div class="btn-group">
            <Dropdown
              v-model="state.menuNew"
              :class="{active: state.menuNew}"
              :closeAfterClick="true">
              <a class="btn-ghost" tabindex="0" ref="$menuNew"
                 v-tooltip.bottom.start="!state.menuNew && i18n('buttonNew')">
                <Icon name="plus" />
              </a>
              <template #content>
                <a class="dropdown-menu-item"
                  v-for="([text, props], i) in NEW_LINKS" :key="i" v-text="text" v-bind="props"/>
                <a class="dropdown-menu-item" v-if="isEmpty"
                  :href="`#${TAB_SETTINGS}?target=sync`" v-text="`${i18n('labelSync')}...`"/>
              </template>
            </Dropdown>
            <a class="btn-ghost" tabindex="0" :class="{ disabled: store.batch }"
               @click="store.batch || pickBackup()"
               v-tooltip.bottom.start="i18n('buttonImportData')">
              <IconImport class="icon" />
            </a>
            <a class="btn-ghost" tabindex="0" @click="handleActionUpdate(null, $event.target)"
               v-tooltip.bottom.start="autoInstall ? i18n('updateScriptsAll') : i18n('buttonUpdateAll')">
              <Icon name="refresh" />
            </a>
            <a v-if="!autoInstall && newVersions.length" class="btn-ghost" tabindex="0"
               @click="handleActionUpdate(newVersions, $event.target)"
               v-tooltip.bottom.start="i18n('updateListedCmd', `${newVersions.length}`)">
              <IconUpdate />
            </a>
          </div>
          <div v-if="filteredScripts.length || state.batchAction.undo" class="btn-group filtered">
            <template v-if="filteredScripts.length">
              <a
                v-for="({ icon, iconComponent, num, tooltip }, key) in batchActions" :key
                v-tooltip.bottom.start="tooltip[state.batchAction.action === key ? 1 : 0]"
                class="btn-ghost"
                :class="{
                  'has-error': state.batchAction.action === key,
                  disabled: store.batch,
                }"
                :data-batch-action="key"
                tabindex="0"
                @click.prevent="handleBatchAction"
              >
                <Icon :name="icon" v-if="icon" />
                <component :is="iconComponent" class="icon" v-else />
                <sub v-text="num" v-if="num" />
                <span class="ml-1" v-if="state.batchAction.action === key">❗</span>
              </a>
              <div class="btn-hint subtle"
                   v-text="i18n('hintForBatchAction', `${filteredScripts.length}`)"
                   v-tooltip.bottom="state.sizes"
                   :data-size="state.size"/>
            </template>
            <!-- Shown even with no scripts listed so that removing all of them can be undone -->
            <a v-if="state.batchAction.undo" class="btn-ghost" tabindex="0"
               @click.prevent="state.batchAction.undo"
               v-tooltip.bottom.start="i18n('buttonUndo')">
              <Icon name="undo" />
            </a>
          </div>
        </div>
        <div v-else>
          <div class="ml-2" v-text="i18n('headerRecycleBin')" :data-size="state.size"
               v-tooltip.bottom="state.sizes"/>
        </div>
        <div class="hide-ovr">
          <!-- form and id are required for the built-in autocomplete using entered values -->
          <form class="filter-search hidden-xs hide-ovr" @submit.prevent>
            <label class="flex hide-ovr">
              <input
                type="search"
                :class="{'has-error': state.search.error}"
                :title="state.search.error"
                :placeholder="i18n('labelSearchScript')"
                v-model="state.search.value"
                ref="refSearch"
                id="installed-search">
              <Icon name="search" />
            </label>
          </form>
          <select class="tags" v-if="filtersShowAllSites || store.tags?.length"
                  @input="onTagSelected">
            <option class="tag" value="" v-text="`#${filtersShowAllSites ? ALL_SITES_TAG : ''}`"/>
            <option v-for="tag in store.tags" :key="tag" class="tag" v-text="'#' + tag"/>
          </select>
          <Dropdown align="right">
            <a class="btn-ghost" tabindex="0" :class="{'has-error': state.search.error}">
              <Icon name="question"></Icon>
            </a>
            <template #content>
              <div class="filter-search-tooltip">
                <div class="has-error" v-if="state.search.error" v-text="state.search.error" />
                <div v-html="i18n('titleSearchHintV2')" />
              </div>
            </template>
          </Dropdown>
          <div class="sorter flex center-items mx-1"
               :class="{ 'btn-ghost': collapseSorter }">
            <span v-tooltip.end="i18n('sortOrder').trim() + (collapseSorter ? ' ' + (currentSort.text || '') : '')">
              <component :is="currentSort.icon || IconSort"/>
            </span>
            <ScriptSortModes v-model="filters.sort" @change="handleOrderChange" class="h-100"/>
          </div>
          <Dropdown align="right" class="settings">
            <a class="btn-ghost" tabindex="0" v-tooltip.bottom.end="i18n('labelSettings')">
              <Icon name="cog" />
            </a>
            <template #content>
              <div v-show="currentSort">
                <SettingCheck name="filters.showEnabledFirst"
                  :label="i18n('optionShowEnabledFirst')" />
              </div>
              <div>
                <SettingCheck name="filters.showOrder" :label="i18n('labelShowOrder')" />
              </div>
              <div>
                <SettingCheck name="filters.showVisit" :label="i18n('labelShowVisited')" />
              </div>
              <div v-tooltip="i18n('allSitesOptionHint', i18n('labelKeepOriginal'))">
                <SettingCheck name="filters.showAllSites"
                              :label="i18n('allSitesOption', '#' + ALL_SITES_TAG)" />
              </div>
              <div class="mr-2c">
                <SettingCheck name="filters.viewTable" :label="i18n('labelViewTable')" />
                <SettingCheck name="filters.viewSingleColumn" :label="i18n('labelViewSingleColumn')" />
              </div>
            </template>
          </Dropdown>
        </div>
      </header>
      <ImportStatus v-if="!showRecycle"/>
      <div v-if="showRecycle" class="hint mx-1 my-1 flex flex-col">
        <span v-text="i18n('hintRecycleBin')"/>
        <a v-if="store.removedScripts.length" v-text="i18n('buttonEmptyRecycleBin')" tabindex="0"
           @click="handleEmptyRecycleBin"/>
      </div>
      <div v-else-if="message" class="hint mx-1 my-1 flex flex-col" v-text="message"></div>
      <div class="scripts"
        v-focus
        ref="refList"
        :style="{
          '--num-columns': state.numColumns,
          '--num-icons': 6.5 + store.incognito - viewTable,
        }"
        :data-columns="state.numColumns"
        :data-show-order="filters.showOrder || null"
        :data-table="viewTable || null">
        <ScriptItem
          v-for="(script, index) in sortedScripts"
          v-show="script.$cache.show !== 0"
          :key="script.props.id"
          :focused="selectedScript === script"
          :showVisit
          :script
          :draggable
          :visible="index < state.batchRender.limit"
          :activeTags
          v-on="SCRIPT_EVENTS"
        />
      </div>
    </template>
    <teleport to="body">
      <!-- KeepAlive must be a direct parent of the component, not of teleport -->
      <KeepAlive max="5">
      <edit
        v-if="store.script"
        :key="store.script.props.id"
        :dirty="state.dirty"
        :initial="store.script"
        :initial-code="state.code"
        @close="handleEditScript(false)"
      />
      </KeepAlive>
    </teleport>
  </div>
</template>

<script>
let initialized;
</script>

<script setup>
import { computed, nextTick, onActivated, onDeactivated, ref, watch, watchEffect } from 'vue';
import Dropdown from '@/common/ui/dropdown';
import { vTooltip } from '@/common/ui/tooltip';
import { i18n, debounce } from '@/common';
import { kSortVisit, TAB_SETTINGS } from '@/common/consts';
import hookSetting from '@/common/hook-setting';
import { keyboardService } from '@/common/keyboard';
import { sendCmdDirectly } from '@/common/messaging';
import { route } from '@/common/router';
import { kAutoInstallUpdates } from '@/common/options-defaults';
import { ALL_SITES_TAG } from '@/common/script';
import { EXTERNAL_LINK_PROPS, showConfirmation, vFocus } from '@/common/ui';
import Icon from '@/common/ui/icon';
import IconImport from '~icons/ri/upload-2-fill';
import IconSort from '~icons/mdi/sort-ascending';
import IconUpdate from '~icons/mdi/download';
import SettingCheck from '@/common/ui/setting-check';
import { onMediaWidth, NARROW_WIDTH, customCssText } from '@/common/ui/style';
import ScriptSortModes from '@/common/ui/script-sort-modes';
import { insertTextWithUndo } from '@/common/ui/util';
import { formatByteLength } from '@/common/util';
import {
  filtersShowAllSites, formatSizesStr, processScrollTop, SIZE_TITLES, store,
} from '../../utils';
import { onHashChange, onUpdate, refreshUI, sortScripts, scheduleSearch } from './render';
import {
  batchActions, handleActionUpdate, handleBatchAction, handleCancelBatchAction, handleEditScript,
  handleInstallFromURL, handleNewScript, handleNewScriptFromFile, handleOrderChange, moveScript,
  SCRIPT_EVENTS,
} from './script-actions';
import toggleDragging from './script-dragging';
import { CTX_HOTKEYS, CTX_SCRIPT, hotkeyRegistrations } from './script-hotkeys';
import {
  $menuNew, activeTags, canRenderScripts, collapseSorter, currentSort, draggable, draggableRaw,
  EDIT, filteredScripts, filters, getCurrentList, isEmpty, message, refList, refSearch,
  selectedScript, showHotkeys, showRecycle, showVisit, sortedScripts, sortModes, state, viewTable,
} from './vars';
import ScriptItem from './script-item';
import { pickBackup } from '../backup';
import ImportStatus from '../backup/import-status';
import Edit from '../edit';

const NEW_LINKS = [
  [i18n('buttonNew'),
    { tabIndex: 0, onclick: handleNewScript }],
  [i18n('buttonNewFromFile'),
    { tabIndex: 0, onclick: handleNewScriptFromFile }],
  [i18n('installFrom', 'OpenUserJS'),
    { href: 'https://openuserjs.org/', ...EXTERNAL_LINK_PROPS }],
  [i18n('installFrom', 'GreasyFork'),
    { href: `https://greasyfork.org/scripts`, ...EXTERNAL_LINK_PROPS }],
  [i18n('buttonInstallFromURL'),
    { tabIndex: 0, onclick: handleInstallFromURL }],
];
const autoInstall = ref(true);
const newVersions = computed(() => store.scripts.filter(s => (
  s.$newVersion && s.$canUpdate > 0 && !s.config.removed
)));
const columnsForTableMode = [];
const columnsForCardsMode = [];
const disposables = [];
const debouncedSearch = debounce(scheduleSearch, 100);
const lazyOrderUpdate = debounce(onUpdate, 50);
/** @type {[keyof WindowEventMap, function, ...opts:[boolean|AddEventListenerOptions]][]} */
const domListeners = [
  ['mousedown', handleCancelBatchAction],
  ['resize', adjustScriptWidth],
];

function resetList() {
  if (!showRecycle.value && store.removedIds) {
    // Filter removed scripts when reload installed list
    store.scripts = store.scripts.filter(script => !script.config.removed);
    store.removedIds = null;
  }
  state.focusedIndex = -1;
  onUpdate();
}
async function handleEmptyRecycleBin() {
  if (await showConfirmation(i18n('buttonEmptyRecycleBin'))) {
    sendCmdDirectly('CheckRemove', { force: true });
    store.removedScripts = [];
  }
}
function adjustNarrowWidth() {
  adjustScriptWidth();
  onMediaWidth(NARROW_WIDTH + (viewTable.value ? 90 / devicePixelRatio : 0), true);
}
function adjustScriptWidth() {
  const widths = viewTable.value ? columnsForTableMode : columnsForCardsMode;
  state.numColumns = filters.viewSingleColumn ? 1
    : widths.findIndex(w => window.innerWidth < w) + 1 || widths.length + 1;
}
function onTagSelected({ target }) {
  if (target.value) {
    insertTextWithUndo(refSearch.value, target.value, true);
    target.value = '';
  }
}

const startWatches = () => disposables.push(
  hookSetting(kAutoInstallUpdates, val => { autoInstall.value = val; }),
  watch(showRecycle, resetList),
  watch(() => canRenderScripts.value && refList.value && draggableRaw.value,
    dr => toggleDragging(refList.value, moveScript, dr)),
  watch(() => state.search.value, debouncedSearch),
  watch(() => filters.sort + +filters.showEnabledFirst, lazyOrderUpdate),
  watch(filtersShowAllSites, () => state.search.rules.length && onUpdate()),
  watchEffect(adjustNarrowWidth),
  watch(getCurrentList, refreshUI),
  watch(() => store.scripts, val => {
    if ((isEmpty.value = !val.length) && (val = $menuNew.value)) {
      val.focus(); // for Tab navigation and focus highlight
      val.click();
    }
  }),
  watch(selectedScript, script => {
    keyboardService.setContext(CTX_SCRIPT, !!script);
  }),
  watch(showHotkeys, value => {
    keyboardService.setContext(CTX_HOTKEYS, value);
  }),
  watch(filteredScripts, value => {
    const totals = Array(SIZE_TITLES.length).fill(0);
    for (const script of value) {
      for (let i = 0; i < totals.length; i++) {
        totals[i] += script.$cache.sizesNum[i];
      }
    }
    let sum = 0;
    let str = '';
    totals.forEach((val, i) => {
      sum += val;
      if (val) str += `${SIZE_TITLES[i]}: ${formatByteLength(val)}\n`;
    });
    // `null` removes the attribute to disable the ::after CSS rule
    state.size = sum ? formatByteLength(sum).replace(' ', '') : null;
    state.sizes = sum ? formatSizesStr(str) : '';
  }),
  watch(() => store.visited, () => {
    if (filters.sort.startsWith(kSortVisit)) {
      sortScripts([...getCurrentList()]);
    }
  }),
  watchEffect(() => {
    columnsForCardsMode.length = 0;
    columnsForTableMode.length = 0;
    // Extract --columns-cards and --columns-table from `:root` or `html` selector. CustomCSS may override it.
    const style = /--columns-(cards|table)\b/.test(customCssText.value)
      && getComputedStyle(document.documentElement);
    if (style) {
      for (const [type, arr] of [
        ['cards', columnsForCardsMode],
        ['table', columnsForTableMode],
      ]) {
        const val = style.getPropertyValue(`--columns-${type}`);
        if (val) arr.push(...val.split(',').map(Number).filter(Boolean));
      }
    } else {
      columnsForCardsMode.push(1300, 1900, 2500); // 1366x768, 1920x1080, 2560x1440
      columnsForTableMode.push(1600, 2500, 3400); // 1680x1050, 2560x1440, 3440x1440
    }
    adjustScriptWidth();
  }),
);

function activate(force = initialized) {
  if (!force) return;
  startWatches();
  for (const key in filters) {
    disposables.push(hookSetting(`filters.${key}`, (val) => {
      if (key === 'viewTable') viewTable.value = val;
      else filters[key] = key === 'sort' && !sortModes[val]
        ? Object.keys(sortModes)[0]
        : val;
    }));
  }
  // Ensure the correct UI is shown when mounted:
  // * on subsequent navigation via history back/forward;
  // * on first initialization in some weird case the scripts got loaded early.
  // if (store.loaded) refreshUI();
  for (const args of domListeners) addEventListener(...args);
  for (const args of hotkeyRegistrations) disposables.push(keyboardService.register(...args));
}
function deactivate() {
  for (const args of domListeners) removeEventListener(...args);
  disposables.forEach(dispose => dispose());
  disposables.length = 0;
}

delete filters.showAllSites;
onMediaWidth(700, false, val => {
  collapseSorter.value = val;
});
watch(() => route.paths[1], async id => {
  if (!id) activate(true);
  if (await onHashChange(!initialized) === EDIT) {
    if (initialized) deactivate();
  } else {
    if (id) activate(true); // bad id rejected by onHashChange
    resetList();
    nextTick(processScrollTop); // only here, because updating a script must not scroll the list
  }
  initialized = true;
}, { immediate: true });
onActivated(activate);
onDeactivated(deactivate);
</script>

<style src="./style.css"/>
