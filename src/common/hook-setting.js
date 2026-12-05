import options from './options';
import { objectGet } from './object';

const hooks = { __proto__: null };

options.hook((data) => {
  for (const key in hooks) {
    const value = data[key] ?? objectGet(data, key);
    if (value !== undefined) hooks[key].forEach(update => update(value));
  }
});

export default function hookSetting(key, update) {
  const list = hooks[key] ||= new Set();
  list.add(update);
  options.onReady(update, key);
  return () => list.delete(update);
}
