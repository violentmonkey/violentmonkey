<template>
  <!-- Keeping the keys inside so they don't trigger hotkeys of the script list -->
  <form ref="$el" class="modal-content backup-dialog" tabindex="-1"
        @submit.prevent="emit('submit')" @keydown.stop @keydown.esc="emit('close')">
    <h3 v-text="title"/>
    <div class="backup-dialog-body">
      <slot/>
    </div>
    <footer>
      <slot name="buttons"/>
    </footer>
  </form>
</template>

<script setup>
import { onMounted, ref } from 'vue';

defineProps({ title: String });
const emit = defineEmits(['close', 'submit']);
const $el = ref();

onMounted(() => $el.value.focus());
</script>

<style>
.backup-dialog {
  display: flex;
  flex-direction: column;
  box-sizing: border-box;
  width: 32rem;
  max-width: 100vw;
  max-height: 100vh;
  padding: 1.25rem 1.5rem;
  border-radius: 0 0 .5rem .5rem;
  box-shadow: 0 .25rem 1.5rem rgba(0, 0, 0, .3);
  text-align: left;
  outline: none;
  h3 {
    margin: 0 0 1rem;
  }
  &-body {
    display: flex;
    flex-direction: column;
    gap: .75rem;
    min-height: 0;
    overflow-y: auto;
  }
  &-options {
    display: flex;
    flex-wrap: wrap;
    gap: .25rem 1.5rem;
  }
  footer {
    display: flex;
    justify-content: flex-end;
    gap: .5rem;
    margin-top: 1.25rem;
    button {
      min-width: 5rem;
      height: 2rem;
      justify-content: center;
    }
  }
}
</style>
