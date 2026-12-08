import { i18n, initHooks } from '.';
import handlers from './handlers';
import { sendCmdDirectly } from './messaging';
import { deepEqual, forEachEntry, objectGet, objectSet } from './object';
import defaults from './options-defaults';

let options = {};
/** @type {{[key]: string]: Set<function>}} */
let onReady = { __proto__: null };
const get = key => options[key] ?? objectGet(options, key) ?? objectGet(defaults, key);
const { hook, fire } = initHooks();
const ready = (async () => {
  if (__.TEST) return;
  let res, ver, vBG;
  if (__.MV3 && (
    res = BGDATA.opts
  )) {
    await 0; // let the app attach its hooks
  } else {
    res = await sendCmdDirectly('GetAllOptions', null, { retry: true });
  }
  if (res) {
    [vBG, options] = !__.MV3 || Array.isArray(res) ? res : ['*', res];
    if (__.MV3
    && vBG !== (ver = __.VM_VER + __.VM_VER_COMMIT)
    && confirm(i18n('msgRestartToUpdate', [vBG, ver]))) {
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
