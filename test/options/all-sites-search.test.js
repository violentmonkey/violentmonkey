import { createSearchRules } from '@/options/utils/search';

jest.mock('@/common/router', () => ({ route: {} }));

global.chrome.i18n = { getMessage: () => '' };
// require() after the i18n mock, because the module calls i18n() when it loads
const { performSearch, store } = require('@/options/utils');

const makeScript = (match, tags = []) => ({
  meta: { match, include: [], tag: tags },
  custom: {},
  $cache: { tag: tags, name: 'name', desc: '', code: '' },
});
const broad = makeScript(['*://*/*'], ['foo']);
const narrow = makeScript(['https://example.com/*'], ['foo']);
const ownTag = makeScript(['https://example.com/*'], ['all-sites']);

function search(text, allSites = true) {
  store.search = createSearchRules(text);
  performSearch([broad, narrow, ownTag], allSites);
  return [broad.$cache.show, narrow.$cache.show, ownTag.$cache.show];
}

test('the built-in tag matches the scripts that run on all sites', () => {
  expect(search('#all-sites')).toEqual([3, 0, 3]);
  expect(search('#all')).toEqual([3, 0, 3]); // incremental search
  expect(search('!#all-sites name')).toEqual([0, 4, 0]);
  expect(search('#foo')).toEqual([3, 3, 0]);
});

test('only the own tag matches when the option is off', () => {
  expect(search('#all-sites', false)).toEqual([0, 0, 3]);
});
