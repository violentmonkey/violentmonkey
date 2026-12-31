'use strict';

const babelParser  = require('@babel/eslint-parser').default;
const eslintJS = require('@eslint/js');
const globals = require('globals');
const jestConfig = require('eslint-plugin-jest').configs['flat/recommended'];
const pluginSecureCoding = require('eslint-plugin-secure-coding');
const pluginVue = require('eslint-plugin-vue');
// const eslintConfigPrettier  = require('eslint-config-prettier/flat');
// const pluginStylistic = require('@stylistic/eslint-plugin');

const { readGlobalsFile, restrictedSyntax } = require('./scripts/webpack-util');
const NO_IMPORT = [{
  group: ['**/*safe-globals*'],
  message: 'Cannot be imported explicitly. ' +
    'Vue templates should use `const foo = IMPLICIT_GLOBAL;`',
}];
const DIR = '{src,scripts,test}/**/*.';
const EXT = '{js,mjs,vue}';
const ALL = DIR + EXT;
const LANG = {
  ecmaVersion: 'latest',
  parser: babelParser,
  parserOptions: {
    requireConfigFile: false,
    babelOptions: {
      babelrc: false,
      configFile: false,
      parserOpts: {
        plugins: ['functionBind'],
      },
    },
  },
  sourceType: 'module',
};
const ovr = makeOverrides();

module.exports = /**@type{import('eslint').Linter.RulesRecord[]}*/[
  {
    ignores: [
      '*/',
      '!{src,test,scripts}/',
    ],
  },
  eslintJS.configs.recommended,
  // eslintConfigPrettier,
  pluginSecureCoding.configs.recommended,
  // pluginStylistic.configs.recommended,
  {
    files: [ALL],
    languageOptions: LANG,
    plugins: {
      // '@stylistic': pluginStylistic,
    },
    rules: {
      'no-constant-condition': 'off',
      'no-restricted-imports': [2, { patterns: NO_IMPORT }],
      'no-shadow': 2,
      'no-unused-expressions': 2,
      'no-unused-vars': [2, { caughtErrors: 'none' }],
      'no-use-before-define': ['error', {
        'functions': false,
        'classes': true,
        'variables': false, // allowing for upper scopes
        'allowNamedExports': true,
      }],
      // copied from airbnb-base, replaced 4 with 8
      'object-curly-newline': ['error', {
        ObjectExpression: { minProperties: 8, multiline: true, consistent: true },
        ObjectPattern: { minProperties: 8, multiline: true, consistent: true },
        ImportDeclaration: { minProperties: 8, multiline: true, consistent: true },
        ExportDeclaration: { minProperties: 8, multiline: true, consistent: true },
      }],
      'semi': ['error'],
      'secure-coding/no-hardcoded-credentials': [0],
      'secure-coding/no-unsafe-regex-construction': [0],
    },
  },
  {
    files: [ALL],
    // `browser` is a local variable since we remove the global `chrome` and `browser` in injected*
    // to prevent exposing them to userscripts with `@inject-into content`
    ignores: [...ovr.FILES_INJECTED, ...ovr.FILES_SHARED],
    languageOptions: { ...LANG, globals: ovr.GLOBALS_COMMON },
  }, {
    files: ovr.FILES_SHARED,
    languageOptions: { globals: ovr.GLOBALS_COMMON },
  }, {
    files: ovr.FILES_WEB,
    languageOptions: { globals: ovr.GLOBALS_WEB },
  }, {
    files: ovr.FILES_CONTENT,
    languageOptions: { globals: ovr.GLOBALS_CONTENT },
  }, {
    files: ovr.FILES_INJECTED,
    ignores: [...ovr.FILES_CONTENT, ...ovr.FILES_WEB],
    languageOptions: { globals: ovr.GLOBALS_INJECTED_INTERSECT },
  }, {
    files: [...ovr.FILES_INJECTED, ...ovr.FILES_SHARED],
    rules: ovr.INJECTED_RULES,
  }, {
    files: ovr.FILES_WEB,
    rules: {
      'no-restricted-syntax': [
        ...ovr.INJECTED_RULES['no-restricted-syntax'],
        {
          selector: '[regex], NewExpression[callee.name="RegExp"]',
          message: 'RegExp internally depends on a *ton* of stuff that may be spoofed or broken',
          // https://262.ecma-international.org/12.0/#sec-regexpexec
        },
      ],
    },
  }, {
    files: ['src/background/{sw,utils/{offscreen,*mv3}}.js'],
    languageOptions: {
      globals: {
        ...globals.serviceworker,
        ...globals.webextensions,
      },
    },
  }, {
    // build scripts
    files: [
      '*.' + EXT,
      '{scripts,test}/**/*.' + EXT,
    ],
    languageOptions: {
      globals: globals.node,
    },
    rules: {
      'global-require': 0,
      'import/newline-after-import': 0,
      'import/no-extraneous-dependencies': 0, // spits errors in github action
      'import/extensions': 0,
    }
  },
  ...pluginVue.configs['flat/essential'],
  {
    files: [DIR + 'vue'],
    languageOptions: {
      parserOptions: { parser: babelParser }, // for <script>
    },
    rules: {
      'vue/multi-word-component-names': 0,
    },
  }, {
    files: ['test/**/*.' + EXT],
    ...jestConfig,
    rules: {
      ...jestConfig.rules,
    },
    languageOptions: {
      globals: { ...globals.node, ...globals.jest },
    },
  },
];

function makeOverrides() {
  /* Note that `injected` uses several more `common` files indirectly, but we check just these
   * two automatically because they are trivial by design and must always pass the check */
  const GLOBALS_SHARED = Object.assign(getGlobals('*'), globals.browser);
  const GLOBALS_INJECTED = {
    ...getGlobals('injected'),
    PAGE_MODE_HANDSHAKE: false,
    VAULT_ID: false,
  };
  GLOBALS_SHARED.IS_FIREFOX = // added in webpack's DefinePlugin
  GLOBALS_SHARED.__ = GLOBALS_INJECTED.__ = false;
  function getGlobals(path) {
    const res = {};
    const { ast } = readGlobalsFile(path, { ast: true });
    ast.program.body.forEach(body => {
      const { declarations } = body.declaration || body;
      if (!declarations) return;
      declarations.forEach(function processId({
        id: {
          left,
          properties,
          name = left && left.name,
        },
      }) {
        if (name) {
          // const NAME = whatever
          // We consider `let` immutable too to avoid unintentional reassignment
          res[name] = false;
        } else if (properties) {
          // const { NAME1, prototype: { NAME2: ALIAS2 } } = whatever
          properties.forEach(({ value }) => processId({ id: value }));
        }
      });
    });
    return res;
  }

  const justContent = getGlobals('injected/content');
  const justWeb = getGlobals('injected/web');
  const intersection = { ...GLOBALS_SHARED, ...GLOBALS_INJECTED };
  for (const k in justContent) if (k in justWeb) intersection[k] = false;
  return {
    FILES_CONTENT: [
      'src/injected/index.js',
      'src/injected/content/**/*.js',
    ],
    FILES_INJECTED: [
      'src/injected/**/*.js',
    ],
    FILES_SHARED: [
      'src/common/browser.js',
      'src/common/consts.js',
      'src/common/safe-globals-shared.js',
    ],
    FILES_WEB: [
      'src/injected/web/**/*.js',
    ],
    GLOBALS_INJECTED,
    GLOBALS_SHARED,
    GLOBALS_COMMON: {
      ...globals.browser,
      ...GLOBALS_SHARED,
      ...getGlobals('common'),
      regex: false, // babel-plugin-transform-regex
      require: false, // rspack or node
    },
    GLOBALS_CONTENT: { ...GLOBALS_SHARED, ...GLOBALS_INJECTED, ...justContent },
    GLOBALS_WEB: { ...GLOBALS_SHARED, ...GLOBALS_INJECTED, ...justWeb },
    GLOBALS_INJECTED_INTERSECT: intersection,
    INJECTED_RULES: {
      'no-restricted-imports': [
        'error', {
          patterns: [...NO_IMPORT, {
            group: ['*/common', '*/common/*', '!*/common/consts'],
            message: 'Beware of unsafe access to globals/prototypes',
          }],
        }
      ],
      'no-restricted-syntax': ['error', ...restrictedSyntax],
    },
  };
}
