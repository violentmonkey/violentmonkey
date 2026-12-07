import {
  API_BASE,
  BRANCH,
  CREATE_METHOD,
  GIT_AUTH,
  PASSWORD,
  PATH_PREFIX,
  REPO_URL,
} from '@/common/consts-sync';
import { migrateLegacyGitConfig, resolveGitServer } from '@/common/git-sync';
import { createSyncService, register } from './sync-engine';

// Covers any host implementing GitHub's "contents API": GitHub.com, GHES,
// Gitea, and Forgejo. apiBase and createMethod are only used for self-hosted
// servers, see resolveGitServer. createMethod exists because Gitea/Forgejo
// require POST (not PUT) to create a file.
const DEFAULT_CONFIG = {
  [API_BASE]: '',
  [REPO_URL]: '',
  [BRANCH]: '',
  [PATH_PREFIX]: '',
  [CREATE_METHOD]: 'put',
  [PASSWORD]: '',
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
      const server = resolveGitServer(uc);
      const token = uc[PASSWORD]?.trim();
      if (!server?.apiBase || !token) return null;
      const { apiBase, owner, repo, createMethod } = server;
      return {
        user: '',
        password: token,
        serverOptions: {
          apiBase,
          owner,
          repo,
          branch: uc[BRANCH]?.trim() || 'main',
          pathPrefix: uc[PATH_PREFIX]?.trim() || '',
          createMethod,
        },
      };
    },
  }),
);
