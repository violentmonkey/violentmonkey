global.chrome =
global.browser = {
  storage: {
    local: {
      get() {
        return Promise.resolve({});
      },
      set() {
        return Promise.resolve();
      },
    },
  },
  extension: {
    isAllowedFileSchemeAccess: async () => false,
    isAllowedIncognitoAccess: async () => false,
  },
  i18n: {
    getMessage: () => '',
  },
  runtime: {
    getURL: path => path,
    getManifest: () => ({
      icons: { 16: '' },
      options_ui: { page: 'a' },
    }),
    getPlatformInfo: async () => ({}),
  },
  tabs: {
    onRemoved: { addListener: () => {} },
    onReplaced: { addListener: () => {} },
    onUpdated: { addListener: () => {} },
  },
  windows: {
    getAll: () => [{}],
    getCurrent: () => ({}),
  },
};
if (!window.Response) window.Response = { prototype: {} };
const domProps = Object.getOwnPropertyDescriptors(window);
for (const k of Object.keys(domProps)) {
  // Skipping ***Storage and native global methods
  if (k.endsWith('Storage') || /^[a-z]/.test(k) && (k in global)) {
    delete domProps[k];
  }
}
Object.defineProperties(global, domProps);
delete MessagePort.prototype.onmessage; // to avoid hanging
global.IS_FIREFOX = false;
global.PAGE_MODE_HANDSHAKE = 123;
global.VAULT_ID = false;
global.navigator.serviceWorker = {};
global.__ = {
  TEST: true,
};
Object.assign(URL, {
  blobCache: {},
  createObjectURL(blob) {
    const blobUrl = `blob:${Math.random()}`;
    URL.blobCache[blobUrl] = blob;
    return blobUrl;
  },
});
Object.assign(global, require('@/common/safe-globals-shared'));
Object.assign(global, require('@/common/safe-globals'));
Object.assign(global, require('@/injected/safe-globals'));
Object.assign(global, require('@/injected/content/safe-globals'));
Object.assign(global, require('@/injected/web/safe-globals'));

// src/injected/web/index.js assigns this undeclared global (declared by a webpack banner in builds);
// newer Node versions throw in strict mode without it.
global.VMInitInjection = undefined;
