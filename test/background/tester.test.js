import {
  ERR_GLOB_HOST_SUFFIX, MatchTest, resetBlacklist, resetBlacklistNet, testBlacklist,
  testBlacklistNet, testScript, testScriptDetailed,
} from '@/background/utils/tester';
import cache from '@/background/utils/cache';
import { ERR_BAD_PATTERN } from '@/common/consts';

afterEach(cache.destroy);

function buildScript(props) {
  return Object.assign({
    custom: {
      origInclude: true,
      origExclude: true,
      origMatch: true,
      origExcludeMatch: true,
    },
    meta: {},
  }, props);
}

describe('scheme', () => {
  test('should match all', () => {
    {
      const script = buildScript({
        meta: {
          match: [
            '*://*/*',
          ],
        },
      });
      expect(testScript('http://www.google.com/', script)).toBeTruthy();
      expect(testScript('https://www.google.com/', script)).toBeTruthy();
      expect(testScript('file:///Users/Gerald/file', script)).toBeFalsy();
    }
    {
      const script = buildScript({
        meta: {
          match: [
            'http*://*/*',
          ],
        },
      });
      expect(testScript('http://www.google.com/', script)).toBeTruthy();
      expect(testScript('https://www.google.com/', script)).toBeTruthy();
      expect(testScript('file:///Users/Gerald/file', script)).toBeFalsy();
    }
  });

  test('should match exact', () => {
    const script = buildScript({
      meta: {
        match: [
          'http://*/*',
          'ftp://*/*',
          'file:///*',
        ],
      },
    });
    expect(testScript('http://www.google.com/', script)).toBeTruthy();
    expect(testScript('https://www.google.com/', script)).toBeFalsy();
    expect(testScript('file:///Users/Gerald/file', script)).toBeTruthy();
    expect(testScript('ftp://example.com/file', script)).toBeTruthy();
  });
});

describe('host', () => {
  test('should match domain', () => {
    const script = buildScript({
      meta: {
        match: [
          '*://docs.google.com/',
        ],
      },
    });
    expect(testScript('https://docs.google.com/', script)).toBeTruthy();
    expect(testScript('https://sub.docs.google.com/', script)).toBeFalsy();
    expect(testScript('https://docs.google.com.cn/', script)).toBeFalsy();
  });

  test('should match any port unless the pattern has one', () => {
    const script = buildScript({
      meta: {
        match: [
          'http://localhost/*',
          '*://*.example.com/*',
          'http://[::1]/*',
        ],
      },
    });
    expect(testScript('http://localhost/', script)).toBeTruthy();
    expect(testScript('http://localhost:8080/app', script)).toBeTruthy();
    expect(testScript('https://www.example.com:8443/', script)).toBeTruthy();
    expect(testScript('http://[::1]:3000/', script)).toBeTruthy();
    expect(testScript('http://localhost.evil.com:8080/', script)).toBeFalsy();
    const withPort = buildScript({
      meta: {
        match: [
          'http://localhost:3000/*',
          'http://example.com:*/*',
          'https://www.google.tld:8443/*',
        ],
      },
    });
    expect(testScript('http://localhost:3000/', withPort)).toBeTruthy();
    expect(testScript('http://localhost:8080/', withPort)).toBeFalsy();
    expect(testScript('http://localhost/', withPort)).toBeFalsy();
    expect(testScript('http://example.com/', withPort)).toBeTruthy();
    expect(testScript('http://example.com:8080/', withPort)).toBeTruthy();
    expect(testScript('https://www.google.co.uk:8443/', withPort)).toBeTruthy();
    expect(testScript('https://www.google.co.uk/', withPort)).toBeFalsy();
  });

  test('should match the default port, which is omitted in the URL', () => {
    const script = buildScript({
      meta: {
        match: [
          'http://localhost:80/*',
          '*://example.com:443/*',
        ],
        excludeMatch: [
          'http://localhost:80/skip',
        ],
      },
    });
    expect(testScript('http://localhost/', script)).toBeTruthy();
    expect(testScript('http://localhost/skip', script)).toBeFalsy();
    expect(testScript('http://localhost:8080/', script)).toBeFalsy();
    expect(testScript('https://example.com/', script)).toBeTruthy();
    expect(testScript('http://example.com/', script)).toBeFalsy();
  });

  test('should match wildcard', () => {
    const script = buildScript({
      meta: {
        match: [
          '*://*.google.com/',
          '*://www.example.*/',
        ],
      },
    });
    [
      'https://www.google.com/',
      'https://a.b.google.com/',
      'https://google.com/',
      'https://www.example.com/',
      'https://www.example.com.cn/',
      'https://www.example.g.com/',
    ].forEach(url => {
        expect(testScript(url, script)).toBeTruthy();
      });
    expect(testScript('https://www.google.com.hk/', script)).toBeFalsy();
  });

  test('should match tld', () => {
    const script = buildScript({
      meta: {
        match: [
          '*://www.google.tld/',
          '*://www.dummy.TLD/', // testing for a mistake: `.tld` should be lowercase
        ],
      },
    });
    [
    'https://www.google.com/', // should match subdomains
    'https://www.google.com.cn/', // should match subdomains
    'https://www.google.jp/', // should match tld
    'https://www.google.no-ip.org/', // should match a hyphened `no-ip.org` from Public Suffix List
    ].forEach(url => {
      expect(testScript(url, script)).toBeTruthy();
    });
    [
      'https://www.google.example.com/',
      'https://www.dummy.com/', // `.tld` should be lowercase
    ].forEach(url => {
      expect(testScript(url, script)).toBeFalsy();
    });
  });

  test('should ignore case', () => {
    const script = buildScript({
      meta: {
        match: [
          '*://GOOGLE.com/',
        ],
      },
    });
    expect(testScript('https://google.COM/', script)).toBeTruthy();
  });

  test('should match IDN', () => {
    // Browsers report https://пример.рф/ in punycode
    const url = 'https://xn--e1afmkfd.xn--p1ai/';
    const urlSub = 'https://www.xn--e1afmkfd.xn--p1ai:8443/';
    const urlOther = 'https://xn--80aswg.xn--p1ai/'; // сайт.рф
    [
      '*://пример.рф/*',
      'https://ПРИМЕР.РФ/*',
      '*://xn--e1afmkfd.рф/*',
      '*://*.пример.рф/*',
      '*://пример.tld/*',
      '*://пример.*/*',
    ].forEach(rule => {
      const script = buildScript({ meta: { match: [rule] } });
      expect(testScript(url, script)).toBeTruthy();
      expect(testScript(urlOther, script)).toBeFalsy();
    });
    [
      '*://*.пример.рф/*',
      '*://www.пример.рф:8443/*',
      '*://*.пример.tld:*/*',
    ].forEach(rule => {
      expect(testScript(urlSub, buildScript({ meta: { match: [rule] } }))).toBeTruthy();
    });
    [
      '*://пример.рф/*',
      '*://www.пример.рф:8080/*',
      '*://www.прим\u0065р.рф/*', // Latin `e` is another domain
    ].forEach(rule => {
      expect(testScript(urlSub, buildScript({ meta: { match: [rule] } }))).toBeFalsy();
    });
    const script = buildScript({
      meta: {
        match: ['*://*/*'],
        excludeMatch: ['*://пример.рф/*'],
      },
    });
    expect(testScript(url, script)).toBeFalsy();
    expect(testScript(urlSub, script)).toBeTruthy();
    // A label that starts with an ASCII letter is converted as a whole
    [
      '*://bücher.example/*',
      '*://*.bücher.example/*',
      '*://bücher.tld/*',
    ].forEach(rule => {
      const scriptMixed = buildScript({ meta: { match: [rule] } });
      expect(testScript('https://xn--bcher-kva.example/', scriptMixed)).toBeTruthy();
      expect(testScript('https://bxn--cher-zra.example/', scriptMixed)).toBeFalsy();
    });
  });
});

describe('path', () => {
  test('should match any', () => {
    const script = buildScript({
      meta: {
        match: [
          'https://www.google.com/*',
        ],
      },
    });
    [
      'https://www.google.com/',
      'https://www.google.com/hello/world',
    ].forEach(url => {
      expect(testScript(url, script)).toBeTruthy();
    });
  });

  test('should match exact', () => {
    const script = buildScript({
      meta: {
        match: [
          'https://www.google.com/a/b/c',
        ],
      },
    });
    expect(testScript('https://www.google.com/a/b/c', script)).toBeTruthy();
    expect(testScript('https://www.google.com/a/b/c/d', script)).toBeFalsy();
  });

  test('should ignore query string and hash', () => {
    const script = buildScript({
      meta: {
        match: [
          'https://www.google.com/a',
        ],
      },
    });
    [
      'https://www.google.com/a', // should match without query and hash
      'https://www.google.com/a#hash', // should match with hash
      'https://www.google.com/a?query', // should match with query
      'https://www.google.com/a?query#hash', // should match with query and hash
    ].forEach(url => {
      expect(testScript(url, script)).toBeTruthy();
    });
  });

  test('should match query string and hash if existed in rules', () => {
    const script = buildScript({
      meta: {
        match: [
          'https://www.google.com/a?query',
          'https://www.google.com/b#hash',
          'https://www.google.com/c?query#hash',
        ],
      },
    });
    [
      'https://www.google.com/a?query',
      'https://www.google.com/a?query#hash',
      'https://www.google.com/b#hash',
      'https://www.google.com/c?query#hash',
    ].forEach(url => {
      expect(testScript(url, script)).toBeTruthy();
    });
    [
      'https://www.google.com/a',
      'https://www.google.com/b',
      'https://www.google.com/b?query#hash',
    ].forEach(url => {
      expect(testScript(url, script)).toBeFalsy();
    });
  });

  test('should be case-sensitive', () => {
    const script = buildScript({
      meta: {
        match: [
          'https://www.google.com/a?Query',
          'https://www.google.com/b#Hash',
        ],
      },
    });
    [
      'https://www.google.com/a?Query',
      'https://www.google.com/b#Hash',
    ].forEach(url => {
      expect(testScript(url, script)).toBeTruthy();
    });
    [
      'https://www.google.com/a?query',
      'https://www.google.com/b#hash',
    ].forEach(url => {
      expect(testScript(url, script)).toBeFalsy();
    });
  });
});

describe('include', () => {
  test('should include any', () => {
    const script = buildScript({
      meta: {
        include: [
          '*',
        ],
      },
    });
    [
      'https://www.google.com/',
      'file:///Users/Gerald/file'
    ].forEach(url => {
      expect(testScript(url, script)).toBeTruthy();
    });
  });

  test('should include by glob', () => {
    const script = buildScript({
      meta: {
        include: [
          'https://www.google.com/*',
          'https://twitter.com/*',
        ],
      },
    });
    [
      'https://www.google.com/',
      'https://www.google.com/hello/world',
    ].forEach(url => {
      expect(testScript(url, script)).toBeTruthy();
    });
    expect(testScript('https://www.hello.com/', script)).toBeFalsy();
  });

  test('should include by regexp', () => {
    const script = buildScript({
      meta: {
        include: [
          '/invalid-regexp(/',
          '/https://www\\.google\\.com/.*/',
        ],
      },
    });
    expect(testScript('https://www.google.com/', script)).toBeTruthy();
    expect(testScript('https://www.hello.com/', script)).toBeFalsy();
  });

  test('should support magic TLD', () => {
    const script = buildScript({
      meta: {
        include: [
          'https://www.google.tld/*',
        ],
      },
    });
    [
      'https://www.google.com/',
      'https://www.google.com.hk/',
      'https://www.google.no-ip.org/',
    ].forEach(url => {
      expect(testScript(url, script)).toBeTruthy();
    });
    expect(testScript('https://www.google.example.com/', script)).toBeFalsy();
  });

  test('should ignore case', () => {
    const script = buildScript({
      meta: {
        include: [
          'https://www.google.*',
          '/regexp/',
        ],
      },
    });
    [
      'https://www.GOOGLE.com/',
      'https://www.REGEXP.com/',
    ].forEach(url => {
      expect(testScript(url, script)).toBeTruthy();
    });
  });
});

describe('exclude', () => {
  test('should exclude any', () => {
    const script = buildScript({
      meta: {
        match: [
          '*://*/*',
        ],
        exclude: [
          '*',
        ],
      },
    });
    expect(testScript('https://www.google.com/', script)).toBeFalsy();
  });

  test('should include by glob', () => {
    const script = buildScript({
      meta: {
        match: [
          '*://*/*',
        ],
        excludeMatch: [
          'https://www.google.com/*',
          'https://twitter.com/*',
        ],
      },
    });
    [
      'https://www.google.com/',
      'https://www.google.com/hello/world',
    ].forEach(url => {
      expect(testScript(url, script)).toBeFalsy();
    });
    expect(testScript('https://www.hello.com/', script)).toBeTruthy();
  });

  test('should support magic TLD', () => {
    const script = buildScript({
      meta: {
        exclude: [
          'https://www.google.tld/*',
        ],
      },
    });
    [
      'https://www.google.com/',
      'https://www.google.com.hk/',
      'https://www.google.no-ip.org/',
    ].forEach(url => {
      expect(testScript(url, script)).toBeFalsy();
    });
    expect(testScript('https://www.google.example.com/', script)).toBeTruthy();
  });
});

describe('exclude-match', () => {
  test('should exclude any', () => {
    const script = buildScript({
      meta: {
        match: [
          '*://*/*',
        ],
        excludeMatch: [
          '*://*/*',
        ],
      },
    });
    expect(testScript('https://www.google.com/', script)).toBeFalsy();
  });

  test('should include by glob', () => {
    const script = buildScript({
      meta: {
        match: [
          '*://*/*',
        ],
        excludeMatch: [
          'https://www.google.com/*',
          'https://twitter.com/*',
        ],
      },
    });
    [
      'https://www.google.com/',
      'https://www.google.com/hello/world',
    ].forEach(url => {
      expect(testScript(url, script)).toBeFalsy();
    });
    expect(testScript('https://www.hello.com/', script)).toBeTruthy();
  });

  test('should ignore case only in host', () => {
    const script = buildScript({
      meta: {
        match: [
          '*://GOOGLE.com/FOO?BAR#HASH',
        ],
      },
    });
    expect(testScript('https://google.COM/FOO?BAR#HASH', script)).toBeTruthy();
    expect(testScript('https://google.com/foo?bar#hash', script)).toBeFalsy();
  });
});

describe('@match error reporting', () => {
  test('should throw', () => {
    for (const [rule, err] of [
      ['://*/*', 'missing scheme'],
      ['foo://*/*', 'unknown scheme'],
      ['*//*/*', 'missing "://"'],
      ['http:/*/', 'missing "://"'],
      ['htp:*', '1) unknown scheme, 2) missing "://"'],
      ['https://foo*', `1) ${ERR_GLOB_HOST_SUFFIX}, 2) missing "/" for path`],
    ]) {
      expect(() => MatchTest.try(rule)).toThrow(`${ERR_BAD_PATTERN} ${rule}: ${err}`);
    }
  });
});

describe('custom', () => {
  test('should ignore original rules', () => {
    const script = buildScript({
      custom: {
        match: [
          'https://twitter.com/*',
        ],
      },
      meta: {
        match: [
          'https://www.google.com/*',
        ],
      },
    });
    expect(testScript('https://twitter.com/', script)).toBeTruthy();
    expect(testScript('https://www.google.com/', script)).toBeFalsy();
  });
});

describe('details', () => {
  test('should report the rule that matched', () => {
    const script = buildScript({
      meta: {
        match: ['https://twitter.com/*', 'https://www.google.com/*'],
      },
    });
    expect(testScriptDetailed('https://www.google.com/', script)).toEqual({
      matched: true,
      rule: 'https://www.google.com/*',
      tried: ['https://twitter.com/*', 'https://www.google.com/*'],
    });
  });

  test('should report an include rule', () => {
    const script = buildScript({ meta: { include: ['*://*.google.com/*'] } });
    expect(testScriptDetailed('https://www.google.com/', script)).toEqual({
      matched: true,
      rule: '*://*.google.com/*',
      tried: ['*://*.google.com/*'],
    });
  });

  test('should report the exclude that decided it', () => {
    const script = buildScript({
      meta: {
        match: ['*://*.google.com/*'],
        exclude: ['https://www.google.com/*'],
      },
    });
    expect(testScriptDetailed('https://www.google.com/', script)).toEqual({
      matched: false,
      rule: 'https://www.google.com/*',
      tried: ['*://*.google.com/*', 'https://www.google.com/*'],
    });
  });

  test('should try every rule when nothing matches', () => {
    const script = buildScript({
      meta: {
        match: ['https://twitter.com/*', 'https://example.org/*'],
        exclude: ['https://example.net/*'],
      },
    });
    expect(testScriptDetailed('https://www.google.com/', script)).toEqual({
      matched: false,
      rule: undefined,
      tried: ['https://twitter.com/*', 'https://example.org/*'],
    });
  });

  test('should match without rules and report none', () => {
    expect(testScriptDetailed('https://www.google.com/', buildScript())).toEqual({
      matched: true,
      rule: undefined,
      tried: [],
    });
  });

  test('should keep going past an invalid rule', () => {
    const script = buildScript({ meta: { match: ['foo://*/*', 'https://*/*'] } });
    expect(testScriptDetailed('https://www.google.com/', script)).toEqual({
      matched: true,
      rule: 'https://*/*',
      tried: ['foo://*/*', 'https://*/*'],
    });
  });

  test('should agree with testScript', () => {
    for (const meta of [
      { match: ['*://*/*'] },
      { include: ['/^https:\\/\\/www\\.google\\.com\\//'] },
      { match: ['*://*/*'], excludeMatch: ['https://*/*'] },
      {},
    ]) {
      const script = buildScript({ meta });
      for (const url of ['https://www.google.com/x', 'http://example.org/']) {
        expect(testScriptDetailed(url, script).matched).toBe(!!testScript(url, script));
      }
    }
  });
});

describe('blacklist', () => {
  test('should exclude match rules', () => {
    resetBlacklist(`\
# match rules
*://www.google.com/*
`);
    [
      'http://www.google.com/',
      'https://www.google.com/',
    ].forEach(url => {
      expect(testBlacklist(url)).toBeTruthy();
    });
    expect(testBlacklist('https://twitter.com/')).toBeFalsy();
  });

  test('should exclude domains', () => {
    resetBlacklist(`\
# domains
www.google.com
`);
    [
      'http://www.google.com/',
      'https://www.google.com/',
    ].forEach(url => {
      expect(testBlacklist(url)).toBeTruthy();
    });
    expect(testBlacklist('https://twitter.com/')).toBeFalsy();
  });

  test('should exclude IDN domains', () => {
    resetBlacklist(`\
пример.рф
@exclude-match *://*.сайт.рф/*
`);
    [
      'https://xn--e1afmkfd.xn--p1ai/',
      'https://www.xn--80aswg.xn--p1ai/',
    ].forEach(url => {
      expect(testBlacklist(url)).toBeTruthy();
    });
    expect(testBlacklist('https://www.xn--e1afmkfd.xn--p1ai/')).toBeFalsy();
  });

  test('should support @exclude rules', () => {
    resetBlacklist(`\
# @exclude rules
@exclude https://www.google.com/*
`);
    [
      'https://www.google.com/',
      'https://www.google.com/whatever',
    ].forEach(url => {
      expect(testBlacklist(url)).toBeTruthy();
    });
    expect(testBlacklist('http://www.google.com/')).toBeFalsy();
  });

  test('should not mix up the same pattern of different rules', () => {
    resetBlacklist('@match https://www.google.com/*\nwww.google.com');
    resetBlacklistNet('@exclude-match https://www.google.com/*');
    expect(testBlacklist('https://www.google.com/')).toBeFalsy();
    expect(testBlacklist('http://www.google.com/')).toBe('www.google.com');
    expect(testBlacklistNet('https://www.google.com/')).toBeTruthy();
    resetBlacklistNet('');
  });
});
