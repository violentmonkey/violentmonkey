import broadcast from '@/background/utils/broadcast';
import { commands, resolveInit } from '@/background/utils/init';
import { getScriptById, parseScript } from '@/background/utils/db';
import { setOption } from '@/background/utils/options';
import { request } from '@/background/utils/url';
import '@/background/utils/update';
import { kUpdateCheckOnly } from '@/common/options-defaults';
import { getScriptNewVersion } from '@/common/script';

jest.mock('@/background/utils/broadcast', () => ({
  __esModule: true,
  default: jest.fn(),
}));
jest.mock('@/background/utils/events', () => ({ onRuntimeConnect: {} }));
jest.mock('@/background/utils/icon', () => ({}));
jest.mock('@/background/utils/on-installed', () => ({}));
jest.mock('@/background/utils/permissions', () => ({}));
jest.mock('@/background/utils/tabs', () => ({}));
jest.mock('@/background/utils/url', () => {
  const mock = jest.fn();
  return {
    request: mock,
    requestLimited: mock,
    vetUrl: url => url,
  };
});

const URL = 'https://example.com/test.user.js';
const LIB = 'https://example.com/lib.js';
const store = {};
const { local } = global.browser.storage;
const makeCode = version => `\
// ==UserScript==
// @name        test
// @namespace   test
// @version     ${version}
// @require     ${LIB}
// @updateURL   ${URL}
// @downloadURL ${URL}
// ==/UserScript==
console.log(${JSON.stringify(version)});
`;
const getStoredCode = id => store[`code:${id}`];
const getStoredNewVersion = id => store[`scr:${id}`].props.newVersion;
const getDownloads = url => request.mock.calls
  .filter(([callUrl, opts]) => callUrl === url && opts?.method !== 'HEAD');
/** What the server has */
let files;
let id;

beforeAll(async () => {
  local.get = async keys => {
    const res = {};
    for (const key of keys || Object.keys(store)) if (key in store) res[key] = store[key];
    return JSON.parse(JSON.stringify(res));
  };
  local.set = async data => { Object.assign(store, JSON.parse(JSON.stringify(data))); };
  local.remove = async keys => { for (const key of keys) delete store[key]; };
  commands.Notification = jest.fn();
  request.mockImplementation(async url => {
    if (!(url in files)) throw { status: 404, url };
    return { data: files[url], headers: new Map([['etag', files[url]]]) };
  });
  await resolveInit();
});

beforeEach(async () => {
  files = { [URL]: makeCode('1.0'), [LIB]: 'lib 1' };
  setOption(kUpdateCheckOnly, true);
  setOption('notifyUpdates', false);
  ({ where: { id } } = await parseScript({
    code: files[URL],
    config: { enabled: 1, shouldUpdate: 1 },
    props: { newVersion: null },
    url: URL,
  }));
  files = { [URL]: makeCode('2.0'), [LIB]: 'lib 2' };
  request.mockClear();
  commands.Notification.mockClear();
  broadcast.mockClear();
});

test('scheduled update installs the new version by default', async () => {
  setOption(kUpdateCheckOnly, false);
  expect(await commands.CheckUpdate({ auto: true })).toBe(1);
  expect(getStoredCode(id)).toBe(makeCode('2.0'));
  expect(getStoredNewVersion(id)).toBeUndefined();
});

test('scheduled check only remembers the new version', async () => {
  const { lastModified, lastUpdated } = getScriptById(id).props;
  expect(await commands.CheckUpdate({ auto: true })).toBe(0);
  expect(getStoredCode(id)).toBe(makeCode('1.0'));
  expect(getStoredNewVersion(id)).toBe('2.0');
  expect(getScriptNewVersion(getScriptById(id))).toBe('2.0');
  expect(getScriptById(id).props).toMatchObject({ lastModified, lastUpdated });
  expect(getDownloads(LIB)).toEqual([]);
  // The dashboard assigns this to its script so the props must be complete
  expect(broadcast).toHaveBeenLastCalledWith('UpdateScript', {
    where: { id },
    update: expect.objectContaining({
      props: expect.objectContaining({ id, lastModified, newVersion: '2.0' }),
    }),
  });
});

test('the same new version is reported once', async () => {
  setOption('notifyUpdates', true);
  await commands.CheckUpdate({ auto: true });
  await commands.CheckUpdate({ auto: true });
  expect(commands.Notification).toHaveBeenCalledTimes(1);
  expect(getStoredNewVersion(id)).toBe('2.0');
  files[URL] = makeCode('3.0');
  await commands.CheckUpdate({ auto: true });
  expect(commands.Notification).toHaveBeenCalledTimes(2);
  expect(getStoredNewVersion(id)).toBe('3.0');
});

test.each([
  ['one script', () => ({ ids: [id] })],
  ['all scripts', () => undefined],
])('updating %s after a check installs the new version', async (_, getOpts) => {
  await commands.CheckUpdate({ auto: true });
  expect(await commands.CheckUpdate(getOpts())).toBe(1);
  expect(getStoredCode(id)).toBe(makeCode('2.0'));
  expect(getStoredNewVersion(id)).toBeUndefined();
});

test('updating during a check installs the new version', async () => {
  const checking = commands.CheckUpdate({ checkOnly: true });
  expect(await commands.CheckUpdate({ ids: [id] })).toBe(1);
  expect(await checking).toBe(0);
  expect(getStoredCode(id)).toBe(makeCode('2.0'));
  expect(getStoredNewVersion(id)).toBeUndefined();
});

test('the new version is forgotten when the author withdraws it, but not on errors', async () => {
  await commands.CheckUpdate({ auto: true });
  files = {};
  await commands.CheckUpdate({ auto: true });
  expect(getStoredNewVersion(id)).toBe('2.0');
  files[URL] = makeCode('1.0');
  setOption('notifyUpdates', true);
  await commands.CheckUpdate({ auto: true });
  expect(getStoredNewVersion(id)).toBeUndefined();
  expect(commands.Notification).not.toHaveBeenCalled();
});
