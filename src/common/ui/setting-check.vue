<template>
  <label class="setting-check">
    <input type="checkbox" v-model="value" :disabled>
    <slot>
      <span v-text="label" />
    </slot>
  </label>
</template>

<script setup>
import { onBeforeUnmount, watch } from 'vue';
import options from '../options';
import hookSetting from '../hook-setting';

const props = defineProps({
  name: String,
  label: String,
  disabled: Boolean,
});
const value = defineModel({ type: Boolean });
const { name } = props;
if (name) {
  onBeforeUnmount(hookSetting(name, val => { value.value = val; }));
  watch(value, val => options.set(name, val));
}
</script>

<style>
.setting-check {
  display: inline-flex;
  flex-wrap: wrap;
  white-space: pre-wrap; /* preserving spaces in html */
  > :nth-child(2) {
    flex: 1 1 min-content; /* wrapping inside the label so it stays in the same row as [x] */
  }
  .vl-dropdown-menu & {
    width: max-content; /* CSS bug(?) workaround for absolutely positioned containers */
  }
}
</style>
