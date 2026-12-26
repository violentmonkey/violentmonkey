<template>
  <details class="check-list" :open>
    <summary>
      <input type="checkbox" :title="i18n('labelSelectAll')" :aria-label="i18n('labelSelectAll')"
             :checked="model.length === items.length"
             :indeterminate.prop="!!model.length && model.length < items.length"
             @change="model = $event.target.checked ? items.map(({ id }) => id) : []">
      <span v-text="`${i18n('sideMenuScripts')} (${model.length} / ${items.length})`"/>
      <IconChevron class="icon"/>
    </summary>
    <div>
      <label v-for="{ id, name } in items" :key="id">
        <input type="checkbox" :value="id" v-model="model">
        <span class="ellipsis" v-text="name" :title="name"/>
      </label>
    </div>
  </details>
</template>

<script setup>
import { i18n } from '@/common';
import IconChevron from '~icons/mdi/chevron-down';

defineProps({
  /** @type {{ id: string | number, name: string }[]} */
  items: Array,
  /** Whether the list is initially expanded */
  open: Boolean,
});
/** ids of the checked items */
const model = defineModel({ type: Array });
</script>

<style>
.check-list {
  flex-shrink: 0;
  border: 1px solid var(--fill-3);
  border-radius: .25rem;
  summary,
  label {
    display: flex; // also hides the native marker of summary
    align-items: center;
    gap: .4rem;
    padding: .25rem .75rem;
    > input {
      margin: 0;
    }
    > span {
      flex: 1;
      min-width: 0;
    }
  }
  summary {
    padding-block: .5rem;
    background: var(--fill-1);
    cursor: pointer;
    user-select: none;
    > .icon {
      transition: transform .25s;
      @media (prefers-reduced-motion: reduce) {
        transition: none;
      }
    }
  }
  &[open] > summary > .icon {
    transform: rotate(180deg);
  }
  > div {
    max-height: 40vh;
    padding: .25rem 0;
    overflow-y: auto;
    border-top: 1px solid var(--fill-3);
  }
  label:hover {
    background: var(--fill-1);
  }
}
</style>
