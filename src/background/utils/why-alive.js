// WARNING! Must be imported first to see all listeners, so it can't import modules that add them
import { holds } from '@/common/keep-alive';

const MAX_EVENTS = 200;
const MAX_SHOWN = 10;
/** @type {Map<string, { event: string, detail: string, count: number, last: number }>} */
const events = new Map();
const ago = time => `${Math.round((Date.now() - time) / 1000)}s ago`;
const getOrigin = url => url && /^[-\w]+:(\/\/[^/]*)?/.exec(url)?.[0];
const getCmd = msg => (typeof msg === 'string' ? /"cmd":"(\w+)/.exec(msg)?.[1] : msg?.cmd);

/** Only the origin of URLs is shown so that the output can be shared */
function describe(name, [a, b, c]) {
  return [
    /essage$/.test(name) ? [getCmd(a), getOrigin(b?.url)] :
      /^(webRequest|webNavigation)\./.test(name) ? [a.type, getOrigin(a.url), `tab ${a.tabId}`] :
        name === 'tabs.onUpdated' ? [Object.keys(b), getOrigin(c?.url), `tab ${a}`] :
          name.startsWith('storage.') ? Object.keys(a).slice(0, 3) :
            a?.name,
  ].flat(2).filter(Boolean).join(' ');
}

function record(event, detail) {
  const key = `${event} ${detail}`;
  const info = events.get(key) || { event, detail, count: 0 };
  info.count++;
  info.last = Date.now();
  events.delete(key); // re-adding to keep the most recent at the end
  events.set(key, info);
  if (events.size > MAX_EVENTS) events.delete(events.keys().next().value);
}

function spyOn(name, evt) {
  const { addListener, removeListener, hasListener } = evt;
  const wrappers = new Map();
  evt.addListener = (fn, ...args) => {
    const wrapper = wrappers.get(fn) || function (...data) {
      record(name, describe(name, data));
      return fn.apply(this, data);
    };
    addListener.call(evt, wrapper, ...args); // may throw
    wrappers.set(fn, wrapper);
  };
  evt.removeListener = fn => {
    removeListener.call(evt, wrappers.get(fn) || fn);
    wrappers.delete(fn);
  };
  evt.hasListener = fn => hasListener.call(evt, wrappers.get(fn) || fn);
}

function spyOnAll(path, api) {
  for (const key in api) {
    if (/^on[A-Z]/.test(key) && api[key]?.addListener) spyOn(`${path}.${key}`, api[key]);
  }
}

for (const name in chrome) spyOnAll(name, chrome[name]);
for (const area of ['local', 'session', 'sync', 'managed']) {
  if (chrome.storage[area]) spyOnAll(`storage.${area}`, chrome.storage[area]);
}
global.addEventListener('message', e => record('message from own page', getCmd(e.data?.msg) || ''));
global.addEventListener('fetch', e => record('fetch by own page', new URL(e.request.url).pathname));

/**
 * To be used in devtools console of the service worker.
 * Shows what holds the worker now, then the latest events, each of which restarts its unload timer.
 */
global.whyAlive = () => {
  const rows = {};
  for (const { cause, since } of holds) { // the oldest is first
    (rows[cause] ||= { cause: `hold: ${cause}`, detail: `since ${ago(since)}`, count: 0, last: 'now' }).count++;
  }
  console.table([
    ...Object.values(rows),
    ...Array.from(events.values()).slice(-MAX_SHOWN).reverse()
    .map(({ event, detail, count, last }) => ({ cause: event, detail, count, last: ago(last) })),
  ]);
};
