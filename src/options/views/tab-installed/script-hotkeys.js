import { INCOGNITO } from '@/common/consts';
import { kbdNavigatable, kbdTypable } from '@/common/keyboard';
import {
  handleActionRemove, handleActionRestore, handleActionToggle, handleActionUpdate, handleEditScript,
  selectScript,
} from './script-actions';
import {
  EDIT, filteredScripts, refSearch, REMOVE, RESTORE, showHotkeys, state, TOGGLE, UPDATE,
} from './vars';

export const hotkeys = {
  [EDIT]: 'e',
  [INCOGNITO]: 'i',
  [TOGGLE]: 'space',
  [UPDATE]: 'r',
  [RESTORE]: 'r',
  [REMOVE]: 'x',
};
export const CTX_HOTKEYS = 'H';
export const CTX_SCRIPT = 'S';
const CASE = { caseSensitive: true };
const COND = 'condition';
const notSearch = `!${kbdTypable}`;
const isScriptFocused = `${notSearch} && ${CTX_SCRIPT}`;
const optsHotkeys = { [COND]: `${isScriptFocused} && ${CTX_HOTKEYS}`, ...CASE };
const optsScript = { [COND]: isScriptFocused, ...CASE };
const optsNotNavigatable = { [COND]: `!${kbdNavigatable}` };
const optsNotSearch_CASE = { [COND]: notSearch, ...CASE };
const focusSearch = () => refSearch.value.focus();
const hideHotkeys = () => {
  showHotkeys.value = false;
};
const selScriptDown = () => {
  let index = state.focusedIndex;
  if (index < 0) index = 0;
  else index += state.numColumns;
  if (index < filteredScripts.value.length) {
    selectScript(index);
  }
};
const selScriptUp = () => {
  const index = state.focusedIndex - state.numColumns;
  if (index >= 0) selectScript(index);
};
const selScriptLeft = () => selectScript(state.focusedIndex - 1);
const selScriptRight = () => selectScript(state.focusedIndex + 1);
const selScriptFirst = () => selectScript(0);
const selScriptLast = () => selectScript(filteredScripts.value.length - 1);

export const hotkeyRegistrations = [
  ['ctrlcmd-f', focusSearch],
  ['/', focusSearch, optsNotSearch_CASE],

  ['enter', () => refSearch.value.blur(), { [COND]: kbdTypable }],

  ['escape', hideHotkeys, optsHotkeys],
  ['q', hideHotkeys, optsHotkeys],

  ['ctrlcmd-down', selScriptDown],
  ['down', selScriptDown, optsNotNavigatable],
  ['j', selScriptDown, optsNotSearch_CASE],

  ['ctrlcmd-up', selScriptUp],
  ['up', selScriptUp, optsNotNavigatable],
  ['k', selScriptUp, optsNotSearch_CASE],

  ['ctrlcmd-left', selScriptLeft, optsNotNavigatable],
  ['left', selScriptLeft, optsNotNavigatable],
  ['h', selScriptLeft, optsNotSearch_CASE],

  ['ctrlcmd-right', selScriptRight, optsNotNavigatable],
  ['right', selScriptRight, optsNotNavigatable],
  ['l', selScriptRight, optsNotSearch_CASE],

  ['ctrlcmd-home', selScriptFirst],
  ['g g', selScriptFirst, optsNotSearch_CASE],

  ['ctrlcmd-end', selScriptLast],
  ['G', selScriptLast, optsNotSearch_CASE],

  [hotkeys[EDIT], handleEditScript, optsScript],
  ['delete', handleActionRemove, optsScript],
  [hotkeys[REMOVE], handleActionRemove, optsScript],
  [hotkeys[UPDATE], handleActionUpdate, optsScript],
  [hotkeys[TOGGLE], handleActionToggle, optsScript],
  [hotkeys[RESTORE], handleActionRestore, optsScript],
  ['?', () => showHotkeys.value = !showHotkeys.value, optsNotSearch_CASE],
];
