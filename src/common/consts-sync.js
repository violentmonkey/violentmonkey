//#region common
export const USER_CONFIG = 'userConfig';
export const PASSWORD = 'password';
//#endregion
//#region WebDAV
export const ANONYMOUS = 'anonymous';
export const SERVER_URL = 'serverUrl';
export const USERNAME = 'username';
//#endregion
//#region S3
export const S3_AUTH = 's3';
export const BUCKET = 'bucket';
export const REGION = 'region';
export const S3_ENDPOINT = 'endpoint';
export const ACCESS_KEY_ID = 'accessKeyId';
export const SECRET_ACCESS_KEY = 'secretAccessKey';
export const S3_PREFIX = 'prefix';
//#endregion
//#region Git (GitHub / GitHub Enterprise / Gitea / Forgejo)
export const GIT_AUTH = 'git';
export const API_BASE = 'apiBase';
export const REPO_URL = 'repoUrl';
// Legacy keys, replaced by REPO_URL; only read when migrating old configs.
export const OWNER = 'owner';
export const REPO = 'repo';
export const BRANCH = 'branch';
export const PATH_PREFIX = 'pathPrefix';
export const CREATE_METHOD = 'createMethod';
//#endregion
//#region SyncMode
export const SYNC_MERGE = 'merge';
export const SYNC_PUSH = 'push';
export const SYNC_PULL = 'pull';
//#endregion
