import { INCOGNITO } from '@/common/consts';
import {
  handleTabNavigation, kbdNavigatable, kbdTypable, keyboardService,
} from '@/common/keyboard';
import { getActiveElement } from '@/common/ui';
import {
  handleActionRemove, handleActionRestore, handleActionToggle, handleActionUpdate, handleEditScript,
  selectScript,
} from './script-actions';
import {
  EDIT, filteredScripts, refSearch, REMOVE, RESTORE, selectedScript, showHotkeys, state, TOGGLE,
  UPDATE,
} from './vars';

export const hotkeys = {
  [EDIT]: 'e',
  [INCOGNITO]: 'i',
  [TOGGLE]: 'space',
  [UPDATE]: 'r',
  [RESTORE]: 'r',
  [REMOVE]: 'x',
};

const COND = 'condition';
const CASE = 'caseSensitive';
const isScripts = 'tabScripts';
const isTypabale = `${isScripts} && ${kbdTypable}`;
const notSearch = `${isScripts} && !${kbdTypable}`;
const isScriptFocused = `${notSearch} && selectedScript && !showRecycle`;
const optsIsAll = { [COND]: isScripts };
const optsIsHotkeys = { [COND]: `${notSearch} && selectedScript && showHotkeys` };
const optsNotNavigatable = { [COND]: `${isScripts} && !${kbdNavigatable}` };
const optsNotSearch_CASE = { [COND]: notSearch, [CASE]: true };
const optsScriptFocus = { [COND]: isScriptFocused };
const optsScriptFocus_CASE = { ...optsScriptFocus, [CASE]: true };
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
const editScript = () => handleEditScript(selectedScript.value.props.id);
const deleteScript = () => handleActionRemove(selectedScript.value);

export const hotkeyRegistrations = [
  ['ctrlcmd-f', focusSearch, optsIsAll],
  ['/', focusSearch, optsNotSearch_CASE],

  ['enter', () => refSearch.value.blur(), { [COND]: `${isTypabale}` }],

  ['escape', hideHotkeys, optsIsHotkeys],
  ['q', hideHotkeys, { ...optsIsHotkeys, [CASE]: true }],

  ['ctrlcmd-down', selScriptDown, optsIsAll],
  ['down', selScriptDown, optsNotNavigatable],
  ['j', selScriptDown, optsNotSearch_CASE],

  ['ctrlcmd-up', selScriptUp, optsIsAll],
  ['up', selScriptUp, optsNotNavigatable],
  ['k', selScriptUp, optsNotSearch_CASE],

  ['ctrlcmd-left', selScriptLeft, optsNotNavigatable],
  ['left', selScriptLeft, optsNotNavigatable],
  ['h', selScriptLeft, optsNotSearch_CASE],

  ['ctrlcmd-right', selScriptRight, optsNotNavigatable],
  ['right', selScriptRight, optsNotNavigatable],
  ['l', selScriptRight, optsNotSearch_CASE],

  ['ctrlcmd-home', selScriptFirst, optsIsAll],
  ['g g', selScriptFirst, optsNotSearch_CASE],

  ['ctrlcmd-end', selScriptLast, optsIsAll],
  ['G', selScriptLast, optsNotSearch_CASE],

  [hotkeys[EDIT], editScript, optsScriptFocus_CASE],
  // Enter should only work when no button is focused
  ['enter', editScript, { [COND]: `${notSearch} && !buttonFocus` }],

  ['delete', deleteScript, optsScriptFocus],
  [hotkeys[REMOVE], deleteScript, optsScriptFocus_CASE],

  [hotkeys[UPDATE], () => handleActionUpdate(selectedScript.value), optsScriptFocus_CASE],
  [hotkeys[TOGGLE], () => handleActionToggle(selectedScript.value), optsScriptFocus_CASE],
  [hotkeys[RESTORE], () => handleActionRestore(selectedScript.value),
    { [COND]: `${notSearch} && selectedScript && showRecycle`, [CASE]: true }],
  ['?', () => showHotkeys.value = !showHotkeys.value, optsNotSearch_CASE],
];

export function handleFocus() {
  keyboardService.setContext('buttonFocus', getActiveElement()?.tabIndex >= 0);
}

if (IS_FIREFOX) hotkeyRegistrations.push(
  ['tab', () => handleTabNavigation(1)],
  ['s-tab', () => handleTabNavigation(-1)],
);
