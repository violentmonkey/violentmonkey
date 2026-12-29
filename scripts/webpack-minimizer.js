const { rspack } = require('@rspack/core');
const TerserPlugin = require('terser-webpack-plugin');
const deepmerge = require('deepmerge');

const MIN = {
  extractComments: false,
  parallel: true,
  terserOptions: {
    compress: {
      // `terser` often inlines big one-time functions inside a small "hot" function
      reduce_funcs: false,
    },
    output: {
      ascii_only: true,
      comments: false,
      wrap_func_args: false, // disabling a premature optimization designed for old browsers
    },
  },
};
module.exports = [
  // ❗ Not using '...' because the built-in JS minimizer is applied ignoring these options
  new rspack.LightningCssMinimizerRspackPlugin(),
  new rspack.SwcJsMinimizerRspackPlugin({
    include: 'public/',
    ...MIN,
  }),
  // Using Terser as SWC aggressively inlines in potentially hot paths and doesn't drop leftovers
  new TerserPlugin(deepmerge(MIN, {
    include: /injected|zip/,
    terserOptions: {
      toplevel: true, // drop unused global vars and funcs
      compress: {
        ecma: 8, // ES2017 Object.entries and so on
        passes: 2, // necessary now since we removed plaid's minimizer
        unsafe_arrows: true, // it's 'safe' since we don't rely on function prototypes
      },
    },
  })),
  new rspack.SwcJsMinimizerRspackPlugin(deepmerge(MIN, {
    exclude: ['public/', /injected|zip/],
    terserOptions: {
      compress: {
        unsafe_arrows: true, // it's 'safe' since we don't rely on function prototypes
      },
    },
  })),
];
