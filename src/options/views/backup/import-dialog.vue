<template>
  <backup-dialog :title="i18n('buttonImportData')" @submit="onSubmit" @close="emit('close')">
    <div class="subtle" style="overflow-wrap: anywhere" v-text="backup.file.name"/>
    <check-list v-if="items.length" :items open v-model="selected"/>
    <div class="backup-dialog-options">
      <setting-check name="importScriptData" :label="i18n('labelImportScriptData')"/>
      <setting-check name="importSettings" :label="i18n('labelImportSettings')"
                     v-model="withSettings" :disabled="!backup.vm.settings"/>
    </div>
    <template #buttons>
      <button type="submit" v-text="i18n('buttonOK')"
              :disabled="!!store.batch || !selected.length && !(withSettings && backup.vm.settings)"/>
      <button type="button" v-text="i18n('buttonCancel')" @click="emit('close')"/>
    </template>
  </backup-dialog>
</template>

<script setup>
import { ref } from 'vue';
import { i18n } from '@/common';
import SettingCheck from '@/common/ui/setting-check';
import { kUserJs } from '@/common/zip';
import { store } from '../../utils';
import BackupDialog from './dialog';
import CheckList from './check-list';
import { startImport } from './import';

const props = defineProps({
  backup: Object,
});
const emit = defineEmits(['close']);
const withSettings = ref();
const items = [...props.backup.scriptTimes.keys()]
  .map(id => ({ id, name: id.slice(0, -kUserJs.length) }));
const selected = ref(items.map(({ id }) => id));
let submitted;

function onSubmit() {
  if (submitted) return; // the dialog is still shown while it's fading out
  submitted = true;
  startImport(props.backup, selected.value);
  emit('close');
}
</script>
