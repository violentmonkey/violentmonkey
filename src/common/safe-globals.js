/* eslint-disable no-unused-vars */

/**
 * This file is used by entire `src` except `injected`.
 * `safeCall` is used by our modified babel-plugin-safe-bind.js.
 * Standard globals are extracted for better minification and marginally improved lookup speed.
 * Not exporting NodeJS built-in globals as this file is imported in the test scripts.
 */

const {
  Boolean,
  Error,
  Object,
  Promise,
  addEventListener, removeEventListener,
  chrome,
  performance,
} = global;
export const {
  defineProperty,
} = Object;
export const SafePromise = Promise; // alias used by browser.js
export const SafeError = Error; // alias used by browser.js
export const { apply: safeApply } = Reflect;
export const hasOwnProperty = /*@__PURE__*/safeApply.call.bind(({}).hasOwnProperty);
export const safeCall = /*@__PURE__*/Object.call.bind(Object.call);
export const IS_APPLIED = 'isApplied';
export const TAB_SCRIPTS = SCRIPTS;
export const TAB_SETTINGS = 'settings';
export const TAB_ABOUT = 'about';
export const TAB_RECYCLE = 'recycleBin';
export const ROUTE_NEW_SCRIPT = '_new';
export const kDocumentId = 'documentId';
export const kFrameId = 'frameId';
export const INJECT = 'inject';
export const MULTI = 'multi';
export const kWindowId = 'windowId';
export let IS_FIREFOX_MV2 = !__.MV3 && location.protocol[0] === 'm'/*moz-extension*/;
