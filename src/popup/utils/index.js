import { reactive } from 'vue';

export const emptyStore = () => ({
  /** [top, frames] */
  [SCRIPTS]: [[], []],
  domain: '',
  injectionFailure: null,
  injectable: true,
});

export const store = reactive(emptyStore());

window.onresize = () => {
  /* The event fires if the popup is auto-sizable i.e. not a smartphone,
   * 600px is the hardcoded limit in API. */
  window.onresize = null;
  store.maxHeight = 600 / devicePixelRatio + 'px';
};
