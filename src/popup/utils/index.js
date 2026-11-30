import { reactive } from 'vue';

export const emptyStore = () => ({
  /** [top, frames] */
  [SCRIPTS]: [[], []],
  domain: '',
  injectionFailure: null,
  injectable: true,
});

export const store = reactive(emptyStore());
