import { nextTick, reactive } from 'vue';
import { ROUTE_NEW_SCRIPT } from '@/common/consts';
import { ALL, filtersShowAllSites, processScrollTop, store } from '@/options/utils';
import { sendCmdDirectly } from '@/common/messaging';
import { route, setRoute } from '@/common/router';
import { loadData } from '@/options';
import { createSearchRules, performSearch } from './search';
import { selectScript } from './script-actions';
import {
  canRenderScripts, currentSort, EDIT, filteredScripts, filters, getCurrentList, MAX_BATCH_DURATION,
  newScriptCodeHolder, RENDER_ALL, searchNeedsCodeIds, sortedScripts, state,
} from './vars';

let step = 0;

export async function refreshUI() {
  const ids = searchNeedsCodeIds.value;
  if (ids?.length) await getCodeFromStorage(ids);
  onUpdate();
  onHashChange();
}

export function sortScripts(scripts) {
  const { compare, reversed } = currentSort.value;
  const searching = state.search.rules.length;
  const enabledFirst = filters.showEnabledFirst;
  if (compare || enabledFirst || searching) {
    scripts.sort(!enabledFirst && !searching && !reversed
      ? compare
      : (a, b) => enabledFirst && (b.config.enabled - a.config.enabled)
        || searching && (b.$cache.show - a.$cache.show)
        || compare && (reversed ? compare(b, a) : compare(a, b)),
    );
  }
  assignIfChanged(sortedScripts, scripts);
}

/** @param onlyReorder - only set when invoked from watch() for options that reorder the list */
export function onUpdate(onlyReorder) {
  let scripts = [...getCurrentList()];
  if (!onlyReorder) performSearch(scripts, state.search.rules, filtersShowAllSites.value);
  sortScripts(scripts);
  if (!onlyReorder && state.search.rules.length) {
    scripts = scripts.filter(s => s.$cache.show);
  }
  if (assignIfChanged(filteredScripts, scripts)) {
    renderScripts();
  }
  selectScript(state.focusedIndex);
}

export async function onHashChange(skipRender) {
  const [tab, id, tabId] = route.paths;
  const newScriptCode = newScriptCodeHolder.pop();
  const _new = id === ROUTE_NEW_SCRIPT && await sendCmdDirectly('NewScript', {
    code: newScriptCode,
    .../^\d+$/.test(tabId) && { tabId: +tabId },
  });
  let script = _new || +id && getCurrentList().find(s => s.props.id === +id);
  if (!_new && store.loaded !== (!!id || ALL) && (!id || !script && +id)) {
    script = await loadData(+id);
    skipRender = true;
  }
  if (script) {
    state.code = newScriptCode || _new.code || await sendCmdDirectly('GetScriptCode', id);
    state.dirty = !!newScriptCode;
    if (_new) delete script.code;
  }
  store.script = script;
  if (script) return EDIT;
  // Strip the invalid id from the URL so |App| can render the aside,
  // which was hidden to avoid flicker on initial page load directly into the editor.
  if (id) setRoute(tab, true);
  // First time showing the list we need to tell v-if to keep it forever
  canRenderScripts.value = true;
  if (!skipRender) renderScripts();
}

export async function renderScripts() {
  if (!canRenderScripts.value
    || state.batchRender.limit === RENDER_ALL && nextTick(processScrollTop)
    /* Skip rendering as the editor is being closed right now and we only have 1 script,
       we'll render in the next call after all scripts data is requested. */
    || store.script) return;
  let limit = 9;
  let scrolled;
  const scripts = sortedScripts.value;
  const { length } = scripts;
  const batchRender = state.batchRender = reactive({ limit });
  const startTime = performance.now();
  // If we entered a new loop of rendering, state.batchRender will no longer be batchRender
  while (limit < length && batchRender === state.batchRender) {
    if (step && state.search.rules.length) {
      // Only visible items contribute to the batch size
      for (let vis = 0; vis < step && limit < length; limit += 1) {
        vis += scripts[limit].$cache.show ? 1 : 0;
      }
    } else {
      limit += step || 1;
    }
    batchRender.limit = limit;
    // Let the browser calculate the layout so we know the real duration of the batch
    const now = await new Promise(requestAnimationFrame);
    scrolled ||= nextTick(processScrollTop);
    if (!step && now - startTime >= MAX_BATCH_DURATION) {
      step = limit * 2; // the first batch is slow to render because it has more work to do
    }
  }
  // Completed the potentially slow initial creation, subsequent redraws will be fast
  if (length && limit >= length) batchRender.limit = RENDER_ALL;
}

export function scheduleSearch() {
  try {
    state.search = {
      ...state.search,
      ...createSearchRules(state.search.value),
      error: null,
    };
  } catch (err) {
    state.search.error = err.message;
  }
  const ids = searchNeedsCodeIds.value;
  if (ids?.length) getCodeFromStorage(ids);
  if (!state.search.rules.length) {
    for (const { $cache } of store.scripts) {
      $cache.marks = $cache.show = null;
    }
  }
  onUpdate();
}

export async function getCodeFromStorage(ids) {
  const data = await sendCmdDirectly('GetScriptCode', ids);
  store.scripts.forEach(({ $cache, props: { id } }) => {
    if (id in data) $cache.code = data[id];
  });
  onUpdate();
}

function assignIfChanged(arrRef, arr2) {
  const arr1 = arrRef.value;
  if (arr1.length === arr2.length) {
    for (let i = 0, end = arr1.length - 1; i <= end && arr1[i] === arr2[i]; i++) {
      if (i === end) return;
    }
  }
  return (arrRef.value = arr2);
}
