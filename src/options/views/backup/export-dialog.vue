<template>
  <backup-dialog :title="i18n('buttonExportData')" @submit="handleExport" @close="emit('close')">
    <div class="export-name">
      <div class="flex center-items">
        <setting-text name="exportNameTemplate" v-model="tpl" has-reset :has-save="false" :rows="1"
                      class="flex flex-1 center-items mr-1"/>
        <vm-date-info/>
      </div>
      <small class="subtle" v-text="fileName"/>
    </div>
    <div class="backup-dialog-options">
      <setting-check name="exportValues" :label="i18n('labelExportScriptData')"/>
      <setting-check name="exportSettings" :label="i18n('labelExportSettings')"/>
    </div>
    <check-list :items v-model="selected"/>
    <template #buttons>
      <button type="submit" v-text="i18n('buttonOK')" :disabled="exporting || !selected.length"/>
      <button type="button" v-text="i18n('buttonCancel')" @click="emit('close')"/>
    </template>
  </backup-dialog>
</template>

<script setup>
import { computed, ref } from 'vue';
import { i18n } from '@/common';
import { formatDate } from '@/common/date';
import { downloadBlob } from '@/common/download';
import { sendCmdDirectly } from '@/common/messaging';
import options from '@/common/options';
import optionsDefaults from '@/common/options-defaults';
import { getScriptName } from '@/common/script';
import SettingCheck from '@/common/ui/setting-check';
import SettingText from '@/common/ui/setting-text';
import { vmZipEntryName, zipOrUnzip } from '@/common/zip';
import VmDateInfo from '../tab-settings/vm-date-info';
import BackupDialog from './dialog';
import CheckList from './check-list';

const props = defineProps({
  /** @type {UIScript[]} */
  scripts: Array,
});
const emit = defineEmits(['close']);
const items = props.scripts.map(({ props: { id }, $cache: { name } }) => ({ id, name }));
const selected = ref(items.map(({ id }) => id));
const tpl = ref();
const exporting = ref(false);
const fileName = computed(() => tpl.value && `${
  formatDate(tpl.value.trim() || optionsDefaults.exportNameTemplate)
}.zip`);

async function handleExport() {
  try {
    exporting.value = true;
    downloadBlob(await exportData(), fileName.value);
    emit('close');
  } finally {
    exporting.value = false;
  }
}

function normalizeFilename(name) {
  return name.replace(/[\\/:*?"<>|]/g, '-');
}

async function exportData() {
  const withValues = options.get('exportValues');
  const exported = await sendCmdDirectly('ExportZip', {
    ids: selected.value,
    values: withValues,
  });
  const names = {};
  const vmScripts = {};
  const vmValues = {};
  const vm = {
    scripts: vmScripts,
  };
  const files = {};
  if (options.get('exportSettings')) {
    vm.settings = options.get();
    delete vm.settings.sync;
  }
  if (withValues) vm.values = vmValues;
  for (const item of exported) {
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
.export-name {
  textarea {
    flex: 1;
    height: auto;
    min-width: 0;
    resize: none;
    white-space: nowrap;
    overflow: hidden;
  }
  button[disabled] { // Hide a disabled `reset` button
    display: none;
  }
  small {
    display: block;
    margin-top: .25rem;
    overflow-wrap: anywhere;
  }
}
</style>
