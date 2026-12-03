import { i18n, initHooks } from '.';
import handlers from './handlers';
import { sendCmdDirectly } from './messaging';
import { deepEqual, forEachEntry, objectGet, objectSet } from './object';
import defaults from './options-defaults';

let options = {};
const { hook, fire } = initHooks();
const ready = (async () => {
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
    fire(options);
  }
})();

Object.assign(handlers, {
  UpdateOptions: update,
});

export default {
  ready,
  hook,
  update,
  get(key) {
    return objectGet(options, key) ?? objectGet(defaults, key);
  },
  set(key, value) {
    if (deepEqual(value, get(key))) return;
    // the updated options object will be propagated from the background script after a pause
    // so meanwhile the local code should be able to see the new value using options.get()
    objectSet(options, key, value);
    return sendCmdDirectly('SetOptions', { [key]: value });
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
