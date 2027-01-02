<template>
  <div v-if="status" class="import-status" role="status">
    <span v-text="i18n('msgImported', [allDone ? status.done : `${status.done} / ${status.total}`])"/>
    <span v-if="status.depsTotal && (status.running || status.depsDone < status.depsTotal)"
          v-text="i18n('msgLoadingDependency', [status.depsDone, status.depsTotal])"/>
    <a v-if="status.errors.length" class="btn-ghost has-error" tabindex="0"
       v-tooltip.bottom="i18n('buttonShowErrors')"
       @click="showImportErrors(status.errors)">
      <IconError class="icon"/>
      <span class="ml-1" v-text="status.errors.length"/>
    </a>
    <a v-if="status.canUndo" class="btn-ghost" tabindex="0"
       v-tooltip.bottom="i18n('confirmUndoImport')" @click="undoImport">
      <Icon name="undo"/>
      <span class="ml-1" v-text="i18n('buttonUndo')"/>
    </a>
    <a v-if="!status.running" class="btn-ghost ml-auto" tabindex="0"
       v-tooltip.bottom.end="i18n('buttonClose')" @click="closeImport">
      <IconClose class="icon"/>
    </a>
  </div>
</template>

<script setup>
import { computed } from 'vue';
import { i18n } from '@/common';
import Icon from '@/common/ui/icon';
import { vTooltip } from '@/common/ui/tooltip';
import IconError from '~icons/mdi/alert-circle';
import IconClose from '~icons/mdi/close';
import { showImportErrors } from '.';
import { closeImport, importStatus as status, undoImport } from './import';

const allDone = computed(() => status.value.done === status.value.total);
</script>

<style>
.import-status {
  display: flex;
  align-items: center;
  position: sticky;
  top: 4rem; // height of the header
  z-index: 999; // below the header and its menus
  min-height: 2.25rem;
  padding: 0 .5rem;
  background: var(--fill-0-5);
  border-bottom: 1px solid var(--fill-5);
  > span {
    padding: 0 .5rem;
  }
  > .btn-ghost {
    height: 1.75rem;
  }
  .ml-auto {
    margin-left: auto;
  }
  .has-error {
    color: var(--error-color);
  }
  @media (max-width: 640px) {
    top: 8rem; // the header is wrapped
  }
}
</style>
