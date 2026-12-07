import {
  migrateLegacyGitConfig,
  parseRepoUrl,
  resolveGitServer,
} from '@/common/git-sync';

test('parseRepoUrl', () => {
  const gh = {
    host: 'github.com',
    mount: '',
    owner: 'bob',
    repo: 'scripts',
  };
  expect(parseRepoUrl('https://github.com/bob/scripts')).toEqual(gh);
  expect(parseRepoUrl('git+https://github.com/bob/scripts.git')).toEqual(gh);
  expect(parseRepoUrl('git://github.com/bob/scripts.git')).toEqual(gh);
  expect(parseRepoUrl('git@github.com:bob/scripts.git')).toEqual(gh);
  expect(parseRepoUrl('github.com/bob/scripts/')).toEqual(gh);
  expect(parseRepoUrl('https://my.host:3000/a/b')).toEqual({
    host: 'my.host:3000',
    mount: '',
    owner: 'a',
    repo: 'b',
  });
  expect(parseRepoUrl('ssh://git@github.com:22/bob/scripts')).toEqual(gh);
  expect(parseRepoUrl('ssh://git@my.host:2222/a/b').host).toBe('my.host');
  expect(parseRepoUrl('https://github.com/bob')).toBeUndefined();
  // Not a clone URL
  expect(parseRepoUrl('https://github.com/bob/scripts/tree/main')).toBeUndefined();
  expect(parseRepoUrl('')).toBeUndefined();
});

test('parseRepoUrl with a server mounted under a sub-path', () => {
  expect(parseRepoUrl('https://example.com/gitea/me/scripts.git')).toEqual({
    host: 'example.com',
    mount: '/gitea',
    owner: 'me',
    repo: 'scripts',
  });
  expect(parseRepoUrl('https://example.com/gitea//me/scripts')).toBeUndefined();
});

test('resolveGitServer', () => {
  // Known providers ignore leftover overrides.
  expect(
    resolveGitServer({
      repoUrl: 'https://github.com/bob/scripts',
      apiBase: 'https://git.example.org/api/v1',
      createMethod: 'post',
    }),
  ).toEqual({
    host: 'github.com',
    mount: '',
    owner: 'bob',
    repo: 'scripts',
    known: true,
    apiBase: 'https://api.github.com',
    createMethod: 'put',
  });

  // Other hosts need an API base on the same host or a subdomain.
  const other = (repoUrl, apiBase, createMethod) =>
    resolveGitServer({ repoUrl, apiBase, createMethod });
  expect(other('https://git.example.org/a/b', 'https://git.example.org/api/v1/', 'post'))
    .toMatchObject({ known: false, apiBase: 'https://git.example.org/api/v1', createMethod: 'post' });
  expect(other('https://example.com:3000/a/b', 'https://api.example.com').apiBase)
    .toBe('https://api.example.com');
  expect(other('https://git.b.org/a/b', 'https://git.a.org/api/v1').apiBase).toBe('');
  expect(other('https://example.com/a/b', 'https://notexample.com/api/v1').apiBase).toBe('');
  expect(other('https://git.b.org/a/b', '')).toMatchObject({ apiBase: '', createMethod: 'put' });
  expect(other('https://gitea.com:3000/a/b', '')).toMatchObject({ known: false, apiBase: '' });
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
    branch: 'main',
    createMethod: 'put',
    password: 't',
  });
  expect(migrateLegacyGitConfig(uc)).toBe(false);

  uc = { ...old, apiBase: 'https://gitea.com/api/v1/', createMethod: 'post' };
  migrateLegacyGitConfig(uc);
  expect(uc).toMatchObject({
    repoUrl: 'https://gitea.com/a/b',
    apiBase: '',
  });

  uc = { ...old, apiBase: 'https://ghe.example.com/api/v3', branch: 'dev' };
  migrateLegacyGitConfig(uc);
  expect(uc).toMatchObject({
    repoUrl: 'https://ghe.example.com/a/b',
    apiBase: 'https://ghe.example.com/api/v3',
    branch: 'dev',
    createMethod: 'put',
  });

  uc = { ...old, owner: '' };
  migrateLegacyGitConfig(uc);
  expect(uc.repoUrl).toBe('');

  uc = { ...old, apiBase: 'https://example.com/api/gitea/api/v1' };
  migrateLegacyGitConfig(uc);
  expect(uc.repoUrl).toBe('https://example.com/api/gitea/a/b');

  uc = { ...old, apiBase: 'https://api.example.com' };
  migrateLegacyGitConfig(uc);
  expect(uc.repoUrl).toBe('https://api.example.com/a/b');
});
