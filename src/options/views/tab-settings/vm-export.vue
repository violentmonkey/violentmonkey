<template>
  <div class="export flex-1">
    <div class="flex flex-wrap center-items mr-1c">
      <button v-text="i18n('buttonExportData')" @click="handleExport" :disabled="exporting"/>
      <setting-text name="exportNameTemplate" v-model="tpl" has-reset :has-save="false" :rows="1"
                    class="tpl flex flex-1 center-items ml-1c"/>
      <vm-date-info/>
      <span hidden v-text="fileName"/>
    </div>
    <div class="mt-1">
      <setting-check name="exportValues" :label="i18n('labelExportScriptData')" />
    </div>
  </div>
</template>

<script setup>
import { computed, ref } from 'vue';
import { formatDate } from '@/common/date';
import { downloadBlob } from '@/common/download';
import { sendCmdDirectly } from '@/common/messaging';
import options from '@/common/options';
import optionsDefaults from '@/common/options-defaults';
import { getScriptName } from '@/common/script';
import SettingCheck from '@/common/ui/setting-check';
import SettingText from '@/common/ui/setting-text';
import { vmZipEntryName, zipOrUnzip } from '@/common/zip';
import VmDateInfo from './vm-date-info';

const tpl = ref();
const exporting = ref(false);
const fileName = computed(() => tpl.value && `${
  formatDate(tpl.value.trim() || optionsDefaults.exportNameTemplate)
}.zip`);

async function handleExport() {
  try {
    exporting.value = true;
    downloadBlob(await exportData(), fileName.value);
  } finally {
    exporting.value = false;
  }
}

function normalizeFilename(name) {
  return name.replace(/[\\/:*?"<>|]/g, '-');
}

async function exportData() {
  const withValues = options.get('exportValues');
  const items = await sendCmdDirectly('ExportZip', {
    values: withValues,
  });
  const names = {};
  const vmScripts = {};
  const vmValues = {};
  const vm = {
    scripts: vmScripts,
    settings: options.get(),
  };
  const files = {};
  delete vm.settings.sync;
  if (withValues) vm.values = vmValues;
  for (const item of items) {
    const { code, values, /**@type{VMScript}*/...script } = item;
    let name = normalizeFilename(getScriptName(script));
    if (names[name]) {
      names[name] += 1;
      name = `${name}_${names[name]}`;
    } else names[name] = 1;
    const { position, uri, lastModified, lastUpdated } = script.props;
    const modDate = lastUpdated || lastModified;
    const info = {
      custom: script.custom,
      config: script.config,
      position,
      lastModified,
      lastUpdated,
    };
    if (values) {
      // `values` are related to scripts by `props.id` in Violentmonkey,
      // but by the global `props.uri` when exported.
      vmValues[uri] = values;
    }
    vmScripts[name] = info;
    files[`${name}.user.js`] = [
      code,
      modDate && { mtime: new Date(modDate) },
    ];
  }
  files[vmZipEntryName] = [JSON.stringify(vm, null, 2)]; // prettify to help users diff or view it
  return zipOrUnzip(files);
}
</script>

<style>
.export {
  .modal-content {
    width: 13rem;
  }
  .tpl {
    max-width: 30em;
    &:focus-within ~ [hidden] {
      display: initial;
    }
    textarea {
      height: auto;
      resize: none;
      white-space: nowrap;
      overflow: hidden;
      min-width: 10em;
    }
    button[disabled] { // Hide a disabled `reset` button
      display: none;
    }
  }
}
</style>
