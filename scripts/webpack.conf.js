const fs = require('node:fs');
const { resolve } = require('path');
const { rspack } = require('@rspack/core');
const { getVersion, gitDescribe } = require('./version-helper');
const { isProd, MV3 } = require('./common');
const { configLoader } = require('./config-helper');
const { getBaseConfig, PAGES, PUBLIC_LIB } = require('./webpack-base');
const ForbidNamespaceFallbackPlugin = require('./webpack-forbid-ns-fallback-plugin');
const { VueLoaderPlugin } = require('rspack-vue-loader');
const { GLOBALS, addWrapperWithGlobals, getCodeMirrorThemes } = require('./webpack-util');

// Avoiding collisions with globals of a content-mode userscript
const INIT_FUNC_NAME = '**VMInitInjection**';
const IS_FIREFOX_MV2 = 'IS_FIREFOX_MV2';
const VAULT_ID = 'VAULT_ID';
const PAGE_MODE_HANDSHAKE = 'PAGE_MODE_HANDSHAKE';
const pgBG = 'background';
const pgInjected = 'injected';
const pgInjectedWeb = 'injected-web';
const pgOffscreen = 'offscreen';
const pgSW = 'sw';
const pgZipWorker = 'zip-worker';

configLoader
  // Default values
  .add({
    DEBUG: false,
  })
  // Load from `./.env`
  .envFile()
  // Load from `process.env`
  .env();

const pickEnvs = (items) => {
  return Object.assign({}, ...items.map(key => ({
    [`__.${key}`]: JSON.stringify(configLoader.get(key)),
  })));
};

const defsObj = {
  ...pickEnvs([
    'SYNC_GOOGLE_DESKTOP_ID',
    'SYNC_GOOGLE_DESKTOP_SECRET',
    'SYNC_ONEDRIVE_CLIENT_ID',
    'SYNC_ONEDRIVE_ACCOUNT_TYPE',
    'SYNC_DROPBOX_CLIENT_ID',
  ]),
  ...Object.fromEntries(Object.entries({
    INIT_FUNC_NAME,
    MV3,
    PUBLIC_LIB: PUBLIC_LIB + '/',
    CODEMIRROR_THEMES: getCodeMirrorThemes(),
    DEBUG: +process.env.DEBUG || 0,
    DEV: !isProd,
    TEST: process.env.BABEL_ENV === 'test',
    VM_VER: getVersion(),
    VM_VER_COMMIT: gitDescribe().replace(/^[^-]+(?:-\d+(-)g)?/, '$1'), // "-6b78bbd" or ""
  }).map(([k, v]) => ['__.' + k, v])),
  __VUE_OPTIONS_API__: true,
  __VUE_PROD_DEVTOOLS__: false,
  __VUE_PROD_HYDRATION_MISMATCH_DETAILS__: false,
  IS_FIREFOX: !MV3 && IS_FIREFOX_MV2,
};
// avoid running webpack bootstrap in a potentially hacked environment
// after documentElement was replaced which triggered reinjection of content scripts
const skipReinjectionHeader = `if (window["${INIT_FUNC_NAME}"] !== 1)`;
const skipExtensionModules = new rspack.NormalModuleReplacementPlugin(/\/consts-ext(\.js)?$/,
  'data:text/javascript,' + encodeURIComponent(
    fs.readFileSync(resolve('./src/common/consts-ext.js'), 'utf8')
      .replace(/(?<=export const \S+ = )[^]+?(?=[\r\n]export |$)/g, 'undefined;')
  )
);
const ownWrappers = (getGlobals) => ({
  header: () => '"use strict";{' + getGlobals(),
  footer: '}',
  test: /^(?!injected|public).*\.js$/,
});

const buildConfig = (page, entry, globalsScope, wrap, init) => {
  const SW = page === pgSW ? 1 : 0;
  const EXT = ['', pgBG, pgSW].includes(page);
  const vars = {
    ...defsObj,
    '__.BG': SW || page === pgBG,
    '__.EXT': EXT,
    '__.INJECTED': [pgInjected, pgInjectedWeb, pgZipWorker].includes(page),
    '__.OFFSCREEN': page === pgOffscreen,
    '__.SW': SW,
    '__.SW_CLIENT': MV3 && (!page || page === pgOffscreen),
    '__.WEB': [pgInjectedWeb, pgZipWorker].includes(page),
  };
  const config = getBaseConfig(page);
  if (entry) config.entry = { [page]: entry };
  if (init) init(config, vars);
  if (wrap) addWrapperWithGlobals(globalsScope, config, vars, wrap);
  for (const v in vars) vars[v] = JSON.stringify(vars[v]);
  config.plugins.push(new rspack.DefinePlugin(vars), !EXT && skipExtensionModules);
  return config;
};

module.exports = [
  buildConfig('', '', GLOBALS.common, ownWrappers, (config) => {
    config.plugins.push(
      new VueLoaderPlugin(),
      require('unplugin-icons/rspack')(),
    );
    config.entry = Object.fromEntries(PAGES.map(p => [p + '/index', './src/' + p]));
    config.resolve.alias = {
      ...config.resolve.alias,
      '../css/css$': 'cm5-css-mode-mod',
      // for local build when using "link:../cm5-css-mode-mod"
      codemirror: resolve('./node_modules/codemirror'),
    };
  }),

  !MV3 && buildConfig(pgBG, './src/background', GLOBALS.common, ownWrappers, (config) => {
    // building separately to enable __.BG and because there's almost no shared code
    config.entry = {
      [pgBG + '/index']: {
        import: './src/' + pgBG,
        html: false,
      },
    };
  }),

  MV3 && buildConfig(pgSW, './src/background/sw', GLOBALS.common, ownWrappers, (config) => {
    config.plugins.push(
      new rspack.NormalModuleReplacementPlugin(/\/tld-impl$/, (r) => { r.request += '-mv3'; }),
    );
  }),

  MV3 && buildConfig(pgOffscreen, './src/offscreen', GLOBALS.common, ownWrappers, (config) => {
    config.output.filename = `${pgOffscreen}/index.js`;
    config.plugins.push(new rspack.HtmlRspackPlugin({
      filename: `${pgOffscreen}/index.html`,
      chunks: [`${pgOffscreen}/index`],
      inject: false,
      templateContent: '<meta charset=utf-8><script src=index.js></script>',
    }));
  }),

  MV3 && buildConfig('tld', 'tldts', GLOBALS.minimal, null, (config) => {
    config.output.path += PUBLIC_LIB;
    config.output.library = {
      type: 'global',
      name: 'tld',
    };
  }),

  buildConfig(pgInjected, './src/injected', GLOBALS.injectedContent, (getGlobals) => ({
    header: () => `${skipReinjectionHeader} { ${getGlobals()}`,
    footer: '}',
  }), (config) => {
    config.plugins.push(new ForbidNamespaceFallbackPlugin());
  }),

  buildConfig(pgInjectedWeb, './src/injected/web', GLOBALS.injectedWeb, (getGlobals) => ({
    header: () => `${skipReinjectionHeader} window["${INIT_FUNC_NAME}"] = ` +
      `(${IS_FIREFOX_MV2}, ${PAGE_MODE_HANDSHAKE},${VAULT_ID}) => { "use strict"; ${getGlobals()}` +
      'let VMInitInjection;\n',
    footer: 'return VMInitInjection};1',
  }), (config) => {
    config.output.iife = false;
    config.plugins.push(new ForbidNamespaceFallbackPlugin());
  }),

  buildConfig(pgZipWorker, './src/common/zip-worker.js', GLOBALS.minimal, ownWrappers, (
    config, vars
  ) => {
    config.output.path += PUBLIC_LIB;
    config.output.iife = false;
    // Drop async leftovers in fflate as we use sync methods inside a dedicated Worker.
    vars['typeof queueMicrotask'] = vars['typeof setTimeout'] = 'undefined';
  }),
].filter(Boolean);
