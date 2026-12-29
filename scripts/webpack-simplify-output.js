'use strict';

/**
 * Simplifies stepping in devtools debugger by removing (0,export)() wrapper in invocations
 * as we use `this` only in cases when it's specified explicitly e.g. `sender` for messages.
 * TODO: switch to another bundler that allows disabling this wrapper and ESM compatibility?
 */
const CALL_RE = /\(0,([$\w]+(?:\/\*[^*]+\*\/\s*)?(?:\.[$\w]+|\["[^"]+"]))\)(?=\()/g;
const { rspack } = require('@rspack/core');
const { ReplaceSource } = rspack.sources;

module.exports = class SimplifyOutputPlugin {
  constructor(test) {
    this.test = test;
  }
  apply(compiler) {
    const { Compilation } = compiler.rspack;
    compiler.hooks.thisCompilation.tap(this.constructor.name, (compilation) => {
      compilation.hooks.processAssets.tap({
        name: this.constructor.name,
        stage: Compilation.PROCESS_ASSETS_STAGE_OPTIMIZE,
      },
      (assets) => {
        for (const name in assets) {
          if (!this.test.test(name)) continue;
          const src = assets[name];
          const str = src.source().toString();
          let res;
          for (let m; (m = CALL_RE.exec(str));) {
            res ||= src instanceof ReplaceSource ? src : new ReplaceSource(src);
            res.replace(m.index, m.index + m[0].length - 1/*)*/, m[1]);
          }
          if (res) compilation.updateAsset(name, res);
        }
      });
    });
  }
};
