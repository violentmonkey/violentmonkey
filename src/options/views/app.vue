<template>
  <div class="page-options">
    <aside v-if="canRenderAside" :data-recycled="numbers[kTabRecycle] ? '' : null">
      <header>
        <img src="/public/images/icon128.png">
        <h1 class="hidden-sm" v-text="i18n('extName')"/>
      </header>
      <div class="aside-content">
        <div class="aside-menu-item" v-for="{name, label: [label, short]} in tabs" :key="name" :data-name="name">
          <a
            :href="`#${name}`"
            :class="{active: name === current.name}"
            :data-num-scripts="numbers[name]"
            :data-short="short"
          ><span v-text="label"/></a>
        </div>
      </div>
    </aside>
    <keep-alive>
      <component :is="current.comp" class="tab"/>
    </keep-alive>
    <div v-if="showBanner" ref="$banner" class="setup-banner flex center-items mr-1c">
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
import {
  ROUTE_NEW_SCRIPT, TAB_ABOUT, TAB_RECYCLE, TAB_SCRIPTS, TAB_SETTINGS,
} from '@/common/consts';
import { computed, onMounted, ref, watch, watchEffect } from 'vue';
import { extensionDetailsUrl } from '@/common/browser-scripts-api';
import { i18n } from '@/common';
import { keyboardService, handleTabNavigation, isMacintosh } from '@/common/keyboard';
import { sendCmdDirectly } from '@/common/messaging';
import { route } from '@/common/router';
import { makeOptionsTabNumbers } from '@/common/util';
import { setLocationHash, store } from '../utils';
import Installed from './tab-installed';
import Settings from './tab-settings';
import About from './tab-about';

const kTabRecycle = TAB_RECYCLE; // exposing an implicit global for template
const i18nSettings = i18n('sideMenuSettings');
const tabs = [
  {
    name: TAB_SCRIPTS, comp: Installed,
    label: [
      i18n('sideMenuInstalled'),
      i18n('sideMenuScripts'),
    ],
  },
  {
    name: TAB_SETTINGS, comp: Settings,
    label: [
      i18nSettings + ' | ' + i18n('labelBackup'),
      i18nSettings,
    ],
  },
  { name: TAB_ABOUT, comp: About, label: [i18n('sideMenuAbout')] },
  { name: TAB_RECYCLE, comp: Installed, label: [i18n('buttonRecycleBin')] },
];
const extName = i18n('extName');
const conditionNotEdit = '!editScript';

const current = computed(() => {
  const name = route.paths[0];
  return tabs.find(tab => tab.name === name) || tabs[0];
});

const $banner = __.MV3 && ref();
const bannerClosed = __.MV3 && ref();
// Hidden in the editor, which fills the whole page
const showBanner = __.MV3 && computed(() => store.error && !store.title && !bannerClosed.value);
const numbers = computed(() =>
  store.numbers ||
  makeOptionsTabNumbers(store.scripts, store.removedScripts)
);

function updateContext() {
  const isScriptsTab = current.value.name === TAB_SCRIPTS;
  const { paths } = route;
  keyboardService.setContext('editScript', isScriptsTab && paths[1]);
  keyboardService.setContext('showRecycle', current.value.name === TAB_RECYCLE);
}
function openExtensionDetails() {
  chrome.tabs.update({ url: extensionDetailsUrl });
}
function switchTab(step) {
  const index = tabs.indexOf(current.value);
  const switchTo = tabs[(index + step + tabs.length) % tabs.length];
  setLocationHash(switchTo?.name || '');
}

if (__.MV3) {
  /* Re-check after the user comes back from chrome://extensions, so the banner
   * disappears as soon as "Allow User Scripts" is turned on. */
  addEventListener('pageshow', async () => {
    store.error = await sendCmdDirectly('GetInjectorError');
  });
  let /**@type{ResizeObserver}*/ resizeObserver;
  let /**@type{CSSStyleDeclaration}*/ bodyStyle;
  watch($banner, el => {
    if (el) {
      bodyStyle ||= document.body.style;
      resizeObserver ||= new ResizeObserver(([entry]) => {
        bodyStyle.setProperty('--banner-h', entry.target.offsetHeight + 'px');
      });
      resizeObserver.observe(el);
    } else if (resizeObserver) {
      bodyStyle.removeProperty('--banner-h');
      resizeObserver.disconnect();
      resizeObserver = null;
    }
  });
}

addEventListener('dragover', evt => {
  if (route.hash !== TAB_SETTINGS
    && /^application\/(zip|x-zip-compressed)$/.test(evt.dataTransfer.items[0]?.type)) {
    setLocationHash(TAB_SETTINGS);
  }
}, true);

// Speedup and deflicker for initial page load:
// skip rendering the aside when starting in the editor for a new script.
const [name, tabFunc] = route.paths;
const canRenderAside = ref(name !== TAB_SCRIPTS || tabFunc !== ROUTE_NEW_SCRIPT && !+tabFunc);

watchEffect(() => {
  const { title } = store;
  document.title = title ? `${title} - ${extName}` : extName;
});
watch(() => route.paths, () => {
  // First time showing the aside we need to tell v-if to keep it forever
  canRenderAside.value = true;
  updateContext();
});
onMounted(() => {
  const disposeList = [
    keyboardService.register('a-pageup', () => switchTab(-1), {
      condition: conditionNotEdit,
    }),
    keyboardService.register('a-pagedown', () => switchTab(1), {
      condition: conditionNotEdit,
    }),
  ];
  if (IS_FIREFOX && isMacintosh) disposeList.push(
    keyboardService.register('tab', () => handleTabNavigation(1)),
    keyboardService.register('s-tab', () => handleTabNavigation(-1)),
  );
  keyboardService.enable();
  updateContext();
  return () => {
    disposeList.forEach(dispose => {
      dispose();
    });
    keyboardService.disable();
  };
});
</script>

<style src="../style.css"></style>
