// WARNING! Must not import anything as it's used by why-alive.js, which runs before everything else

/**
 * Everything in our code that can prevent the MV3 service worker from unloading.
 * Set to `false` to switch a cause off, e.g. to check if the worker unloads without it.
 */
export const ALIVE_CAUSES = {
  __proto__: null,
  // Holds, see keepAlive()
  fetch: true, // own requests e.g. update checks, script installation
  gmRequest: true, // GM_xmlhttpRequest, GM_download
  icon: true,
  mcpCall: true,
  pause: true, // makePause()
  sync: true,
  syncAuth: true,
  undoImport: true,
  values: true, // tabs with scripts that use GM values
  watchStorage: true, // script editor
  // Not holds, but they wake the worker
  allTabsXhr: true, // webRequest listener for any XHR/fetch in any tab in Chrome 146+
  mcpConnection: true, // WebSocket heartbeat and retries
};
/** @type {Set<{ cause: string, since: number, trace?: string }>} */
export const holds = /*@__PURE__*/new Set();
let timer;

/**
 * @template T
 * @param {keyof typeof ALIVE_CAUSES} cause
 * @param {T} [promise]
 * @return {T | ((v?: any) => void)} original promise or a new promise's resolver
 */
export function keepAlive(cause, promise) {
  let res = promise;
  if (!res) ({ promise, resolve: res } = Promise.withResolvers());
  if (!ALIVE_CAUSES[cause]) return res;
  const hold = { cause, since: Date.now() };
  const release = () => {
    holds.delete(hold);
    if (!holds.size) timer = clearInterval(timer);
  };
  if (__.DEV || __.DEBUG) hold.trace = new Error().stack;
  holds.add(hold);
  timer ||= setInterval(chrome.runtime.getPlatformInfo, 25e3);
  promise.then(release, release);
  return res;
}
