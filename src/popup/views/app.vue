<template>
  <div
    class="page-popup flex flex-col"
    @click="extras = topExtras = null"
    @click.capture="onOpenUrl"
    @mouseenter.capture="delegateMouseEnter"
    @mouseleave.capture="delegateMouseLeave"
    @focus.capture="updateMessage"
    :data-is-applied="store.isApplied"
    :style="store.style"
    :class="store.failure">
    <div class="flex menu-buttons">
      <div class="logo">
        <img src="/public/images/icon128.png">
      </div>
      <div class="flex-1 ext-name" @click="showVer = true" :data-message="showVer ? null : VER">
        {{extensionManifest.name}}
        <span v-text="VER" v-if="showVer"/>
      </div>
      <span
        class="menu-area"
        :data-message="store.isApplied ? i18n('menuScriptEnabled') : i18n('menuScriptDisabled')"
        :tabIndex
        @click="onToggle">
        <icon :name="getSymbolCheck(store.isApplied)"></icon>
      </span>
      <span
        class="menu-area"
        :data-message="i18n('menuDashboard') + '\n' + SETTINGS_HINT"
        :tabIndex
        @contextmenu.prevent="showSettings = !showSettings"
        @auxclick="$event.button !== 2 && onManage($event)"
        @click="onManage">
        <icon name="cog"></icon>
      </span>
      <span
        class="menu-area"
        :data-message="i18n('menuNewScript')"
        :tabIndex
        @click="onCreateScript">
        <icon name="plus"></icon>
      </span>
      <span
        class="menu-area"
        :tabIndex
        :_item.prop="{}"
        @click="showExtras">
        <icon name="more" />
      </span>
    </div>
    <div v-if="showSettings" class="mb-1c menu settings">
      <settings-popup/>
      <button v-text="i18n('buttonClose')" @click="showSettings = false"/>
    </div>
    <div v-if="store.injectable && findUrls"
         class="menu menu-find flex flex-col"
         :class="{ expand: findMenuExpanded }">
      <div class="menu-area menu-item" :tabIndex
           :data-message="(findUrls[1] ? '' : findUrls[0].text.join('') + '\n') + SETTINGS_HINT"
           @contextmenu.prevent="showSettings = !showSettings"
           @click="findUrls[1] ? findMenuExpanded = !findMenuExpanded : onOpenUrl(null, findUrls[0].url)">
        <icon name="search"/>{{i18n('menuFindScripts') + (findUrls[1] ? '...' : '')}}
      </div>
      <div class="submenu" v-if="findUrls[1]">
        <a v-for="{ url, icon, text: [host, tail] } in findUrls" :key="url"
           class="menu-area menu-item"
           target="_blank"
           :href="url"
           :tabIndex>
          <img :src="icon">
          <span v-text="host"/>
          <span v-text="tail" class="dim ellipsis"/>
        </a>
      </div>
    </div>
    <div class="failure-reason" v-if="store.failureText">
      <a v-if="store.infoUrl" v-text="store.failureText" :tabindex="0" target="_blank"
         :href="store.infoUrl"/>
      <span v-else v-text="store.failureText"/>
      <code v-text="store.blacklisted" v-if="store.blacklisted" class="ellipsis inline-block"/>
    </div>
    <div
      v-for="{ name, list, title, totals, syntax } in injectionScopes"
      class="menu menu-scripts flex flex-col"
      :class="{
        expand: activeMenu === name,
        'block-scroll': extras,
      }"
      :data-type="name"
      :key="name">
      <div
        class="menu-item menu-area menu-group"
        :tabIndex
        @click="toggleMenu(name)">
        <icon name="arrow" class="icon-collapse"></icon>
        <div class="flex-auto" :data-totals="totals">
          <sup class="syntax" v-if="syntax && activeMenu !== name" v-text="i18n('msgSyntaxError')"/>
          <span v-text="title"/>
        </div>
      </div>
      <div class="submenu">
        <div
          v-for="item in list"
          :key="item.id"
          :class="{
            disabled: !item.config.enabled,
            failed: item.failed,
            removed: item.config.removed,
            runs: item.runs,
            'extras-shown': extras?.id === item.id,
            'excludes-shown': item.excludes,
          }"
          class="script">
          <div
            class="menu-item menu-area"
            :tabIndex
            @focus="focusedItem = item"
            @keydown.enter.exact.stop="onEditScript(item)"
            @keydown.space.exact.stop="onToggleScript(item)"
            @click="onToggleScript(item)">
            <img class="script-icon" :src="item.safeIcon">
            <icon :name="getSymbolCheck(item.config.enabled)"></icon>
            <div class="script-name ellipsis"
                 @click.ctrl.exact.stop="onEditScript(item)"
                 @contextmenu.exact.stop.prevent="onEditScript(item)"
                 @mousedown.middle.exact.stop="onEditScript(item)">
              <sup class="syntax" v-if="item.syntax" v-text="i18n('msgSyntaxError')"/>
              <div class="ellipsis" v-text="item.name" :data-message="item.name"/>
            </div>
            <div class="upd ellipsis" :title="item.upd" :data-error="item.updError"/>
          </div>
          <div class="submenu-buttons">
            <a v-if="!store.failure && item.more"
               class="issue" tabindex="0" :title="TARDY_MATCH"
               @click.stop="note = note === TARDY_MATCH ? '' : TARDY_MATCH">
              <Icon name="info"/>
            </a>
            <a v-if="item.grantless"
               class="issue" tabindex="0" :title="item.grantless"
               @click.stop="note = note === item.grantless ? '' : item.grantless">
              @
            </a>
            <!-- Using a standard tooltip that's shown after a delay to avoid nagging the user -->
            <div class="submenu-button" :tabIndex @click="onEditScript(item)"
                 :title="isTouch ? i18n('buttonEditClickHintTouch') : i18n('buttonEditClickHint')">
              <icon name="code"></icon>
            </div>
            <div
              class="submenu-button"
              :tabIndex
              :_item.prop="item"
              @click="showExtras">
              <icon name="more"/>
            </div>
          </div>
          <div v-if="item.excludes" class="excludes-menu mb-1c mr-1c">
            <button v-for="(val, key) in item.excludes[1]" :key
                    v-text="val" class="ellipsis" :title="`*://${val}/*`"
                    @click="onExcludeSave(item, `*://${val}/*`)"/>
            <input v-model="item.excludes[0]" spellcheck="false"
                   @keypress.enter="onExcludeSave(item)"
                   @keydown.esc.exact.stop.prevent="onExcludeClose(item)"/>
            <!-- Esc interception works in Chrome not in Firefox -->
            <button v-text="i18n('buttonOK')" @click="onExcludeSave(item)"/>
            <button v-text="i18n('buttonCancel')" @click="onExcludeClose(item)"/>
            <!-- not using tooltip to preserve line breaks -->
            <details class="mb-1">
              <summary><icon name="info"/></summary>
              <small>{{i18n('menuExcludeHint')}} {{i18n('labelRelated')}}<a
                v-text="i18n('labelExcludeMatch')" target="_blank"
                :href="VM_DOCS_MATCHING"/>
              </small>
            </details>
          </div>
          <div v-if="item.cmds" class="submenu-commands pos-rel">
            <details v-show="item.cmds.size > 1" :open="!item.config[kNoCmdNames]" :item.prop="item"
                     class="abs-full flex center-items"
                     @click.prevent="onCmdNamesToggled"><summary/></details>
            <div
              class="menu-item menu-area ellipsis"
              v-for="[key, { autoClose = true, safeIcon, text, title }] of item.cmds"
              :key
              :tabIndex
              :cmd.prop="[item.id, key, autoClose]"
              :data-message="title || text"
              @mousedown="onCommand"
              @mouseup="onCommand"
              @keydown.enter="onCommand"
              @keydown.space="onCommand">
              <img v-if="safeIcon" class="icon" :src="safeIcon">
              <icon v-else name="command" />
              <span v-text="text" v-if="!item.config[kNoCmdNames]"/>
            </div>
          </div>
        </div>
      </div>
    </div>
    <div class="failure-reason" v-if="note || store.injectionFailure" :class="{note}">
      <div v-text="note || i18n('menuInjectionFailed')"/>
      <small v-text="BYPASS_CSP_HINT" v-if="!note"/>
      <a v-text="i18n('menuInjectionFailedFix')" href="#"
         v-if="!note && store.injectionFailure.fixable"
         @click.prevent="onInjectionFailureFix"/>
    </div>
    <div class="incognito"
       v-if="store.tab?.incognito"
       v-text="i18n('msgIncognitoChanges')"/>
    <footer class="ellipsis" ref="$footer">
      <template v-if="message">{{message}}</template>
      <a v-else-if="reloadHint" v-text="reloadHint" :tabIndex @click="reloadTab" />
      <a v-else target="_blank" :href="'https://' + HOME" :tabIndex v-text="HOME" />
    </footer>
    <div v-show="topExtras" ref="$topExtras" class="extras-menu">
      <div v-text="i18n('labelSettings')" @click="onManage(1)" tabindex="0"/>
      <div v-text="i18n('popupSettings')" @click="showSettings = true" tabindex="0"/>
      <div v-text="i18n('updateListedCmd', `${Object.keys(store.updatableScripts).length}`)"
           @click="onUpdateListed" tabindex="0"
           v-if="store.updatableScripts"/>
      <div v-text="i18n('skipScripts')" @click="onSkipTab" tabindex="0"
           v-if="/^(https?|file):/.test(store.tab?.url) /* not reusing `injectable`
           because iframes may run scripts even in non-injectable pages */"/>
    </div>
    <div v-if="extras" ref="$extras" class="extras-menu">
      <code v-if="extras.c">
        <a :href="VM_DOCS_INJECT_INTO"
           :data-message="BYPASS_CSP_HINT || `@inject-into content\n${i18n('learnInjectionMode')}`"
           v-bind="EXTERNAL_LINK_PROPS">content</a>
      </code>
      <a v-for="[url, text] in activeLinks"
         :key="url" :href="url" :data-message="url" tabindex="0" v-text="text"
         v-bind="EXTERNAL_LINK_PROPS"/>
      <div v-text="i18n('menuExclude')" tabindex="0" @click="onExclude"/>
      <div v-text="extras.config.removed ? i18n('buttonRestore') : i18n('buttonRemove')"
           tabindex="0"
           @click="onRemoveScript"/>
      <div v-if="'upd' in extras"
           v-text="i18n('buttonUpdate')"
           tabindex="0"
           @click="onUpdateScript"/>
    </div>
  </div>
</template>

<script setup>
import { computed, nextTick, onMounted, reactive, ref } from 'vue';
import browser from '@/common/browser';
import {
  kSortExec, kDiscard, VM_DOCS_INJECT_INTO, VM_DOCS_MATCHING, TAB_SETTINGS,
} from '@/common/consts';
import { extensionManifest } from '@/common/consts-ext';
import options from '@/common/options';
import {
  kFiltersPopup, kFindUrls, kPopupWidth, kUpdateEnabledScriptsOnly,
} from '@/common/options-defaults';
import { i18n, makePause } from '@/common';
import handlers from '@/common/handlers';
import hookSetting from '@/common/hook-setting';
import { sendCmdDirectly, sendTabCmd } from '@/common/messaging';
import { objectPick } from '@/common/object';
import { getScriptHome, getScriptRunAt, getScriptSupportUrl, getScriptUpdateUrl } from '@/common/script';
import { EXTERNAL_LINK_PROPS, getActiveElement } from '@/common/ui';
import Icon from '@/common/ui/icon';
import SettingsPopup from '@/common/ui/settings-popup.vue';
import { getSortModes } from '@/common/ui/script-sort-modes.vue';
import { isTouch } from '@/common/ui/util';
import { handleTabNavigation, isInput, kbdTypable, keyboardService } from '@/common/keyboard';
import { isTouchFullscreenWidth, parseFindUrls, store } from '../utils';

let mousedownElement;
const HOME = extensionManifest.homepage_url.split('/')[2];
const TARDY_MATCH = i18n('msgTardyMatch');
const BYPASS_CSP_HINT = IS_FIREFOX
  ? i18n('labelFirefoxPatchCspPopup', ['<content>', i18n('labelFirefoxPatchCsp')])
  : '';
const SCRIPT_CLS = '.script';
const SETTINGS_HINT = isTouch ? i18n('popupSettingsHintTouch') : i18n('popupSettingsHint');
const RUN_AT_ORDER = ['start', 'body', 'end', 'idle'];
const VER = `${__.VM_VER} ${__.MV3 ? 'MV3' + __.VM_VER_COMMIT : __.VM_VER_COMMIT.slice(1)}`;
const kNoCmdNames = 'noCmdNames';
const needsReload = reactive({});
const $extras = ref();
const $footer = ref();
const $topExtras = ref();
const OPTION_NAMES = [
  IS_APPLIED,
  kFiltersPopup,
  kFindUrls,
  kPopupWidth,
  kUpdateEnabledScriptsOnly,
];
const sortModes = getSortModes();
const findMenuExpanded = ref();
const activeMenu = ref(SCRIPTS);
const showSettings = ref();
const extras = ref();
const focusedItem = ref();
const message = ref();
const note = ref();
const showVer = ref();
const topExtras = ref();

const activeLinks = computed(makeActiveLinks);
const injectionScopes = computed(/**@type{()=>InjectionScope[]}*/makeInjectionScopes);
const findUrls = computed(() => parseFindUrls(store[kFindUrls], store.domain));
const reloadHint = computed(makeReloadHint);
const tabIndex = computed(() => extras.value ? -1 : 0);

for (const key of OPTION_NAMES) hookSetting(key, val => {
  store[key] = val && isObject(val)
    ? { ...store[key], ...val }
    : val;
  if (key === kPopupWidth) {
    document.body.style.width = isTouchFullscreenWidth ? 'auto' : val + 'px';
  }
});
Object.assign(handlers, {
  async UpdateScript({ update: { error, message: msg }, where: { id } } = {}) {
    for (const { list } of injectionScopes.value) {
      for (const item of list) {
        if (item.id === id) {
          item.upd = error || msg;
          item.updError = error;
          return;
        }
      }
    }
  },
});

function compareByCoord({ rect: a }, { rect: b }) {
  return a.top - b.top || a.left - b.left;
}
async function reloadTab() {
  const discard = store[kDiscard] && browser.tabs.discard;
  await (discard || browser.tabs.reload)(store.tab.id);
  if (discard) location.reload();
}
function makeActiveLinks() {
  const script = extras.value;
  const support = getScriptSupportUrl(script);
  const home = !support && getScriptHome(script); // not showing homepage if supportURL exists
  return [
    support && [support, i18n('menuFeedback')],
    home && [home, i18n('buttonHome')],
  ].filter(Boolean);
}
function makeInjectionScopes() {
  let numScopes = 0;
  let sort;
  let updOpts;
  let updatableScripts;
  const opts = store[kFiltersPopup] || {};
  const { enabledFirst, hideDisabled: hideDisabledRaw } = opts;
  const { compare, reversed } = sortModes[sort = opts.sort]
    || sortModes[sort = Object.keys(sortModes)[0]];
  const groupRunAt = sort.startsWith(kSortExec) && opts.groupRunAt;
  const groupDisabled = hideDisabledRaw === 'group';
  const hideDisabled = hideDisabledRaw === 'hide' || hideDisabledRaw === true/*from an old VM backup*/;
  const [topList, frameList] = store[SCRIPTS];
  const scopes = [];
  if (topList.length) {
    scopes.push([topList, SCRIPTS, i18n('menuMatchedScripts'), groupDisabled || null]);
    if (groupDisabled) scopes.push([topList, 'disabled', i18n('menuMatchedDisabledScripts'), false]);
  }
  if (frameList.length) {
    scopes.push([frameList, 'frameScripts', i18n('menuMatchedFrameScripts')]);
  }
  for (const [listRaw, name, title, enabledState] of scopes) {
    let numEnabled = 0;
    let numTotal = 0;
    let syntax = false;
    let list = /**@type{UIScriptPopup[]}*/ listRaw;
    if (enabledState != null || hideDisabled) {
      list = list.filter(({ config: { enabled } }) => (
        (enabledState == null || !enabled === !enabledState) && ++numTotal &&
        (!hideDisabled || enabled) && ++numEnabled
      ));
      if (!numTotal) continue;
    } else {
      numEnabled = numTotal = list.length;
    }
    for (const script of list) {
      syntax ||= script.syntax;
      if (groupRunAt) {
        script[RUN_AT] = RUN_AT_ORDER.indexOf(getScriptRunAt(script));
      }
      if (!script.config.removed
      && script.config.shouldUpdate
      && getScriptUpdateUrl(script, updOpts ||= { enabledOnly: store[kUpdateEnabledScriptsOnly] })) {
        (updatableScripts ||= store.updatableScripts = {})[script.props.id] = script;
      }
    }
    list.sort(!enabledFirst && !groupRunAt && !reversed
      ? compare
      : (a, b) =>
        enabledFirst && (b.config.enabled - a.config.enabled) ||
        groupRunAt && (b[RUN_AT] - a[RUN_AT]) ||
        (reversed ? compare(b, a) : compare(a, b))
    );
    /** @namespace InjectionScope */
    scopes[numScopes++] = {
      name,
      title,
      list,
      totals: numEnabled < numTotal
        ? `${numEnabled} / ${numTotal}`
        : `${numTotal}`,
      syntax,
    };
  }
  scopes.length = numScopes;
  return scopes;
}
function makeReloadHint() {
  return (
      store.failure === kDiscard ||
      store.failure === 'scripts-skipped' ||
      'injected' in store && store.injected !== store[IS_APPLIED] ||
      Object.values(needsReload).some(Boolean)
  ) && i18n('reloadTab');
}
function toggleMenu(name) {
  activeMenu.value = activeMenu.value === name ? null : name;
}
async function showExtras(evt) {
  const el = evt.currentTarget; // get element with @click, not the inner stuff like icon
  const item = el._item;
  const isPerItem = item.id;
  const what = isPerItem ? extras : topExtras;
  if (!what.value) {
    evt.stopPropagation(); // prevent app's @click from resetting extras and topExtras
    what.value = item;
    item.el = el.closest(SCRIPT_CLS) || el;
    await nextTick();
    const menu = (isPerItem ? $extras : $topExtras).value;
    const top = Math.min(
      $footer.value.getBoundingClientRect().y - menu.getBoundingClientRect().height,
      el.getBoundingClientRect().bottom);
    menu.style.top = `${top}px`;
  }
}
function getSymbolCheck(bool) {
  return `toggle-${bool ? 'on' : 'off'}`;
}
function onSkipTab() {
  sendCmdDirectly(SKIP_SCRIPTS, store.tab);
}
function onToggle() {
  options.set(IS_APPLIED, store[IS_APPLIED] = !store[IS_APPLIED]);
  checkReload();
  updateMessage();
}
function onCmdNamesToggled(evt) {
  const { id, config } = evt.currentTarget.item;
  const state = config[kNoCmdNames] = +!config[kNoCmdNames];
  sendCmdDirectly('UpdateScriptInfo', { id, config: { [kNoCmdNames]: state } });
}
/** @param {number | MouseEvent} evt - index of tab to open in src/options/views/app.vue */
function onManage(evt) {
  sendCmdDirectly('OpenDashboard',
    evt === 1 || evt.button === 1 || evt.ctrlKey ? TAB_SETTINGS : '')
  .then(close);
}
function onOpenUrl(e, url = e.target.closest('a[href][target=_blank]')?.href) {
  if (!url) return;
  e?.preventDefault();
  sendCmdDirectly('TabOpen', { url }).then(close);
}
function onEditScript(item) {
  sendCmdDirectly('OpenEditor', item.props.id).then(close);
}
function onCommand(evt) {
  const { type, currentTarget: el } = evt;
  if (type === 'mousedown') {
    mousedownElement = el;
    evt.preventDefault();
  } else if (type === 'keydown' || mousedownElement === el) {
    const [id, key, autoClose] = el.cmd;
    sendTabCmd(store.tab.id, 'Command', {
      id,
      key,
      evt: objectPick(evt, ['type', 'button', 'shiftKey', 'altKey', 'ctrlKey', 'metaKey',
        'key', 'keyCode', 'code']),
    }).then(autoClose && close);
  }
}
function onToggleScript(item) {
  const data = item;
  const enabled = !data.config.enabled;
  const { id } = data.props;
  sendCmdDirectly('UpdateScriptInfo', {
    id,
    config: { enabled },
  })
  .then(() => {
    data.config.enabled = enabled;
    if (!checkReload()) needsReload[id] = enabled !== data.runs;
  });
}
function checkReload() {
  if (options.get('autoReload')) {
    return reloadTab();
  }
}
function onCreateScript() {
  sendCmdDirectly('OpenEditor').then(close);
}
async function onInjectionFailureFix() {
  // TODO: promisify options.set, resolve on storage write, await it instead of makePause
  options.set('defaultInjectInto', AUTO);
  await makePause(100);
  await reloadTab();
  window.close();
}
function onRemoveScript() {
  const { config, props: { id } } = extras.value;
  const removed = +!config.removed;
  config.removed = removed;
  sendCmdDirectly('MarkRemoved', { id, removed });
}
function onUpdateScript() {
  sendCmdDirectly('CheckUpdate', { ids: [extras.value.props.id] });
}
function onUpdateListed() {
  sendCmdDirectly('CheckUpdate', { ids: Object.keys(store.updatableScripts).map(Number) });
}
async function onExclude() {
  const item = extras.value;
  const data = item;
  const url = data.pageUrl;
  const { host, domain } = await sendCmdDirectly('GetTabDomain', url);
  item.excludes = [
    `${url.split('#')[0]}*`,
    { host, group: `*.${domain}` },
  ];
  await makePause(); // $nextTick runs too early
  item.el.querySelector('input').focus(); // not using $refs as multiple items may show inputs
}
function onExcludeClose(item) {
  item.excludes = null;
  focus(item);
}
async function onExcludeSave(item, btn) {
  await sendCmdDirectly('UpdateScriptInfo', {
    id: item.props.id,
    custom: {
      excludeMatch: [
        ...item.custom.excludeMatch || [],
        ...[btn || item.excludes[0].trim()].filter(Boolean),
      ],
    },
  });
  onExcludeClose(item);
  checkReload();
}
function navigate(dir) {
  const elems = [];
  for (const el of document.querySelectorAll('[tabindex="0"]')) {
    const rect = el.getBoundingClientRect();
    if (rect.width && rect.height) {
      el.rect = rect;
      elems.push(el);
    }
  }
  elems.sort(compareByCoord);
  let index = elems.indexOf(getActiveElement());
  let found;
  if (index < 0) {
    index = 0;
  } else {
    const up = dir === 'u';
    const step = up || dir === 'l' ? -1 : 1;
    const key = up || dir === 'd' ? 'top': 'left';
    const cur = elems[index].rect[key];
    for (let i = index + step; i >= 0 && i < elems.length; i += step) {
      if ((cur - elems[i].rect[key]) * step < 0) {
        index = i;
        found = true;
        break;
      }
    }
    if (!found) return;
    if (up) {
      while (index > 0 && elems[index - 1].rect.top === elems[index].rect.top) index -= 1;
    }
  }
  elems[index]?.focus();
}
function focus(item) {
  if (item && (item = item.el)) {
    (item.querySelector('.menu-area') || item).focus();
  }
}
function delegateMouseEnter({ target }) {
  if (target.tabIndex >= 0) target.focus();
  else if (!target.closest('[data-message]')) message.value = '';
  else if ((target = getEllipsizedMessage(target))) message.value = target;
}
function delegateMouseLeave({ target }) {
  if (target === getActiveElement() && !isInput(target)) target.blur();
}
function getEllipsizedMessage(el) {
  el = el.querySelector('[data-message]') || el;
  const msg = el.dataset.message;
  const text = el.textContent;
  return (!text || text !== msg || el.scrollWidth > el.clientWidth) && msg;
}
function updateMessage({ target: el = getActiveElement() } = {}) {
  message.value = el && getEllipsizedMessage(el) || '';
}

onMounted(() => {
  keyboardService.enable();
  keyboardService.register('escape', () => {
    const item = extras.value || topExtras.value;
    if (item) {
      extras.value = topExtras.value = null;
      focus(item);
    } else if (getActiveElement()?.value) {
      getActiveElement().blur();
    } else {
      window.close();
    }
  });
  if (IS_FIREFOX) {
    keyboardService.register('tab', () => handleTabNavigation(1));
    keyboardService.register('s-tab', () => handleTabNavigation(-1));
  }
  const opts = { condition: '!' + kbdTypable };
  for (const key of ['up', 'down', 'left', 'right']) {
    keyboardService.register(key,
      navigate.bind(null, key[0]),
      opts);
  }
  keyboardService.register('e', () => {
    onEditScript(focusedItem.value);
  }, opts);
});
</script>

<style src="../style.css"></style>
