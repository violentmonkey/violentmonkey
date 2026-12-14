import { CloseCode, ErrorCode, createClient, ToolCallError } from '@violentmonkey/mcp-client';
import browser from '@/common/browser';
import { i18n, keepAlive, tryUrl } from '@/common';
import { VM_HOME } from '@/common/consts';
import { extensionOptionsPage } from '@/common/consts-ext';
import { kMcpHideTabTitle, kMcpTabUrl } from '@/common/options-defaults';
import { getScriptRunAt } from '@/common/script';
import {
  getScriptById, getScripts, parseScript, removeScripts, updateScriptInfo,
} from './db';
import broadcast from './broadcast';
import { addOwnCommands, addPublicCommands, inIncognitoContext, init } from './init';
import { grantTab, hasGrant, listGrants, revokeTab } from './mcp-grants';
import {
  addReport, beginCall, clearExecution, dropExecutionTab, failCall, getHandlers, getResults,
  registerHandlers, restoreDocument, settleCall, unregisterHandlers,
} from './mcp-execution';
import {
  addLogs, clear as clearObserved, dropTab, getLogs, getScripts as getTabScripts,
  isCapturing, reserveLoad, setActive,
} from './mcp-observe';
import { getOption } from './options';
import { aliveScripts, getDefaultCustom, parseMeta, removedScripts } from './script';
import storage, { S_CODE } from './storage';
import { getTabUrl, injectableRe, tabsOnRemoved } from './tabs';
import { testScript, testScriptDetailed } from './tester';

/** Base of the connect URL: the server may print `/mcp_connect/` or the legacy `.html` */
export const MCP_CONNECT_URL = VM_HOME + 'mcp_connect';
const HOST = '127.0.0.1';
const STORAGE_KEY = 'mcpBridge';

/** @type {{ port: number, token: string } | null} */
let pending = null;
let client = null;
let status = 'idle';
let current = null;

/** Whether an agent may read this tab: the server is up and the user granted the tab */
const isObserving = tabId => status === 'open' && hasGrant(tabId);
const getObservedTab = src => {
  const tabId = src?.tab?.id;
  if (!isObserving(tabId)) throw new Error('Tab is not authorized for MCP');
  return tabId;
};

const getState = () => ({
  status,
  pending: pending && { port: pending.port },
  port: current?.port,
  stalled: status === 'closed' && !!client && client.closeCode == null,
  retryAt: client?.retryAt,
});
/** Pushes the state to the settings page instead of it polling the background */
const notifyState = () => broadcast('McpState', getState());

// Incognito shares the storage and would keep replacing the regular connection
if (!inIncognitoContext) {
  (async () => {
    if (init) await init;
    const { port, pairingKey } = await storage.base.getOne(STORAGE_KEY) || {};
    if (port > 0 && port < 65536 && pairingKey && !client) connect({ port, pairingKey });
  })();
}

tabsOnRemoved.addListener((tabId) => {
  revokeTab(tabId);
  dropTab(tabId);
  dropExecutionTab(tabId);
});

addOwnCommands({
  McpGetState: getState,
  McpApprove() {
    if (!pending) return;
    connect(pending);
    pending = null;
  },
  McpReject() {
    pending = null;
  },
  McpRetry() {
    client?.retry();
  },
  McpDisconnect() {
    storage.base.remove(STORAGE_KEY);
    const c = client;
    // detach first, or its 'closed' looks like giving up
    client = current = null;
    c?.close();
    status = 'idle';
    setActive(false);
    dropGrants();
    clearObserved();
    clearExecution();
    notifyState();
  },
  /** Open tabs and whether the agent may act on them, for the settings page */
  async McpGetTabs() {
    const tabs = await browser.tabs.query({});
    return tabs
    .filter(tab => injectableRe.test(getTabUrl(tab)))
    .map(({ id, title, url }) => ({
      tabId: id,
      title: title || '',
      url: url || '',
      granted: hasGrant(id),
      capturing: isCapturing(id),
    }));
  },
  /** Only possible while an agent is connected, a grant is useless without one */
  McpGrantTab(tabId) {
    if (status !== 'open') return false;
    grantTab(tabId);
    return true;
  },
  McpRevokeTab(tabId) {
    revokeTab(tabId);
    dropTab(tabId);
    dropExecutionTab(tabId);
  },
});

/** Script calls, results and logs forwarded by authorized content scripts. */
addPublicCommands({
  McpRestoreDocument({ sessionId, pageId, scripts }, src) {
    const tabId = getObservedTab(src);
    if (src.documentLifecycle && src.documentLifecycle !== 'active') {
      throw new Error('Only an active document can restore its MCP channel');
    }
    if (Array.isArray(scripts)) {
      scripts = scripts.filter(s => {
        const script = getScriptById(s?.id);
        return script && !script.config.removed && script.config.enabled;
      });
    }
    return { token: restoreDocument(tabId, src.frameId || 0, { sessionId, pageId, scripts }) };
  },
  McpRegister({ id, token, handlers }, src) {
    const tabId = getObservedTab(src);
    getAliveScript(id);
    return registerHandlers(tabId, src.frameId || 0, token, id, handlers);
  },
  McpUnregister({ id, token, names }, src) {
    return unregisterHandlers(getObservedTab(src), src.frameId || 0, token, id, names);
  },
  McpReport(data, src) {
    const tabId = getObservedTab(src);
    getAliveScript(data.id);
    return addReport(tabId, src.frameId || 0, data.token, data);
  },
  McpReturn(data, src) {
    const tabId = getObservedTab(src);
    getAliveScript(data.id);
    return settleCall(tabId, src.frameId || 0, data.token, data);
  },
  ScriptLog({ entries, dropped }, src) {
    const tabId = src?.tab?.id;
    if (tabId == null || !entries?.length && !dropped) return;
    if (!isObserving(tabId)) return;
    addLogs(tabId, entries, dropped);
  },
});

/** Forgets every grant, since no agent can act on those tabs anymore */
function dropGrants() {
  for (const tabId of listGrants()) {
    revokeTab(tabId);
    dropTab(tabId);
    dropExecutionTab(tabId);
  }
}

/** Called when the user navigates to the connect URL. */
export function requestMcpConnection(url) {
  const params = new URL(url).searchParams;
  const port = +params.get('port');
  const token = params.get('token');
  if (!(port > 0 && port < 65536) || !token) return false;
  pending = { port, token };
  notifyState();
  return true;
}

export function openMcpAuthorization(tabId) {
  return browser.tabs.update(tabId, { url: `${extensionOptionsPage}#settings/mcp` });
}

function connect({ port, token, pairingKey }) {
  client?.close();
  current = { port };
  const c = client = createClient({
    host: HOST,
    port,
    ...pairingKey ? { pairingKey } : { token },
    info: { name: 'Violentmonkey', version: __.VM_VER },
  });
  registerTools(c);
  c.on('paired', ({ pairingKey: key }) => storage.base.setOne(STORAGE_KEY, { port, pairingKey: key }));
  c.on('retry', () => c === client && notifyState());
  c.on('status', (s) => {
    if (c !== client) return;
    // Not on a failed server proof, so an impostor can't unpair us
    if (s === 'closed' && c.closeCode === CloseCode.PairingInvalid) storage.base.remove(STORAGE_KEY);
    status = s;
    notifyState();
    // Observe pages from the moment a connection is attempted so a blip doesn't lose data
    setActive(s === 'open' || s === 'connecting');
    if (s === 'closed') {
      dropGrants();
      clearObserved();
      clearExecution();
    }
  });
  c.connect();
}

function getAliveScript(id) {
  const script = getScriptById(id);
  if (!script || script.config.removed) {
    throw new ToolCallError(ErrorCode.NotFound, `Script ${id} not found`);
  }
  return script;
}

function toSummary({ props, meta, config }) {
  return {
    id: props.id,
    name: meta.name,
    namespace: meta.namespace || undefined,
    version: meta.version || undefined,
    enabled: !!config.enabled,
    matches: [], // required by MCP servers before 0.4.0
  };
}

/** The user's privacy settings for tabs, to be applied to every URL and title sent to agents */
function redactUrl(url) {
  const mode = getOption(kMcpTabUrl);
  if (mode === 'full') return { url };
  if (mode === 'hidden') return { url: '', urlRedacted: 'hidden' };
  return { url: url.replace(mode === 'query' ? /#.*/s : /[?#].*/s, ''), urlRedacted: 'trimmed' };
}

function redactTitle(title) {
  return getOption(kMcpHideTabTitle) ? { title: '', titleHidden: true } : { title };
}

/** @returns {string} normalized like the URL of a tab */
function parseUrl(url) {
  const res = tryUrl(url);
  if (!res) throw new ToolCallError(ErrorCode.InvalidParams, `Invalid URL: ${url}`);
  return res.href;
}

function registerTools(c) {
  // Convert validation failures into protocol errors while keeping script failures
  // as structured execution results (with a callId the caller can query).
  const handleExecution = (name, fn) => c.handle(name, async (params) => {
    await getGrantedTab(params.tabId);
    try { return await fn(params); } catch (e) {
      throw new ToolCallError(e.code || ErrorCode.Internal, e.message || String(e));
    }
  });
  handleExecution('script_handlers', ({ tabId }) => getHandlers(tabId));
  handleExecution('script_results', ({ tabId, ...opts }) => getResults(tabId, opts));
  handleExecution('script_call', async ({ tabId, wait = true, ...opts }) => {
    const script = getAliveScript(opts.scriptId);
    if (!script.config.enabled) throw new ToolCallError(ErrorCode.Denied, 'Script is disabled');
    if (typeof wait !== 'boolean') throw new ToolCallError(ErrorCode.InvalidParams, 'wait must be boolean');
    const call = beginCall(tabId, opts);
    if (call.isNew) {
      // With wait=false nothing else may keep the worker alive until the call settles.
      if (__.MV3) keepAlive(call.promise);
      // Do not await transport delivery: the call timeout also covers a missing receiver.
      Promise.resolve().then(() => browser.tabs.sendMessage(tabId, { cmd: 'McpCall', data: call.message }, {
        frameId: call.result.frameId,
      })).then((accepted) => {
        if (!accepted) failCall(tabId, call.result.callId, 'Script document is no longer available');
      }, e => failCall(tabId, call.result.callId, e.message || e));
    }
    return { result: wait ? await call.promise : call.result };
  });
  c.handle('scripts_list', ({ query }) => {
    const q = query?.toLocaleLowerCase();
    return {
      scripts: getScripts()
      .filter(s => !q || (s.custom.name || s.meta.name || '').toLocaleLowerCase().includes(q))
      .map(toSummary),
    };
  });

  c.handle('scripts_for_url', ({ url }) => {
    url = parseUrl(url);
    return { scripts: getScripts().filter(s => testScript(url, s)).map(toSummary) };
  });

  c.handle('scripts_get', async ({ id }) => {
    const script = getAliveScript(id);
    return { script: { ...toSummary(script), code: await storage[S_CODE].getOne(id) } };
  });

  c.handle('scripts_write', async ({ code, id, enabled }) => {
    if (id) getAliveScript(id);
    let result;
    try {
      result = await parseScript({
        code,
        id,
        message: '',
        bumpDate: true,
        ...enabled != null && { config: { enabled: enabled ? 1 : 0 } },
      });
    } catch (e) {
      throw new ToolCallError(ErrorCode.InvalidParams, String(e?.message || e));
    }
    return {
      script: toSummary(getScriptById(result.where.id)),
      created: !!result.isNew,
    };
  });

  c.handle('scripts_set_enabled', async ({ id, enabled }) => {
    const script = getAliveScript(id);
    await updateScriptInfo(id, {
      config: { enabled: enabled ? 1 : 0 },
      props: { lastModified: Date.now() },
    });
    return { script: toSummary(script) };
  });

  c.handle('scripts_delete', async ({ id }) => {
    getAliveScript(id);
    await markRemoved(id);
    await removeScripts([id]);
    return { id };
  });

  c.handle('tabs_list', async () => {
    const tabs = [];
    for (const tabId of listGrants()) {
      const tab = await getTab(tabId);
      if (tab) tabs.push({ tabId, ...redactUrl(getTabUrl(tab)), ...redactTitle(tab.title || '') });
      else revokeTab(tabId); // the tab is gone, the grant died with it
    }
    return { tabs };
  });

  c.handle('tab_scripts', async ({ tabId }) => {
    const tab = await getGrantedTab(tabId);
    const { loadId, url, scripts } = getTabScripts(tabId);
    return { ...redactUrl(url || getTabUrl(tab)), loadId, scripts: scripts.map(toTabScript) };
  });

  c.handle('tab_reload', async ({ tabId }) => {
    const tab = await getGrantedTab(tabId);
    // Reserve the id of the document this reload will create, before it exists
    const loadId = reserveLoad(tabId);
    await browser.tabs.reload(tabId);
    return { tabId, ...redactUrl(getTabUrl(tab)), loadId };
  });

  c.handle('script_logs', ({ tabId, ...opts }) => {
    requireGrant(tabId);
    return getLogs(tabId, opts);
  });

  c.handle('scripts_test_match', ({ code, url }) => {
    parseUrl(url);
    const meta = parseMeta(code);
    if (!meta) {
      throw new ToolCallError(ErrorCode.InvalidParams,
        `${i18n('msgInvalidScript')}\n${i18n('labelNoName')}`);
    }
    return testScriptDetailed(url, { meta, custom: getDefaultCustom() });
  });
}

/** @returns {Promise<chrome.tabs.Tab>} */
async function getTab(tabId) {
  return browser.tabs.get(tabId).catch(() => null);
}

function requireGrant(tabId) {
  if (!hasGrant(tabId)) {
    throw new ToolCallError(ErrorCode.Denied, `Tab ${tabId} is not granted to the agent`);
  }
}

async function getGrantedTab(tabId) {
  requireGrant(tabId);
  const tab = await getTab(tabId);
  if (!tab) throw new ToolCallError(ErrorCode.NotFound, `Tab ${tabId} not found`);
  return tab;
}

/** Fills in what the injection record doesn't know, e.g. for a script that ran unrecorded */
function toTabScript(record) {
  let { name, version, runAt } = record;
  if (!name || !runAt) {
    const script = getScriptById(record.id);
    name ||= script?.meta.name;
    version ||= script?.meta.version;
    runAt ||= script && getScriptRunAt(script);
  }
  const { id, frameId, error, codeHash } = record;
  return {
    id,
    name: name || '',
    version: version || undefined,
    runAt: runAt ? `document-${runAt}` : '',
    frameId,
    status: record.status,
    ...error && { error },
    ...codeHash && { codeHash },
  };
}

async function markRemoved(id) {
  await updateScriptInfo(id, { config: { removed: 1 }, props: { lastModified: Date.now() } });
  const i = aliveScripts.findIndex(s => s.props.id === id);
  if (i >= 0) removedScripts.push(...aliveScripts.splice(i, 1));
}
