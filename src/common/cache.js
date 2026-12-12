export default function initCache({
  lifetime: defaultLifetime = 3000,
  onDispose,
} = {}) {
  // setTimeout call is very expensive when done frequently,
  // 1000 calls performed for 50 scripts consume 50ms on each tab load,
  // so we'll schedule trim() just once per event loop cycle,
  // and then trim() will trim the cache and reschedule itself to the earliest expiry time.
  let timer;
  let minLifetime = -1;
  // same goes for the performance.now() used by hit() and put() which is why we expose batch(true)
  // to start an operation that reuses the same value of now(), and batch(false) to end it
  let batchStartTime;
  /** @typedef {{ value: any, time: number, lifetime?: number }} CacheEntry */
  /** @type {Map<string,CacheEntry>} */
  const cache = new Map();
  const OVERRUN = 1000; // in ms, to reduce frequency of calling setTimeout

  return {
    _data: cache,
    /**
     * @param enable
     * @return {DOMHighResTimeStamp|number}
     */
    batch: enable => (batchStartTime = enable ? performance.now() : 0),
    /**
     * @param {string} key
     * @return {true | void} true if the value was present
     */
    del(key) {
      const entry = cache.get(key);
      if (entry) {
        cache.delete(key);
        onDispose?.(entry.value, key);
        return true;
      }
    },
    destroy() {
      // delete all keys to make sure onDispose is called for each value
      if (onDispose) for (const [k, v] of cache) delEntry(k, v);
      else cache.clear();
      timer &&= clearTimeout(timer);
    },
    /**
     * @param {string} key
     * @param {any} [def]
     * @param {boolean} [shouldHit]
     * @return {*}
     */
    get(key, def, shouldHit = true) {
      const entry = cache.get(key);
      if (entry) {
        def = entry.value;
        if (shouldHit) reschedule(entry, entry.lifetime);
      }
      return def;
    },
    /**
     * @param {string} key
     * @return {boolean}
     */
    has: cache.has.bind(cache),
    /**
     * @param {string} key
     * @param {number} [lifetime]
     * @return {void}
     */
    hit(key, lifetime) {
      const entry = cache.get(key);
      if (entry) {
        if (lifetime) entry.lifetime = lifetime;
        reschedule(entry, lifetime);
      }
    },
    /**
     * @param {string} key
     * @param {any} [def]
     * @return {*}
     */
    pop(key, def) {
      const entry = cache.get(key);
      if (entry) {
        def = entry.value;
        delEntry(key, entry);
      }
      return def;
    },
    /**
     * @template T
     * @param {string} key
     * @param {T} value
     * @param {number} [lifetime]
     * @return {T}
     */
    put(key, value, lifetime) {
      const entry = lifetime ? { value, lifetime } : { value };
      cache.set(key, entry);
      reschedule(entry, lifetime);
      return value;
    },
    /**
     * @param {(val:?, key:string) => void} fn
     * @param {any} [thisObj]
     * @return {true | void}
     */
    some(fn, thisObj) {
      for (const [key, { value }] of cache) {
        if (fn.call(thisObj, value, key)) {
          return true;
        }
      }
    },
  };

  /**
   * @param {string} key
   * @param {CacheEntry} [entry]
   */
  function delEntry(key, entry) {
    cache.delete(key);
    onDispose?.(entry.value, key);
  }
  function reschedule(entry, lifetime = defaultLifetime) {
    entry.time = batchStartTime || performance.now();
    if (timer) {
      if (lifetime >= minLifetime) return;
      clearTimeout(timer);
    }
    minLifetime = lifetime;
    timer = setTimeout(trim, lifetime + OVERRUN);
  }
  function trim() {
    const now = performance.now();
    let closestExpiry = Number.MAX_SAFE_INTEGER;
    for (const [key, entry] of cache) {
      const { time, lifetime = defaultLifetime } = entry;
      const expiry = time + lifetime;
      if (expiry < now) {
        delEntry(key, entry);
      } else if (expiry < closestExpiry) {
        closestExpiry = expiry;
      }
    }
    minLifetime = closestExpiry - now;
    timer = closestExpiry < Number.MAX_SAFE_INTEGER
      ? setTimeout(trim, minLifetime + OVERRUN)
      : 0;
  }
}
