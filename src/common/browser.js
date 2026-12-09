let browser = !__.WEB && (__.MV3 ? chrome : global.browser);
const kAddListener = 'addListener';
const kRemoveListener = 'removeListener';
const kSendMessage = 'sendMessage';
const chromeRuntime = !__.WEB && !__.OFFSCREEN && !IS_FIREFOX_MV2 && chrome.runtime;
export const vivaldiRuntimeBug = __.INJECTED && __.MV3 && !chromeRuntime[kSendMessage];

if (__.WEB || __.OFFSCREEN || vivaldiRuntimeBug) {
// Since this also runs in a content script we'll guard against implicit global variables
// for DOM elements with 'id' attribute which is a standard feature, more info:
// https://github.com/mozilla/webextension-polyfill/pull/153
// https://html.spec.whatwg.org/multipage/window-object.html#named-access-on-the-window-object
} else if (__.MV3 || !IS_FIREFOX_MV2 && !browser?.runtime) {
  const { bind } = setOwnProp; // any global function from safe-globals-shared.js
  const MESSAGE = 'message';
  const STACK = 'stack';
  /**
   * @param {Object} thisArg - original API group
   * @param {function} func - original API function
   * @param {WrapAsyncPreprocessorFunc} [preprocessorFunc] - modifies the API callback's response
    */
  const wrapAsync = (thisArg, func, preprocessorFunc) => (
    (...args) => {
      let resolve;
      let reject;
      /* Using resolve/reject to call API in the scope of this function, not inside Promise,
         because an API validation exception is thrown synchronously both in Chrome and FF
         so the caller can use try/catch to detect it like we've been doing in icon.js */
      const promise = new SafePromise((_resolve, _reject) => {
        resolve = _resolve;
        reject = _reject;
      });
      // Make the error messages actually useful by capturing a real stack
      const stackInfo = new SafeError(`callstack before invoking ${func.name || 'chrome API'}:`);
      // A single parameter `result` is fine because we don't use API that return more
      const cb = result => {
        const runtimeErr = chromeRuntime.lastError;
        const err = runtimeErr || (
          preprocessorFunc
            ? preprocessorFunc(resolve, result)
            : resolve(result)
        );
        // Prefer `reject` over `throw` which stops debugger in 'pause on exceptions' mode
        if (err) {
          if (!runtimeErr) stackInfo[STACK] = `${err[1]}\n${stackInfo[STACK]}`;
          stackInfo[MESSAGE] = runtimeErr ? err[MESSAGE] : `${err[0]}`;
          stackInfo.isRuntime = !!runtimeErr;
          reject(stackInfo);
        }
      };
      if (__.INJECTED) {
        safePush(args, cb); /* global safePush */
        try {
          safeApply(func, thisArg, args);
        } catch (e) {
          if (e[MESSAGE] === 'Extension context invalidated.') {
            /* global logging */// only used with __.INJECTED=content
            logging.error(`Please reload the tab to restore ${VIOLENTMONKEY} API for userscripts.`);
          } else {
            throw e;
          }
        }
      } else {
        /* Not __.INJECTED */// eslint-disable-next-line no-restricted-syntax
        thisArg::func(...args, cb);
      }
      if (__.DEBUG) promise.catch(err => console.warn(args, err?.[MESSAGE] || err));
      return promise;
    }
  );
  const wrapResponse = (result, error) => {
    if (__.DEBUG) console[error ? 'warn' : 'log']('sendResponse', error || result);
    return [
      result ?? null, // `undefined` is not transferable in Chrome, but `null` is
      error && (
        error[MESSAGE]
          ? [error[MESSAGE], error[STACK]]
          : [error, new SafeError()[STACK]]
      ),
    ];
  };
  const sendResponseAsync = async (result, sendResponse) => {
    try {
      sendResponse(wrapResponse(await result));
    } catch (err) {
      sendResponse(wrapResponse(0, err));
    }
  };
  const onMessageListener = (listener, message, sender, sendResponse) => {
    if (__.DEBUG) console.info('receive', message);
    try {
      const result = listener(message, sender);
      if (result && (
        __.INJECTED
          ? isPromise(result) /* global isPromise */
          : result instanceof Promise
      )) {
        sendResponseAsync(result, sendResponse);
        return true;
      } else if (result !== undefined) {
        /* WARNING: when using onMessage in extension pages don't use `async`
         * and make sure to return `undefined` for content messages like GetInjected */
        sendResponse(wrapResponse(result));
      }
    } catch (err) {
      sendResponse(wrapResponse(0, err));
    }
  };
  /** @type {WrapAsyncPreprocessorFunc} */
  const unwrapResponse = (resolve, response) => (
    !response && 'null response'
    || response[1] // error created in wrapResponse
    || resolve(response[0]) // result created in wrapResponse
  );
  const wrapSendMessage = (obj, fn) => (
    wrapAsync(obj, fn, unwrapResponse)
  );
  const onMessageAddListener = (onMessage, addListener) => (
    listener => {
      if (__.DEV
        && !__.INJECTED
        && /^async/.test(listener)) {
        throw new Error('onMessage listener cannot be async');
        // ...because it must be able to return `undefined` for unintended messages
        // to allow onMessage of the intended context to handle this message
        // TODO: migrate to addRuntimeListener(fn, commands: object)
      }
      return onMessage::addListener(onMessageListener::bind(null, listener));
    }
  );
  if (__.MV3) {
    browser = chrome;
    let obj;
    chromeRuntime[kSendMessage] = wrapSendMessage(chromeRuntime, chromeRuntime[kSendMessage]);
    if (__.EXT) {
      obj = chrome.tabs;
      obj[kSendMessage] = wrapSendMessage(obj, obj[kSendMessage]);
    }
    obj = chromeRuntime.onMessage;
    obj[kAddListener] = onMessageAddListener(obj, obj[kAddListener]);
    if (__.SW && (obj = chromeRuntime.onUserScriptMessage)) {
      obj[kAddListener] = onMessageAddListener(obj, obj[kAddListener]);
    }
  } else {
    const SafeProxy = Proxy;
    const safeObjectCreate = Object.create; // eslint-disable-line no-restricted-syntax
    /** API types or enums or literal constants */
    const proxyHandler = {
      __proto__: null,
      get({ src, meta }, key, target) {
        let res = src[key];
        if (res != null) {
          meta = meta?.[key];
          if (isFunction(meta)) {
            res = meta(src, res);
          } else if (isFunction(res)) {
            res = meta === 0
            || key === kAddListener
            || key === kRemoveListener
            || key === 'hasListener'
            || key === 'hasListeners'
            || !hasOwnProperty(src, key)
              ? res::bind(src)
              : wrapAsync(src, res);
          } else if (meta !== 0 && isObject(res)) {
            res = proxifyGroup(res, meta);
          }
        }
        setOwnProp(target, key, res);
        return res;
      },
    };
    const proxifyGroup = (src, meta) => safeObjectCreate(new SafeProxy({ src, meta }, proxyHandler));
    /**
     * 0 = non-async method or the entire group
     * function = transformer like (originalObj, originalFunc): function
     */
    browser = proxifyGroup(chrome, {
      extension: {
        getBackgroundPage: 0,
      },
      i18n: 0, // we don't use its async methods
      runtime: {
        connect: 0,
        getManifest: 0,
        getURL: 0,
        onMessage: {
          [kAddListener]: onMessageAddListener,
        },
        sendMessage: wrapSendMessage,
      },
      tabs: !__.INJECTED && {
        connect: 0,
        sendMessage: wrapSendMessage,
      },
    });
  }
  if (!__.INJECTED) global.browser = browser; // for debugging in devtools
} else if (__.DEBUG && IS_FIREFOX) {
  /* eslint-disable no-restricted-syntax */// this is a debug-only section
  let counter = 0;
  const { runtime } = browser;
  const { sendMessage, onMessage } = runtime;
  const log = (type, args, id, isResponse) => console.info(
    `${type}Message#%d${isResponse ? ' response' : ''}`,
    id,
    ...args,
  );
  runtime.sendMessage = (...args) => {
    counter += 1;
    const id = counter;
    log('send', args, id);
    const promise = runtime::sendMessage(...args);
    promise.then(data => log('send', [data], id, true), console.warn);
    return promise;
  };
  const { addListener } = onMessage;
  onMessage.addListener = (listener) => onMessage::addListener((msg, sender) => {
    counter += 1;
    const id = counter;
    const { frameId, tab, url } = sender;
    log('on', [msg, { frameId, tab, url }], id);
    const result = listener(msg, sender);
    (isFunction(result?.then) ? result : SafePromise.resolve(result))
    .then(data => log('on', [data], id, true), console.warn);
    return result;
  });
  /* eslint-enable no-restricted-syntax */
}

/**
 * @callback WrapAsyncPreprocessorFunc
 * @param {function(any)} resolve - called on success
 * @param {any} response - API callback's response
 * @returns {?string[]} - [errorMessage, errorStack] array on error
 */

export default browser;

/** @this {object} browser api event like browser.tabs.onRemoved */
export function listenOnce(cb) {
  const event = this;
  const onceFn = data => {
    event[kRemoveListener](onceFn);
    cb(data);
  };
  event[kAddListener](onceFn);
}
