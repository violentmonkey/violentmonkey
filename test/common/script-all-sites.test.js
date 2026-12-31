import { isAllSitesPattern, isAllSitesScript } from '@/common/script';

function checkAllSites(p) {
  const res = Array.isArray(p)
    ? isAllSitesPattern.call(true, p = p[0])
    : isAllSitesPattern(p);
  expect([p, res]).toEqual([p, this]);
}

test('isAllSitesPattern: broad patterns', () => { // eslint-disable-line jest/expect-expect
  [
    '*',
    '<all_urls>',
    '*://*/*',
    '*://*',
    'http://*/*',
    'https://*/*',
    'http*://*',
    'http*://*/*',
    'http*',
    ['/.*/'],
    ['/^https?://.*/'],
  ].forEach(checkAllSites, true);
});

test('isAllSitesPattern: narrow patterns', () => { // eslint-disable-line jest/expect-expect
  [
    '*://*.example.com/*',
    'https://example.com/*',
    // a specific path is not all sites
    'https://*/foo/*',
    '*://*/recaptcha/api2/*',
    'https://bunkr.*/f/*',
    'file:///*',
    'foo/*',
    ['/^https://example\\.com/'],
    'example',
    '',
  ].forEach(checkAllSites, false);
});

test('runsOnAllSites: meta and custom rules', () => {
  const narrow = { match: ['https://example.com/*'], include: [] };
  const broad = { match: ['*://*/*'], include: [] };
  expect(isAllSitesScript({ meta: narrow })).toBe(false);
  expect(isAllSitesScript({ meta: broad })).toBe(true);
  expect(isAllSitesScript({ meta: { match: [], include: ['*'] } })).toBe(true);
  // user replaced the original @match with a narrow one
  expect(isAllSitesScript({ meta: broad, custom: { origMatch: false, match: ['https://a.com/*'] } }))
    .toBe(false);
  // user turned off the original broad @include
  expect(isAllSitesScript({ meta: { match: [], include: ['*'] }, custom: { origInclude: false } }))
    .toBe(false);
  // user added a broad rule to a narrow script
  expect(isAllSitesScript({ meta: narrow, custom: { include: ['*'] } })).toBe(true);
  // excludes do not change the answer
  expect(isAllSitesScript({ meta: { ...broad, exclude: ['https://a.com/*'] } })).toBe(true);
});
