import { debounce, getUniqId, isRemote, tryDecodeURI } from '@/common';
import { dumpQuery, getLocaleString, loadQuery } from '@/common/string';
import { compareVersion, dataUri2text, throttle } from '@/common/util';

jest.useFakeTimers();

test('isRemote', () => {
  [
    isRemote(),
    isRemote('file:///tmp/file'),
    isRemote('data:text/plain,hello,world'),
    isRemote('http://localhost/a.user.js'),
    isRemote('https://localhost/a.user.js'),
    isRemote('http://127.0.0.1/a.user.js'),
    isRemote('http://127.0.0.1:5555/a.user.js'),
    isRemote('http://192.168.1.32/a.user.js'),
    isRemote('http://172.16.0.1/a.user.js'),
    isRemote('http://10.0.0.1/a.user.js'),
    isRemote('http://[::1]/a.user.js'),
    isRemote('http://[fe80::6996:2ba9:37e6:8762]/a.user.js'),
    isRemote('http://[fc00::90:90]/a.user.js'),
    isRemote('http://example.test/a.user.js'),
    isRemote('https://example.example/a.user.js'),
    isRemote('http://example.invalid/a.user.js'),
    isRemote('https://example.localhost/a.user.js'),
    isRemote('data:image/svg+xml,<svg width="100%"/>'),
    isRemote('http://localhost/a.user.js?q=100%'),
  ].forEach(f => {
    expect(f).toBeFalsy();
  });
  [
    isRemote('http://www.google.com'),
    isRemote('https://www.google.com'),
    isRemote('https://www.google.com/?q=100%'),
    isRemote('https://www.google.com/?q=%D6%D0'), // non-UTF8
  ].forEach(t => {
    expect(t).toBeTruthy();
  });
});

test('dataUri2text', () => {
  const b64 = 'bGV0IHMgPSAiw6nihpIiOyA='; // let s = "é→";
  for (const [uri, text] of [
    ['data:,a,b', 'a,b'],
    ['data:text/javascript,let%20a%20=%201%3B', 'let a = 1;'],
    // a stray %
    ['data:text/javascript,x=10%3', 'x=10%3'],
    ['data:text/css,a{width:50%}%20b{width:100%25}', 'a{width:50%} b{width:100%}'],
    // characters in the 80-FF range, encoded and raw
    ['data:text/javascript,"%C3%A9"', '"é"'],
    ['data:text/javascript,"%C2%B7%E4%B8%AD%F0%9F%98%80"', '"·中😀"'],
    ['data:text/javascript,"é·中😀"', '"é·中😀"'],
    [`data:text/javascript;base64,${b64}`, 'let s = "é→"; '],
    [`data:text/javascript;base64,${b64.replace('=', '%3D')}`, 'let s = "é→"; '],
  ]) {
    expect(dataUri2text(uri)).toBe(text);
  }
});

test('tryDecodeURI', () => {
  expect(tryDecodeURI('https://foo/%E4%B8%AD%20%2F')).toBe('https://foo/中 %2F');
  expect(tryDecodeURI('https://foo/%E4%B8%AD%20%2F', true)).toBe('https://foo/中 /');
  expect(tryDecodeURI('https://foo/%20?q=100%', true)).toBe('https://foo/%20?q=100%');
});

test('compareVersion', () => {
  expect(compareVersion('1.2.3', '1.2.3')).toEqual(0);
  expect(compareVersion('1.2.3', '1.2.0')).toEqual(1);
  expect(compareVersion('1.2.3', '1.2.4')).toEqual(-1);
  expect(compareVersion('1.2.0', '1.2')).toEqual(0);
  expect(compareVersion('1.2.1', '1.2')).toEqual(1);
  expect(compareVersion('1.1.9', '1.2')).toEqual(-1);
  expect(compareVersion('1.10', '1.9')).toEqual(1);
  expect(compareVersion('v1.5', 'v2.0')).toEqual(-1);
  expect(compareVersion('V2', 'v1')).toEqual(1);
  expect(compareVersion('v1.2.3', '1.2.3')).toEqual(0);
  expect(compareVersion('v1.0.0-beta', 'v1.0.0')).toEqual(-1);
  expect(compareVersion('1.0', undefined)).toEqual(1);
  expect([
    '1.2.3',
    '1.2.3-alpha',
    '1.0.0-x.7.z.92',
    '1.0.0-alpha.1',
    '1.0.0-alpha',
    '4.11.6',
    '4.2.0',
    '1.5.19',
    '1.5.5',
    '4.1.3',
    '2.3.1',
    '10.5.5',
    '11.3.0',
    '1.0.0',
    '1.0.0-rc.1',
    '1.0.0-beta.11',
    '1.0.0-beta',
    '1.0.0-beta.2',
    '1.0.0-alpha.beta+build',
    '1.0.0-alpha.1',
    '1.0.0-alpha',
  ].sort(compareVersion)).toEqual([
    '1.0.0-alpha',
    '1.0.0-alpha',
    '1.0.0-alpha.1',
    '1.0.0-alpha.1',
    '1.0.0-alpha.beta+build',
    '1.0.0-beta',
    '1.0.0-beta.2',
    '1.0.0-beta.11',
    '1.0.0-rc.1',
    '1.0.0-x.7.z.92',
    '1.0.0',
    '1.2.3-alpha',
    '1.2.3',
    '1.5.5',
    '1.5.19',
    '2.3.1',
    '4.1.3',
    '4.2.0',
    '4.11.6',
    '10.5.5',
    '11.3.0',
  ]);
});

test('debounce', () => {
  const log = [];
  const fn = debounce((i) => {
    log.push(i);
  }, 500);
  for (let i = 0; i < 3; i += 1) {
    setTimeout(fn, 200 * i, i);
  }
  for (let i = 0; i < 3; i += 1) {
    setTimeout(fn, 1200 + 600 * i, i);
  }
  jest.runAllTimers();
  expect(log).toEqual([2, 0, 1, 2]);
});

test('debounce with invalid time', () => {
  for (const time of [undefined, -100]) {
    const log = [];
    const fn = debounce((i) => {
      log.push(i);
    }, time);
    for (let i = 0; i < 3; i += 1) {
      fn(i);
    }
    jest.runAllTimers();
    expect(log).toEqual([2]);
  }
});

test('throttle', () => {
  const log = [];
  const fn = throttle((i) => {
    log.push(i);
  }, 500);
  for (let i = 0; i < 6; i += 1) {
    setTimeout(fn, 200 * i, i);
  }
  for (let i = 0; i < 3; i += 1) {
    setTimeout(fn, 1200 + 600 * i, i);
  }
  jest.runAllTimers();
  expect(log).toEqual([0, 3, 0, 1, 2]);
});

test('throttle with invalid time', () => {
  for (const time of [undefined, -100]) {
    const log = [];
    const fn = throttle((i) => {
      log.push(i);
    }, time);
    for (let i = 0; i < 3; i += 1) {
      fn(i);
    }
    jest.runAllTimers();
    expect(log).toEqual([0]);
  }
});

test('loadQuery/dumpQuery', () => {
  const str = 'a=%7C%23%2C&b=&c';
  const normalized = `${new URLSearchParams(str)}`;
  const obj = loadQuery(str);
  expect(obj).toEqual({ a: '|#,', b: '', c: '' });
  expect(dumpQuery(obj)).toEqual(normalized);
});

test('getLocaleString', () => {
  const meta = {
    'name': 'name without locale',
    'name:zh': 'name for zh',
    'name:zh-CN': 'name for zh-CN',
    'name:zh-TW': 'name for zh-TW',
  };
  expect(getLocaleString(meta, 'name', ['zh-CN', 'zh'])).toBe('name for zh-CN');
  expect(getLocaleString(meta, 'name', ['zh', 'zh-CN'])).toBe('name for zh');
  expect(getLocaleString(meta, 'name', ['zh-Hant-TW', 'zh-Hant', 'zh'])).toBe('name for zh-TW');
  expect(getLocaleString(meta, 'name', ['zh-Hant', 'zh'])).toBe('name for zh');
  expect(getLocaleString(meta, 'name', ['en', 'en-US'])).toBe('name without locale');
});

test('getUniqId polyfill matches Uint8Array.fromBase64', async () => {
  const { fromBase64 } = Uint8Array;
  const { getRandomValues } = crypto;
  // contains "+" in btoa() and "-" in base64url alphabet
  const ID = 'KrnOZU_qMgT4Z3l-';
  const bytes = new Uint8Array([42, 185, 206, 101, 79, 234, 50, 4, 248, 103, 121, 126]);
  crypto.getRandomValues = () => bytes;
  // use Uint8Array.fromBase64
  expect(getUniqId('')).toBe(ID);
  // force the polyfill
  Uint8Array.fromBase64 = null;
  jest.resetModules();
  expect(getUniqId('')).toBe(ID);
  // cleanup
  Uint8Array.fromBase64 = fromBase64;
  crypto.getRandomValues = getRandomValues;
  jest.resetModules();
});
