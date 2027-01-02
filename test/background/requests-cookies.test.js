import browser from '@/common/browser';
import { DNR, xhrRules } from '@/background/utils/dnr';
import { commands } from '@/background/utils/init';
import {
  kRequestHeaders, requests, toggleHeaderInjector, verify,
} from '@/background/utils/requests-core';
import { kCookie } from '@/background/utils/requests-cookie';
import '@/background/utils/requests';

jest.mock('@/common/browser', () => ({
  __esModule: true,
  default: {
    cookies: {
      getAll: jest.fn(async () => []),
      remove: jest.fn(async () => ({})),
      set: jest.fn(async () => ({})),
    },
    extension: {
      isAllowedIncognitoAccess: jest.fn(async () => false),
    },
    runtime: {
      getManifest: () => ({ icons: { 16: '' }, options_ui: { page: 'a' } }),
      getPlatformInfo: jest.fn(async () => ({})),
      getURL: p => p,
    },
    storage: {
      local: { get: jest.fn(async () => ({})), set: jest.fn(async () => {}) },
    },
    tabs: {
      onRemoved: { addListener: jest.fn() },
      onReplaced: { addListener: jest.fn() },
      onUpdated: { addListener: jest.fn() },
    },
    webRequest: {
      OnBeforeSendHeadersOptions: { EXTRA_HEADERS: 'extraHeaders' },
      onBeforeSendHeaders: { addListener: jest.fn(), removeListener: jest.fn() },
      onHeadersReceived: { addListener: jest.fn(), removeListener: jest.fn() },
    },
    windows: { getAll: () => [{}], getCurrent: () => ({}) },
  },
}));

jest.mock('@/offscreen/xhr', () => ({ initXHR: jest.fn() }));
jest.mock('@/background/utils/dnr', () => ({
  DNR: {},
  DNR_ID_XHR: 2e6,
  updateSessionRules: jest.fn(),
  xhrRules: {},
}));
jest.mock('@/background/utils/download-via-api', () => jest.fn());
jest.mock('@/background/utils/offscreen', () => jest.fn());
jest.mock('@/background/utils/options', () => ({
  getOption: jest.fn(() => false),
  hookOptionsInit: jest.fn(),
}));
jest.mock('@/background/utils/permissions', () => ({ permissionDownloads: false }));
jest.mock('@/background/utils/tabs', () => ({
  getFrameDocIdAsObj: id => ({ frameId: id }),
  getFrameDocIdFromSrc: src => src.frameId || 0,
}));

let onBeforeSendHeaders;
let onHeadersReceived;

function makeSrc(tabOverrides = {}) {
  return {
    frameId: 0,
    tab: { id: 1, incognito: false, ...tabOverrides },
    url: 'https://app.example/page',
  };
}

function makeHttpOpts(overrides = {}) {
  return {
    anonymous: false,
    data: [],
    events: [{}, {}],
    headers: {},
    id: 'VMxhr1',
    method: 'GET',
    ua: [],
    url: 'https://app.example/start',
    ...overrides,
  };
}

beforeEach(() => {
  global.IS_FIREFOX = true;
  jest.clearAllMocks();
  for (const k of Object.keys(requests)) delete requests[k];
  for (const k of Object.keys(verify)) delete verify[k];
  browser.cookies.getAll.mockResolvedValue([]);
  browser.cookies.set.mockResolvedValue({});
  browser.cookies.remove.mockResolvedValue({});
  toggleHeaderInjector('VMxhrTest', {});
  onBeforeSendHeaders = browser.webRequest.onBeforeSendHeaders.addListener.mock.calls.at(-1)[0];
  onHeadersReceived = browser.webRequest.onHeadersReceived.addListener.mock.calls.at(-1)[0];
});

afterEach(() => {
  toggleHeaderInjector('VMxhrTest', false);
  for (const id of Object.keys(requests)) toggleHeaderInjector(id, false);
  global.IS_FIREFOX = false;
});

test('Firefox MV2 httpRequest skips initial cookie lookup and merges per-hop cookies', async () => {
  const jar = {
    'https://app.example': [
      { name: 'sid', value: 'app-1', session: true },
      { name: 'expired', value: 'old', session: false, expirationDate: 1 },
    ],
    'https://sso.example': [
      { name: 'sso', value: 'sso-secret', session: true },
    ],
  };
  browser.cookies.getAll.mockImplementation(async ({ url }) => jar[new URL(url).origin] || []);

  await commands.HttpRequest(makeHttpOpts({
    headers: {
      Cookie: 'sid=ignored; extra=ignored',
      cookie: 'sid=override2; tail=2', //overwrites Cookie
    },
  }), makeSrc());
  expect(browser.cookies.getAll).not.toHaveBeenCalled();

  const hop1 = await onBeforeSendHeaders({
    requestId: 'r1',
    tabId: 1,
    url: 'https://app.example/start#VMxhr1',
    requestHeaders: [],
  });
  expect(hop1[kRequestHeaders]).toEqual([
    { name: kCookie, value: 'sid=override2; tail=2' },
  ]);

  const hop2 = await onBeforeSendHeaders({
    requestId: 'r1',
    tabId: 1,
    url: 'https://sso.example/auth#VMxhr1',
    requestHeaders: [],
  });
  expect(hop2[kRequestHeaders]).toEqual([
    { name: kCookie, value: 'sso=sso-secret' },
  ]);

  jar['https://app.example'].push({ name: 'new_sess', value: 'v2', session: true });
  const hop3 = await onBeforeSendHeaders({
    requestId: 'r1',
    tabId: 1,
    url: 'https://app.example/callback#VMxhr1',
    requestHeaders: [],
  });
  expect(hop3[kRequestHeaders]).toEqual([
    { name: kCookie, value: 'new_sess=v2; sid=override2; tail=2' },
  ]);
});

test('Firefox MV2 onBeforeSendHeaders preserves multi-path jar cookies and user Cookie on lookup failure', async () => {
  await commands.HttpRequest(makeHttpOpts({
    headers: { Cookie: 'sid=override' },
  }), makeSrc());

  browser.cookies.getAll.mockResolvedValueOnce([
    { name: 'sid', value: 'jar', session: true },
    { name: 'csrf', value: 'p1', session: true },
    { name: 'csrf', value: 'p2', session: true },
  ]);
  const res1 = await onBeforeSendHeaders({
    requestId: 'r1',
    tabId: 1,
    url: 'https://app.example/a#VMxhr1',
    requestHeaders: [],
  });
  expect(res1[kRequestHeaders]).toEqual([
    { name: kCookie, value: 'csrf=p1; csrf=p2; sid=override' },
  ]);

  browser.cookies.getAll.mockRejectedValueOnce(new Error('lookup failed'));
  const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
  const res2 = await onBeforeSendHeaders({
    requestId: 'r1',
    tabId: 1,
    url: 'https://app.example/b#VMxhr1',
    requestHeaders: [],
  });
  expect(res2[kRequestHeaders]).toEqual([
    { name: kCookie, value: 'sid=override' },
  ]);

  const hdrDrop = onHeadersReceived({
    requestId: 'r1',
    tabId: 1,
    url: 'https://app.example/b#VMxhr1',
    responseHeaders: [{ name: 'Set-Cookie', value: 'sess=wipe; Path=/' }],
  });
  expect(hdrDrop[kResponseHeaders]).toEqual([]);
  expect(browser.cookies.set).not.toHaveBeenCalled();

  browser.cookies.getAll.mockRejectedValueOnce(new Error('sso lookup failed'));
  const res3 = await onBeforeSendHeaders({
    requestId: 'r1',
    tabId: 1,
    url: 'https://sso.example/auth#VMxhr1',
    requestHeaders: [],
  });
  expect(res3[kRequestHeaders]).toEqual([]);
  warnSpy.mockRestore();
});

test('Firefox MV2 onHeadersReceived awaits sequential Set-Cookie saves, skips fromCache, and isolates errors', async () => {
  await commands.HttpRequest(makeHttpOpts(), makeSrc());
  await onBeforeSendHeaders({
    requestId: 'r1',
    tabId: 1,
    url: 'https://app.example/start#VMxhr1',
    requestHeaders: [],
  });

  const order = [];
  browser.cookies.remove.mockImplementation(async ({ name }) => {
    await new Promise(r => setTimeout(r, 10));
    order.push(`remove:${name}`);
  });
  browser.cookies.set
    .mockImplementationOnce(async ({ name, value }) => {
      order.push(`set:${name}=${value}`);
    })
    .mockImplementationOnce(async () => {
      order.push('reject:bad');
      throw new Error('rejected cookie');
    })
    .mockImplementationOnce(async ({ name, value }) => {
      order.push(`set:${name}=${value}`);
    });

  const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
  let settled = false;
  const p = onHeadersReceived({
    requestId: 'r1',
    tabId: 1,
    url: 'https://app.example/start#VMxhr1',
    responseHeaders: [
      { name: 'Set-Cookie', value: 'sid=; Max-Age=0; Path=/' },
      { name: 'Set-Cookie', value: 'sid=fresh; Path=/' },
      { name: 'Set-Cookie', value: 'bad=1; Path=/' },
      { name: 'Set-Cookie', value: 'good=ok; Path=/' },
    ],
  });
  expect(typeof p.then).toBe('function');
  p.then(() => { settled = true; });
  expect(settled).toBe(false);
  const res = await p;
  expect(settled).toBe(true);
  expect(res).toBeFalsy();
  expect(order).toEqual(['remove:sid', 'set:sid=fresh', 'reject:bad', 'set:good=ok']);
  expect(warnSpy).toHaveBeenCalledTimes(1);
  warnSpy.mockRestore();

  const cached = onHeadersReceived({
    fromCache: true,
    requestId: 'r1',
    tabId: 1,
    url: 'https://app.example/start#VMxhr1',
    responseHeaders: [{ name: 'Set-Cookie', value: 'cached=1; Path=/' }],
  });
  expect(cached).toBeUndefined();
});

test('Firefox MV2 container storeId and cookiePartition are forwarded and container Set-Cookie is stripped', async () => {
  browser.cookies.PartitionKey = {};
  browser.cookies.getAll.mockResolvedValue([
    { name: 'c1', value: 'v1', session: true },
  ]);

  const partition = { topLevelSite: 'https://top.example' };
  await commands.HttpRequest(makeHttpOpts({ cookiePartition: partition }), makeSrc({
    cookieStoreId: 'firefox-container-2',
  }));

  const reqRes = await onBeforeSendHeaders({
    requestId: 'r1',
    tabId: 1,
    url: 'https://app.example/start#VMxhr1',
    requestHeaders: [{ name: 'Cookie', value: 'default_leak=1' }],
  });
  expect(reqRes[kRequestHeaders]).toEqual([{ name: kCookie, value: 'c1=v1' }]);
  expect(browser.cookies.getAll).toHaveBeenCalledWith({
    url: 'https://app.example/start#VMxhr1',
    storeId: 'firefox-container-2',
    firstPartyDomain: null,
    partitionKey: partition,
  });

  const res = await onHeadersReceived({
    requestId: 'r1',
    tabId: 1,
    url: 'https://app.example/start#VMxhr1',
    responseHeaders: [
      { name: 'Content-Type', value: 'text/plain' },
      { name: 'Set-Cookie', value: 'c2=v2; Path=/; SameSite=Lax' },
    ],
  });
  expect(res[kResponseHeaders]).toEqual([{ name: 'Content-Type', value: 'text/plain' }]);
  expect(browser.cookies.set).toHaveBeenCalledWith(expect.objectContaining({
    name: 'c2',
    value: 'v2',
    sameSite: 'lax',
    storeId: 'firefox-container-2',
    firstPartyDomain: '',
    partitionKey: partition,
  }));
  delete browser.cookies.PartitionKey;
});

test('setCookieInStore validates RFC 6265 prefixes, domains, Max-Age, Expires, and removal URL', async () => {
  await commands.HttpRequest(makeHttpOpts(), makeSrc());
  await onBeforeSendHeaders({
    requestId: 'r1',
    tabId: 1,
    url: 'https://app.example.com/sub/page#VMxhr1',
    requestHeaders: [],
  });

  const nowSec = Math.floor(Date.now() / 1000);
  await onHeadersReceived({
    requestId: 'r1',
    tabId: 1,
    url: 'https://app.example.com/sub/page#VMxhr1',
    responseHeaders: [
      { name: 'Set-Cookie', value: 'empty_ma=1; Max-Age=; Path=/' },
      { name: 'Set-Cookie', value: 'pos_ma="a=b"; Max-Age=3600; Expires=Thu, 01 Jan 1970 00:00:00 GMT; SameSite=None; Secure; Path=/' },
      { name: 'Set-Cookie', value: 'exp_dt=1; Max-Age=abc; Expires=Wed, 21 Oct 2035 07:28:00 GMT; Path=/' },
      { name: 'Set-Cookie', value: '__Host-h=1; Secure; Path=/' },
      { name: 'Set-Cookie', value: '__Host-bad_dom=1; Secure; Domain=app.example.com; Path=/' },
      { name: 'Set-Cookie', value: '__Host-bad_path=1; Secure; Path=/sub' },
      { name: 'Set-Cookie', value: '__Secure-bad=1; Path=/' },
      { name: 'Set-Cookie', value: 'evil=1; Domain=evil.example; Path=/' },
      { name: 'Set-Cookie', value: 'del=x; Domain=.example.com; Path=/; Max-Age=0' },
    ],
  });

  const setCalls = browser.cookies.set.mock.calls.map(c => c[0]);
  expect(setCalls.map(c => c.name)).toEqual(['empty_ma', 'pos_ma', 'exp_dt', '__Host-h']);
  expect(setCalls[0].expirationDate).toBeUndefined();
  expect(setCalls[1].value).toBe('"a=b"');
  expect(setCalls[1].sameSite).toBe('no_restriction');
  expect(setCalls[1].expirationDate).toBeGreaterThanOrEqual(nowSec + 3500);
  expect(setCalls[2].expirationDate).toBeGreaterThan(nowSec);
  expect(setCalls[3].path).toBe('/');
  expect(setCalls[3].domain).toBeUndefined();

  expect(browser.cookies.remove).toHaveBeenCalledWith({
    url: 'https://example.com/',
    name: 'del',
    firstPartyDomain: '',
  });
});

test('anonymous requests drop Cookie and Set-Cookie without touching browser.cookies', async () => {
  await commands.HttpRequest(makeHttpOpts({ anonymous: true }), makeSrc());

  const reqRes = onBeforeSendHeaders({
    requestId: 'r1',
    tabId: 1,
    url: 'https://app.example/start#VMxhr1',
    requestHeaders: [
      { name: 'Cookie', value: 'secret=1' },
      { name: 'Accept', value: '*/*' },
    ],
  });
  expect(reqRes[kRequestHeaders]).toEqual([{ name: 'Accept', value: '*/*' }]);

  const hdrRes = onHeadersReceived({
    requestId: 'r1',
    tabId: 1,
    url: 'https://app.example/start#VMxhr1',
    responseHeaders: [
      { name: 'Set-Cookie', value: 's=1; Path=/' },
      { name: 'Content-Type', value: 'text/plain' },
    ],
  });
  expect(hdrRes[kResponseHeaders]).toEqual([{ name: 'Content-Type', value: 'text/plain' }]);
  expect(browser.cookies.getAll).not.toHaveBeenCalled();
  expect(browser.cookies.set).not.toHaveBeenCalled();
});

test('Chrome MV2 remains synchronous, omits firstPartyDomain, and blocks cross-origin Cookie leak', async () => {
  global.IS_FIREFOX = false;
  browser.cookies.getAll.mockResolvedValue([{ name: 'incog', value: '1', session: true }]);

  await commands.HttpRequest(makeHttpOpts({
    headers: { Cookie: 'user=1' },
  }), makeSrc({ incognito: true }));

  const firstHop = onBeforeSendHeaders({
    requestId: 'r1',
    tabId: 1,
    url: 'https://app.example/start#VMxhr1',
    requestHeaders: [],
  });
  expect(firstHop[kRequestHeaders].some(h => h.name.toLowerCase() === kCookie)).toBe(true);

  const crossHop = onBeforeSendHeaders({
    requestId: 'r1',
    tabId: 1,
    url: 'https://sso.example/auth#VMxhr1',
    requestHeaders: [{ name: 'Cookie', value: 'sso=1' }],
  });
  expect(crossHop[kRequestHeaders]).toEqual([{ name: 'Cookie', value: 'sso=1' }]);

  const hdrRes = onHeadersReceived({
    requestId: 'r1',
    tabId: 1,
    url: 'https://app.example/start#VMxhr1',
    responseHeaders: [{ name: 'Set-Cookie', value: 'c=1; Path=/' }],
  });
  expect(typeof hdrRes.then).not.toBe('function');
  expect(hdrRes[kResponseHeaders]).toEqual([]);
  expect(browser.cookies.set).toHaveBeenCalledWith(expect.objectContaining({
    name: 'c',
    storeId: '1',
  }));
  expect(browser.cookies.set.mock.calls[0][0].firstPartyDomain).toBeUndefined();
});

test('Chrome MV2 container storeId saves and strips every Set-Cookie', async () => {
  global.IS_FIREFOX = false;
  await commands.HttpRequest(makeHttpOpts(), makeSrc({ incognito: true }));
  onBeforeSendHeaders({
    requestId: 'r1', tabId: 1, url: 'https://app.example/start#VMxhr1', requestHeaders: [],
  });
  const res = onHeadersReceived({
    requestId: 'r1',
    tabId: 1,
    url: 'https://app.example/start#VMxhr1',
    responseHeaders: [
      { name: 'Set-Cookie', value: 'a=1; Path=/' },
      { name: 'Content-Type', value: 'text/plain' },
      { name: 'Set-Cookie', value: 'b=2; Path=/' },
    ],
  });
  expect(res[kResponseHeaders]).toEqual([{ name: 'Content-Type', value: 'text/plain' }]);
  expect(browser.cookies.set.mock.calls.map(c => c[0].name)).toEqual(['a', 'b']);
});

test('setCookieInStore only lets an IP host set Domain to itself', async () => {
  const url = 'https://192.168.1.5/start#VMxhr1';
  await commands.HttpRequest(makeHttpOpts({ url: 'https://192.168.1.5/start' }), makeSrc());
  await onBeforeSendHeaders({ requestId: 'r1', tabId: 1, url, requestHeaders: [] });
  await onHeadersReceived({
    requestId: 'r1',
    tabId: 1,
    url,
    responseHeaders: [
      { name: 'Set-Cookie', value: 'foreign=1; Domain=evil.example; Path=/' },
      { name: 'Set-Cookie', value: 'suffix=1; Domain=168.1.5; Path=/' },
      { name: 'Set-Cookie', value: 'own=1; Domain=192.168.1.5; Path=/' },
    ],
  });
  expect(browser.cookies.set.mock.calls.map(c => c[0].name)).toEqual(['own']);
});

test.each([
  ['http://localhost:8080', ['__Secure-a']],
  ['http://192.168.1.5', []],
])('__Secure- cookie over plain http from %s', async (origin, expected) => {
  const url = `${origin}/start#VMxhr1`;
  await commands.HttpRequest(makeHttpOpts({ url: `${origin}/start` }), makeSrc());
  await onBeforeSendHeaders({ requestId: 'r1', tabId: 1, url, requestHeaders: [] });
  await onHeadersReceived({
    requestId: 'r1',
    tabId: 1,
    url,
    responseHeaders: [{ name: 'Set-Cookie', value: '__Secure-a=1; Secure; Path=/' }],
  });
  expect(browser.cookies.set.mock.calls.map(c => c[0].name)).toEqual(expected);
});

test('Firefox MV2 saves every cookie when Set-Cookie values arrive joined by a line break', async () => {
  await commands.HttpRequest(makeHttpOpts(), makeSrc());
  await onBeforeSendHeaders({
    requestId: 'r1', tabId: 1, url: 'https://app.example/start#VMxhr1', requestHeaders: [],
  });
  const nowSec = Math.floor(Date.now() / 1000);
  await onHeadersReceived({
    requestId: 'r1',
    tabId: 1,
    url: 'https://app.example/start#VMxhr1',
    responseHeaders: [{
      name: 'Set-Cookie',
      value: 'a=1; Path=/\nb=2; Path=/; Expires=Wed, 21 Oct 2037 07:28:00 GMT\nc=3; Path=/; HttpOnly',
    }],
  });
  const calls = browser.cookies.set.mock.calls.map(c => c[0]);
  expect(calls.map(c => `${c.name}=${c.value}`)).toEqual(['a=1', 'b=2', 'c=3']);
  expect(calls.map(c => !!c.httpOnly)).toEqual([false, false, true]);
  expect(calls[0].expirationDate).toBeUndefined();
  expect(calls[1].expirationDate).toBeGreaterThan(nowSec);
});

test.each([
  ['Firefox', true],
  ['Chrome', false],
])('%s MV2 lets the script\'s own headers win over the browser\'s', async (_, isFirefox) => {
  global.IS_FIREFOX = isFirefox;
  await commands.HttpRequest(makeHttpOpts({
    headers: {
      Referer: 'https://script.example/',
      'Accept-Encoding': 'identity',
      Cookie: 'user=1',
    },
  }), makeSrc());
  const res = await onBeforeSendHeaders({
    requestId: 'r1',
    tabId: 1,
    url: 'https://app.example/start#VMxhr1',
    requestHeaders: [
      { name: 'Referer', value: 'https://browser.example/' },
      { name: 'Accept', value: '*/*' },
      { name: 'Accept-Encoding', value: 'gzip' },
      { name: 'Cookie', value: 'jar=1' },
    ],
  });
  const names = res[kRequestHeaders].map(h => h.name.toLowerCase());
  expect(names.length).toBe(new Set(names).size);
  const byName = Object.fromEntries(res[kRequestHeaders].map(h => [h.name.toLowerCase(), h.value]));
  expect(byName.referer).toBe('https://script.example/');
  expect(byName['accept-encoding']).toBe('identity');
  expect(byName.accept).toBe('*/*');
  expect(byName.cookie).toBe(isFirefox ? 'user=1' : 'jar=1; user=1');
});

test.each([
  ['Firefox', true],
  ['Chrome', false],
])('%s MV2 anonymous request drops browser Cookie but keeps script Cookie', async (_, isFirefox) => {
  global.IS_FIREFOX = isFirefox;
  await commands.HttpRequest(makeHttpOpts({
    anonymous: true,
    headers: { Cookie: 'manual=1' },
  }), makeSrc());
  const res = onBeforeSendHeaders({
    requestId: 'r1',
    tabId: 1,
    url: 'https://app.example/start#VMxhr1',
    requestHeaders: [
      { name: 'Cookie', value: 'browser_secret=1' },
      { name: 'Accept', value: '*/*' },
    ],
  });
  expect(browser.cookies.getAll).not.toHaveBeenCalled();
  expect(res[kRequestHeaders]).toEqual([
    { name: 'Accept', value: '*/*' },
    { name: 'Cookie', value: 'manual=1' },
  ]);
});

describe('MV3 DNR cookie rules', () => {
  beforeEach(() => {
    global.IS_FIREFOX = false;
    __.MV3 = true;
    DNR.updateSessionRules = jest.fn(async () => {});
  });

  afterEach(() => {
    delete __.MV3;
    delete DNR.updateSessionRules;
    for (const k of Object.keys(xhrRules)) delete xhrRules[k];
  });

  async function runMv3(overrides) {
    await commands.HttpRequest(makeHttpOpts(overrides), makeSrc());
    return DNR.updateSessionRules.mock.calls[0][0].addRules[0].action;
  }

  test('anonymous without Cookie removes Cookie and Set-Cookie', async () => {
    const action = await runMv3({ anonymous: true });
    expect(action[kRequestHeaders]).toEqual([
      { header: kCookie, operation: 'remove', value: undefined },
      { header: 'origin', operation: 'remove', value: undefined },
    ]);
    expect(action[kResponseHeaders]).toEqual([
      { header: 'set-cookie', operation: 'remove', value: undefined },
    ]);
  });

  test('anonymous with custom Cookie sets it cleanly instead of append + remove', async () => {
    const action = await runMv3({
      anonymous: true,
      headers: { Cookie: 'from_script=1' },
    });
    expect(action[kRequestHeaders]).toEqual([
      { header: 'Cookie', operation: 'set', value: 'from_script=1' },
      { header: 'origin', operation: 'remove', value: undefined },
    ]);
    expect(action[kResponseHeaders]).toEqual([
      { header: 'set-cookie', operation: 'remove', value: undefined },
    ]);
  });

  test('anonymous with duplicate Cookie keys keeps the last one as set', async () => {
    const action = await runMv3({
      anonymous: true,
      headers: { Cookie: 'a=1', cookie: 'b=2' },
    });
    expect(action[kRequestHeaders]).toEqual([
      { header: 'cookie', operation: 'set', value: 'b=2' },
      { header: 'origin', operation: 'remove', value: undefined },
    ]);
  });

  test('anonymous with nullish Cookie falls back to remove', async () => {
    const action = await runMv3({
      anonymous: true,
      headers: { Cookie: undefined },
    });
    expect(action[kRequestHeaders]).toEqual([
      { header: kCookie, operation: 'remove', value: undefined },
      { header: 'origin', operation: 'remove', value: undefined },
    ]);
  });

  test('non-anonymous with custom Cookie keeps append operation', async () => {
    const action = await runMv3({
      anonymous: false,
      headers: { Cookie: 'extra=1' },
    });
    expect(action[kRequestHeaders]).toEqual([
      { header: 'Cookie', operation: 'append', value: 'extra=1' },
      { header: 'origin', operation: 'remove', value: undefined },
    ]);
  });
});
