<template>
  <backup-dialog :title="i18n('buttonImportData')" @submit="emit('close')" @close="emit('close')">
    <div class="import-errors">
      <div v-for="({ name, text }, i) in errors" :key="i">
        <span v-text="name" v-if="name"/>
        <span v-text="text"/>
      </div>
    </div>
    <template #buttons>
      <button type="submit" v-text="i18n('buttonClose')"/>
    </template>
  </backup-dialog>
</template>

<script setup>
import { i18n } from '@/common';
import BackupDialog from './dialog';

defineProps({
  /** @type {{ text: string, name: string }[]} */
  errors: Array,
});
const emit = defineEmits(['close']);
</script>

<style>
.import-errors {
  white-space: pre-wrap;
  font-size: 90%;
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
}
</style>
