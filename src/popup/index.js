import { i18n } from '@/common';
import browser from '@/common/browser';
import { cmdPopup, cmdPopupPort, ID_BAD_REALM, ID_INJECTING, pgPopup } from '@/common/consts';
import handlers from '@/common/handlers';
import { loadCommandIcon, loadScriptIcon } from '@/common/load-script-icon';
import { sendCmdDirectly } from '@/common/messaging';
import { bgData } from '@/common/options';
import { getScriptName } from '@/common/script';
import { render } from '@/common/ui';
import '@/common/ui/style';
import App from './views/app';
import { emptyStore, isTouchFullscreenWidth, nextPaint, store } from './utils';

const CMD_FRAME_IDS = Symbol('frameIds'); // a Symbol doesn't clash with user-specified keys
let idMapMain, idMapFrames;
let mutex, mutexResolve, port;
let resized;
let tabId;

window.onresize = onResize;
initialize();
render(App);

Object.assign(handlers, {
  /** Must be synchronous to prevent the wrong visible popup from responding to the message */
  Run({ reset }, { [kFrameId]: frameId, tab }) {
    // The tab got reloaded so Run+reset comes right before SetPopup, see cmd-run.js
    if (reset && !frameId && isMyTab(tab)) {
      initialize();
    }
  },
  /** Must be synchronous to prevent the wrong visible popup from responding to the message */
  SetPopup(data, src) {
    if (isMyTab(src.tab)) {
      return setPopup(data, src);
    }
  },
});
if (__.MV3) handlers[cmdPopupPort] = connectPort;

async function setPopup(data, src) {
  const { [kFrameId]: frameId, url } = src;
  /* SetPopup from a sub-frame may come first so we need to wait for the main page
   * because we only show the iframe menu for unique scripts that don't run in the main page */
  const isTop = frameId === 0;
  const dataIds = data.ids;
  if (!data[MORE]) {
    Object.assign(dataIds, await sendCmdDirectly('GetMoreIds', {
      url,
      [kTop]: isTop,
      ids: dataIds,
      tab: IS_FIREFOX && src.tab,
    }));
  }
  if (!isTop) await mutex;
  else store.injected = data[INJECT_INTO] !== 'off';
  let v;
  const idMap = isTop ? idMapMain : idMapFrames;
  const ids = Object.keys(dataIds)
    .map(id => (v = dataIds[id]) !== idMap[id] && (idMap[id] = v, +id))
    .filter(Boolean);
  if (ids.length) {
    const scope = store[SCRIPTS][isTop ? 0 : 1];
    const { grantless } = data;
    /** @type {UIScriptPopup[]} */
    const dataScripts = data[SCRIPTS];
    /** @type {UIScriptPopup[]} */
    const metas = dataScripts
      ? dataScripts.filter(s => ids.includes(s.props.id))
      : Object.assign(data, await sendCmdDirectly('GetData', { ids }))[SCRIPTS];
    if (!dataScripts) Object.assign(store.cache, data.cache);
    metas.forEach((script, iMeta) => {
      const { id } = script.props;
      const state = idMap[id];
      const content = script.c = state === CONTENT && state;
      const more = state === MORE;
      const badRealm = state === ID_BAD_REALM;
      const renderedScript = scope.find(({ props }) => props.id === id);
      if (renderedScript) script = renderedScript;
      else if (isTop || !(id in idMapMain)) {
        script = scope[scope.push(script) - 1]; // get the Vue-proxified script
        if (isTop) { // removing script from frameScripts if it ran there before the main frame
          // frameScripts may be appended multiple times if iframes have unique scripts
          const frameScripts = store[SCRIPTS][1];
          const i = frameScripts.findIndex(({ props }) => props.id === id);
          if (i >= 0) frameScripts.splice(i, 1);
        }
      }
      script.id = id;
      script.excludes = script.upd = null;
      script.name = getScriptName(script);
      script.runs = content || state === PAGE;
      script.pageUrl = url; // each frame has its own URL
      script.failed = badRealm || state === ID_INJECTING;
      script.grantless = grantless
        && (v = grantless[id])
        && (delete v.window, v = Object.keys(v).join(', '))
        && i18n('hintGrantless', v.length > 50 ? v.slice(0, 50) + '...' : v);
      script.more = more;
      script.sizeNum = data.sizes[iMeta].reduce((sum, x) => sum + x, 0);
      script.syntax = !badRealm && !more && state === ID_INJECTING;
      if (badRealm) store.injectionFailure ||= { fixable: data[INJECT_INTO] === PAGE };
      loadScriptIcon(script, data);
    });
  }
  for (const id in data.menus) {
    const cmds = data.menus[id];
    const scope = store[SCRIPTS][isTop || id in idMapMain ? 0 : 1];
    const script = scope.find(({ props }) => props.id === +id) || {};
    const menu = script.cmds ||= new Map();
    let numAdded = 0;
    for (const cmd in cmds) {
      v = cmds[cmd];
      menu.set(cmd, v);
      loadCommandIcon(v, store);
      (v[CMD_FRAME_IDS] ||= new Set()).add(frameId);
      numAdded++;
    }
    if (menu.size > numAdded) {
      menu.forEach(({ [CMD_FRAME_IDS]: frameIds }, key) => {
        if (!cmds[key] && frameIds.delete(frameId) && !frameIds.size) {
          menu.delete(key);
        }
      });
    }
  }
  if (isTop) mutexResolve(); // resolving at the end after all `await` above are settled
  if (!resized && isTop && isTouchFullscreenWidth) {
    await nextPaint();
    resized ||= store.style = `max-height: 100${__.MV3 || CSS.supports('top', '1dvh') ? 'd' :''}vh`;
  }
}

function initMutex(delay = 100) {
  mutex = new Promise(resolve => {
    mutexResolve = resolve;
    // pages like Chrome Web Store may forbid injection in main page so we need a timeout
    setTimeout(resolve, delay);
  });
}

async function initialize() {
  initMutex();
  idMapMain = {};
  idMapFrames = {};
  Object.assign(store, emptyStore());
  let [cached, data, [failure, reason, reason2]] = __.MV3 && bgData[pgPopup]
    || await sendCmdDirectly('InitPopup');
  if (__.MV3) delete bgData[pgPopup];
  if (!reason) {
    failure = '';
  } else if (reason === INJECT_INTO) {
    reason = 'noninjectable';
    data.injectable = false;
    mutexResolve();
  } else if (reason === SKIP_SCRIPTS) {
    reason = 'scripts-skipped';
  } else if (reason === IS_APPLIED) {
    reason = 'scripts-disabled';
  } else { // custom reason
    data[reason] = reason2;
  }
  tabId = data.tab?.id;
  Object.assign(store, data, {
    failure: reason,
    failureText: failure,
  });
  if (cached) {
    for (const id in cached) setPopup(...cached[id]);
  }
  if (!port) {
    connectPort(cached);
  }
}

function connectPort(cached/*, messageSender*/) {
  port = browser.runtime.connect({
    name: cmdPopup + `:${tabId}:${+!!cached}`,
  });
  port.onMessage.addListener(onPortMessage);
}

function onPortMessage(msg) {
  if (msg) setPopup(...msg); // a sub-frame that wasn't ready for InitPopup
  else initialize(); // for non-injectable tab
}

function isMyTab(tab) {
  // No `tab` is a FF bug when it sends messages from removed iframes
  return tab && (tabId == null || tabId === tab.id);
}

/** Checks if the popup is auto-sized which happens both on desktop & mobile (Vivaldi etc.) */
async function onResize() {
  await nextPaint();
  const root = document.documentElement;
  const h = root.clientHeight;
  // Ignoring random small heights in desktop Firefox as it progressively resizes the popup
  if ((!IS_FIREFOX || isTouchFullscreenWidth || h > 300) && root.scrollHeight > h) {
    window.onresize = null;
    store.style = resized = `max-height: ${h}px`;
  }
}
