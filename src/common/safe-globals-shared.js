/* eslint-disable no-unused-vars */

/**
 * This file is used first by the entire `src` including `injected` for frequently used constants
 * to avoid excessive verbosity of explicit import statements.
 * ❗❗❗
 * Don't use anything spoofable like access to props not guaranteed to be own.
 * Only use literals, function definitions, and spec-defined unforgeables:
 * document, location, top, window, undefined, Infinity, NaN.
 * Object literals must have `__proto__: null` unless used with objectKeys(),
 * hasOwnProperty(obj, key), setPrototypeOf(obj, null), or as a _source_ for assign().
 */

const global = __.TEST ? globalThis : this; // eslint-disable-line no-undef
const window = __.SW ? global : global.window; // it's unforgeable so we extract it primarily to improve minification
export const VIOLENTMONKEY = 'Violentmonkey';
/** Injection realm mode */
export const AUTO = 'auto';
/** Injection realm mode */
export const CONTENT = 'content';
export const ERROR = 'error';
export const EXPOSE = 'expose';
export const FORCE_CONTENT = 'forceContent';
export const INJECT_INTO = 'injectInto';
export const MORE = 'more';
/** Injection realm mode */
export const PAGE = 'page';
export const RUN_AT = 'runAt';
export const SCRIPTS = 'scripts';
export const SKIP_SCRIPTS = 'SkipScripts';
export const kResponse = 'response';
export const kResponseHeaders = 'responseHeaders';
export const kResponseText = 'responseText';
export const kResponseType = 'responseType';
export const kTop = 'top';
export const isFunction = val => typeof val === 'function';
export const isObject = val => val != null && typeof val === 'object';

/**
 * @param {T} obj
 * @param {string|Symbol} key
 * @param {?} value
 * @param {boolean} [mutable]
 * @param {'set' | 'get'} [valueKey]
 * @return {T}
 * @template T
 */
export const setOwnProp = (obj, key, value, mutable = true, valueKey) => (
  defineProperty(obj, key, {
    __proto__: null,
    [valueKey || 'value']: value,
    [!valueKey && 'writable']: mutable, // only allowed for 'value'
    configurable: mutable,
    enumerable: mutable,
  })
);
