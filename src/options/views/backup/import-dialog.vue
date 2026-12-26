<template>
  <backup-dialog :title="i18n('buttonImportData')" @submit="onSubmit" @close="running || emit('close')">
    <template v-if="!reports.length">
      <div class="subtle" style="overflow-wrap: anywhere" v-text="backup.file.name"/>
      <check-list v-if="items.length" :items open v-model="selected"/>
      <div class="backup-dialog-options">
        <setting-check name="importScriptData" :label="i18n('labelImportScriptData')"/>
        <setting-check name="importSettings" :label="i18n('labelImportSettings')"
                       v-model="withSettings" :disabled="!backup.vm.settings"/>
      </div>
    </template>
    <div v-else class="import-report">
      <div v-for="({ type, name, text }, i) in reports" :key="i" :data-type="type">
        <span v-text="name" v-if="name" :title="name"/>
        <span v-text="text" :title="text"/>
      </div>
    </div>
    <template #buttons>
      <template v-if="!reports.length">
        <button type="submit" v-text="i18n('buttonOK')"
                :disabled="!!store.batch || !selected.length && !(withSettings && backup.vm.settings)"/>
        <button type="button" v-text="i18n('buttonCancel')" @click="emit('close')"/>
      </template>
      <template v-else>
        <button type="button" v-text="i18n('buttonClose')" :disabled="running" @click="emit('close')"/>
        <button type="button" v-text="i18n('buttonUndo')" v-if="imported" class="has-error"
                :title="i18n('confirmUndoImport')" @click="onUndo"/>
      </template>
    </template>
  </backup-dialog>
</template>

<script setup>
import { reactive, ref } from 'vue';
import { i18n } from '@/common';
import SettingCheck from '@/common/ui/setting-check';
import { kUserJs } from '@/common/zip';
import { runInBatch, store } from '../../utils';
import BackupDialog from './dialog';
import CheckList from './check-list';
import { importBackup, undoImport } from './import';

const props = defineProps({
  backup: Object,
  /** Reactive props for the backdrop of Modal */
  backdrop: Object,
});
const emit = defineEmits(['close']);
const reports = reactive([]);
const running = ref(false);
const imported = ref();
const withSettings = ref();
const items = [...props.backup.scriptTimes.keys()]
  .map(id => ({ id, name: id.slice(0, -kUserJs.length) }));
const selected = ref(items.map(({ id }) => id));

async function onSubmit() {
  if (running.value || reports.length) return;
  running.value = true;
  // eslint-disable-next-line vue/no-mutating-props
  props.backdrop.close = false;
  await runInBatch(async () => {
    imported.value = await importBackup(props.backup, selected.value, reports);
  });
  // eslint-disable-next-line vue/no-mutating-props
  props.backdrop.close = true;
  running.value = false;
}
async function onUndo() {
  if (await undoImport()) emit('close');
}
</script>

<style>
.import-report {
  white-space: pre-wrap;
  font-size: 90%;
  color: #c80;
  > div {
    display: flex;
    gap: 1em;
    min-height: 1.5em;
    padding: 1px .5em 3px;
  }
  span {
    flex: 1;
    min-width: 0;
    overflow-wrap: anywhere;
  }
  // The progress changes constantly so it must not affect the layout
  [data-type="info"] > span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  [data-type="critical"] {
    color: #fff;
    background-color: red;
    font-weight: bold;
  }
  [data-type="script"] {
    color: red;
  }
  [data-type="info"] {
    color: blue;
  }
  @media (prefers-color-scheme: dark) {
    color: #a83;
    [data-type="info"] {
      color: #fff;
    }
  }
}
</style>
