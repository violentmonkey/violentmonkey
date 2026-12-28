import { sendTabCmd } from '@/common/messaging';
import { VALUES } from '@/common/consts';
import { commands } from '@/background/utils/init';
import { addValueOpener, clearValueOpener } from '@/background/utils/values';

const mockDb = {};

jest.mock('@/common/messaging', () => ({ sendTabCmd: jest.fn() }));
jest.mock('@/background/utils/db', () => ({ getScript: ({ id }) => ({ props: { id } }) }));
jest.mock('@/background/utils/script', () => ({ scriptMap: {} }));
jest.mock('@/background/utils/storage', () => ({
  S_VALUE: 'value',
  S_VALUE_PRE: 'val:',
  value: { getOne: async id => mockDb[`val:${id}`] && { ...mockDb[`val:${id}`] } },
}));
jest.mock('@/background/utils/storage-cache', () => ({
  cachedStorageApi: {
    set(data) {
      for (const key in data) mockDb[key] = { ...data[key] };
    },
  },
}));
jest.mock('@/background/utils/tabs', () => ({
  getFrameDocIdAsObj: id => ({ frameId: +id }),
  getFrameDocIdFromSrc: src => src.frameId,
}));

const KEY = 'val:1';
const page = { tab: { id: 5 }, frameId: 0 };
const editor = { tab: { id: -1.5 }, frameId: 0 };
/** `commit` runs in a timer, `broadcast` runs after it */
const settle = () => new Promise(resolve => { setTimeout(resolve, 10); });

beforeEach(async () => {
  mockDb[KEY] = { a: 'n1', b: 'n2' };
  sendTabCmd.mockClear();
  await addValueOpener([{ id: 1, [VALUES]: mockDb[KEY] }], page.tab.id, page.frameId);
  await commands.GetValueStore(1, editor);
});

afterEach(() => {
  clearValueOpener(page.tab.id);
  clearValueOpener(editor.tab.id);
});

test('saving one value in the editor keeps the values set by the page in the meantime', async () => {
  commands.UpdateValue({ 1: { a: 'n10', c: 'n3', b: null } }, page);
  await settle();
  commands.UpdateValue({ 1: { d: 'n4' } }, editor);
  await settle();
  expect(mockDb[KEY]).toEqual({ a: 'n10', c: 'n3', d: 'n4' });
});

test('saving one value in the editor keeps all the values saved before that', async () => {
  commands.SetValueStores({ 1: { a: 'n10', b: 'n20' } });
  await settle();
  commands.UpdateValue({ 1: { d: 'n4' } }, editor);
  await settle();
  expect(mockDb[KEY]).toEqual({ a: 'n10', b: 'n20', d: 'n4' });
});

test('a value deleted by saving all the values stays deleted', async () => {
  commands.SetValueStores({ 1: { a: 'n1' } });
  await settle();
  expect(sendTabCmd.mock.calls).toEqual([
    [page.tab.id, 'UpdatedValues', { 1: { b: null } }, { frameId: 0 }],
  ]);
  commands.UpdateValue({ 1: { d: 'n4' } }, page);
  await settle();
  expect(mockDb[KEY]).toEqual({ a: 'n1', d: 'n4' });
});

test('a value added in the editor of a script without values is saved', async () => {
  const src = { ...editor, tab: { id: -1.25 } };
  delete mockDb['val:2'];
  await commands.GetValueStore(2, src);
  commands.UpdateValue({ 2: { a: 'n1' } }, src);
  await settle();
  expect(mockDb['val:2']).toEqual({ a: 'n1' });
  clearValueOpener(src.tab.id);
});

test('changes are sent to the page but not to the editor', async () => {
  commands.UpdateValue({ 1: { b: 'n20' } }, editor);
  commands.UpdateValue({ 1: { a: 'n10' } }, page);
  await settle();
  expect(sendTabCmd.mock.calls).toEqual([
    [page.tab.id, 'UpdatedValues', { 1: { b: 'n20' } }, { frameId: 0 }],
  ]);
});
