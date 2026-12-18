import browser from '@/common/browser';
import { commands } from '@/background/utils/init';
import {
  requests, toggleHeaderInjector, verify,
} from '@/background/utils/requests-core';
import '@/background/utils/requests';

jest.mock('@/common/browser', () => ({
  __esModule: true,
  default: {
    cookies: {
      getAll: jest.fn(async () => []),
      getAllCookieStores: jest.fn(async () => []),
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

function makeSrc() {
  return {
    frameId: 0,
    tab: { id: 1, incognito: false },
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
  jest.clearAllMocks();
  for (const k of Object.keys(requests)) delete requests[k];
  for (const k of Object.keys(verify)) delete verify[k];
  toggleHeaderInjector('VMxhrTest', {});
  onBeforeSendHeaders = browser.webRequest.onBeforeSendHeaders.addListener.mock.calls.at(-1)[0];
  onHeadersReceived = browser.webRequest.onHeadersReceived.addListener.mock.calls.at(-1)[0];
});

afterEach(() => {
  toggleHeaderInjector('VMxhrTest', false);
  for (const id of Object.keys(requests)) toggleHeaderInjector(id, false);
});

test('redirect manual strips Location on 3xx while keeping raw Location in req.responseHeaders', async () => {
  await commands.HttpRequest(makeHttpOpts({ redirect: 'manual' }), makeSrc());
  onBeforeSendHeaders({
    requestId: 'r1',
    tabId: 1,
    url: 'https://app.example/start#VMxhr1',
    requestHeaders: [],
  });

  const res = onHeadersReceived({
    requestId: 'r1',
    tabId: 1,
    statusCode: 302,
    url: 'https://app.example/start#VMxhr1',
    responseHeaders: [
      { name: 'Location', value: 'https://sso.example/auth#id_token=abc' },
      { name: 'Content-Type', value: 'text/plain' },
    ],
  });

  expect(res[kResponseHeaders]).toEqual([
    { name: 'Content-Type', value: 'text/plain' },
  ]);
  expect(requests.VMxhr1[kResponseHeaders]).toContain(
    'Location: https://sso.example/auth#id_token=abc\r\n',
  );
});

test('redirect manual does not alter non-3xx responses', async () => {
  await commands.HttpRequest(makeHttpOpts({ redirect: 'manual' }), makeSrc());
  onBeforeSendHeaders({
    requestId: 'r1',
    tabId: 1,
    url: 'https://app.example/start#VMxhr1',
    requestHeaders: [],
  });

  const res = onHeadersReceived({
    requestId: 'r1',
    tabId: 1,
    statusCode: 200,
    url: 'https://app.example/start#VMxhr1',
    responseHeaders: [{ name: 'Content-Type', value: 'text/plain' }],
  });
  expect(res).toBeUndefined();
});

test('default and follow redirect leave Location intact on 302', async () => {
  await commands.HttpRequest(makeHttpOpts({ redirect: 'follow' }), makeSrc());
  onBeforeSendHeaders({
    requestId: 'r1',
    tabId: 1,
    url: 'https://app.example/start#VMxhr1',
    requestHeaders: [],
  });

  const res = onHeadersReceived({
    requestId: 'r1',
    tabId: 1,
    statusCode: 302,
    url: 'https://app.example/start#VMxhr1',
    responseHeaders: [
      { name: 'Location', value: 'https://sso.example/auth' },
    ],
  });
  expect(res).toBeUndefined();
});

test('redirect manual combined with anonymous drops both Set-Cookie and Location', async () => {
  await commands.HttpRequest(makeHttpOpts({ anonymous: true, redirect: 'manual' }), makeSrc());
  onBeforeSendHeaders({
    requestId: 'r1',
    tabId: 1,
    url: 'https://app.example/start#VMxhr1',
    requestHeaders: [],
  });

  const res = onHeadersReceived({
    requestId: 'r1',
    tabId: 1,
    statusCode: 302,
    url: 'https://app.example/start#VMxhr1',
    responseHeaders: [
      { name: 'Set-Cookie', value: 's=1; Path=/' },
      { name: 'Location', value: 'https://sso.example/auth' },
      { name: 'X-Test', value: '1' },
    ],
  });
  expect(res[kResponseHeaders]).toEqual([{ name: 'X-Test', value: '1' }]);
  expect(requests.VMxhr1[kResponseHeaders]).toContain('Location: https://sso.example/auth\r\n');
});
