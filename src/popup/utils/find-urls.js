import { isValidHttpUrl } from '@/common';

export function getFaviconUrl(host) {
  return `https://icons.duckduckgo.com/ip3/${host}.ico`;
}

/**
 * Parses newline-delimited script search URL templates for a target domain.
 * @param {string} raw
 * @param {string} domain
 * @returns {{ url: string, host: string, favicon: string, label: string }[]}
 */
export function parseFindUrls(raw, domain) {
  if (!raw || !domain) return [];
  const query = encodeURIComponent(domain);
  const seen = new Set();
  const res = [];
  for (const line of raw.split(/\r?\n/)) {
    const tpl = line.trim();
    if (!tpl) continue;
    const candidate = tpl.replaceAll('%s', query);
    const url = isValidHttpUrl(candidate);
    if (!url || seen.has(url)) continue;
    seen.add(url);
    const { hostname } = new URL(url);
    res.push({
      url,
      host: hostname,
      favicon: getFaviconUrl(hostname),
      label: url.slice(url.indexOf('://') + 3),
    });
  }
  return res;
}
