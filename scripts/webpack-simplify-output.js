'use strict';

/**
 * Simplifies stepping in devtools debugger by removing (0,export)() wrapper in invocations
 * as we use `this` only in cases when it's specified explicitly e.g. `sender` for messages.
 * TODO: switch to another bundler that allows disabling this wrapper and ESM compatibility?
 */
const CALL_RE = /^;?\(0,([$\w]+(?:\/\*[^*]+\*\/\s*)?(?:\.[$\w]+|\["[^"]+"]))\)$/;
const ConcatenatedModule = require('webpack/lib/optimize/ConcatenatedModule');
const RuntimeTemplate = require('webpack/lib/template/RuntimeTemplate');
const webpack = require('webpack');
const { ReplaceSource } = webpack.sources;
const { replace } = ReplaceSource.prototype;

hookFunc(ConcatenatedModule, 'codeGeneration', (fn, me, args) => {
  ReplaceSource.prototype.replace = function (from, to, text, ...rest) {
    return replace.call(this, from, to, text.replace(CALL_RE, '$1'), ...rest);
  };
  const res = Reflect.apply(fn, me, args);
  ReplaceSource.prototype.replace = replace;
  return res;
});

hookFunc(RuntimeTemplate, 'exportFromImport', (fn, me, args) => {
  const res = Reflect.apply(fn, me, args);
  return res.replace(CALL_RE, '$1');
});

function hookFunc(obj, name, hook) {
  if (typeof obj === 'function') obj = obj.prototype;
  obj[name] = new Proxy(obj[name], {apply: hook});
}
