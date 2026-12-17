import browser from '@/common/browser';
import { commands } from '@/background/utils/init';
import { scriptMap } from '@/background/utils/script';
import '@/background/utils/cookies';

jest.mock('@/background/utils/options', () => ({
  ...jest.requireActual('@/background/utils/options'),
  getOption: () => true,
}));
jest.mock('@/background/utils/script', () => ({ scriptMap: {} }));

const src = { url: 'https://example.com/', tab: {} };
const cookies = [
  { name: 'a', domain: '.example.com', path: '/', hostOnly: false },
  { name: 'b', domain: 'example.com', path: '/', hostOnly: true },
  { name: 'c', domain: 'admin.example.com', path: '/', hostOnly: true, httpOnly: true },
  { name: 'd', domain: '.admin.example.com', path: '/', hostOnly: false },
];

beforeEach(() => {
  scriptMap[1] = {
    config: { httpOnly: true },
    custom: { origMatch: true },
    meta: { match: ['https://example.com/*'] },
  };
  browser.cookies = { getAll: jest.fn(async () => [...cookies]) };
});

test('list by domain keeps only cookies of hosts the script matches', async () => {
  const res = await commands.CookieList({ domain: 'example.com', scriptId: 1 }, src);
  expect(res.map(c => c.name)).toEqual(['a', 'b']);
});

test('list by domain keeps domain cookies when the script matches all subdomains', async () => {
  scriptMap[1].meta.match.push('https://*.example.com/*');
  const res = await commands.CookieList({ domain: 'example.com', scriptId: 1 }, src);
  expect(res.map(c => c.name)).toEqual(['a', 'b', 'c', 'd']);
});

test('list by domain the script does not match returns nothing instead of throwing', async () => {
  browser.cookies.getAll = jest.fn(async () => cookies.slice(2));
  const res = await commands.CookieList({ domain: 'admin.example.com', scriptId: 1 }, src);
  expect(res).toEqual([]);
});

test('list by url the script does not match is still refused', async () => {
  await expect(commands.CookieList({ url: 'https://admin.example.com/', scriptId: 1 }, src))
    .rejects.toMatch('Script must match');
});

test('list by domain ignores cookie path and tests the host root', async () => {
  scriptMap[1].meta.match.push('https://admin.example.com/');
  browser.cookies.getAll = jest.fn(async () => [
    { name: 'e', domain: 'admin.example.com', path: '/deep/', hostOnly: true },
  ]);
  const res = await commands.CookieList({ domain: 'example.com', scriptId: 1 }, src);
  expect(res.map(c => c.name)).toEqual(['e']);
});

test('list by domain keeps a non-secure cookie when the script matches only http', async () => {
  scriptMap[1].meta.match.push('http://admin.example.com/*');
  browser.cookies.getAll = jest.fn(async () => [
    { name: 'f', domain: 'admin.example.com', path: '/', hostOnly: true },
    { name: 'g', domain: 'admin.example.com', path: '/', hostOnly: true, secure: true },
  ]);
  const res = await commands.CookieList({ domain: 'example.com', scriptId: 1 }, src);
  expect(res.map(c => c.name)).toEqual(['f']);
});

test('list by domain keeps a domain cookie for a script on any of its subdomains', async () => {
  scriptMap[1].meta.match = ['*://*/*'];
  browser.cookies.getAll = jest.fn(async () => [
    { name: 'h', domain: '.example.com', path: '/', hostOnly: false, secure: true },
  ]);
  const res = await commands.CookieList({ domain: 'example.com', scriptId: 1 }, src);
  expect(res.map(c => c.name)).toEqual(['h']);
});

test('list by domain keeps a domain cookie only when the script matches its bare domain', async () => {
  browser.cookies.getAll = jest.fn(async () => [
    { name: 'i', domain: '.example.com', path: '/', hostOnly: false },
  ]);
  scriptMap[1].meta.match = ['https://www.example.com/*'];
  let res = await commands.CookieList({ domain: 'example.com', scriptId: 1 }, src);
  expect(res).toEqual([]);
  scriptMap[1].meta.match = ['https://*.example.com/*'];
  res = await commands.CookieList({ domain: 'example.com', scriptId: 1 }, src);
  expect(res.map(c => c.name)).toEqual(['i']);
});

test('set with a domain the script does not match throws', async () => {
  browser.cookies.set = jest.fn(async () => {});
  await expect(commands.CookieSet({ name: 'x', value: '1', domain: 'other.com', scriptId: 1 }, src))
    .rejects.toMatch('*://other.com/');
  expect(browser.cookies.set).not.toHaveBeenCalled();
  await commands.CookieSet({ name: 'x', value: '1', domain: '.example.com', scriptId: 1 }, src);
  expect(browser.cookies.set).toHaveBeenCalled();
});
