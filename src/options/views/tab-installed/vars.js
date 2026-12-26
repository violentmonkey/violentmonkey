import { computed, reactive, ref } from 'vue';
import { i18n } from '@/common';
import {
  kSortAlpha, kSortAuthor, kSortExec, kSortSize, kSortUpdate, kSortVisit, TAB_RECYCLE, TAB_SCRIPTS,
} from '@/common/consts';
import { defaultsFilters } from '@/common/options-defaults';
import { route } from '@/common/router';
import { getSortModes } from '@/common/ui/script-sort-modes.vue';
import { isTouch } from '@/common/ui/util';
import IconAlpha from '~icons/mdi/sort-alphabetical-ascending';
import IconAlphaDown from '~icons/mdi/sort-alphabetical-descending';
import IconCalendar from '~icons/mdi/sort-calendar-ascending';
import IconCalendarDown from '~icons/mdi/sort-calendar-descending';
import IconClock from '~icons/mdi/sort-clock-ascending-outline';
import IconClockDown from '~icons/mdi/sort-clock-descending-outline';
import IconSmallBig from '~icons/tabler/sort-ascending-small-big';
import IconBigSmall from '~icons/tabler/sort-descending-small-big';
import IconSort from '~icons/mdi/sort-ascending';
import IconSortDown from '~icons/mdi/sort-descending';
import IconUser from '~icons/tdesign/user-arrow-up';
import IconUserDown from '~icons/tdesign/user-arrow-down';
import { store } from '../../utils';
import { createSearchRules } from './search';

export const MAX_BATCH_DURATION = 100;
export const RENDER_ALL = 1e9;
// script actions
export const CLICK_TAG = 'clickTag';
export const EDIT = 'edit';
export const EXPORT = 'export';
export const REMOVE = 'remove';
export const RESTORE = 'restore';
export const SCROLL_DELTA = 'scrollDelta';
export const TOGGLE = 'toggle';
export const TOGGLE_ON = 'toggle-on';
export const TOGGLE_OFF = 'toggle-off';
export const UNDO = 'undo';
export const UPDATE = 'update';
/** Speedup and deflicker initial page load by not rendering an invisible script list */
export const canRenderScripts = ref([TAB_SCRIPTS, TAB_RECYCLE, ''].includes(route.hash));
export const filteredScripts = ref([]);
export const showHotkeys = ref();
export const viewTable = ref();
export const sortedScripts = ref([]);
export const filters = reactive({ ...defaultsFilters });
export const $menuNew = ref();
export const isEmpty = ref(true); // will be updated when there are scripts in `store`
export const collapseSorter = ref();
export const refSearch = ref();
export const refList = ref();
export const state = reactive({
  focusedIndex: -1,
  menuNew: false,
  search: {
    value: '',
    error: null,
    ...createSearchRules(''),
  },
  code: '',
  numColumns: 1,
  batchRender: {
    limit: 0,
  },
  batchAction: {
    action: null,
    [UNDO]: null,
  },
  size: '',
  sizes: '',
});
export const activeTags = computed(() =>
  state.search.tokens
    .filter(token => token.prefix === '#' && !token.negative)
    .map(token => token.parsed)
);
export const newScriptCodeHolder = [];
export const searchNeedsCodeIds = computed(() =>
  state.search.rules.some(rule => !rule.scope || rule.scope === 'code') &&
  store.scripts.map(s => s.$cache.code == null && s.props.id).filter(Boolean));
export const showRecycle = computed(() => route.paths[0] === TAB_RECYCLE);
export const showVisit = computed(() => filters.showVisit || filters.sort.startsWith(kSortVisit));
export const draggableRaw = computed(() => !showRecycle.value && filters.sort.startsWith(kSortExec));
export const draggable = computed(() => isTouch && draggableRaw.value);
export const currentSort = computed(() => sortModes[filters.sort] || false/* to avoid ?. for invalid mode */);
export const selectedScript = computed(() => filteredScripts.value[state.focusedIndex]);
export const message = computed(() =>
  !store.loaded ? '' : (
    state.search.rules.length
      ? !sortedScripts.value.find(/**@param{UIScript}s*/s => s.$cache.show !== 0)
      : !sortedScripts.value.length
    ) ? i18n('labelNoSearchScripts')
      : '');
export const sortModes = getSortModes({
  [kSortExec]: [IconSort, IconSortDown],
  [kSortAlpha]: [IconAlpha, IconAlphaDown],
  [kSortAuthor]: [IconUser, IconUserDown],
  [kSortUpdate]: [IconClock, IconClockDown],
  [kSortVisit]: [IconCalendar, IconCalendarDown],
  [kSortSize]: [IconSmallBig, IconBigSmall],
});
export const getCurrentList = () => showRecycle.value ? store.removedScripts : store.scripts;
