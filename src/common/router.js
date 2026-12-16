import { reactive } from 'vue';
import { i18n } from '.';
import { showConfirmation } from '@/common/ui';
import { loadQuery } from './string';

const nav = window.navigation;
const stack = !__.MV3 && !nav && [];
export const route = /** @type {VMRoute} */reactive({});
export const lastHash = () => stack
  ? stack[stack.length - 1]
  : nav.entries()[nav.currentEntry.index - 1]?.url.replace(/^[^#]+#?/, '');

updateRoute();
// ❗No events will fire if navigator.userActivation.hasBeenActive is false e.g. when the popup
// opens an editor and the user presses Esc immediately without clicking/typing anything.
// ❗popstate should be the first to ensure hashchange listeners see the correct lastHash.
if (stack) addEventListener('popstate', () => stack.pop());
addEventListener('hashchange', () => updateRoute(), false);
addEventListener('pageshow', e => e.persisted && updateRoute());

function updateRoute(noConfirm) {
  const hash = location.hash.slice(1);
  if (noConfirm || !route.confirmChange) {
    const [pathname, search = ''] = hash.split('?');
    /**
     * @typedef {Object} VMRoute
     * @prop {string} hash - entire hash without # e.g. 'path/name?foo=1&bar=2'
     * @prop {string} pathname - 'path/name'
     * @prop {string[]} paths - ['path', 'name']
     * @prop {StringMap} query - {foo: '1', bar: '2'}
     */
    Object.assign(route, {
      hash,
      pathname,
      paths: pathname.split('/'),
      query: search ? loadQuery(search) : {},
    });
  } else if (route.hash !== hash) {
    // restore the pinned route
    setRoute(route.hash, false, true);
    route.confirmChange(hash);
  }
}

export function setRoute(hash, replace, noConfirm) {
  if (!hash) hash = location.href.split('#')[0];
  else if (hash[0] !== '#') hash = '#' + hash;
  if (replace) {
    history.replaceState('', '', hash);
  } else {
    if (stack) stack.push(route.hash);
    history.pushState('', '', hash);
  }
  updateRoute(noConfirm);
}

export function getUnloadSentry(onConfirm, onCancel) {
  async function confirmPopState(hash) {
    if (await showConfirmation(i18n('confirmNotSaved'))) {
      // popstate cannot be prevented so we pin current `route` and display a confirmation
      setRoute(hash, false, true);
      onConfirm?.();
    } else {
      onCancel?.();
    }
  }
  function toggle(state) {
    const onOff = `${state ? 'add' : 'remove'}EventListener`;
    global[onOff]('beforeunload', onUnload);
    route.confirmChange = state && confirmPopState;
  }
  return toggle;
}

function onUnload(e) {
  e.preventDefault();
  // modern browser show their own message text
  e.returnValue = i18n('confirmNotSaved');
}
