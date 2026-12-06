import {
  API_BASE,
  BRANCH,
  CREATE_METHOD,
  OWNER,
  REPO,
  REPO_URL,
} from './consts-sync';
import { tryUrl } from './util';

export const GIT_PROVIDER_OTHER = 'other';
export const GIT_PROVIDERS = {
  github: {
    host: 'github.com',
    apiBase: 'https://api.github.com',
    createMethod: 'put',
  },
  gitea: {
    host: 'gitea.com',
    apiBase: 'https://gitea.com/api/v1',
    createMethod: 'post',
  },
  codeberg: {
    host: 'codeberg.org',
    apiBase: 'https://codeberg.org/api/v1',
    createMethod: 'post',
  },
};

export const normalizeApiBase = (str) => str?.trim().replace(/\/+$/, '') || '';

export const isDefaultApiBase = (str) => {
  const api = normalizeApiBase(str);
  return Object.values(GIT_PROVIDERS).some((p) => p.apiBase === api);
};

/** Path the server is mounted under, e.g. `/gitea` for `https://host/gitea/api/v1`. */
const getMountPath = (apiUrl) =>
  /^(.*?)\/api(?:\/|$)/.exec(apiUrl.pathname)?.[1] || '';

/**
 * Parses repository URLs like `https://github.com/owner/repo`,
 * `git+https://github.com/owner/repo.git`, `git://host/owner/repo.git`,
 * `git@host:owner/repo.git`, tolerating extra path segments.
 * When `apiBase` points to the same host under a sub-path, e.g.
 * `https://host/gitea/api/v1`, that sub-path is skipped in the repository URL.
 * @param {string} input
 * @param {string} [apiBase]
 * @returns {{ provider: string, host: string, owner: string, repo: string } | undefined}
 */
export function parseRepoUrl(input, apiBase) {
  let str = input?.trim();
  if (!str) return;
  // Rewrite everything as https: only host and path are used, and older
  // browsers parse non-special schemes like ssh:// or git:// without a host.
  const scp = /^[\w.-]+@([^:/\s]+):(.+)$/.exec(str);
  str = scp
    ? `${scp[1]}/${scp[2]}`
    : str.replace(/^(git\+)?[a-z][a-z0-9+.-]*:\/\/([^@/]*@)?/i, '');
  const url = tryUrl(`https://${str}`);
  if (!url) return;
  const host = url.host.toLowerCase();
  let path = url.pathname;
  const apiUrl = apiBase && tryUrl(normalizeApiBase(apiBase));
  const mount = apiUrl?.host.toLowerCase() === host && getMountPath(apiUrl);
  if (mount && path.startsWith(`${mount}/`)) path = path.slice(mount.length);
  const [owner, repoRaw] = path.slice(1).split('/', 2);
  const repo = repoRaw?.replace(/\.git$/i, '');
  if (!host || !owner || !repo) return;
  const hostname = url.hostname.toLowerCase();
  const provider =
    Object.keys(GIT_PROVIDERS).find(
      (key) => GIT_PROVIDERS[key].host === hostname,
    ) || GIT_PROVIDER_OTHER;
  return { provider, host, owner, repo };
}

/**
 * Configs saved before `repoUrl` existed stored owner and repo separately,
 * along with the old defaults (apiBase, createMethod, branch). Build `repoUrl`
 * and clear values that equal the defaults of the detected provider, so
 * changing the repository URL later picks up the new provider's defaults.
 * @returns {boolean} whether `uc` was changed
 */
export function migrateLegacyGitConfig(uc) {
  if (REPO_URL in uc || !(OWNER in uc || REPO in uc || API_BASE in uc)) {
    return false;
  }
  const api = normalizeApiBase(uc[API_BASE]) || GIT_PROVIDERS.github.apiBase;
  const known = Object.values(GIT_PROVIDERS).find((p) => p.apiBase === api);
  const owner = uc[OWNER]?.trim();
  const repo = uc[REPO]?.trim();
  let base;
  if (known) {
    base = `https://${known.host}`;
    uc[API_BASE] = '';
    if (uc[CREATE_METHOD] === known.createMethod) uc[CREATE_METHOD] = '';
  } else {
    // Self-hosted: apiBase and createMethod were set on purpose, keep them.
    const apiUrl = tryUrl(api);
    base =
      apiUrl &&
      `${apiUrl.protocol}//${apiUrl.host.replace(/^api\./, '')}${getMountPath(apiUrl)}`;
  }
  uc[REPO_URL] = base && owner && repo ? `${base}/${owner}/${repo}` : '';
  if (uc[BRANCH] === 'main') uc[BRANCH] = '';
  delete uc[OWNER];
  delete uc[REPO];
  return true;
}
