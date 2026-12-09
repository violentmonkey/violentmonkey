import options from '@/common/options';
import hookSetting from '@/common/hook-setting';
import { debounce } from '@/common';
import { isMacintosh } from '@violentmonkey/shortcut';

export const NORMALIZE = Symbol();
export const CTRL_META = isMacintosh ? '⌘' : 'Ctrl-';
export const getSortCollator = () => new Intl.Collator(['en', chrome.i18n.getUILanguage()], {
  numeric: true, // 100 > 2
  sensitivity: 'accent', // ignore case
});
export const isTouch = 'ontouchstart' in document;

/** @this {object} enum */
export function normalizeEnum(val) {
  return hasOwnProperty(this, val) ? val : Object.keys(this)[0];
}

/**
 * @param {object} items - source definitions
 * @param {object} settings - target
 * @param {function} watch - Vue's watch()
 * @param {number} [delay] - debounce
 * @return {any[]}
 */
export function hookSettingsForUI(items, settings, watch, delay) {
  const revokers = [];
  for (const key in items) {
    const obj = items[key];
    const normalize = isFunction(obj) ? obj
      : obj[NORMALIZE] || normalizeEnum.bind(obj);
    const updater = (val, old) => {
      val = normalize(val, key);
      old = normalize(old, key);
      if (val !== old) options.set(key, val);
    };
    revokers.push(
      hookSetting(key, val => {
        settings[key] = normalize(val, key);
      }),
      watch(() => settings[key],
        delay ? debounce(updater, delay) : updater),
    );
  }
  return revokers;
}

/**
 * @param {HTMLInputElement | HTMLTextAreaElement} el
 * @param {string} text
 * @param {boolean} [smart]
 */
export function insertTextWithUndo(el, text, smart) {
  let start, end, value;
  if (smart || IS_FIREFOX) {
    ({ selectionStart: start, selectionEnd: end, value } = el);
  }
  if (smart) {
    el.focus();
    if (start && /\S/.test(value[start - 1])) text = ' ' + text;
    if (end < value.length && /\S/.test(value[end])) text += ' ';
  }
  // FF can't run execCommand on textarea, https://bugzil.la/1220696#c24
  if (!document.execCommand('insertText', false, text) && IS_FIREFOX) {
    el.value = value.slice(0, start) + text + value.slice(end);
    el.setSelectionRange(start + text.length, start + text.length);
    el.dispatchEvent(new Event('input'));
    el.onblur = () => el.dispatchEvent(new Event('change'));
  }
}
