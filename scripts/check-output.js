/**
 * Checks that the built assets can be parsed by the oldest browsers allowed in manifest.json.
 * Runs at the end of `build` and `build:mv3`, or separately:
 *   node scripts/check-output.js [dir...]
 * Checks the existing `dist` and `dist-mv3` by default.
 */
const fs = require('fs');
const path = require('path');
const { parseSync, types: { traverseFast } } = require('@babel/core');

const MAX_SHOWN = 3;
const SNIPPET_BEFORE = 30;
const SNIPPET_AFTER = 50;
const isLogical = (n, op) => n.type === 'LogicalExpression' && n.operator === op;
const isRegExp = (n, flags) => n.type === 'RegExpLiteral' && (!flags || flags.test(n.flags));
/** Removes escapes and character classes, so that any `(` left is a real group */
const getGroups = n => n.pattern.replace(/\\[^]|\[(?:\\[^]|[^\]\\])*]/g, '');
/**
 * [name, first Chrome, first Firefox, test]
 * https://github.com/mdn/browser-compat-data/tree/main/javascript
 */
const SYNTAX = [
  ['?.', 80, 74, n => /^Optional(Call|Member)Expression$/.test(n.type) && n.optional],
  ['??', 80, 72, n => isLogical(n, '??')],
  ...['??=', '||=', '&&='].map(op => [
    op, 85, 79, n => n.type === 'AssignmentExpression' && n.operator === op,
  ]),
  ['class field', 72, 69, n => n.type === 'ClassProperty' && !n.static],
  ['static class field', 72, 75, n => n.type === 'ClassProperty' && n.static],
  ['private class field', 74, 90, n => n.type === 'ClassPrivateProperty'],
  ['private class method', 84, 90, n => n.type === 'ClassPrivateMethod'],
  ['#private in object', 91, 90, n => n.type === 'BinaryExpression' && n.left.type === 'PrivateName'],
  ['class static block', 94, 93, n => n.type === 'StaticBlock'],
  ['regexp `s` flag', 62, 78, n => isRegExp(n, /s/)],
  ['regexp `d` flag', 90, 88, n => isRegExp(n, /d/)],
  ['regexp `v` flag', 112, 116, n => isRegExp(n, /v/)],
  ['regexp lookbehind', 62, 78, n => isRegExp(n) && /\(\?<[=!]/.test(getGroups(n))],
  ['regexp named group', 64, 78, n => isRegExp(n) && /\(\?<[^=!]/.test(getGroups(n))],
  ['regexp \\p{}', 64, 78, n => isRegExp(n, /[uv]/) && /\\p\{/i.test(n.pattern.replaceAll('\\\\', ''))],
];

function getVersions(dir) {
  const manifest = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'));
  const chrome = parseInt(manifest.minimum_chrome_version);
  const firefox = parseInt(manifest.browser_specific_settings?.gecko?.strict_min_version);
  if (!chrome && !firefox) throw new Error('No minimum browser versions in manifest.json');
  return { chrome, firefox };
}

function getSnippet(code, pos) {
  return JSON.stringify(code.slice(Math.max(0, pos - SNIPPET_BEFORE), pos + SNIPPET_AFTER));
}

/** @return {string[]} problems */
function checkFile(code, syntax) {
  let ast;
  try {
    ast = parseSync(code, { babelrc: false, configFile: false, sourceType: 'script' });
  } catch (err) {
    return [`cannot be parsed: ${err.message.split('\n')[0]}${
      err.loc ? `\n      ${getSnippet(code, err.pos ?? 0)}` : ''
    }`];
  }
  const found = {};
  traverseFast(ast, n => {
    for (const [name, , , test] of syntax) {
      // Pointing at the operator if there is one, because its left side may be very long
      if (test(n)) (found[name] ||= []).push((n.left || n.object || n.callee)?.end ?? n.start);
    }
  });
  return Object.entries(found).map(([name, all]) => `${name} (${all.length})${
    all.slice(0, MAX_SHOWN).map(pos => `\n      ${getSnippet(code, pos)}`).join('')
  }`);
}

/** @return {boolean} true if there are no problems */
function checkDir(dir) {
  let versions, files;
  try {
    versions = getVersions(dir);
    files = fs.readdirSync(dir, { recursive: true }).filter(f => f.endsWith('.js')).sort();
    if (!files.length) throw new Error('No .js files to check');
  } catch (err) {
    console.error(`${dir}: FAILED\n  ${err.message}`);
    return false;
  }
  const { chrome, firefox } = versions;
  const syntax = SYNTAX.filter(([, ch, ff]) => chrome < ch || firefox < ff);
  const errors = files
  .map(f => [f, checkFile(fs.readFileSync(path.join(dir, f), 'utf8'), syntax)])
  .filter(([, problems]) => problems.length);
  const targets = [chrome && `Chrome ${chrome}`, firefox && `Firefox ${firefox}`];
  console.log(`${dir}: ${errors.length ? 'FAILED' : 'OK'}, ${files.length} files, ${
    targets.filter(Boolean).join(', ')
  }`);
  for (const [file, problems] of errors) {
    console.log([`  ${file}`, ...problems.map(p => `    ${p}`)].join('\n'));
  }
  return !errors.length;
}

function main() {
  const args = process.argv.slice(2);
  const dirs = args.length ? args : ['dist', 'dist-mv3'].filter(d => fs.existsSync(d));
  if (!dirs.length) console.error('Nothing to check, run `build` or `build:mv3` first');
  if (!dirs.length || dirs.map(checkDir).includes(false)) process.exitCode = 1;
}

exports.checkDir = checkDir;

if (require.main === module) main();
