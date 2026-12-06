<template>
  <div ref="$el" class="tab-settings" :data-show-advanced="settings.showAdvanced">
    <h1 v-text="i18n('labelSettings')"></h1>
    <section>
      <tooltip :content="i18n('labelGmDownloadViaApiHint')">
        <setting-check
          :name="kGmDownloadViaApi" :label="i18n('labelGmDownloadViaApi')" ref="$dlApi"
          :data-needs-grant="!store[kDownloads] && $dlApi?.value && !granting ? 1 : 0" />
        <button class="ml-1" v-text="i18n('labelGrantPermission')"
                @click="requestDownloadsPermission" />
      </tooltip>
      <div>
        <setting-check name="pageMenuCommands" :label="i18n('labelPageMenuCommands')"/>
      </div>
      <tooltip :content="i18n('labelHttpOnlyCookieHint')">
        <setting-check :name="kGmCookieHttpOnly">
          <span>{{
            i18n('labelHttpOnlyCookie')
          }} <ruby v-text="i18n('labelScriptOptionRequired')"/></span>
        </setting-check>
      </tooltip>
    </section>
    <section class="mb-1c">
      <h3 v-text="i18n('optionPopup')"/>
      <settings-popup/>
    </section>
    <section>
      <h3 v-text="i18n('menuFindScripts')"/>
      <p>
        <!-- eslint-disable-next-line vue/no-v-text-v-html-on-component -->
        <component v-for="(str, i) in i18n('descFindUrls').split(/<(\S+?)>/)" v-text="str"
                   :key="i" :is="i % 2 ? 'code' : 'span'"
        />
      </p>
      <setting-text :name="kFindUrls" has-reset/>
    </section>
    <section class="mb-1c">
      <h3 v-text="i18n('optionUpdate')"/>
      <div class="ml-2c flex flex-col">
        <label>
          <span v-text="i18n('labelUpdateSchedule')"/>
          <select class="ml-1" :value="updateMode" @change="onUpdateModeChange">
            <option value="disabled" v-text="i18n('labelUpdateDisabled')"/>
            <option value="daily" v-text="i18n('labelUpdateDaily')"/>
            <option value="custom" v-text="i18n('labelUpdateCustom')"/>
          </select>
        </label>
        <setting-cron v-if="updateMode === 'custom'" :name="kUpdateCron"/>
        <setting-check :name="kUpdateEnabledScriptsOnly"
                       :label="i18n('labelEnabledScriptsOnly')" />
      </div>
      <div class="ml-2c flex flex-col">
        <setting-check name="notifyUpdates" :label="i18n('labelNotifyUpdates')" />
        <setting-check name="notifyUpdatesGlobal" :label="i18n('labelNotifyUpdatesGlobal')" />
      </div>
    </section>
    <section class="mb-2c">
      <h3 v-text="i18n('labelBackupMaintenance')" :class="{bright: store.isEmpty === 1}"/>
      <vm-import></vm-import>
      <vm-export></vm-export>
      <hr>
      <vm-maintenance/>
    </section>
    <vm-sync></vm-sync>
    <vm-mcp/>
    <details v-for="(obj, key) in {showAdvanced: settings}" :key :open="obj[key]">
      <summary class="h3" @click.prevent="obj[key] = !obj[key]">
        <h2 v-text="i18n('labelAdvanced')" class="inline-block"/>
      </summary>
      <section class="mb-1c">
        <div>
          <label>
            <locale-group i18n-key="optionUiTheme">
              <select v-for="opt in ['uiTheme']" v-model="settings[opt]" :key="opt">
                <option v-for="(title, value) in items[opt]" :key="value"
                        :value v-text="title" />
              </select>
            </locale-group>
          </label>
        </div>
        <div class="ml-2c flex flex-col">
          <label>
            <span v-text="i18n('labelInjectionMode')"></span>
            <select v-for="opt in ['defaultInjectInto']" v-model="settings[opt]" :key="opt">
              <option v-for="(_, mode) in items[opt]" :key="mode" v-text="mode" />
            </select>
            <a class="ml-1" :href="VM_DOCS_INJECT_INTO" v-bind="EXTERNAL_LINK_PROPS" v-text="i18n('learnInjectionMode')"/>
          </label>
          <tooltip :content="i18n('labelXhrInjectHint')" align="start">
            <setting-check name="xhrInject">
              <span v-text="i18n('labelXhrInject', '<page>')"/>
              <ruby v-text="i18n('labelXhrInjectNote')" class="ml-1"/>
            </setting-check>
          </tooltip>
          <tooltip :content="i18n('labelFastInjectHint')" align="start">
            <setting-check name="ffInject" :label="i18n('labelFastInject', '<page>')"
                           :disabled="!CAN_FAST_INJECT"/>
          </tooltip>
          <tooltip :content="i18n('labelFirefoxPatchCspHint', ['<page>', '<wrappedJSObject>'])" align="start">
            <setting-check name="ffCsp" :label="i18n('labelFirefoxPatchCsp')"/>
          </tooltip>
        </div>
        <div class="flex flex-col" style="align-items: flex-start">
          <locale-group i18n-key="labelExposeStatus">
            <setting-check v-for="([key, host]) in expose" :key="host"
                           :name="`expose.${key}`" class="ml-2 mr-1c">
              <span v-text="host" />
              <a :href="`https://${host}`" v-bind="EXTERNAL_LINK_PROPS">&nearr;</a>
            </setting-check>
          </locale-group>
        </div>
        <setting-check name="helpForLocalFile" :label="i18n('helpForLocalFile')"/>
      </section>

      <vm-editor />

      <section>
        <h3 v-text="i18n('labelScriptTemplate')"/>
        <p>
          <!-- eslint-disable-next-line vue/no-v-text-v-html-on-component -->
          <component v-for="(str, i) in i18n('descScriptTemplate').split(/<(\S+?)>/)" v-text="str"
                     :key="i" :is="i % 2 ? 'code' : 'span'"
          /> <vm-date-info/><!--DANGER! Using the same line to preserve the space-->
        </p>
        <setting-text :name="kScriptTemplate" has-reset/>
      </section>

      <vm-blacklist />

      <section>
        <h3 v-text="i18n('labelCustomCSS')"/>
        <p v-html="i18n('descCustomCSS')"/>
        <setting-text name="customCSS"/>
      </section>
    </details>
  </div>
</template>

<script>
import { i18n } from '@/common';
import browser from '@/common/browser';
import { kDownloads, KNOWN_INJECT_INTO, VM_DOCS_INJECT_INTO } from '@/common/consts';
import options from '@/common/options';
import {
  kFindUrls, kGmCookieHttpOnly, kGmDownloadViaApi, kScriptTemplate, kUpdateCron,
  kUpdateEnabledScriptsOnly,
} from '@/common/options-defaults';
import { keyboardService } from '@/common/keyboard';
import { EXTERNAL_LINK_PROPS, focusMe, getActiveElement } from '@/common/ui';
import { hookSettingsForUI } from '@/common/ui/util';
import { store } from '@/options/utils';

const items = {
  defaultInjectInto: { ...KNOWN_INJECT_INTO },
  showAdvanced: value => value,
  uiTheme: {
    '': i18n('optionUiThemeAuto'),
    dark: i18n('optionUiThemeDark'),
    light: i18n('optionUiThemeLight'),
  },
  xhrInject: value => value,
  [kGmDownloadViaApi]: value => value,
};
const ctrlS = () => getActiveElement().dispatchEvent(new Event('ctrl-s'));
const CAN_FAST_INJECT = __.MV3 || browser.contentScripts;
</script>

<script setup>
import { noop, sendCmdDirectly } from '@/common';
import { DEFAULT_UPDATE_CRON } from '@/common/cron';
import { onActivated, onDeactivated, reactive, ref, watch } from 'vue';
import Tooltip from '@/common/ui/tooltip';
import LocaleGroup from '@/common/ui/locale-group';
import SettingCheck from '@/common/ui/setting-check';
import SettingCron from '@/common/ui/setting-cron.vue';
import SettingText from '@/common/ui/setting-text';
import SettingsPopup from '@/common/ui/settings-popup.vue';
import VmImport from './vm-import';
import VmExport from './vm-export';
import VmMaintenance from './vm-maintenance';
import VmSync from './vm-sync';
import VmMcp from './vm-mcp';
import VmEditor from './vm-editor';
import VmBlacklist from './vm-blacklist';
import VmDateInfo from './vm-date-info';
import { kbdTypable } from '@/common/keyboard';
import hookSetting from '@/common/hook-setting';

const $el = ref();
const $dlApi = ref();
const granting = ref();
const settings = reactive({});
const expose = ref();
const updateMode = ref('disabled');
let revokers;
let dlApiInput;

onActivated(() => {
  focusMe($el.value);
  revokers = [
    keyboardService.register('ctrlcmd-KeyS', ctrlS, { condition: kbdTypable }),
    ...hookSettingsForUI(items, settings, watch, 50),
    hookSetting(kUpdateCron, value => {
      const schedule = value || '';
      updateMode.value = !schedule ? 'disabled'
        : schedule === DEFAULT_UPDATE_CRON ? 'daily' : 'custom';
    }),
  ];
  expose.value = Object.keys(options.get(EXPOSE)).map(k => [k, decodeURIComponent(k)]);
  // TODO: find out why using @click on <setting-check> fires twice
  dlApiInput = $dlApi.value.$input;
  dlApiInput.onclick = requestDownloadsPermission;
});
onDeactivated(() => {
  revokers.forEach(r => r());
  revokers = null;
});
function onUpdateModeChange({ target: { value } }) {
  updateMode.value = value;
  if (value === 'disabled') options.set(kUpdateCron, '');
  else if (value === 'daily') options.set(kUpdateCron, DEFAULT_UPDATE_CRON);
}
async function requestDownloadsPermission() {
  if (dlApiInput.checked) {
    granting.value = true;
    store[kDownloads] ||= await browser.permissions.request({
      permissions: [kDownloads]
    }).catch(noop);
    granting.value = false;
    if (!__.MV3 && !browser.permissions.onAdded) {
      sendCmdDirectly('SetPermissions', { [kDownloads]: store[kDownloads] });
    }
  }
}
</script>

<style>
@import '../../vars.css';

.tab-settings {
  overflow-y: auto;
  input[type="number"] {
    width: 3.5em;
    padding-left: .25em;
  }
  h1 {
    margin-top: 0;
  }
  summary.h3 {
    cursor: pointer;
    margin-bottom: calc($tabPadTopY / 2) !important;
    padding-left: calc($tabPadX / 2);
    > * {
      margin: 0;
    }
    user-select: none;
    &:focus > *,
    &:hover > * {
      text-decoration: underline;
    }
  }
  [open] .h3 {
    margin-top: $tabPadTopY !important;
  }
  ruby {
    color: var(--fill-8);
  }
  .icon {
    width: 16px;
    height: 16px;
    fill: var(--fg);
  }
  section {
    display: flex;
    flex-flow: column;
    > .flex-col > *,
    > :not(h3):not([class*="flex"]):not(.setting-text) {
      align-self: flex-start;
    }
  }
  [data-needs-grant="1"] {
    text-decoration: line-through;
  }
  [data-needs-grant="0"] + button {
    display: none;
  }
}
</style>
