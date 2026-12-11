<template>
  <svg class="icon"><use :xlink:href="`#${loaded[name] ? name : load(name)}`" /></svg>
</template>

<script>
const requireIcon = require.context('@/resources/svg', false, /\.svg$/);
// TODO: compile svg to font during build
const load = name => (
  requireIcon(`./${name}.svg`),
  loaded[name] = 1,
  name
);
const loaded = { __proto__: null };
</script>

<script setup>
defineProps(['name']);
</script>
