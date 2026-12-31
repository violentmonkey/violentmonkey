import { ESC_STR_RE, kTag } from '@/common/consts';
import { ALL_SITES_TAG, isAllSitesScript } from '@/common/script';

const reToken = regex({ disable: { n: true }, flags: 'y' })`
  \s*
  (!)?
  (
    \# |
    (name|code|desc)(\+re)?: |
    (re:) |
  )
  (
    '((?:[^']+|'')*) ('|$) |
    "((?:[^"]+|"")*) ("|$) |
    \/(\S+?)\/([a-z]*) |
    \S+
  )
  (?:\s+|$)
`;
const reTwoSingleQuotes = /''/g;
const reTwoDoubleQuotes = /""/g;

export function createSearchRules(search) {
  /** @type {VMSearchRule[]} */
  const rules = [];
  const tokens = [];
  const includeTags = [];
  const excludeTags = [];
  reToken.lastIndex = 0;
  for (let m; (m = reToken.exec(search)); ) {
    let [,
      negative,
      prefix, scope = '', re1, re2,
      raw,
      q1, q1end,
      quoted = q1, quoteEnd = q1end,
      reStr, flags = '',
    ] = m;
    let str;
    if (quoted) {
      if (!quoteEnd) throw new Error('Unmatched quotes');
      str = quoted.replace(q1 ? reTwoSingleQuotes : reTwoDoubleQuotes, raw[0]);
    } else {
      str = raw;
    }
    negative = !!negative;
    tokens.push({
      negative,
      prefix,
      raw,
      parsed: str,
    });
    if (prefix === '#') {
      if (str) (negative ? excludeTags : includeTags).push(str);
    } else {
      if (re1 || re2) {
        flags = 'i';
      } else if (reStr) {
        str = reStr;
      } else {
        if (!quoted && str === str.toLowerCase()) flags = 'i';
        str = str.replace(ESC_STR_RE, '\\$&');
      }
      /** @namespace VMSearchRule */
      rules.push({
        negative,
        scope,
        re: new RegExp(str, flags.includes('u') ? flags : flags + 'u'),
      });
    }
  }
  [includeTags, excludeTags].forEach((tags, negative) => {
    if (tags.length) {
      rules.unshift({
        scope: kTag,
        // searching anywhere in a tag to enable incremental search
        re: RegExp(tags.join('\n').replace(ESC_STR_RE, '\\$&').replace(/\n/g, '|'), 'i'),
        negative: !!negative,
      });
    }
  });
  return {
    tokens,
    rules,
  };
}

/**
 * @param {UIScript[]} scripts
 * @param {VMSearchRule[]} rules
 * @param {boolean} showAllSites
 */
export function performSearch(scripts, rules, showAllSites) {
  if (!rules?.length) return;
  for (const script of scripts) {
    const { $cache } = script;
    let show = 0;
    let marks, m, allSites, code, desc, name, tags;
    for (const { re, negative, scope } of rules) {
      const res =
        scope === kTag ? (
          (tags ||= $cache[kTag]).some(re.test, re) ||
          showAllSites && re.test(ALL_SITES_TAG)
            && (allSites ??= $cache.allSites ??= isAllSitesScript(script))
        ) && 3 :
        (!scope || scope === 'name') && (m = re.exec(name ||= $cache.name)) &&
          ((marks ||= {})[m.index + 1e9/* padding the key for native sort() */] = m, 4) ||
        (!scope || scope === 'desc') && re.test(desc ||= $cache.desc) && 2 ||
        (!scope || scope === 'code') && re.test(code ||= $cache.code) && 1;
      if (negative ? res : !res) { show = 0; break; }
      if (res > show) show = res;
    }
    $cache.marks = show && marks && splitNameByMarks(name, marks);
    $cache.show = show;
  }
}

function splitNameByMarks(name, marks) {
  const res = /** @type {UIScriptCache['marks']} */[];
  let prev;
  let prevEnd = 0;
  for (let pos of Object.keys(marks).sort()) {
    const m = marks[pos];
    pos -= 1e9;
    if (pos >= prevEnd) {
      m[1] = name.slice(prevEnd, pos); // preceding nonmatching text
      res.push(m);
      prev = m;
    } else { // overlap
      prev[0] += m[0].slice(prevEnd - pos); // extend prev
    }
    prevEnd = Math.max(prevEnd, pos + m[0].length); // a match may lie inside the previous one
  }
  res.tail = name.slice(prevEnd);
  return res;
}
