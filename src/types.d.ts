/* tslint:disable:no-namespace */
/// <reference types="@violentmonkey/types" />
/// <reference types="@types/chrome" />
//#region Generic

declare type NumBool = 0 | 1
/** null means "default" or "inherit from global" */
declare type NumBoolNull = 0 | 1 | null
declare type StringMap = { [key: string]: string }
declare type PlainJSONValue = browser.extensionTypes.PlainJSONValue;

type DeepPartial<T> = {
  [P in keyof T]?: T[P] extends object ? DeepPartial<T[P]> : T[P];
};

//#endregion Generic
//#region GM-specific

/**
 * Script context object used by GM### API
 */
declare interface GMContext {
  async?: boolean;
  id: number;
  resCache: StringMap;
  resources: StringMap;
  displayName: string;
}

declare type GMMcpReport = (value: unknown, options?: { error?: string }) => Promise<void>;
declare interface GMMcpHandler {
  description?: string;
  /** JSON Schema shown to the agent as a hint; the handler validates its own params. */
  inputSchema?: { [key: string]: PlainJSONValue };
  /** Settles the call with its return value or thrown error. */
  handle(call: { params: PlainJSONValue; report: GMMcpReport }): unknown;
}
declare interface GMMcp {
  /** Merges handlers by name. Resolves to a function that removes the handlers it added. */
  register(handlers: { [name: string]: GMMcpHandler }): Promise<() => Promise<void>>;
  /** Reports a result that is not tied to a call. */
  report: GMMcpReport;
}
declare const GM_mcp: GMMcp;
declare namespace GM {
  const mcp: GMMcp;
}

/**
 * GM_xmlhttpRequest paraphernalia
 */
declare namespace GMReq {
  type EventType = keyof XMLHttpRequestEventMap;
  type EventTypeMap = { [name: EventType]: boolean };
  type Response = string | Blob | ArrayBuffer;
  type UserOpts = VMScriptGMDownloadOptions | VMScriptGMXHRDetails<any>;
  interface BG {
    cb: (data: GMReq.Message.BGAny) => Promise<void>;
    cbe: (err: string|Error) => Promise<void>;
    /** URL origin for `Cookie` and `Set-Cookie` headers */
    cookie?: string;
    cookieErr?: boolean;
    cookieErrMap?: { [url: string]: boolean };
    cookiePartition?: { topLevelSite?: string };
    coreId: string;
    dl?: boolean | 'tab';
    dlEvents?: EventTypeMap;
    dlId?: number;
    /** Firefox-only workaround for CSP blocking a blob: URL */
    fileName?: string;
    frame: VMMessageTargetFrame;
    /** documentId or frameId */
    frameId: string | number;
    id: string;
    resolve?: (v?: any) => void;
    responseHeaders: string;
    ruleId?: number;
    storeId: string;
    tabId: number;
    timer?: number;
    url: string;
    xhr: XMLHttpRequest;
    xhrUrl: string;
  }
  interface Content {
    chunks?: Uint8Array | string[];
    dl: boolean;
    realm: VMScriptInjectInto;
    /** Used to wait before dispatching events that follow an event that asynchrously imports a binary response */
    p?: Promise<Blob|ArrayBuffer>;
    xhrType: XMLHttpRequestResponseType;
  }
  interface Web {
    id: string;
    scriptId: number;
    cb: { [name: EventType]: VMScriptGMXHRDetails<any>['onload'] }[];
    context?: any;
    raw?: Response;
    response?: Response;
    responseHeaders?: string;
    responseText?: string;
    responseType?: XMLHttpRequestResponseType;
  }
  namespace Message {
    /** From background */
    type BGAny = BG | BGChunk | BGError;
    interface BG {
      blobbed: boolean;
      chunked: boolean;
      contentType: string;
      data: VMScriptResponseObject<any>;
      fileName?: string;
      id: string;
      type: EventType;
      upload: 0 | 1;
    }
    interface BGChunk {
      id: string;
      i: number;
      chunk: number;
      data: string;
      size: number;
    }
    interface BGError {
      id: string;
      type: 'error';
      data: null; // helps avoid the need for hasOwnProperty in HttpRequested
      error: string;
    }
    /** From web/content bridge */
    interface Web {
      id: string;
      scriptId: number;
      anonymous: boolean;
      conflictAction?: chrome.downloads.FilenameConflictAction;
      fileName: string;
      data: any[];
      events: [EventTypeMap, EventTypeMap];
      headers?: StringMap;
      method?: string;
      overrideMimeType?: string;
      password?: string;
      responseType: XMLHttpRequestResponseType;
      saveAs?: boolean;
      timeout?: number;
      ua?: string[];
      /** Blob in Firefox */
      url: string | Blob;
      user?: string;
      /** responseType to use in the actual XHR */
      xhrType: XMLHttpRequestResponseType;
    }
  }
}

declare type VMBridgeMode = Exclude<VMScriptInjectInto, 'auto'>;

declare type VMBridgeContentIds = {
  /** -1 = bad realm, 0 = disabled, 1 = enabled, 2 = starting, context name = running */
  [id: string]: -1 | 0 | 1 | 2 | VMBridgeMode;
}

declare type VMBridgePostFunc = (
  cmd: string,
  data: any, // all types supported by structuredClone algo
  realm?: VMBridgeMode,
  node?: Node,
) => void;

//#endregion Generic
//#region VM-specific

declare type VMBadgeMode = 'unique' | 'total' | ''

declare type VMBadgeData = {
  /** Map: frameId -> number of scripts in this frame */
  frames: { [frameId: string]: number };
  icon: string;
  /** all ids (using an array because chrome.storage.session doesn't support Set */
  ids: number[];
  /**
   * undefined = after VM started (unknown injectability),
   * null = after tab navigated (unknown injectability),
   * false = without scripts,
   * true = with some scripts,
   * 'SkipScripts' = skip scripts mode,
   * 'off' = loaded when isApplied was off
   */
  inject: boolean | string;
  total: number;
  unique: number;
}

/**
 * Internal script representation
 */
declare interface VMScript {
  config: {
    enabled: NumBool;
    incognito?: NumBoolNull;
    removed: NumBool;
    httpOnly: NumBool;
    /** 2 = allow updates and local edits */
    shouldUpdate: NumBool | 2;
    notifyUpdates?: NumBoolNull;
    noCmdNames: NumBool;
  };
  custom: {
    name?: string;
    comment?: string;
    /** Installation web page that will be used for inferring a missing @homepageURL */
    from?: string;
    downloadURL?: string;
    homepageURL?: string;
    lastInstallURL?: string;
    updateURL?: string;
    icon?: string;
    injectInto?: VMScriptInjectInto;
    noframes?: NumBoolNull;
    exclude?: string[];
    excludeMatch?: string[];
    include?: string[];
    match?: string[];
    origExclude: boolean;
    origExcludeMatch: boolean;
    origInclude: boolean;
    origMatch: boolean;
    origTag: boolean;
    pathMap?: StringMap;
    runAt?: VMScriptRunAt;
    /** @since v2.36 */
    tag?: string[];
    topLevelAwait?: boolean;
  };
  meta: {
    author?: string;
    description?: string;
    downloadURL?: string;
    exclude: string[];
    excludeMatch: string[];
    grant: string[];
    homepageURL?: string;
    icon?: string;
    include: string[];
    injectInto?: VMScriptInjectInto;
    match: string[];
    namespace?: string;
    name: string;
    noframes?: boolean;
    require: string[];
    resources: StringMap;
    runAt?: VMScriptRunAt;
    supportURL?: string;
    tag?: string[];
    topLevelAwait?: boolean;
    unwrap?: boolean;
    version?: string;
  };
  props: {
    id: number;
    lastModified: number;
    lastUpdated: number;
    /** A version found by a check that didn't install it, may be already installed since then */
    newVersion?: string;
    position: number;
    uri: string;
    uuid: string;
  };
  /** Automatically inferred from other props in getData, in-memory only and not in storage */
  inferred?: {
    homepageURL?: string;
    supportURL?: string;
    visit: number;
  },
}

declare interface UIScriptCache {
  allSites: boolean | null;
  code?: string;
  desc: string;
  localeName: string;
  /** Name search result for highlighting the match */
  marks?: RegExpExecArray[] & { tail: string };
  name: string;
  /** Search result grouping priority, 0: hide, 1: code, 2: desc, 3: tag, 4: name */
  show?: number;
  size: string;
  sizeNum: number;
  sizes: string;
  sizesNum: number[];
  storageSize: number;
  tag: string | string[];
}

declare interface UIScript extends VMScript {
  $cache: Partial<UIScriptCache>;
  $canUpdate: 1 | -1 | void;
  /** Version of the available update that isn't installed yet */
  $newVersion?: string;
  safeIcon: string | null;
  noIcon: '' | null;
}

declare interface UIScriptPopup extends VMScript {
  id: number;
  excludes?: [string, {}];
  failed: boolean;
  grantless?: string;
  more: boolean;
  name: string;
  pageUrl: string;
  runs: boolean;
  runAt?: number;
  sizeNum: number;
  syntax: boolean;
  upd?: string;
}

declare interface VMScriptSourceOptions extends DeepPartial<Omit<VMScript, 'inferred'>> {
  code?: string;

  id?: number;
  isNew?: boolean;
  position?: number;

  cache?: StringMap;
  require?: StringMap;

  from?: string;
  url?: string;

  bumpDate?: boolean;
  fetchOpts?: object;
  force?: boolean;
  message?: string;
  portId?: string;
  reloadTab?: boolean;
  update?: object;
}

/**
 * Injection data sent to the content bridge when injection is disabled
 */
declare interface VMInjectionDisabled {
  expose: string | false;
}

declare interface VMInjectionFlags {
  clipFF?: boolean;
  forceContent?: boolean;
}

/**
 * Injection data sent to the content bridge when injection is enabled
 */
declare interface VMInjection extends VMInjectionDisabled, VMInjectionFlags {
  cache: StringMap;
  errors: string[];
  /** content bridge adds the actually running ids and sends via SetPopup */
  ids: number[];
  info: VMInjection.Info;
  injectInto: VMScriptInjectInto | 'SkipScripts';
  /** cache key for envDelayed, which also tells content bridge to expect envDelayed */
  more: string;
  nonce?: string;
  /** Private per-document MCP channel, only sent to the content bridge.
   * sessionId and pageId restore it after BFCache. */
  mcp?: { token: string; sessionId: string; pageId: string };
  /** `page` mode will be necessary */
  page: boolean;
  scripts: VMInjection.Script[];
  sessionId: string;
  /** show GM_registerMenuCommand in context menu */
  useMenu: boolean;
}

/**
 * Injection paraphernalia in the background script
 */
declare namespace VMInjection {
  type RunAt = 'start' | 'body' | 'end' | 'idle';
  interface Env {
    cache: StringMap;
    cacheKeys: string[];
    code: StringMap;
    /** Dependencies by key to script ids */
    depsMap: { [url: string]: number[] };
    ids: number[];
    reqKeys: string[];
    require: StringMap;
    runAt: { [id: string]: RunAt };
    scripts: VMScript[];
    size?: number;
    value: { [scriptId: string]: StringMap };
    valueIds: number[];
  }
  interface EnvStart extends Env, VMInjectionFlags {
    allIds: { [id: string]: NumBool };
    more: EnvDelayed;
    /** `null` = env was processed and contains data now */
    promise: Promise<EnvStart>;
  }
  interface EnvDelayed extends Env {
    /** cache key for Bag */
    more: string;
    /** `null` = env was processed and contains data now */
    promise: Promise<EnvDelayed>;
  }
  /**
   * Contains the injected data and non-injected auxiliaries
   */
  interface Bag {
    csReg?: Promise<browser.contentScripts.RegisteredContentScript>;
    csStop?: Function;
    forceContent?: boolean;
    inject: VMInjection;
    more: EnvDelayed;
    url?: string;
  }
  interface Info {
    gmi: {
      downloadMode: 'browser' | 'native';
      isIncognito: boolean;
    };
    ua: VMScriptGMInfoPlatform;
    uad?: true;
  }
  /**
   * Script prepared for injection
   */
  interface Script {
    displayName: string;
    /** -1 ID_BAD_REALM if the desired realm is PAGE which is not injectable */
    code: string | -1;
    /** Omitted props are added in makeGmApiWrapper */
    gmi: Omit<VMScriptGMInfoObject, 'injectInto' | 'resources' | 'script' | 'scriptMetaStr'>;
    id: number;
    injectInto: VMScriptInjectInto;
    key: { data: string, win: string };
    /** `resources` is still an object, converted later in makeGmApiWrapper */
    meta: VMScript['meta'] | VMScriptGMInfoScriptMeta;
    metaStr: (string|number)[];
    pathMap: StringMap;
    runAt?: RunAt;
    size?: number;
    values?: StringMap;
  }
}

declare interface VMRealmData {
  lists: {
    start: VMScript[];
    body: VMScript[];
    end: VMScript[];
    idle: VMScript[];
  }
  is: boolean;
  info: VMInjection.Info;
}

/**
 * Internal request()
 */
declare namespace VMReq {
  interface Options extends RequestInit {
    /** @implements XMLHttpRequestResponseType */
    responseType?: '' | 'arraybuffer' | 'blob' | 'json' | 'text';
  }
  interface OptionsMulti extends Options {
    /** truthy = multi script update, 'auto' = autoUpdate, falsy = single */
    multi?: boolean | 'auto';
    updateLastCheck?: number;
  }
  type Response = (ResponseOK | Error) & {
    url: string;
    status: number;
  };
  type ResponseOK = {
    headers: Headers;
    data: string | ArrayBuffer | Blob | PlainJSONValue;
  };
}

declare type VMSearchOptions = {
  reversed?: boolean;
  wrapAround?: boolean;
  pos?: { line: number, ch: number };
}

/** Throws on error */
declare type VMStorageFetch = (
  url: string,
  options?: VMReq.Options,
) => Promise<string>

/** Augmented by handleCommandMessage in messages from the content script */
declare interface VMMessageSender extends chrome.runtime.MessageSender {
  top?: VMTopRenderMode;
}

declare type VMMessageTargetFrame = { frameId?: number } | { documentId?: string }
/**
 * 0 = frame
 * 1 = top page
 * 2 = pre-rendered top page invisible
 * 3 = pre-rendered top-page reified (the mode is set temporarily just to notify bg)
 * 4 = pre-rendered top-page post-reification
 */
declare type VMTopRenderMode = 0 | 1 | 2 | 3 | 4;

declare type VMScriptSortMode = string
  | 'exec' | 'exec-'
  | 'alpha' | 'alpha-'
  | 'author' | 'author-'
  | 'update' | 'update-'
  | 'visit' | 'visit-';

declare var __: {
  BG: boolean,
  CODEMIRROR_THEMES: string;
  DEBUG: boolean,
  DEV: boolean,
  /** An extension context with full access to chrome API i.e. not offscreen, content */
  EXT: boolean,
  MV3: boolean;
  INIT_FUNC_NAME: string;
  INJECTED: boolean;
  OFFSCREEN: boolean;
  /** e.g. /public/lib/ */
  PUBLIC_LIB: string,
  SW: boolean;
  SW_CLIENT: boolean;
  SYNC_DROPBOX_CLIENT_ID: string,
  SYNC_GOOGLE_DESKTOP_ID: string,
  SYNC_GOOGLE_DESKTOP_SECRET: string,
  SYNC_ONEDRIVE_ACCOUNT_TYPE: string,
  SYNC_ONEDRIVE_CLIENT_ID: string,
  TEST: boolean,
  VM_VER: string,
  VM_VER_COMMIT: string,
  /** injected-web or zip-worker */
  WEB: boolean,
};

declare const regex: import('regex').RegexTag<RegExp>;
//#endregion Generic
