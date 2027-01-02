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

## Debugging the service worker

In MV3, `whyAlive()` shows why the service worker is still running. Run it in the service worker's devtools console:

```js
whyAlive()
```

| cause | detail | count | last |
| --- | --- | --- | --- |
| hold: values | since 12s ago | 1 | now |
| webNavigation.onCompleted | https://example.com tab 12 | 1 | 12s ago |

Rows starting with `hold:` are keeping it alive now, the others are the latest events that woke it.
