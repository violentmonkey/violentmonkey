<template>
  <div class="message modal-content">
    <div class="message-body">
      <p v-for="text in message.text.split('\n\n')" :key="text" v-text="text"/>
    </div>
    <form v-if="message.buttons" @submit.prevent ref="refForm">
      <!-- eslint-disable vue/no-mutating-props -->
      <input
        class="mb-1"
        type="text"
        v-if="message.input !== false"
        v-model="message.input"
      />
      <!-- eslint-enable vue/no-mutating-props -->
      <div class="mr-1c">
        <button
          v-for="({text, type, onClick, ...extras}, index) in message.buttons"
          :key="index"
          :type="type || 'button'"
          v-text="text"
          v-bind="extras"
          @click="onButtonClick(onClick)"
        />
      </div>
    </form>
  </div>
</template>

<script>
import { hasKeyModifiers } from '@/common/ui/index';

const dismissers = [];

addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && dismissers.length && !hasKeyModifiers(e)) {
    e.stopImmediatePropagation();
    dismissers.pop()();
  }
}, true);
</script>

<script setup>
import { nextTick, onMounted, ref } from 'vue';

const props = defineProps(['message']);
const emit = defineEmits(['dismiss']);
const refForm = ref();
const dismiss = () => {
  dismissers.length = 0;
  emit('dismiss');
};
const onButtonClick = onClick => {
  if (onClick) {
    if (onClick(props.message.input) !== false) dismiss();
  }
};
const onBackdropClick = () => {
  const cb = props.message.onBackdropClick;
  if (cb && cb() !== false) dismiss();
};

onMounted(() => {
  const el = refForm.value?.querySelector('input, button');
  if (el) nextTick(() => el.focus());
  dismissers.push(dismiss);
  return () => {
    const i = dismissers.indexOf(dismiss);
    if (i >= 0) dismissers.splice(i, 1);
  };
});

defineExpose({
  onBackdropClick,
});
</script>

<style>
.message {
  max-width: 50vw;
  white-space: pre-wrap;
  overflow-wrap: break-word;
  border-bottom-left-radius: .2rem;
  border-bottom-right-radius: .2rem;
  box-shadow: 0 0 .2rem rgba(0,0,0,.2);
  input {
    width: 100%;
  }
  &-body {
    > p {
      margin-bottom: 1em;
      &:first-child:not(:only-child) {
        font-weight: bold;
      }
      &:not(:first-child) {
        text-align: left;
      }
    }
  }
}
</style>
