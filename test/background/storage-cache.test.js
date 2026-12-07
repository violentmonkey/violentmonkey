import { updateScriptMap } from '@/background/utils/script';

jest.mock('@/background/utils/db', () => ({
  dbKeys: new Map(),
  initializeDatabase: jest.fn(),
  sizesPrefixRe: /^$/,
}));
jest.mock('@/background/utils/init', () => ({
  addOwnCommands: jest.fn(),
  incognitoAllowed: false,
  init: null,
}));
jest.mock('@/background/utils/broadcast', () => ({
  S_MSG_IN: 'msgi',
  S_MSG_OUT: 'msg',
}));
jest.mock('@/background/utils/script', () => ({
  scriptSiteVisited: {},
  updateScriptMap: jest.fn(() => true),
}));
jest.mock('@/background/utils/session-data', () => ({
  flushSession: jest.fn(),
  kScriptSizes: 'scriptSizes',
  scriptSizes: {},
}));
jest.mock('@/background/utils/values', () => ({
  clearValueOpener: jest.fn(),
}));

const local = global.browser.storage.local;
global.browser.runtime.onConnect = { addListener: jest.fn() };
local.remove = jest.fn(() => Promise.resolve());

const { cachedStorageApi } = require('@/background/utils/storage-cache');
const { dbKeys } = require('@/background/utils/db');

/** Makes `browser.storage.local.get` return the `data` only when `release()` is called. */
function holdNextDiskRead(data) {
  let release;
  const promise = new Promise(resolve => { release = () => resolve(data); });
  jest.spyOn(local, 'get').mockImplementationOnce(() => promise);
  return release;
}

beforeEach(() => {
  dbKeys.clear();
  updateScriptMap.mockClear();
  local.get.mockRestore?.();
});

test('a slow disk read that started before set() does not roll back the cache', async () => {
  const key = 'code:1';
  const release = holdNextDiskRead({ [key]: 'old code' });
  const reading = cachedStorageApi.get([key]);
  await cachedStorageApi.set({ [key]: 'new code' });
  release();
  expect(await reading).toEqual({ [key]: 'new code' });
  // Must be served from the cache which has to keep the newer data
  const spy = jest.spyOn(local, 'get');
  spy.mockClear(); // forgetting the held read itself
  expect(await cachedStorageApi.get([key])).toEqual({ [key]: 'new code' });
  expect(spy).not.toHaveBeenCalled();
});

test('a slow disk read does not resurrect a script record that was changed meanwhile', async () => {
  const key = 'scr:1';
  const release = holdNextDiskRead({ [key]: { config: { removed: 0 } } });
  const reading = cachedStorageApi.get([key]);
  const removed = { config: { removed: 1 } };
  await cachedStorageApi.set({ [key]: removed });
  updateScriptMap.mockClear();
  release();
  expect(await reading).toEqual({ [key]: removed });
  expect(updateScriptMap).not.toHaveBeenCalled();
});

test('a slow disk read does not bring back a key removed meanwhile', async () => {
  const key = 'code:2';
  await cachedStorageApi.set({ [key]: 'code' });
  // Forgetting the cached copy to make the next get() go to the disk
  await cachedStorageApi.remove([key]);
  dbKeys.delete(key);
  const release = holdNextDiskRead({ [key]: 'code' });
  const reading = cachedStorageApi.get([key]);
  await cachedStorageApi.set({ [key]: 'code 2' });
  await cachedStorageApi.remove([key]);
  release();
  expect(await reading).toEqual({});
  expect(dbKeys.get(key)).toBe(0);
});

test('a key created while a disk read of the same key was pending is not marked absent', async () => {
  const key = 'code:3';
  const release = holdNextDiskRead({}); // not on the disk yet
  const reading = cachedStorageApi.get([key]);
  await cachedStorageApi.set({ [key]: 'created' });
  release();
  expect(await reading).toEqual({ [key]: 'created' });
  expect(dbKeys.get(key)).toBe(1);
});

test('unrelated reads are still cached normally', async () => {
  const key = 'code:4';
  const release = holdNextDiskRead({ [key]: 'from disk' });
  const reading = cachedStorageApi.get([key]);
  await cachedStorageApi.set({ 'code:5': 'other' });
  release();
  expect(await reading).toEqual({ [key]: 'from disk' });
  const spy = jest.spyOn(local, 'get');
  spy.mockClear(); // forgetting the held read itself
  expect(await cachedStorageApi.get([key])).toEqual({ [key]: 'from disk' });
  expect(spy).not.toHaveBeenCalled();
});

test('a slow read of the entire storage does not roll back the keys changed meanwhile', async () => {
  const release = holdNextDiskRead({ 'code:6': 'old', 'code:7': 'other' });
  const reading = cachedStorageApi.get();
  await cachedStorageApi.set({ 'code:6': 'new' });
  release();
  expect(await reading).toEqual({ 'code:6': 'new', 'code:7': 'other' });
});
