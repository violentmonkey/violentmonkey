import { migrateLegacyGitConfig, parseRepoUrl } from '@/common/git-sync';

test('parseRepoUrl', () => {
  const gh = {
    provider: 'github',
    host: 'github.com',
    owner: 'bob',
    repo: 'scripts',
  };
  expect(parseRepoUrl('https://github.com/bob/scripts')).toEqual(gh);
  expect(parseRepoUrl('git+https://github.com/bob/scripts.git')).toEqual(gh);
  expect(parseRepoUrl('git://github.com/bob/scripts.git')).toEqual(gh);
  expect(parseRepoUrl('git@github.com:bob/scripts.git')).toEqual(gh);
  expect(parseRepoUrl('ssh://git@github.com/bob/scripts.git')).toEqual(gh);
  expect(parseRepoUrl('github.com/bob/scripts/tree/main')).toEqual(gh);
  expect(parseRepoUrl('https://codeberg.org/a/b').provider).toBe('codeberg');
  expect(parseRepoUrl('https://my.host:3000/a/b')).toEqual({
    provider: 'other',
    host: 'my.host:3000',
    owner: 'a',
    repo: 'b',
  });
  expect(parseRepoUrl('https://github.com/bob')).toBeUndefined();
  expect(parseRepoUrl('https://github.com/bob//scripts')).toBeUndefined();
  expect(parseRepoUrl('')).toBeUndefined();
});

test('parseRepoUrl skips the sub-path of apiBase', () => {
  const url = 'https://example.com/gitea/me/scripts';
  expect(parseRepoUrl(url, 'https://example.com/gitea/api/v1/')).toMatchObject({
    owner: 'me',
    repo: 'scripts',
  });
  expect(parseRepoUrl(url)).toMatchObject({ owner: 'gitea', repo: 'me' });
  expect(parseRepoUrl(url, 'https://other.com/gitea/api/v1')).toMatchObject({
    owner: 'gitea',
  });
});

test('migrateLegacyGitConfig', () => {
  const old = {
    apiBase: 'https://api.github.com',
    owner: 'a',
    repo: 'b',
    branch: 'main',
    createMethod: 'put',
    password: 't',
  };
  let uc = { ...old };
  expect(migrateLegacyGitConfig(uc)).toBe(true);
  expect(uc).toEqual({
    repoUrl: 'https://github.com/a/b',
    apiBase: '',
    branch: '',
    createMethod: '',
    password: 't',
  });
  expect(migrateLegacyGitConfig(uc)).toBe(false);

  uc = { ...old, apiBase: 'https://gitea.com/api/v1/', createMethod: 'post' };
  migrateLegacyGitConfig(uc);
  expect(uc).toMatchObject({
    repoUrl: 'https://gitea.com/a/b',
    apiBase: '',
    createMethod: '',
  });

  uc = { ...old, apiBase: 'https://ghe.example.com/api/v3', branch: 'dev' };
  migrateLegacyGitConfig(uc);
  expect(uc).toMatchObject({
    repoUrl: 'https://ghe.example.com/a/b',
    apiBase: 'https://ghe.example.com/api/v3',
    branch: 'dev',
    createMethod: 'put',
  });

  uc = { ...old, apiBase: 'http://example.com/gitea/api/v1' };
  migrateLegacyGitConfig(uc);
  expect(uc.repoUrl).toBe('http://example.com/gitea/a/b');
  expect(parseRepoUrl(uc.repoUrl, uc.apiBase)).toMatchObject({
    owner: 'a',
    repo: 'b',
  });

  uc = { ...old, owner: '' };
  migrateLegacyGitConfig(uc);
  expect(uc.repoUrl).toBe('');

  expect(migrateLegacyGitConfig({ password: 't' })).toBe(false);
});
