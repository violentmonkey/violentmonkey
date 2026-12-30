const { alias, extensions } = require('./scripts/common');
const { getBrowserTargets } = require('./scripts/manifest-helper');

const isTest = process.env.BABEL_ENV === 'test';

module.exports = {
  targets: getBrowserTargets(),
  presets: [
    isTest && ['@babel/preset-env', {
      useBuiltIns: false,
      bugfixes: true,
      // debug: true,
      loose: true,
    }],
  ].filter(Boolean),
  plugins: [
    isTest && ['babel-plugin-module-resolver', {
      alias,
      extensions,
    }],
    './scripts/babel-plugin-safe-bind.js',
    ['babel-plugin-transform-regex', {
      removeImport: true,
      disableUnicodeSets: true,
    }],
  ].filter(Boolean),
};
