<template>
  <div class="page-options">
    <aside v-if="canRenderAside"
           v-show="!store.script"
           :data-recycled="numbers[kTabRecycle] ? '' : null">
      <header>
        <img src="/public/images/icon128.png">
        <h1 class="hidden-sm" v-text="i18n('extName')"/>
      </header>
      <div class="aside-content">
        <div class="aside-menu-item" v-for="([/*comp*/, label, short], name) in tabs" :key="name"
             :data-name="name">
          <a
            :href="name && `#${name}`"
            :class="{active: name === current}"
            :data-num-scripts="numbers[name]"
            :data-short="short"
            @click.prevent="processScrollTop(true), setRoute(name)"
          ><span v-text="label"/></a>
        </div>
      </div>
    </aside>
    <keep-alive>
      <component :is="tabs[current][0]"/>
    </keep-alive>
    <div v-if="showBanner" class="setup-banner flex center-items mr-1c">
      <div class="flex-1">
        <strong v-text="i18n('hintUserScriptsBanner')"/>
        <div v-text="store.error"/>
      </div>
      <button v-text="i18n('buttonOpenExtensionDetails')" @click="openExtensionDetails"/>
      <button v-text="i18n('buttonClose')" @click="bannerClosed = true"/>
    </div>
  </div>
</template>

<script setup>
import { ROUTE_NEW_SCRIPT, TAB_ABOUT, TAB_RECYCLE, TAB_SETTINGS } from '@/common/consts';
import { computed, nextTick, ref, watchEffect } from 'vue';
import { extensionDetailsUrl } from '@/common/browser-scripts-api';
import { i18n } from '@/common';
import { keyboardService, handleTabNavigation, isMacintosh } from '@/common/keyboard';
import { sendCmdDirectly } from '@/common/messaging';
import { route, setRoute } from '@/common/router';
import { makeOptionsTabNumbers } from '@/common/util';
import { kShowRecycle, processScrollTop, setLocationHash, store } from '../utils';
import Installed from './tab-installed';
import Settings from './tab-settings';
import About from './tab-about';
import { showImportDialog } from './backup';

const kTabRecycle = TAB_RECYCLE; // exposing an implicit global for template
const tabs = {
  // key: [comp, long label, short label]
  '': [Installed, i18n('sideMenuInstalled'), i18n('sideMenuScripts')],
  [TAB_SETTINGS]: [Settings, i18n('sideMenuSettings')],
  [TAB_ABOUT]: [About, i18n('sideMenuAbout')],
  [TAB_RECYCLE]: [Installed, i18n('buttonRecycleBin')],
  __proto__: null,
};
const extName = i18n('extName');
const kEditScript = 'editScript';
const conditionNotEdit = { condition: '!' + kEditScript };
const current = ref('');
const bannerClosed = __.MV3 && ref();
/** Speedup and deflicker initial load of editor page */
const canRenderAside = ref();
const showBanner = __.MV3 && computed(() => store.error && !bannerClosed.value);
const numbers = computed(() =>
  store.numbers ||
  makeOptionsTabNumbers(store.scripts, store.removedScripts, store.removedIds)
);

function openExtensionDetails() {
  chrome.tabs.update({ url: extensionDetailsUrl });
}
function switchTab(step) {
  const keys = Object.keys(tabs);
  const index = keys.indexOf(current.value);
  const switchTo = keys[(index + step + keys.length) % keys.length];
  setLocationHash(switchTo || '');
}

if (__.MV3) {
  /* Re-check after the user comes back from chrome://extensions, so the banner
   * disappears as soon as "Allow User Scripts" is turned on. */
  addEventListener('pageshow', async () => {
    store.error = await sendCmdDirectly('GetInjectorError');
  });
}
addEventListener('dragover', evt => {
  const { items, types } = evt.dataTransfer;
  // The real type may be unknown until the file is dropped
  if (!store.script && types.includes('Files')
  && /^$|[/-]zip\b|x-moz-file/.test(items[0]?.type || '')) {
    evt.preventDefault();
  }
}, true);
addEventListener('drop', evt => {
  const file = evt.dataTransfer.files[0];
  if (!store.script && file && /\.zip$/i.test(file.name)) {
    evt.preventDefault();
    showImportDialog(file);
  }
}, true);
addEventListener('popstate', processScrollTop); // remember pos
watchEffect(() => {
  const { title } = store;
  document.title = title ? `${title} - ${extName}` : extName;
});
watchEffect(() => {
  const [tab, id] = route.paths;
  const cur = current.value = tabs[tab] ? tab : '';
  canRenderAside.value ||= !(store.script ?? (!cur && (+id || id === ROUTE_NEW_SCRIPT)));
  keyboardService.setContext(kShowRecycle, tab === TAB_RECYCLE);
  if (cur || !id) nextTick(processScrollTop); // restore pos
});
watchEffect(() => {
  keyboardService.setContext(kEditScript, !!store.script);
});
for (const args of [
  ['a-pageup', () => switchTab(-1), conditionNotEdit],
  ['a-pagedown', () => switchTab(1), conditionNotEdit],
  ...IS_FIREFOX && isMacintosh ? [
    ['tab', () => handleTabNavigation(1)],
    ['s-tab', () => handleTabNavigation(-1)],
  ] : [],
]) keyboardService.register(...args);
keyboardService.enable();
history.scrollRestoration = 'manual';
</script>

<style src="../style.css"></style>
