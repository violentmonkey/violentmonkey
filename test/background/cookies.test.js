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

test('list by domain of a subdomain the script does not match is refused', async () => {
  await expect(commands.CookieList({ domain: 'admin.example.com', scriptId: 1 }, src))
    .rejects.toMatch('Script must match');
});
