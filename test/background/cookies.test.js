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
  { name: 'a', domain: '.example.com', path: '/' },
  { name: 'b', domain: 'example.com', path: '/' },
  { name: 'c', domain: 'admin.example.com', path: '/', httpOnly: true },
  { name: 'd', domain: '.admin.example.com', path: '/' },
];

beforeEach(() => {
  scriptMap[1] = {
    config: { httpOnly: true },
    custom: { origMatch: true },
    meta: { match: ['https://example.com/*'] },
  };
  browser.cookies = { getAll: jest.fn(async () => cookies) };
});

test('list by domain skips subdomain cookies the script does not match', async () => {
  const res = await commands.CookieList({ domain: 'example.com', scriptId: 1 }, src);
  expect(res.map(c => c.name)).toEqual(['a', 'b']);
});

test('list by domain keeps subdomain cookies the script matches', async () => {
  scriptMap[1].meta.match.push('https://*.example.com/*');
  const res = await commands.CookieList({ domain: 'example.com', scriptId: 1 }, src);
  expect(res.map(c => c.name)).toEqual(['a', 'b', 'c', 'd']);
});

test('list by domain of a subdomain the script does not match returns nothing', async () => {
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
    { name: 'e', domain: 'admin.example.com', path: '/deep/' },
  ]);
  const res = await commands.CookieList({ domain: 'example.com', scriptId: 1 }, src);
  expect(res.map(c => c.name)).toEqual(['e']);
});

test('list by domain keeps a non-secure cookie when the script matches only http', async () => {
  scriptMap[1].meta.match.push('http://admin.example.com/*');
  browser.cookies.getAll = jest.fn(async () => [
    { name: 'f', domain: 'admin.example.com', path: '/' },
    { name: 'g', domain: 'admin.example.com', path: '/', secure: true },
  ]);
  const res = await commands.CookieList({ domain: 'example.com', scriptId: 1 }, src);
  expect(res.map(c => c.name)).toEqual(['f']);
});

test('list by domain keeps a domain cookie of the requested domain', async () => {
  browser.cookies.getAll = jest.fn(async () => [
    { name: 'h', domain: '.example.com', path: '/', hostOnly: false, secure: true },
    { name: 'i', domain: '.www.example.com', path: '/', hostOnly: false },
  ]);
  const res = await commands.CookieList({ domain: 'example.com', scriptId: 1 }, src);
  expect(res.map(c => c.name)).toEqual(['h']);
});

test('list by domain keeps a parent domain cookie sent to the script page', async () => {
  scriptMap[1].meta.match = ['https://www.example.com/*'];
  const wwwSrc = { url: 'https://www.example.com/page', tab: {} };
  browser.cookies.getAll = jest.fn(async () => [
    { name: 'j', domain: '.example.com', path: '/', hostOnly: false, secure: true },
    { name: 'k', domain: 'example.com', path: '/', hostOnly: true },
    { name: 'l', domain: '.admin.example.com', path: '/', hostOnly: false },
  ]);
  const res = await commands.CookieList({ domain: 'example.com', scriptId: 1 }, wwwSrc);
  expect(res.map(c => c.name)).toEqual(['j']);
});

test('list by domain skips a secure parent domain cookie on an http page', async () => {
  scriptMap[1].meta.match = ['http://www.example.com/*'];
  const httpSrc = { url: 'http://www.example.com/', tab: {} };
  browser.cookies.getAll = jest.fn(async () => [
    { name: 'm', domain: '.example.com', path: '/', hostOnly: false, secure: true },
    { name: 'n', domain: '.example.com', path: '/', hostOnly: false },
  ]);
  const res = await commands.CookieList({ domain: 'example.com', scriptId: 1 }, httpSrc);
  expect(res.map(c => c.name)).toEqual(['n']);
});
