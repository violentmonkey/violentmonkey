const babelLoader = require('babel-loader');
const babelRe = /::|\bregex(\([^)]+\))?`/;
const babelReInjected = /\bfor \([^)]+? of /;

module.exports = function conditionalBabelLoader(...args) {
  if (babelRe.test(args[0])
  || this.context.includes('injected') && babelReInjected.test(args[0])) {
    return babelLoader.call(this, ...args);
  }
  this.callback(null, ...args);
};
