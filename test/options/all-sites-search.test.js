import { filtersShowAllSites } from '@/options/utils';
import { createSearchRules } from '@/options/views/tab-installed/search';
import { ALL_SITES_TAG, isAllSitesScript } from '@/common/script';

jest.mock('@/common/router', () => ({ route: {} }));

const { performSearch, store } = require('@/options/utils');

const makeScript = (match, tags = []) => {
  const script = {
    meta: { match, include: [], tag: tags },
    custom: {},
  };
  script.$cache = {
    allSites: isAllSitesScript(script),
    tag: tags, name: 'name', desc: '', code: '',
  };
  return script;
};
const broad = makeScript(['*://*/*'], ['foo']);
const narrow = makeScript(['https://example.com/*'], ['foo']);
const ownTag = makeScript(['https://example.com/*'], [ALL_SITES_TAG]);

function search(text, allSites = true) {
  store.search = createSearchRules(text);
  filtersShowAllSites.value = allSites;
  performSearch([broad, narrow, ownTag]);
  return [broad.$cache.show, narrow.$cache.show, ownTag.$cache.show];
}

test('the built-in tag matches the scripts that run on all sites', () => {
  expect(search(`#${ALL_SITES_TAG}`)).toEqual([3, 0, 3]);
  expect(search('#all')).toEqual([3, 0, 3]); // incremental search
  expect(search(`!#${ALL_SITES_TAG} name`)).toEqual([0, 4, 0]);
  expect(search('#foo')).toEqual([3, 3, 0]);
});

test('only the own tag matches when the option is off', () => {
  expect(search(`#${ALL_SITES_TAG}`, false)).toEqual([0, 0, 3]);
});
