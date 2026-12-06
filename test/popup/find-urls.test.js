import { getFaviconUrl, parseFindUrls } from '@/popup/utils';
import defaults, { kFindUrls } from '@/common/options-defaults';

test('getFaviconUrl builds Chrome MV2, MV3, and Firefox favicon URLs', () => {
  const url = new URL('https://greasyfork.org/scripts/by-site/youtube.com');
  const prevDpr = global.devicePixelRatio;
  try {
    global.devicePixelRatio = 1;
    expect(getFaviconUrl(url)).toBe('chrome://favicon/size/16@1x/https://greasyfork.org');

    global.devicePixelRatio = 2;
    expect(getFaviconUrl(url)).toBe('chrome://favicon/size/32@1x/https://greasyfork.org');

    __.MV3 = true;
    expect(getFaviconUrl(url)).toBe('/_favicon/?size=32&pageUrl=https%3A%2F%2Fgreasyfork.org');

    global.IS_FIREFOX = true;
    expect(getFaviconUrl(url)).toBe('https://icons.duckduckgo.com/ip3/greasyfork.org.ico');
  } finally {
    delete __.MV3;
    global.IS_FIREFOX = false;
    global.devicePixelRatio = prevDpr;
  }
});

test('parseFindUrls substitutes %s and returns a Map keyed by URL', () => {
  const prevDpr = global.devicePixelRatio;
  try {
    global.devicePixelRatio = 1;
    const res = parseFindUrls(defaults[kFindUrls], 'youtube.com');
    expect([...res]).toEqual([
      [
        'https://greasyfork.org/scripts/by-site/youtube.com',
        {
          favicon: 'chrome://favicon/size/16@1x/https://greasyfork.org',
          message: 'greasyfork.org/scripts/by-site/youtube.com',
        },
      ],
      [
        'https://openuserjs.org/?q=youtube.com',
        {
          favicon: 'chrome://favicon/size/16@1x/https://openuserjs.org',
          message: 'openuserjs.org/?q=youtube.com',
        },
      ],
    ]);
  } finally {
    global.devicePixelRatio = prevDpr;
  }
});

test('parseFindUrls ignores blank, invalid, unsafe, and duplicate lines', () => {
  const raw = [
    '',
    '  https://example.com/search?q=%s&ref=%s  ',
    'https://example.com/search?q=%s&ref=%s',
    'javascript:alert(1)',
    'not-a-url/%s',
    'http://localhost:8080/scripts/%s',
  ].join('\n');
  const prevDpr = global.devicePixelRatio;
  try {
    global.devicePixelRatio = 1;
    expect([...parseFindUrls(raw, 'a b.com')]).toEqual([
      [
        'https://example.com/search?q=a%20b.com&ref=a%20b.com',
        {
          favicon: 'chrome://favicon/size/16@1x/https://example.com',
          message: 'example.com/search?q=a%20b.com&ref=a%20b.com',
        },
      ],
      [
        'http://localhost:8080/scripts/a%20b.com',
        {
          favicon: 'chrome://favicon/size/16@1x/http://localhost:8080',
          message: 'localhost:8080/scripts/a%20b.com',
        },
      ],
    ]);
    expect(parseFindUrls('', 'youtube.com').size).toBe(0);
    expect(parseFindUrls(defaults[kFindUrls], '').size).toBe(0);
  } finally {
    global.devicePixelRatio = prevDpr;
  }
});
