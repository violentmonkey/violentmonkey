import { BLACKLIST, BLACKLIST_NET, FILE_GLOB_ALL, kSortExec } from '@/common/consts';

export const DEFAULT_UPDATE_CRON = '0 12 * * *';
export const kAutocompleteOnTyping = 'autocompleteOnTyping';
export const kEditAsString = 'editAsString';
export const kFiltersPopup = 'filtersPopup';
export const kFindUrls = 'findUrls';
export const kGmCookieHttpOnly = 'gmCookieHttpOnly';
export const kGmDownloadViaApi = 'gmDownloadViaApi';
export const kKillTrailingSpaceOnSave = 'killTrailingSpaceOnSave';
export const kMcpHideTabTitle = 'mcpHideTabTitle';
export const kMcpTabUrl = 'mcpTabUrl';
export const kAutoInstallUpdates = 'autoInstallUpdates';
export const kPageMenuCommands = 'pageMenuCommands';
export const kPopupWidth = 'popupWidth';
export const kShowTrailingSpace = 'showTrailingSpace';
export const kScriptTemplate = 'scriptTemplate';
export const kUpdateEnabledScriptsOnly = 'updateEnabledScriptsOnly';
export const kUpdateCron = 'updateCron';
export const kValueEditor = 'valueEditor';
const defaultsEditorCommon = {
  [kAutocompleteOnTyping]: 100,
  lineWrapping: false,
  indentWithTabs: false,
  indentUnit: 2,
  tabSize: 2,
  undoDepth: 500,
};
export const defaultsEditor = {
  [kKillTrailingSpaceOnSave]: true,
  [kShowTrailingSpace]: true,
  ...defaultsEditorCommon,
};
export const defaultsFilters = {
  /** turned on for new installs in on-installed.js */
  showAllSites: false,
  showEnabledFirst: false,
  showOrder: false,
  showVisit: false,
  /** @type {VMScriptSortMode} */
  sort: kSortExec,
  viewSingleColumn: false,
  viewTable: false,
};
export default {
  [IS_APPLIED]: true,
  [BLACKLIST]: FILE_GLOB_ALL,
  [BLACKLIST_NET]: FILE_GLOB_ALL,
  [kPopupWidth]: 320,
  /** When off, checking all scripts (scheduled or in the dashboard) only marks new versions */
  [kAutoInstallUpdates]: true,
  [kUpdateEnabledScriptsOnly]: true,
  [kGmCookieHttpOnly]: false,
  [kGmDownloadViaApi]: false,
  [kMcpHideTabTitle]: false,
  /** @type {'hidden' | 'path' | 'query' | 'full'} the last part to keep;
   * no fragment by default as it may contain a secret e.g. on E2EE sites */
  [kMcpTabUrl]: 'query',
  [kPageMenuCommands]: false,
  /** @deprecated Kept for backward compatibility; will be removed in the future. */
  autoUpdate: 1,
  [kUpdateCron]: DEFAULT_UPDATE_CRON,
  // ignoreGrant: false,
  lastUpdate: 0,
  lastModified: 0,
  /** @type {VMBadgeMode} */
  showBadge: 'unique',
  badgeColor: '#880088',
  badgeColorBlocked: '#888888',
  exportSettings: true,
  exportValues: true,
  exportNameTemplate: '[violentmonkey]_YYYY-MM-DD_HH.mm.ss',
  [EXPOSE]: { // use percent-encoding for '.'
    'greasyfork%2Eorg': true,
    'sleazyfork%2Eorg': false,
  },
  closeAfterInstall: false,
  editAfterInstall: false,
  helpForLocalFile: true,
  /** Show GM_registerMenuCommand entries in the page/frame context menu (disabled by default). */
  trackLocalFile: false,
  autoReload: false,
  features: null,
  syncScriptStatus: true,
  syncAutomatically: true,
  sync: null,
  customCSS: '',
  importScriptData: true,
  importSettings: true,
  notifyUpdates: false,
  notifyUpdatesGlobal: false, // `true` ignores script.config.notifyUpdates
  version: null,
  /** @type {VMScriptInjectInto} */
  defaultInjectInto: AUTO,
  ffCsp: false,
  ffInject: false,
  xhrInject: false,
  filters: defaultsFilters,
  [kFiltersPopup]: {
    /** @type {VMScriptSortMode} */
    sort: kSortExec,
    enabledFirst: false,
    groupRunAt: true,
    /** @type {'' | 'hide' | 'group' | boolean} '' = show, boolean = old VM backup */
    hideDisabled: '',
  },
  [kFindUrls]: [
    'https://greasyfork.org/scripts/by-site/%s',
    'https://openuserjs.org/?q=%s',
  ].join('\n'),
  editor: defaultsEditor,
  editorTheme: '',
  editorThemeName: null,
  editorWindow: false, // whether popup opens editor in a new window
  editorWindowPos: {}, // { left, top, width, height }
  editorWindowSimple: true, // whether to open a simplified popup or a normal browser window
  [kScriptTemplate]: `\
// ==UserScript==
// @name        New script {{name}}
// @namespace   ${VIOLENTMONKEY} Scripts
// @icon        {{icon}}
// @version     1.0.0
//
// @match       {{url}}
// @grant       none
//
// @author      -
// @description
// ==/UserScript==
`,
  showAdvanced: true,
  [kValueEditor]: {
    ...defaultsEditorCommon,
    [kEditAsString]: true,
  },
  /** @type {'' | 'dark' | 'light'} */
  uiTheme: '',
};
