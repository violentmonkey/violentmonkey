const fs = require('node:fs');
const { resolve } = require('path');
const { rspack } = require('@rspack/core');
const { alias, extensions, isCI, isProd, DIST, MV3 } = require('./common');
const { getBrowserTargets } = require('./manifest-helper');
const deepmerge = require('deepmerge');
const minimizer = isProd ? require('./webpack-minimizer') : [];
const SimplifyOutputPlugin = require('./webpack-simplify-output');

const PAGES = [
  'confirm',
  'options',
  'popup',
];
const PUBLIC_LIB = '/public/lib';
const sharedPlugins = [
  // new (require('@rsdoctor/core').RsdoctorRspackPlugin)({ autoOpenBrowser: true }),
];
const babelRe = /::|\bregex(\([^)]+\))?`/;
const babelReForInjected = RegExp(babelRe.source + /|\bfor \([^)]+? of /.source);
/** @param {Array<string|RegExp>} items */
const makePathTester = items => RegExp(
  items.map(re => re.source || re).join('|').replace(/\\?\//g, '[/\\\\]')
);

const getBaseConfig = (
  page,
  injected = page.startsWith('injected'),
) => /** @type {import('@rspack/core').Configuration} */({
  mode: isProd ? 'production' : 'development',
  target: 'browserslist:' + getBrowserTargets(),
  devtool: isProd && !+process.env.DEBUG
    ? false
    : `${injected ? 'inline-' : ''}source-map`,
  experiments: {
    css: !page,
    newCache: true,
  },
  output: {
    path: resolve(DIST),
    publicPath: '/',
    filename: '[name].js',
    cssFilename: '[name].css',
    hashFunction: 'xxhash64',
  },
  cache: isCI ? false : {
    name: `${MV3 ? 3 : 2}${isProd ? '' : 'd'}${+process.env.DEBUG || ''}-${page || 'pages'}`,
    type: 'persistent',
    buildDependencies: [
      __dirname + '/../{babel,.postcss}*.js',
      __dirname + '/../src/manifest.yml',
      __dirname + '/manifest-helper.js',
      ...fs.globSync(__dirname + '/webpack*.js'),
    ],
  },
  node: {
    global: false,
  },
  performance: {
    maxEntrypointSize: 1e6,
    maxAssetSize: 0.5e6,
  },
  resolve: {
    alias,
    extensions,
  },
  module: {
    rules: [
      // JS/TS
      {
        test: /\.m?[jt]sx?$/,
        exclude: file => /node_modules/.test(file) &&
          !/@vue[/\\]shared|@usync|@violentmonkey|cm5-css-mode-mod/.test(file),
        use: [
          {
            loader: 'builtin:swc-loader',
            options: {
              detectSyntax: 'auto',
              jsc: { loose: true },
            },
          }, {
            loader: 'babel-loader',
            codeFilter: injected ? babelReForInjected : babelRe,
            options: !injected ? {} : deepmerge(require('../babel.config.js'), {
              plugins: [
                ['@babel/plugin-transform-for-of', { assumeArray: true }],
              ],
            })
          },
        ].filter(Boolean),
      },
      // CSS including .module.css
      ...['src', 'node_modules'].map(dir => ({
        include: [resolve(dir)],
        test: /\.css$/,
        type: 'css/auto',
        use: [
          {
            loader: 'builtin:lightningcss-loader',
            // ❗ Must be present even if empty to enable automatic syntax downgrade using `targets`
            options: /**@type{import('@rspack/core').LightningcssLoaderOptions}*/({}),
          },
          dir === 'src' && 'postcss-loader',
        ].filter(Boolean),
      })),
      // SVG
      {
        test: /\.svg$/,
        type: 'asset/source',
        include: [resolve('src/resources/svg')],
      },
      // Vue
      {
        test: /\.vue$/,
        loader: 'rspack-vue-loader',
        options: {
          babelParserPlugins: ['functionBind'],
          compilerOptions: {
            whitespace: 'condense',
          },
          experimentalInlineMatchResource: true,
        },
      },
    ],
  },
  optimization: {
    concatenateModules: true, // makes output simpler and closer to prod in debugging
    inlineExports: true, // to match prod in dev
    splitChunks: !page && /**@type{import('@rspack/core').OptimizationSplitChunksOptions}*/({
      cacheGroups: {
        codemirror: {
          name: PUBLIC_LIB.slice(1) + '/codemirror',
          test: makePathTester([
            'cm5-css-mode-mod',
            '/codemirror',
            '/src/common/ui/code.*css$',
          ]),
          chunks: 'all',
          enforce: true,
          priority: 100,
        },
        'common-ui': {
          name: 'common-ui',
          test: makePathTester([
            /\bsvg/,
            '/src/common/(?!zip|router|.*cron)',
            '/@violentmonkey/shortcut',
            '/@?vue',
          ]),
          chunks: 'all',
          enforce: true,
        },
      },
    }),
    minimize: isProd,
    minimizer,
  },
  plugins: [
    sharedPlugins,
    !page && new SimplifyOutputPlugin(/(common.*?|index)\.js$/),
    !page && PAGES.map(key => new rspack.HtmlRspackPlugin({
      filename: `${key}/index.html`,
      chunks: [`${key}/index`],
      title: 'Violentmonkey',
      scriptLoading: 'blocking', // we don't need `defer` and it breaks in some browsers, see #1632
      meta: { viewport: 'width=device-width,initial-scale=1.0,minimum-scale=1.0,maximum-scale=1.0' },
      minify: true,
      inject: false,
      templateContent: ({ htmlRspackPlugin: { tags: { headTags: head, bodyTags: body } } }) =>
        `<!DOCTYPE html><meta charset=utf-8>${
          MV3 ? `<script src=/get-data.js?${key}></script>` : ''
        }${head.join('') + body.splice(0, body.length - 1).join('')}<body>${body}</body>`
          .replaceAll(`/${key}/`, ''),
    })),
  ].flat(),
});

exports.getBaseConfig = getBaseConfig;
exports.PAGES = PAGES;
exports.PUBLIC_LIB = PUBLIC_LIB;
