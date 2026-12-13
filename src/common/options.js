import { i18n, initHooks } from '.';
import { BGDATA } from './consts';
import handlers from './handlers';
import { sendCmdDirectly } from './messaging';
import { deepEqual, forEachEntry, objectGet, objectSet } from './object';
import defaults from './options-defaults';

let options = {};
/** @type {{[key]: string]: Set<function>}} */
let onReady = { __proto__: null };
export const bgData = __.MV3 && global[BGDATA] || {};
const get = key => options[key] ?? objectGet(options, key) ?? objectGet(defaults, key);
const { hook, fire } = initHooks();
const ready = (async () => {
  if (__.TEST) return;
  let res, ver, bgVer;
  if (__.MV3 && (
    res = bgData.cfg
  )) {
    await 0; // let the app attach its hooks
  } else {
    res = await sendCmdDirectly('GetAllOptions', null, { retry: true });
  }
  if (res) {
    // MV3 may fail to restart an SW on update, crbug.com/578562493, so we check explicitly, also
    // checking for array as the user may have had an old VM that sent just the `options` object.
    [options, res, bgVer] = __.MV3 && !Array.isArray(res) ? [res] : res;
    options = { ...defaults, ...options }; // bg options omits default values
    IS_FIREFOX_MV2 = res || NaN; // eslint-disable-line no-global-assign
    if (__.MV3
    && bgVer !== (ver = __.VM_VER + __.VM_VER_COMMIT)
    && confirm(i18n('msgRestartToUpdate', [bgVer || '?', ver]))) {
      chrome.runtime.reload();
      close();
    }
    Object.setPrototypeOf(options, null);
    fire(options);
    for (const key in onReady) {
      for (const fn of onReady[key]) {
        fn(key ? get(key) : options);
      }
    }
    onReady = null;
  }
})();

Object.assign(handlers, {
  UpdateOptions: update,
});

export default {
  get,
  ready,
  hook,
  update,
  set(key, value) {
    if (deepEqual(value, get(key))) return;
    // the updated options object will be propagated from the background script after a pause
    // so meanwhile the local code should be able to see the new value using options.get()
    objectSet(options, key, value);
    return sendCmdDirectly('SetOptions', { [key]: value });
  },
  onReady(fn, key) {
    if (onReady) {
      (onReady[key || ''] ||= new Set()).add(fn);
    } else {
      fn(key ? get(key) : options);
    }
  },
};

function update(data) {
  // Keys in `data` may be { flattened.like.this: 'foo' }
  const expandedData = {};
  data::forEachEntry(([key, value]) => {
    objectSet(options, key, value);
    objectSet(expandedData, key, value);
  });
  fire(expandedData);
}
