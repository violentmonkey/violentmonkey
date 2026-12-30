# Development

## Icons

All icons from [Iconify's MDI set](https://icon-sets.iconify.design/mdi/) can be used with [unplugin-icons](https://github.com/unplugin/unplugin-icons).

Icons follow the pattern: `~icons/mdi/{icon-name}` where `{icon-name}` matches the MDI icon name (e.g., `mdi/home`, `mdi/account-circle`).

```vue
<script setup>
import IconSync from '~icons/mdi/sync';
</script>

<template>
  <IconSync />
</template>
```

## Secrets

Secrets are optional for development. Without them the project still builds, but syncing with Dropbox, Google Drive and OneDrive won't work. You can provide your own `SYNC_*` values in `.env`.

Maintainers can share secrets with [fnox](https://fnox.jdx.dev/). They are stored in `fnox.toml`, encrypted to the [age](https://github.com/FiloSottile/age) public keys listed there.

```bash
$ fnox exec -- pnpm build
```

Set or update a secret, the value will be prompted for:

```bash
$ fnox set SYNC_DROPBOX_CLIENT_ID
```

To add a maintainer, add their public key to `[providers.age.recipients]`, then have someone who already has access run:

```bash
$ fnox reencrypt -p age
```

The repository is public and its history is permanent. After removing a maintainer or leaking a key, rotate the secrets as well, re-encrypting is not enough.
