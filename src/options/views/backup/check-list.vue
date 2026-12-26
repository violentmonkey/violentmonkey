<template>
  <details class="check-list" :open>
    <summary>
      <input type="checkbox" :title="i18n('labelSelectAll')" :aria-label="i18n('labelSelectAll')"
             :checked="model.length === items.length"
             :indeterminate.prop="!!model.length && model.length < items.length"
             @change="model = $event.target.checked ? items.map(({ id }) => id) : []">
      <span v-text="`${i18n('sideMenuScripts')} (${model.length} / ${items.length})`"/>
    </summary>
    <ul>
      <li v-for="{ id, name } in items" :key="id">
        <label>
          <input type="checkbox" :value="id" v-model="model">
          <span class="ellipsis" v-text="name" :title="name"/>
        </label>
      </li>
    </ul>
  </details>
</template>

<script setup>
import { i18n } from '@/common';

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
  summary {
    padding: .5rem .75rem;
    background: var(--fill-1);
    cursor: pointer;
    user-select: none;
    > input {
      margin: 0 .4rem;
      vertical-align: middle;
    }
    > span {
      vertical-align: middle;
    }
  }
  ul {
    max-height: 40vh;
    margin: 0;
    padding: .25rem 0;
    overflow-y: auto;
    list-style: none;
    border-top: 1px solid var(--fill-3);
  }
  label {
    display: flex;
    align-items: baseline;
    padding: .25rem .75rem;
    &:hover {
      background: var(--fill-1);
    }
  }
  label > span {
    flex: 1;
    min-width: 0;
    margin-left: .25rem;
  }
}
</style>
