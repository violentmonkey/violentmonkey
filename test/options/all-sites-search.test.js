import { createSearchRules } from '@/options/utils/search';

jest.mock('@/common/router', () => ({ route: {} }));

global.chrome.i18n = { getMessage: name => (name === 'tagAllSites' ? 'alle-seiten' : '') };
// require() after the i18n mock, because the module calls i18n() when it loads
const { performSearch, store } = require('@/options/utils');

const makeScript = (match, tags = []) => ({
  meta: { match, include: [], tag: tags },
  custom: {},
  $cache: { tag: tags, name: 'name', desc: '', code: '' },
});
const broad = makeScript(['*://*/*'], ['foo']);
const narrow = makeScript(['https://example.com/*'], ['foo']);

function search(text, allSites = true) {
  store.search = createSearchRules(text);
  performSearch([broad, narrow], allSites);
  return [broad.$cache.show, narrow.$cache.show];
}

test('the built-in tag matches only the scripts that run on all sites', () => {
  expect(search('#~all-sites')).toEqual([3, 0]);
  expect(search('#all')).toEqual([3, 0]); // incremental search
  expect(search('#~alle-seiten')).toEqual([3, 0]); // localized label
  expect(search('!#~all-sites name')).toEqual([0, 4]);
  expect(search('#foo')).toEqual([3, 3]);
});

test('the built-in tag is not searchable when the option is off', () => {
  expect(search('#~all-sites', false)).toEqual([0, 0]);
});
