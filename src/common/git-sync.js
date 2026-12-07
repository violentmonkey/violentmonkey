import { API_BASE, CREATE_METHOD, OWNER, REPO, REPO_URL } from './consts-sync';
import { tryUrl } from './util';

const KNOWN_HOSTS = {
  __proto__: null,
  'github.com': {
    apiBase: 'https://api.github.com',
    createMethod: 'put',
  },
  'gitea.com': {
    apiBase: 'https://gitea.com/api/v1',
    createMethod: 'post',
  },
  'codeberg.org': {
    apiBase: 'https://codeberg.org/api/v1',
    createMethod: 'post',
  },
};

const normalizeApiBase = (str) => str?.trim().replace(/\/+$/, '') || '';

/**
 * Parses a clone URL: http(s), ssh, git, `git@host:owner/repo.git`, or without a scheme.
 * Owner and repo are the last two path segments, anything before them is
 * the path a self-hosted server is mounted under, e.g. `/gitea`.
 */
export function parseRepoUrl(input) {
  const str = input?.trim();
  if (!str) return;
  const scp = /^[\w.-]+@([^:/\s]+):(.+)$/.exec(str);
  const [prefix, scheme] = /^(?:git\+)?([a-z][a-z0-9+.-]*):\/\//i.exec(str) || [''];
  // Using https because older browsers can't extract the host from ssh:// or git://
  const url = tryUrl(`https://${scp ? `${scp[1]}/${scp[2]}` : str.slice(prefix.length)}`);
  if (!url) return;
  // The port of ssh:// or git:// is unrelated to the web server
  const host = !scheme || /^https?$/i.test(scheme) ? url.host : url.hostname;
  const segments = url.pathname.replace(/^\/+|\/+$/g, '').split('/');
  const repo = segments.pop().replace(/\.git$/i, '');
  const owner = segments.pop();
  if (!owner || !repo || segments.includes('')) return;
  if (segments.length && KNOWN_HOSTS[host]) return;
  const mount = segments.map((seg) => `/${seg}`).join('');
  return { host, mount, owner, repo };
}

/**
 * Known hosts always use their own API. Other hosts need an API base on the same
 * host or its subdomain, otherwise `apiBase` is empty. This ensures that the token
 * is never sent to an unrelated server when the repository URL changes.
 */
export function resolveGitServer(uc) {
  const parsed = parseRepoUrl(uc[REPO_URL]);
  if (!parsed) return;
  const known = KNOWN_HOSTS[parsed.host];
  if (known) return { ...parsed, ...known, known: true };
  const apiBase = normalizeApiBase(uc[API_BASE]);
  const apiHost = tryUrl(apiBase)?.hostname;
  const hostname = parsed.host.replace(/:\d+$/, '');
  return {
    ...parsed,
    known: false,
    apiBase: apiHost === hostname || apiHost?.endsWith(`.${hostname}`) ? apiBase : '',
    createMethod: uc[CREATE_METHOD] === 'post' ? 'post' : 'put',
  };
}

/**
 * Replaces `owner` and `repo` with `repoUrl` in configs saved by older versions.
 * @returns {boolean} whether `uc` was changed
 */
export function migrateLegacyGitConfig(uc) {
  if (REPO_URL in uc) return false;
  const owner = uc[OWNER]?.trim();
  const repo = uc[REPO]?.trim();
  const api = normalizeApiBase(uc[API_BASE]) || KNOWN_HOSTS['github.com'].apiBase;
  const knownHost = Object.keys(KNOWN_HOSTS).find((host) => KNOWN_HOSTS[host].apiBase === api);
  let base;
  if (knownHost) {
    base = `https://${knownHost}`;
    uc[API_BASE] = '';
  } else {
    // https://host/gitea/api/v1 -> https://host/gitea
    base = tryUrl(api)?.href.replace(/(\/api(\/[^/]*)?)?\/?$/, '');
  }
  uc[REPO_URL] = base && owner && repo ? `${base}/${owner}/${repo}` : '';
  delete uc[OWNER];
  delete uc[REPO];
  return true;
}
