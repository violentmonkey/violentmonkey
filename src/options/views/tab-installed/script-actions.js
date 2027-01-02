import { i18n } from '@/common';
import { INCOGNITO, ROUTE_NEW_SCRIPT, TAB_RECYCLE, TAB_SCRIPTS } from '@/common/consts';
import { sendCmdDirectly } from '@/common/messaging';
import options from '@/common/options';
import { kAutoInstallUpdates } from '@/common/options-defaults';
import { lastHash, setRoute } from '@/common/router';
import { trueJoin } from '@/common/string';
import { showConfirmation, showErrorMessage } from '@/common/ui';
import { ensureArray, readBlob } from '@/common/util';
import { computed } from 'vue';
import IconExport from '~icons/ri/download-2-fill';
import { processScrollTop, runInBatch, store } from '../../utils';
import { showExportDialog } from '../backup';
import { onUpdate } from './render';
import {
  activeTags, CLICK_TAG, EXPORT, filteredScripts, newScriptCodeHolder, refList, REMOVE, RESTORE,
  SCROLL_DELTA, selectedScript, showRecycle, sortedScripts, state, TOGGLE, TOGGLE_OFF, TOGGLE_ON,
  UNDO, UPDATE,
} from './vars';

const ALL_BATCH_ACTIONS = {
  [TOGGLE]: {
    icon: TOGGLE_ON,
    tooltip: [],
    tooltipOn: [i18n('batchActionEnable'), i18n('batchActionEnableConfirm')],
    tooltipOff: [i18n('batchActionDisable'), i18n('batchActionDisableConfirm')],
    arg(scripts) {
      const enabled = this.icon === TOGGLE_ON ? 1 : 0;
      return scripts.filter(s => +s.config.enabled !== enabled);
    },
    fn: scripts => Promise.all(scripts.map(handleActionToggle)),
  },
  [UPDATE]: {
    icon: 'refresh',
    tooltip: [i18n('batchActionUpdate'), i18n('batchActionUpdateConfirm')],
    fn: handleActionUpdate,
    [UNDO]: false,
  },
  [EXPORT]: {
    iconComponent: IconExport,
    tooltip: [i18n('buttonExportData')],
    /** Has its own confirmation and doesn't change anything */
    dialog: scripts => showExportDialog(scripts.filter(s => !s.config.removed)),
  },
  [REMOVE]: {
    icon: 'trash',
    tooltip: [i18n('batchActionRemove'), i18n('batchActionRemoveConfirm')],
    async fn(scripts, el, undo) {
      await Promise.all(scripts.map(s => markRemove(s, !undo)));
      // nuking the ghosts because the user's intent was already confirmed
      if (!undo) store.scripts = store.scripts.filter(s => !scripts.includes(s));
    },
  },
};
const getDataBatchAction = evt => evt.target.closest('[data-batch-action]');
export const batchActions = computed(() => {
  const scripts = filteredScripts.value;
  const num = scripts.length;
  const allShown = num === sortedScripts.value.length;
  let res = ALL_BATCH_ACTIONS;
  let toEnable = 0;
  let toUpdate = 0;
  for (const s of scripts) {
    toEnable += !s.config.enabled;
    if (!allShown) toUpdate += s.$canUpdate > 0;
  }
  res[TOGGLE].icon = toEnable ? TOGGLE_ON : TOGGLE_OFF;
  res[TOGGLE].tooltip = toEnable ? res[TOGGLE].tooltipOn : res[TOGGLE].tooltipOff;
  res[TOGGLE].num = toEnable < num ? toEnable : '';
  if (!toUpdate) ({ [UPDATE]: toUpdate, ...res } = res); // eslint-disable-line no-useless-assignment
  else res[UPDATE].num = toUpdate < num ? toUpdate : '';
  return res;
});
export const SCRIPT_EVENTS = {
  [REMOVE]: handleActionRemove,
  [RESTORE]: handleActionRestore,
  [TOGGLE]: handleActionToggle,
  [INCOGNITO]: handleActionToggleIncognito,
  [UPDATE]: handleActionUpdate,
  [SCROLL_DELTA]: handleSmoothScroll,
  [CLICK_TAG]: handleClickTag,
};
export const handleNewScript = () => handleEditScript(ROUTE_NEW_SCRIPT);

export function handleNewScriptFromFile() {
  /** @type {HTMLInputElement} */
  const el = document.createElement('input');
  el.type = 'file';
  el.accept = 'application/javascript,text/javascript,text/plain,.js';
  el.style = 'display:none !important';
  document.body.appendChild(el);
  el.onchange = async () => {
    if (el.value) {
      try {
        newScriptCodeHolder[0] = await readBlob(el.files[0], 'text');
        handleNewScript();
      } catch (err) {
        showErrorMessage(err);
      }
    }
    el.remove();
  };
  el.click();
}
export async function handleInstallFromURL() {
  try {
    let url = await showConfirmation(i18n('hintInputURL'), {
      input: '',
      ok: { type: 'submit' },
    });
    url = url?.trim();
    if (url) {
      if (!url.includes('://')) url = `https://${url}`;
      // test if URL is valid
      new URL(url);
      await sendCmdDirectly('ConfirmInstall', { url });
    }
  } catch (err) {
    showErrorMessage(err);
  }
}
export function markRemove(script, removed) {
  return sendCmdDirectly('MarkRemoved', {
    id: script.props.id,
    removed,
  });
}
export async function moveScript(from, to) {
  if (from === to) return;
  const scripts = filteredScripts.value;
  const allScripts = store.scripts;
  const script = scripts[from];
  const aFrom = allScripts.indexOf(script);
  const aTo = allScripts.indexOf(scripts[to]);
  const { id } = script.props;
  if (await sendCmdDirectly('Move', { id, offset: aTo - aFrom })) {
    allScripts.splice(aFrom, 1);
    allScripts.splice(aTo, 0, script);
    allScripts.forEach((scr, i) => { scr.props.position = i + 1; });
    onUpdate();
  }
}
export function handleOrderChange(e) {
  options.set('filters.sort', e.target.value);
}
export function handleEditScript(id = selectedScript.value.props.id) {
  const pathname = [showRecycle.value ? TAB_RECYCLE : id && TAB_SCRIPTS, id]::trueJoin('/');
  processScrollTop(true);
  if (!id && pathname === lastHash()) {
    window.history.back();
  } else {
    setRoute(pathname);
  }
}
export function selectScript(index) {
  index = Math.min(index, filteredScripts.value.length - 1);
  index = Math.max(index, -1);
  if (index !== state.focusedIndex) {
    state.focusedIndex = index;
  }
}
/** @param {UIScript} script */
export function handleActionRemove(script = selectedScript.value) {
  if (!script.config.removed) {
    markRemove(script, 1);
  } else {
    sendCmdDirectly('RemoveScripts', [script.props.id]);
  }
}
/** @param {UIScript} script */
export async function handleActionRestore(script = selectedScript.value) {
  if (!script.config.removed) return handleActionUpdate(script); // same "r" hotkey
  try {
    await markRemove(script, 0);
  } catch (err) {
    showConfirmation(`\
${err.message || err}

@namespace ${script.meta.namespace}
@name ${script.meta.name}`, {
      cancel: false,
    });
  }
}
export function handleActionToggle(script = selectedScript.value) {
  return sendCmdDirectly('UpdateScriptInfo', {
    id: script.props.id,
    config: {
      enabled: script.config.enabled ? 0 : 1,
    },
  });
}
export function handleActionToggleIncognito(script) {
  const val = script.config[INCOGNITO];
  return sendCmdDirectly('UpdateScriptInfo', {
    id: script.props.id,
    config: {
      [INCOGNITO]: script.config[INCOGNITO] = val ? 0 : (val ?? 1) || null,
    },
  });
}
/**
 * @param {VMScript|VMScript[]} [what] - when omitted, all scripts are checked
 * @param {Element} [el]
 */
export async function handleActionUpdate(what = selectedScript.value, el) {
  if (what?.config.removed) return handleActionRestore(what); // same "r" hotkey
  if (el) (el = (el.querySelector('svg') || el.closest('svg') || el).classList).add('rotate');
  await sendCmdDirectly('CheckUpdate', what ? {
    ids: ensureArray(what).map(s => s.props.id),
    force: what.force,
  } : {
    install: options.get(kAutoInstallUpdates),
  });
  el?.remove('rotate');
}
export function handleClickTag(tag) {
  if (activeTags.value.includes(tag)) {
    // remove tag
    const tokens = state.search.tokens.filter(token => !(token.prefix === '#' && token.parsed === tag));
    state.search.value = tokens.map(token => `${token.prefix}${token.raw}`).join(' ');
  } else {
    // add tag
    state.search.value = [
      state.search.value.trim(),
      /\s/.test(tag) ? `#"${tag}" ` : `#${tag} `,
    ]::trueJoin(' ');
  }
}
export function handleSmoothScroll(delta) {
  if (!delta) return;
  const el = refList.value;
  el.scroll({
    top: el.scrollTop + delta,
    behavior: 'smooth',
  });
}
export function handleBatchAction(e) {
  if (store.batch) return;
  const button = getDataBatchAction(e);
  const stateBA = state.batchAction;
  let action = button?.dataset.batchAction;
  const { dialog } = batchActions.value[action] || {};
  if (dialog) {
    stateBA.action = null;
    dialog(filteredScripts.value);
    return;
  }
  if (stateBA.action === action) {
    // Confirmed
    const baVal = batchActions.value[action] || {};
    const scripts = filteredScripts.value;
    const arg = baVal.arg?.(scripts) || scripts;
    const fn = baVal.fn;
    const batchArgs = [fn, arg, button];
    if (fn) runInBatch(...batchArgs);
    stateBA[UNDO] = fn && baVal[UNDO] !== false && (() => {
      runInBatch(...batchArgs, UNDO);
      stateBA[UNDO] = null;
    });
    action = '';
    button.blur();
  }
  stateBA.action = action;
}
export function handleCancelBatchAction(e) {
  if (!getDataBatchAction(e)) {
    state.batchAction.action = null;
  }
}
