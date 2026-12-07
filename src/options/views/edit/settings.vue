<template>
  <div class="edit-settings">
    <h4 v-text="i18n('editLabelSettings')"></h4>
    <div class="mb-2">
      <label>
        <input type="checkbox" v-model="config.enabled">
        <span v-text="i18n('buttonEnable')"/>
      </label>
    </div>
    <div class="mb-2">
      <label>
        <component class="icon" style="margin: 0 -2px"
                   :is="config[INCOGNITO] !== '0' ? IconIncognito : IconIncognitoOff"
                   :class="{ unset: !config[INCOGNITO] }"/>
        <select v-model="config[INCOGNITO]" :disabled="readOnly" style="border: none">
          <option value="" v-text="INCOGNITO_TITLES[2]"/>
          <option value="1" v-text="INCOGNITO_TITLES[1]"/>
          <option value="0" v-text="INCOGNITO_TITLES[0]"/>
        </select>
      </label>
    </div>
    <VMSettingsUpdate v-bind="{script}" class="mb-2"/>
    <div class="mb-2" v-if="hasGmCookie || config.httpOnly">
      <label>
        <input type="checkbox" v-model="config.httpOnly">
        <tooltip :content="i18n('labelHttpOnlyCookieHint')">{{
          i18n('labelHttpOnlyCookie') + $httpOnlyGlobal
        }}</tooltip>
      </label>
    </div>
    <h4>{{i18n('editLabelMeta')}}
      <a :href="VM_HOME + '/api/metadata-block'" class="ml-1" target="_blank">
        <icon name="info"/>
      </a>
    </h4>
    <dl class="grid3">
      <dd>
        <code>@run-at</code>
      </dd>
      <dd>
        <p v-text="i18n('labelRunAt')"/>
      </dd>
      <dd>
        <select v-model="custom.runAt" :disabled="readOnly">
          <option value="" v-text="i18n('labelRunAtDefault')"></option>
          <option value="document-start">document-start</option>
          <option value="document-body">document-body</option>
          <option value="document-end">document-end</option>
          <option value="document-idle">document-idle</option>
        </select>
      </dd>
      <dd>
        <code>@<s style="color: var(--fill-6)">no</s>frames</code>
      </dd>
      <dd>
        <p v-text="i18n('labelNoFrames')"/>
      </dd>
      <dd>
        <select v-model="custom.noframes" :disabled="readOnly">
          <option value="" v-text="i18n('labelRunAtDefault')"/>
          <option value="0" v-text="i18n('genericOn')"/>
          <option value="1" v-text="i18n('genericOff')"/>
        </select>
      </dd>
      <dd>
        <code>@top-level-await</code>
      </dd>
      <dd>
        <locale-group i18n-key="labelTopLevelAwait"><code>await</code></locale-group>
      </dd>
      <dd>
        <select v-model="custom.topLevelAwait" :disabled="readOnly">
          <option value="" v-text="i18n('labelRunAtDefault')"/>
          <option value="1" v-text="i18n('genericOn')"/>
          <option value="0" v-text="i18n('genericOff')"/>
        </select>
      </dd>
      <dd>
        <code>@inject-into</code>
      </dd>
      <dd>
        <p v-text="i18n('labelInjectionMode')"/>
      </dd>
      <dd>
        <select v-model="custom.injectInto" :disabled="readOnly">
          <option value="" v-text="i18n('labelRunAtDefault')"/>
          <option v-for="(_, mode) in KII" :key="mode" v-text="mode" />
        </select>
      </dd>
      <template v-for="([ name, label ]) in textInputs" :key="name">
        <dd>
          <code v-text="`@${name}`"/>
        </dd>
        <dd>
          <p v-text="label"/>
        </dd>
        <dd class="w-100">
          <input type="text" v-model="custom[name]" :placeholder="placeholders[name]" :disabled="readOnly">
        </dd>
      </template>
    </dl>
    <dl class="grid2">
      <template v-for="([ name, orig, labelA, code, labelB ]) in textAreas" :key="name">
        <dd>
          <p>
            <span v-text="labelA"/>
            <code v-text="code"/>
            <span v-text="labelB"/>
            <span :data-num="(custom[name].match(/^(?=[\t ]*\S)/gm) || []).length"/>
          </p>
          <label>
            <input type="checkbox" v-model="custom[orig]" :disabled="readOnly">
            <span v-text="i18n('labelKeepOriginal')"/>
          </label>
        </dd>
        <dd>
          <textarea v-model="custom[name]" spellcheck="false" :rows="calcRows(custom[name])"
                    :disabled="readOnly" :data-area="name" />
          <template v-if="name === kTag">
            <button v-if="!store.tags" @click="onTagsFocused">...</button>
            <span v-else @click="onTagClicked" class="mr-1c flex flex-wrap">
              <a v-for="tag in store.tags" :key="tag" v-text="tag" tabindex="0" class="ellipsis"/>
            </span>
          </template>
        </dd>
      </template>
    </dl>
    <div class="flex flex-wrap mr-1c">
      <span v-text="i18n('labelComment')" />
      <textarea v-model="custom[kComment]" :rows="calcRows(custom[kComment])" />
    </div>
  </div>
</template>

<script setup>
import { computed, nextTick, onActivated, onDeactivated, ref, shallowRef } from 'vue';
import Icon from '@/common/ui/icon.vue';
import IconIncognito from '~icons/mdi/incognito';
import IconIncognitoOff from '~icons/mdi/incognito-off';
import LocaleGroup from '@/common/ui/locale-group.vue';
import Tooltip from '@/common/ui/tooltip';
import { i18n } from '@/common';
import { ESC_STR_RE, INCOGNITO, KNOWN_INJECT_INTO, kOrigTag, kTag, VM_HOME } from '@/common/consts';
import hookSetting from '@/common/hook-setting';
import { objectPick } from '@/common/object';
import { kGmCookieHttpOnly } from '@/common/options-defaults';
import { getScriptHome } from '@/common/script';
import VMSettingsUpdate from './settings-update';
import {
  kDownloadURL, kExclude, kExcludeMatch, kHomepageURL, kIcon, kInclude, kMatch, kName, kOrigExclude,
  kOrigExcludeMatch, kOrigInclude, kOrigMatch, kUpdateURL, kComment,
  store, updateTags, INCOGNITO_TITLES,
} from '../../utils';

const props = defineProps({
  script: Object,
  readOnly: Boolean,
});
const KII = shallowRef(KNOWN_INJECT_INTO);

const highlightMetaKeys = str => str.match(/^(.*?)(@[-a-z]+)(.*)/)?.slice(1) || [str, '', ''];
const config = computed(() => props.script.config);
const custom = computed(() => props.script.custom);
const hasGmCookie = computed(() => {
  const { grant } = props.script.meta;
  return grant.includes('GM_cookie') || grant.includes('GM.cookie');
});
const $httpOnlyGlobal = ref('');
const placeholders = computed(() => {
  const { script } = props;
  const { meta } = script;
  return {
    ...objectPick(meta, [kIcon, kName]),
    [kHomepageURL]: getScriptHome(script),
    [kUpdateURL]: meta[kUpdateURL] || i18n('hintUseDownloadURL'),
    [kDownloadURL]: meta[kDownloadURL] || script.custom.lastInstallURL,
  };
});
const textInputs = [
  [kName, i18n('labelName')],
  [kHomepageURL, i18n('labelHomepageURL')],
  [kUpdateURL, i18n('labelUpdateURL')],
  [kDownloadURL, i18n('labelDownloadURL')],
  [kIcon, i18n('labelIconURL')],
];
const textAreas = [
  [kInclude, kOrigInclude, ...highlightMetaKeys(i18n('labelInclude'))],
  [kMatch, kOrigMatch, ...highlightMetaKeys(i18n('labelMatch'))],
  [kExclude, kOrigExclude, ...highlightMetaKeys(i18n('labelExclude'))],
  [kExcludeMatch, kOrigExcludeMatch, ...highlightMetaKeys(i18n('labelExcludeMatch'))],
  [kTag, kOrigTag, ...highlightMetaKeys(i18n('labelTags'))],
];

let revokers;
/** @type {HTMLTextAreaElement} */
let tagsInput;

onActivated(() => {
  revokers = [
    hookSetting(kGmCookieHttpOnly, val => {
      $httpOnlyGlobal.value = val ? ''
        : '\n' + i18n('labelScriptOptionRequiredGlobal');
    }),
  ];
  if (!tagsInput) {
    tagsInput = document.querySelector(`[data-area="${kTag}"]`);
    tagsInput.onfocus = onTagsFocused;
  }
});
onDeactivated(() => {
  revokers.forEach(r => r());
  revokers = null;
});

function onTagClicked({ target }) {
  if (target.tagName !== 'A') return;
  const obj = props.script.custom;
  const tag = target.textContent;
  /** @type {string} */
  let text = obj[kTag];
  let pos = text.includes(tag)
    ? text.search(RegExp(`^\\s*${(tag.replace(ESC_STR_RE, '\\$&'))}\\s*$`, 'm'))
    : -1;
  if (pos < 0) {
    if (text && !text.endsWith('\n')) text += '\n';
    obj[kTag] = text + tag;
    pos = text.length;
  }
  tagsInput.focus();
  nextTick(() => tagsInput.setSelectionRange(pos, pos));
}

function onTagsFocused() {
  if (!store.tags) updateTags();
}
</script>

<style>
$leftColWidth: 12rem;
.edit-settings {
  &.edit-body { // using 2 classes to ensure we override .edit-body in index.vue
    $GAP: 4rem;
    $PAD: 2rem;
    column-width: calc((1920px - $GAP - $PAD * 2) / 2);
    column-gap: $GAP;
    padding-left: $PAD;
    padding-right: $PAD;
  }
  h4 {
    margin: 2em 0 1em;
  }
  dl {
    $GAP: 1em;
    display: grid;
    break-inside: avoid;
    gap: $GAP;
    &.grid2 {
      grid-template-columns: max-content minmax(0, 1fr);
    }
    &.grid3 {
      grid-template-columns: max-content max-content 1fr;
    }
    + dl {
      margin-top: $GAP;
    }
    input[type=checkbox] + span {
      user-select: none;
    }
    .w-100 input[type=text] {
      width: 100%;
    }
  }
  code {
    background: none;
    font-weight: bold;
  }
  svg {
    width: 16px;
    height: 16px;
    vertical-align: text-bottom;
  }
  .tags {
    a:hover {
      text-decoration: underline;
    }
    button {
      line-height: normal; /* to preserve height when <button> is removed */
    }
  }
}
</style>
