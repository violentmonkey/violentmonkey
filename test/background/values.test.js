const mockCommands = {};
jest.mock('@/background/utils/db', () => ({ getScript: jest.fn() }));
jest.mock('@/background/utils/init', () => ({
  addOwnCommands: jest.fn(),
  addPublicCommands: cmds => Object.assign(mockCommands, cmds),
}));
jest.mock('@/background/utils/storage', () => ({
  __esModule: true,
  S_VALUE: 'value',
  S_VALUE_PRE: 'val:',
  default: { value: { getMulti: jest.fn(async () => ({})) } },
}));
jest.mock('@/background/utils/storage-cache', () => ({
  cachedStorageApi: { set: jest.fn() },
}));
jest.mock('@/background/utils/tabs', () => ({
  getFrameDocIdAsObj: jest.fn(),
  getFrameDocIdFromSrc: src => src.frameId,
}));

global.browser.tabs.sendMessage = jest.fn(async () => {});

const { cachedStorageApi } = require('@/background/utils/storage-cache');
const { addValueOpener } = require('@/background/utils/values');

test('a page restored from bfcache can save the first value of a script', async () => {
  jest.useFakeTimers();
  await addValueOpener([1], 10, 0);
  mockCommands.UpdateValue({ 1: { foo: 'sbar' } }, { tab: { id: 10 }, frameId: 0 });
  jest.runAllTimers();
  jest.useRealTimers();
  expect(cachedStorageApi.set).toHaveBeenCalledWith({ 'val:1': { foo: 'sbar' } }, undefined);
});
