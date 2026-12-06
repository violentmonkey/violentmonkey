import { getFaviconUrl, parseFindUrls } from '@/popup/utils/find-urls';
import defaults, { kFindUrls } from '@/common/options-defaults';

test('getFaviconUrl builds DuckDuckGo favicon URL', () => {
  expect(getFaviconUrl('greasyfork.org')).toBe('https://icons.duckduckgo.com/ip3/greasyfork.org.ico');
});

test('parseFindUrls substitutes %s and extracts hosts', () => {
  expect(parseFindUrls(defaults[kFindUrls], 'youtube.com')).toEqual([
    {
      url: 'https://greasyfork.org/scripts/by-site/youtube.com',
      host: 'greasyfork.org',
      favicon: 'https://icons.duckduckgo.com/ip3/greasyfork.org.ico',
      label: 'greasyfork.org/scripts/by-site/youtube.com',
    },
    {
      url: 'https://openuserjs.org/?q=youtube.com',
      host: 'openuserjs.org',
      favicon: 'https://icons.duckduckgo.com/ip3/openuserjs.org.ico',
      label: 'openuserjs.org/?q=youtube.com',
    },
  ]);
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
  expect(parseFindUrls(raw, 'a b.com')).toEqual([
    {
      url: 'https://example.com/search?q=a%20b.com&ref=a%20b.com',
      host: 'example.com',
      favicon: 'https://icons.duckduckgo.com/ip3/example.com.ico',
      label: 'example.com/search?q=a%20b.com&ref=a%20b.com',
    },
    {
      url: 'http://localhost:8080/scripts/a%20b.com',
      host: 'localhost',
      favicon: 'https://icons.duckduckgo.com/ip3/localhost.ico',
      label: 'localhost:8080/scripts/a%20b.com',
    },
  ]);
  expect(parseFindUrls('', 'youtube.com')).toEqual([]);
  expect(parseFindUrls(defaults[kFindUrls], '')).toEqual([]);
});
