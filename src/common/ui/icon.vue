<template>
  <svg class="icon" :viewBox="icon[0]" v-html="icon[1]" />
</template>

<script>
const requireIcon = require.context('@/resources/svg', false, /\.svg$/);
const loaded = { __proto__: null };
const load = name => (
  loaded[name] = requireIcon(`./${name}.svg`).match(/viewBox="([^"]*)"[^>]*>([^]*)<\/svg>/).slice(1)
);
</script>

<script setup>
import { computed } from 'vue';

const props = defineProps(['name']);
const icon = computed(() => loaded[props.name] || load(props.name));
</script>
