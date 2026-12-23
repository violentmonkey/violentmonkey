// ❗Exports used by `injected` must make ::safe() calls and use __proto__:null.
// ❗Strings and numbers are inlined via InlineConstantExportsPlugin regardless of length.

export const INFERRED = 'inferred';
export const HOMEPAGE_URL = 'homepageURL';
export const SUPPORT_URL = 'supportURL';

/** A relaxed check, see METABLOCK_RE description */
export const USERSCRIPT_META_INTRO = '==UserScript==';
export const GM4_ALIAS = {
  __proto__: null,
  getResourceURL: 'getResourceUrl',
  xmlhttpRequest: 'xmlHttpRequest',
};
/** A strictly valid metablock should start at the beginning of the line:
 * "// ==UserScript==" with exactly one \x20 space inside.
 * To match Tampermonkey's relaxed parsing, we allow any preceding text at line start
 * (i.e. not just spaces for indented metablock comments, but literally anything)
 * and inside, but we'll warn about this later in the installer/editor. */
export const METABLOCK_RE = regex({ disable: { n: true } })`
# 1          2           3
  ((?:^|\n)(.*?)\/\/([\x20\t]*)==UserScript==)
# 4
  ([\s\S]*?\n)
# 5  6          7
  ((.*?)\/\/([\x20\t]*)==\/UserScript==)
`;
export const META_STR = 'metaStr';
export const ESC_GLOB_RE = /[\\.?+[\]{}()|^$]/g;
export const ESC_STR_RE = /[*\\.?+[\]{}()|^$]/g;
export const NEWLINE_END_RE = /\n((?!\n)\s)*$/;

// setTimeout truncates the delay to a 32-bit signed integer so the max delay is ~24 days
export const TIMEOUT_MAX = 0x7FFF_FFFF;
export const TIMEOUT_HOUR = 60 * 60 * 1000;
export const TIMEOUT_24HOURS = 24 * 60 * 60 * 1000;
export const TIMEOUT_WEEK = 7 * 24 * 60 * 60 * 1000;

export const __CODE = /*@__PURE__*/Symbol('code'); // not enumerable and stripped when serializing
export const AREA_TOP = 1;
export const AREA_INCOGNITO = 2;
export const BGDATA = 'BGDATA';
export const BLACKLIST = 'blacklist';
export const BLACKLIST_NET = BLACKLIST + 'Net';
export const BLOB_LIFE = 60e3;
export const DOC_TOP = 1;
export const DOC_TOP_PRERENDER = 2;
export const DOC_TOP_REIFY = 3;
export const DOC_TOP_REIFY_DONE = 4;
export const ERR_BAD_PATTERN = 'Bad pattern';
export const ERRORS = 'Errors';
export const FETCH_OPTS = 'fetchOpts';
export const FILE_GLOB_ALL = 'file://*/*';
export const GLOB_ALL = '*://*/*';
export const ID_BAD_REALM = -1;
export const ID_INJECTING = 2;
export const INCOGNITO = 'incognito';
export const KNOWN_INJECT_INTO = {
  __proto__: null,
  // Using the default injection order: auto, page, content
  [AUTO]: 1,
  [PAGE]: 1,
  [CONTENT]: 1,
};
/** Maximum serialized script call/result length, shared by both bridge realms. */
export const MCP_RESULT_MAX = 256 * 1024;
/** Maximum length of an error message reported by a script. */
export const MCP_ERROR_MAX = 8192;
export const MULTI = 'multi';
export const NO_CACHE = { cache: 'no-cache' };
export const ROUTE_NEW_SCRIPT = '_new';
export const RUN_AT_RE = /^document-(start|body|end|idle)$/;
export const TAB_ABOUT = 'about';
export const TAB_RECYCLE = 'recycleBin';
export const TAB_SCRIPTS = SCRIPTS;
export const TAB_SETTINGS = 'settings';
export const TL_AWAIT = 'topLevelAwait';
/** @type {(str: string, opts?: {}) => Uint8Array} */
export const U8_fromBase64 = !__.WEB && Uint8Array.fromBase64;
export const UA_PROPS = ['userAgent', 'brands', 'mobile', 'platform'];
export const UNWRAP = 'unwrap';
export const UPLOAD = 'upload';
export const VALUES = 'values';
export const VM_HOME = 'https://violentmonkey.github.io/';
export const VM_DOCS_INJECT_INTO = VM_HOME + 'posts/inject-into-context/';
export const VM_DOCS_MATCHING = VM_HOME + 'api/matching/';
export const WATCH_STORAGE = 'watchStorage';
export const XHR_COOKIE_RE = /:\W+([-\w]+)/; // extracts ://id in Chrome, ://{id} in Firefox

/** No space, just k or M without B, sizes below 1k shown as 0k or 1k rounded */
export const FMT_SIZE_TIGHT = 1;
/** Show B in kB and MB unit suffix */
export const FMT_SIZE_KB_MB = 2;

export const kAlarmRemove = 'remove';
export const kAlarmSync = 'sync';
export const kAlarmUpdate = 'update';
export const kContentType = 'content-type';
export const kDiscard = 'discard';
export const kDownloadMode = 'downloadMode';
export const kDownloads = 'downloads';
export const kFileName = 'fileName';
export const kLogCapture = 'logCapture';
export const kMainFrame = 'main_frame';
export const kNotifications = 'notifications';
export const kOrigTag = 'origTag';
export const kSessionId = 'sessionId';
export const kSortAlpha = 'alpha';
export const kSortAuthor = 'author';
export const kSortExec = 'exec';
export const kSortSize = 'size';
export const kSortUpdate = 'update';
export const kSortVisit = 'visit';
export const kSubFrame = 'sub_frame';
export const kTag = 'tag';
export const kUseMenu = 'useMenu';
export const kXhrType = 'xhrType';

export const cmdFetchSelf = 'FetchSelf';
export const cmdOffscreen = 'Offscreen';
export const cmdPopup = 'Popup';
export const cmdPopupPort = 'PopupPort';
export const cmdUndoImport = 'UndoImport';

export const pgConfirm = 'confirm';
export const pgOptions = 'options';
export const pgPopup = 'popup';
