<template>
  <backup-dialog :title="i18n('buttonImportData')" @submit="emit('close')" @close="emit('close')">
    <div class="import-errors">
      <div v-for="({ type, name, text }, i) in errors" :key="i" :data-type="type">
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
  /** @type {{ text: string, name: string, type: string }[]} */
  errors: Array,
});
const emit = defineEmits(['close']);
</script>

<style>
.import-errors {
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
  [data-type="critical"] {
    color: #fff;
    background-color: red;
    font-weight: bold;
  }
  [data-type="script"] {
    color: red;
  }
  @media (prefers-color-scheme: dark) {
    color: #a83;
  }
}
</style>
