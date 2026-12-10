import { nextTick, reactive } from 'vue';
import { store, filtersShowAllSites } from '@/options/utils';
import { sendCmdDirectly } from '@/common/messaging';
import { setRoute } from '@/common/router';
import { loadData } from '@/options';
import { createSearchRules, performSearch } from './search';
import { selectScript } from './script-actions';
import {
  canRenderScripts, currentSort, EDIT, filteredScripts, filters, getCurrentList, kScrollTop,
  MAX_BATCH_DURATION, newScriptCodeHolder, RENDER_ALL, scroller, searchNeedsCodeIds, sortedScripts,
  state,
} from './vars';

let step = 0;
let scrollTop1, scrollTop2;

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
  sortedScripts.value = scripts;
}

/** @param onlyReorder - only set when invoked from watch() for options that reorder the list */
export function onUpdate(onlyReorder) {
  const scripts = [...getCurrentList()];
  if (!onlyReorder) performSearch(scripts, state.search.rules, filtersShowAllSites.value);
  sortScripts(scripts);
  filteredScripts.value = !onlyReorder && state.search.rules.length
    ? scripts.filter(s => s.$cache.show)
    : scripts;
  selectScript(state.focusedIndex);
  renderScripts();
}

export async function onHashChange(skipRender) {
  const [tab, id, tabId] = store.route.paths;
  if (__.MV3 && id) store.busyId = id;
  const newScriptCode = newScriptCodeHolder.pop();
  const _new = id === '_new' && await sendCmdDirectly('NewScript', {
    code: newScriptCode,
    .../^\d+$/.test(tabId) && { tabId: +tabId },
  });
  const scrollElem1 = scroller.value;
  const scrollElem2 = document.scrollingElement; // for compact layout
  let script = _new || +id && getCurrentList().find(s => s.props.id === +id);
  if (!_new && store.loaded !== (!!id || 'all') && (!id || !script && +id)) {
    script = await loadData(+id);
  }
  if (script && !state.script) { // going into editor
    scrollTop1 = scrollElem1?.[kScrollTop];
    scrollTop2 = scrollElem1 && scrollElem2[kScrollTop];
  }
  if (script) {
    state.code = newScriptCode || _new.code || await sendCmdDirectly('GetScriptCode', id);
    state.dirty = !!newScriptCode;
    if (_new) delete script.code;
    state.script = script;
  }
  if (__.MV3 && id) store.busyId = 0;
  if (script) return EDIT;
  // Strip the invalid id from the URL so |App| can render the aside,
  // which was hidden to avoid flicker on initial page load directly into the editor.
  if (id) setRoute(tab, true);
  // First time showing the list we need to tell v-if to keep it forever
  canRenderScripts.value = true;
  if (state.script) {
    state.script = null;
    nextTick(() => { // scroll position has to be restored explicitly in Chrome and Firefox Android
      scroller.value[kScrollTop] = scrollTop1 || 0;
      scrollElem2[kScrollTop] = scrollTop2;
    });
  }
  if (!skipRender) renderScripts();
}

export async function renderScripts() {
  if (!canRenderScripts.value
    || state.batchRender.limit === RENDER_ALL
    /* Skip rendering as the editor is being closed right now and we only have 1 script,
       we'll render in the next call after all scripts data is requested. */
    || state.script) return;
  const scripts = sortedScripts.value;
  const { length } = scripts;
  let limit = 9;
  const batchRender = reactive({ limit });
  state.batchRender = batchRender;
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
    for (const { $cache } of /**@type{UIScript[]}*/store.scripts) {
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
