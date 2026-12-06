import {
  API_BASE,
  BRANCH,
  CREATE_METHOD,
  GIT_AUTH,
  PASSWORD,
  PATH_PREFIX,
  REPO_URL,
} from '@/common/consts-sync';
import {
  GIT_PROVIDERS,
  migrateLegacyGitConfig,
  normalizeApiBase,
  parseRepoUrl,
} from '@/common/git-sync';
import { createSyncService, register } from './sync-engine';

// Covers any host implementing GitHub's "contents API": GitHub.com, GHES,
// Gitea, and Forgejo. The provider, owner and repo are derived from repoUrl.
// Known providers (see GIT_PROVIDERS) supply defaults for apiBase and
// createMethod; empty values fall back to them. For other hosts the user must
// fill apiBase. createMethod exists because Gitea/Forgejo require POST (not
// PUT) to create a file. Configs saved with separate owner/repo are migrated
// on first read, see migrateLegacyGitConfig.
const DEFAULT_CONFIG = {
  [REPO_URL]: '',
  [BRANCH]: '',
  [PASSWORD]: '',
  [API_BASE]: '',
  [CREATE_METHOD]: '',
  [PATH_PREFIX]: '',
};

register(
  createSyncService({
    name: 'github-contents',
    displayName: 'GitHub Compatible',
    driveProvider: 'github-contents',
    authProvider: 'password',
    defaultUserConfig: DEFAULT_CONFIG,
    migrateUserConfig: migrateLegacyGitConfig,
    properties: {
      authType: GIT_AUTH,
    },
    mapPasswordAuth(uc) {
      const parsed = parseRepoUrl(uc[REPO_URL], uc[API_BASE]);
      const token = uc[PASSWORD]?.trim();
      if (!parsed || !token) return null;
      const { owner, repo } = parsed;
      const defaults = GIT_PROVIDERS[parsed.provider];
      const apiBase = normalizeApiBase(uc[API_BASE]) || defaults?.apiBase;
      if (!apiBase) return null;
      const branch = uc[BRANCH]?.trim() || 'main';
      const createMethod = uc[CREATE_METHOD] || defaults?.createMethod;
      return {
        user: '',
        password: token,
        serverOptions: {
          apiBase,
          owner,
          repo,
          branch,
          pathPrefix: uc[PATH_PREFIX]?.trim() || '',
          createMethod: createMethod === 'post' ? 'post' : 'put',
        },
      };
    },
  }),
);
