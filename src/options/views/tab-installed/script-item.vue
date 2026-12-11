<template>
  <div
    ref="$root"
    class="script"
    :class="{
      disabled: !isEnabled,
      removed: isRemoved,
      error: script.error,
      focused: focused,
      hotkeys: focused && showHotkeys,
    }"
    :tabIndex
    @focus="setScriptFocus(true)"
    @blur="setScriptFocus(false)">
    <div class="script-icon hidden-xs">
      <a :href="url" :data-hotkey="hotkeys.edit" data-hotkey-table tabIndex="-1">
        <img :src="cache.safeIcon" :data-no-icon="cache.noIcon">
      </a>
    </div>
    <!-- We disable native dragging on name to avoid confusion with exec re-ordering.
    Users who want to open a new tab via dragging the link can drag the icon. -->
    <div class="script-info-1 ellipsis">
      <a v-bind="viewTable && { draggable: false, href: url, tabIndex }"
         :data-order="isRemoved ? null : script.props.position"
         class="script-name ellipsis">
        <template v-if="cache.marks">
          <template v-for="[mark, prev] of cache.marks" :key="mark + '\n' + prev">{{
              prev}}<mark v-text="mark"/></template>{{
            cache.marks.tail}}</template>
        <template v-else>{{cache.name}}</template>
      </a>
      <div class="script-tags" v-if="canRender">
        <a
          v-if="filtersShowAllSites && (cache.allSites ??= isAllSitesScript(script))"
          v-text="`#${ALL_SITES_TAG}`"
          @click.prevent="onTagClick(ALL_SITES_TAG)"
          class="all-sites"
          :class="{ active: activeTags?.includes(ALL_SITES_TAG) }"
        ></a>
        <a
          v-for="(item, i) in cache[kTag].slice(0, 2)"
          :key="i"
          v-text="`#${item}`"
          @click.prevent="onTagClick(item)"
          :class="{ active: activeTags?.includes(item) }"
          :data-tag="item"
        ></a>
        <Dropdown v-if="cache[kTag].length > 2">
          <a>...</a>
          <template #content>
            <a
              v-for="(item, i) in cache[kTag].slice(2)"
              :key="i"
              class="dropdown-menu-item"
              v-text="`#${item}`"
              @click.prevent="onTagClick(item)"
              :class="{ active: activeTags?.includes(item) }"
              :data-tag="item"
            ></a>
          </template>
        </Dropdown>
      </div>
      <!-- In table view the message sits in the name column, so it never covers the next row -->
      <div class="script-message" v-if="canRender && viewTable && script.message"
           v-text="script.message" :title="script.error"/>
    </div>
    <div class="script-info flex ml-1c">
      <template v-if="canRender">
        <tooltip v-if="author" :content="i18n('labelAuthor') + script.meta.author"
                 class="script-author ml-1c hidden-sm"
                 align="end">
          <icon name="author" />
          <a
            v-if="author.email"
            class="ellipsis"
            :href="`mailto:${author.email}`"
            v-text="author.name"
            :tabIndex
          />
          <span class="ellipsis" v-else v-text="author.name" />
        </tooltip>
        <span class="version ellipsis" v-text="script.meta.version"/>
        <tooltip class="visit hidden-sm ml-1c" :content="visit.title" align="end"
                 v-if="showVisit">
          {{ visit.show }}
        </tooltip>
        <tooltip class="size hidden-sm" :class="{ large: isLarge }"
                 :content="(isLarge ? i18n('titleLargeScript', cache.size) + '\n\n' : '') + cache.sizes"
                 align="end">
          {{ cache.size }}
        </tooltip>
        <tooltip class="updated hidden-sm ml-1c" :content="updatedAt.title" align="end">
          {{ updatedAt.show }}
        </tooltip>
      </template>
    </div>
    <div class="script-buttons script-buttons-left">
      <template v-if="canRender">
        <tooltip :content="i18n('buttonEdit')" align="start">
          <a class="btn-ghost" :href="url" :data-hotkey="hotkeys.edit" :tabIndex>
            <icon name="code"></icon>
          </a>
        </tooltip>
        <template v-if="!isRemoved">
          <tooltip :content="labelEnable" align="start">
            <a
              class="btn-ghost"
              @click="onToggle"
              :data-hotkey="hotkeys.toggle"
              :tabIndex>
              <icon :name="isEnabled ? TOGGLE_ON : TOGGLE_OFF"/>
            </a>
          </tooltip>
          <tooltip v-if="incognitoAvailable" align="start"
                   :content="INCOGNITO_TITLES[incognito ? 1 : (incognito ?? 2) || 0]"
                   :class="{ unset: incognito == null }">
            <a
              class="btn-ghost incognito"
              @click="emitScript(INCOGNITO)"
              :data-hotkey="hotkeys[INCOGNITO]"
              :tabIndex>
              <IconIncognito v-if="incognito ?? 1" />
              <IconIncognitoOff v-else />
            </a>
          </tooltip>
          <tooltip
            :disabled="!canUpdate || script.checking"
            :content="i18n('updateScript') + ' | ' + i18nUpdateScriptForced"
            :title="!canUpdate && canUpdateDeps ? i18nUpdateScriptForced : null"
            v-on="{ contextmenu: (canUpdate || canUpdateDeps) && !script.checking && onUpdate }"
            align="start">
            <a
              class="btn-ghost"
              @click="onUpdate"
              :data-hotkey="hotkeys.update"
              :tabIndex="canUpdate ? tabIndex : -1">
              <icon name="refresh" :invert.attr="canUpdate === -1 ? '' : null" />
            </a>
          </tooltip>
        </template>
        <span class="sep"></span>
        <tooltip :disabled="!description" :content="description" align="start">
          <a class="btn-ghost" :tabIndex="description ? tabIndex : -1" @click="toggleTip($event.target)">
            <icon name="info"></icon>
          </a>
        </tooltip>
        <tooltip v-for="([title, url], icon) in urls" :key="icon"
                 :disabled="!url" :content="title" align="start">
          <a
            class="btn-ghost"
            v-bind="EXTERNAL_LINK_PROPS"
            :href="url"
            :tabIndex="url ? tabIndex : -1">
            <icon :name="icon"/>
          </a>
        </tooltip>
        <!-- Using v-if to actually hide it because FF is slow to apply :not(:empty) CSS -->
        <div class="script-message" v-if="script.message && !viewTable" v-text="script.message"
             :title="script.error"/>
      </template>
    </div>
    <div class="script-buttons script-buttons-right">
      <template v-if="canRender">
        <tooltip :content="i18n('buttonRemove')" align="end" v-if="showRecycle || !isRemoved">
          <a class="btn-ghost" :class="{ 'btn-danger': isRemoved }" @click="onRemove" :data-hotkey="hotkeys.remove" :tabIndex>
            <icon name="trash"></icon>
          </a>
        </tooltip>
        <tooltip :content="i18n('buttonRestore')" placement="left" v-if="isRemoved">
          <a
            class="btn-ghost"
            @click="onRestore"
            :data-hotkey="hotkeys.restore"
            :tabIndex>
            <icon name="undo"></icon>
          </a>
        </tooltip>
      </template>
    </div>
  </div>
</template>

<script>
import { i18n } from '@/common';
import { INCOGNITO, INFERRED, kTag } from '@/common/consts';
import { isInput, keyboardService, toggleTip } from '@/common/keyboard';
import { ALL_SITES_TAG, getScriptHome, getScriptSupportUrl, isAllSitesScript } from '@/common/script';
import { getLocaleString } from '@/common/string';
import { EXTERNAL_LINK_PROPS, getActiveElement, showConfirmation } from '@/common/ui';
import { formatTime } from '@/common/util';
import { kDescription, store } from '../../utils';
import { hotkeys } from './script-hotkeys';
import {
  CLICK_TAG, REMOVE, RESTORE, SCROLL_DELTA, TOGGLE, TOGGLE_OFF, TOGGLE_ON, UPDATE,
} from './vars';

const itemMargin = 8;
/** Size that gets the "large" color */
const LARGE_SCRIPT_BYTES = 1024 * 1024;
const i18nUpdateScriptForced = i18n('updateScriptForced');
const visitedRecently = new Set();
const refreshVisited = () => { store.now = Date.now(); };
const scheduleRefreshVisited = () => setInterval(refreshVisited, 60e3);
const setScriptFocus = val => keyboardService.setContext('scriptFocus', val);
let visitedRecentlyInterval;
</script>

<script setup>
import { computed, ref, watch } from 'vue';
import { route } from '@/common/router';
import Dropdown from '@/common/ui/dropdown';
import Tooltip from '@/common/ui/tooltip';
import Icon from '@/common/ui/icon';
import IconIncognito from '~icons/mdi/incognito';
import IconIncognitoOff from '~icons/mdi/incognito-off';
import { filtersShowAllSites, INCOGNITO_TITLES } from '../../utils';
import { showHotkeys, viewTable } from './vars';

const props = defineProps([
  'script',
  'visible',
  'focused',
  'showVisit',
  'activeTags',
]);
const emit = defineEmits([
  CLICK_TAG,
  INCOGNITO,
  REMOVE,
  RESTORE,
  SCROLL_DELTA,
  TOGGLE,
  UPDATE,
]);
const $root = ref();
const canRender = ref(props.visible);
const incognito = computed(() => props.script.config[INCOGNITO]);
const incognitoAvailable = store.incognito;
const isEnabled = computed(() => props.script.config.enabled);
const isRemoved = computed(() => props.script.config.removed);
const showRecycle = computed(() => route.paths[0] === TAB_RECYCLE);
const author = computed(() => {
  const text = props.script.meta.author;
  if (!text) return;
  const m = text.match(/\s*<([^@<>\s]*@[^>\s]*)>$/);
  return {
    email: m?.[1] || '',
    name: m ? text.slice(0, m.index) : text,
  };
});
const cache = computed(() => /**@type{UIScriptCache}*/props.script.$cache);
/** Total minus settings i.e. code + values + deps, see SIZE_TITLES */
const isLarge = computed(() => cache.value.sizeNum - cache.value.sizesNum[1] >= LARGE_SCRIPT_BYTES);
const canUpdate = computed(() => props.script.$canUpdate);
const notDataUrlRe = /^(?!data:)/;
const canUpdateDeps = computed(() => {
  const { meta } = props.script;
  return meta.require.some(notDataUrlRe.test, notDataUrlRe)
    || Object.values(meta.resources).some(notDataUrlRe.test, notDataUrlRe);
});
const description = computed(() => {
  return props.script.custom[kDescription] || getLocaleString(props.script.meta, kDescription);
});
const labelEnable = computed(() => {
  return isEnabled.value ? i18n('buttonDisable') : i18n('buttonEnable');
});
const tabIndex = computed(() => {
  return props.focused ? 0 : -1;
});
const updatedAt = computed(() => {
  const { props: scrProps } = props.script;
  const lastModified = !isRemoved.value && scrProps.lastUpdated || scrProps.lastModified;
  const dateStr = lastModified && new Date(lastModified).toLocaleString();
  return lastModified ? {
    show: formatDynamicTime(scrProps, lastModified),
    title: isRemoved.value
      ? i18n('labelRemovedAt', dateStr)
      : i18n('labelLastUpdatedAt', dateStr)
  } : {};
});
const visit = computed(() => {
  const { script } = props;
  const time = script[INFERRED].visit;
  return time && props.showVisit ? {
    show: formatDynamicTime(script.props, time),
    title: new Date(time).toLocaleString() + '. ' + i18n('filterLastVisitOrderTooltip'),
  } : {};
});
const url = computed(() => `#${isRemoved.value ? TAB_RECYCLE : SCRIPTS}/${props.script.props.id}`);
const urls = computed(() => ({
  home: [i18n('buttonHome'), getScriptHome(props.script)],
  question: [i18n('buttonSupport'), getScriptSupportUrl(props.script)],
}));

const emitScript = event => emit(event, props.script);
const onRemove = () => emitScript(REMOVE);
const onRestore = () => emitScript(RESTORE);
const onTagClick = item => emit(CLICK_TAG, item);
const onToggle = () => emitScript(TOGGLE);
const onUpdate = async evt => {
  evt.preventDefault(); // for contextmenu
  let what = props.script;
  if (what.$canUpdate !== -1
  || await showConfirmation(i18n('confirmManualUpdate'))) {
    what = [what];
    what.force = evt.type !== 'click';
    emit(UPDATE, what);
  }
};
/**
 * @param {VMScript['props']} scriptProps
 * @param {number} time
 * @return {string}
 */
function formatDynamicTime({ id }, time) {
  time = store.now - time;
  if (time < 24 * 3600e3) {
    visitedRecently.add(id);
    visitedRecentlyInterval ??= scheduleRefreshVisited();
  } else {
    visitedRecently.delete(id);
    if (visitedRecentlyInterval && !visitedRecently.size) {
      visitedRecentlyInterval = clearInterval(refreshVisited);
    }
  }
  return formatTime(Math.max(0, time));
}

watch(() => props.visible, visible => {
  // Leave it if the element is already rendered
  if (visible) canRender.value = true;
});

watch(() => props.focused, (value, prevValue) => {
  const $el = $root.value;
  if (value && !prevValue && $el) {
    const rect = $el.getBoundingClientRect();
    const pRect = $el.parentNode.getBoundingClientRect();
    let delta = 0;
    if (rect.bottom > pRect.bottom - itemMargin) {
      delta += rect.bottom - pRect.bottom + itemMargin;
    } else if (rect.top < pRect.top + itemMargin) {
      delta -= pRect.top - rect.top + itemMargin;
    }
    if (!isInput(getActiveElement())) {
      // focus without scrolling, then scroll smoothly
      $el.focus({ preventScroll: true });
    }
    emit(SCROLL_DELTA, delta);
  }
});
</script>

<style>
@import './script-dragging.css';

$rem: 14px;
// SVG viewport (200px) * .icon width (1rem = 14px) * attenuation factor
$strokeWidth: calc(200px / 14 * .7);
// The icon should use the real size we generate in `dist` to ensure crispness
$iconSize: 38px;
$iconSizeSmaller: 32px;
$actionIconSize: calc(2 * $rem);

$nameFontSize: $rem;

$itemBtnW: 30px; /* calc(2 * $rem + 2px) */
$itemLineHeight: 1.5;
$itemMargin: 8px;
$itemPadT: 12px;
$itemPadB: 5px;
$itemHeight: calc(
  $nameFontSize * $itemLineHeight +
  $actionIconSize + 2px /* icon borders */ +
  $itemPadT + $itemPadB + 2px /* item borders */
);

$removedItemPadB: 10px;
$removedItemHeight: calc(
  $actionIconSize + 2px /* icon borders */ +
  $itemPadT + $removedItemPadB + 2px /* item borders */
);

.script {
  position: relative;
  display: grid;
  grid-template-columns: $iconSize 1fr auto;
  margin: $itemMargin 0 0 $itemMargin;
  padding: $itemPadT 10px $itemPadB;
  border: 1px solid var(--fill-3);
  border-radius: .3rem;
  transition: transform .25s;
  .touch & {
    transition: none;
  }
  @media (prefers-reduced-motion: reduce) {
    transition: none;
  }
  background: var(--bg);
  width: calc((100% - $itemMargin) / var(--num-columns) - $itemMargin);
  height: $itemHeight;
  &:hover {
    border-color: var(--fill-5);
  }
  &.disabled,
  &.removed {
    background: var(--fill-1);
    color: var(--fill-6);
  }
  &.removed {
    grid-template-columns: $iconSize auto 1fr auto auto;
    height: $removedItemHeight;
    padding-top: $removedItemPadB;
    padding-bottom: $removedItemPadB;
  }
  &:not(.removed) {
    .script-buttons-left {
      min-width: calc(var(--num-icons) * $itemBtnW);
    }
    .script-buttons-right {
      min-width: $itemBtnW;
      justify-self: end;
    }
  }
  &.focused {
    // bring the focused item to the front so that the box-shadow will not be overlapped
    // by the next item
    z-index: 1;
    box-shadow: 1px 2px 9px var(--fill-7);
    &:focus {
      box-shadow: 1px 2px 9px var(--fill-9);
    }
  }
  &.error {
    border-color: #f008;
    [*|href="#refresh"] {
      fill: #f00;
    }
    .script-message {
      color: #f00;
    }
  }
  &-info-1 {
    display: flex;
    gap: 8px;
    align-items: center;
    .script:not(.removed) & {
      align-self: flex-start;
    }
  }
  &-name {
    font-weight: 500;
    font-size: $nameFontSize;
    color: inherit;
    padding-left: .5rem;
    &.removed {
      margin-right: 8px;
    }
    &.disabled {
      color: var(--fill-8);
    }
  }
  &-tags {
    white-space: nowrap;
    a {
      margin-right: 4px;
      cursor: pointer;
      color: var(--fill-6);
      &:hover {
        text-decoration: underline;
      }
    }
    .active {
      font-weight: bold;
    }
    .all-sites { // after .active and a:hover to keep its color
      color: var(--all-sites-color, hsl(10, 55%, 40%));
    }
  }
  &-buttons {
    display: flex;
    align-items: center;
    line-height: 1;
    white-space: nowrap;
    color: hsl(215, 13%, 28%);
    @media (prefers-color-scheme: dark) {
      color: hsl(215, 10%, 55%);
    }
    .disabled {
      color: var(--fill-2);
      [data-hotkey]::after {
        content: none;
      }
    }
    .icon {
      display: block;
    }
    &-right {
      margin-left: 8px;
      text-align: right;
      .removed & {
        order: 2;
      }
    }
  }
  &-info {
    align-items: center;
    line-height: $itemLineHeight;
    margin-left: 8px;
    overflow: hidden; /* e.g. in recycle bin with a long author/version and multi-column */
    .removed & {
      order: 2;
    }
  }
  &-icon {
    grid-row-end: span 2;
    width: $iconSize;
    height: $iconSize;
    cursor: pointer;
    a {
      display: block;
    }
    img {
      display: block;
      width: 100%;
      height: 100%;
      &:not([src]) {
        visibility: hidden; // hiding the empty outline border while the image loads
      }
    }
    .disabled &,
    .removed & {
      img {
        filter: grayscale(.8);
        opacity: .5;
      }
    }
    .removed & {
      grid-row-end: auto;
      width: $iconSizeSmaller;
      height: $iconSizeSmaller;
    }
  }
  &-author {
    display: flex;
    align-items: center;
    min-width: 4em;
    > .ellipsis {
      display: inline-block;
      max-width: 15ch;
    }
  }
  &-message {
    white-space: nowrap;
  }
  .visit {
    color: var(--fill-8);
  }
  .size.large {
    color: var(--warn-color, hsl(30, 90%, 38%));
    font-weight: 500;
  }
}

.hotkeys [data-hotkey] {
  position: relative;
  &::after {
    content: attr(data-hotkey);
    position: absolute;
    left: 50%;
    bottom: 80%;
    transform-origin: bottom;
    transform: translate(-50%,0);
    padding: .2em;
    background: #fe6;
    color: #333;
    border: 1px solid #880;
    border-radius: .2em;
    font: .8rem monospace; // monospace usually provides differentiation between l and I, 0 and O
    line-height: 1;
  }
}

.scripts {
  display: flex;
  flex-wrap: wrap;
  align-content: flex-start;
  padding: 0 0 $itemMargin 0;
  &[data-table] {
    /* Copied from @common/ui/style/style.css and changed max-width */
    @media (max-width: 650px) {
      .hidden-sm {
        display: none !important;
      }
    }
    @media (max-width: 400px) {
      .hidden-xs {
        display: none !important;
      }
    }
    // --num-columns is set in tab-installed/index.vue
    --w: calc((100% - $itemMargin * (var(--num-columns) - 1)) / var(--num-columns));
    // when searching for text the items are shuffled so we can't use different margins on columns
    // TODO: make `sortedScripts` a computed property that only shows visible scripts?
    justify-content: space-between;
    .script {
      grid-template-columns:
        auto /* main icons */
        auto /* trash icon */
        $iconSize /* script icon */
        minmax(15ch, 1fr) /* name */
        auto /* info */;
      align-items: center;
      height: 2.5rem;
      width: var(--w);
      margin: -1px 0 0 -1px;
      padding: 0 calc(2 * $itemMargin) 0 $itemMargin;
      border-radius: 0;
      &:hover::after {
        // using a separate element with z-index higher than a sibling's overlapped border
        content: '';
        position: absolute;
        top: -1px;
        left: -1px;
        right: -1px;
        bottom: -1px;
        border: 1px solid var(--fill-6);
        pointer-events: none;
        z-index: 2;
      }
      &-info-1 {
        display: flex;
        align-self: stretch;
        align-items: center;
        min-width: 0;
        /* When space runs out, the tags shrink first, then the message, then the name */
        > .script-name {
          flex: 0 1 auto;
          min-width: 8ch;
        }
        > .script-tags {
          flex: 0 10000 auto;
          min-width: 0;
          overflow: hidden;
          text-overflow: ellipsis;
        }
        > .script-message {
          flex: 0 100 auto;
          min-width: 4ch;
          max-width: 24ch;
          margin-left: auto;
          overflow: hidden;
          text-overflow: ellipsis;
          font-size: smaller;
          color: var(--fill-8);
        }
      }
      &.error .script-info-1 > .script-message {
        color: #f00;
      }
      &-icon {
        width: 2rem;
        height: 2rem;
        margin-left: .5rem;
        grid-row-end: auto;
      }
      &-info {
        order: 2;
        align-self: stretch;
        justify-content: end;
        margin-left: .5rem;
        line-height: 1.2; /* not using 1.1 as it cuts descender in "g" */
        /* Fixed widths, so each detail forms a column across the rows */
        .script-author {
          width: 14ch;
          > .icon {
            flex: none;
          }
          > .ellipsis {
            max-width: none;
          }
        }
        .version {
          width: 11ch;
        }
        .size {
          width: 4em;
          text-align: right;
        }
        .updated, .version, .visit {
          text-align: right;
          color: var(--fill-8);
        }
        .updated, .visit {
          width: 3.5em;
        }
        .version:not(:empty)::before {
          content: 'v';
        }
      }
      &-buttons {
        order: -1;
        margin: 0;
        &-left {
          > :first-child { /* edit button */
            display: none;
          }
        }
      }
      &.removed .script-buttons .sep {
        display: none;
      }
    }
    /* The author column needs a script column about 1000px wide */
    @media (max-width: 1200px) {
      .script-author {
        display: none;
      }
    }
    @media (max-width: 2240px) {
      &[data-columns="2"] .script-author {
        display: none;
      }
    }
    @media (max-width: 3240px) {
      &[data-columns="3"] .script-author {
        display: none;
      }
    }
    &[data-columns="4"] .script-author {
      display: none;
    }
    @media (max-width: 860px) {
      .version {
        display: none;
      }
    }
  }
  &:not([data-table]) {
    [data-hotkey-table]::after {
      content: none;
    }
    .script:not(.removed) .size {
      position: absolute;
      bottom: 10px;
      right: 40px;
    }
    .script-icon {
      align-self: start;
    }
  }
  &[data-show-order] [data-order]::before {
    content: attr(data-order) '. ';
  }
  .incognito {
    width: $itemBtnW;
    padding: 0 calc(($itemBtnW - 2px/*borders*/ - 16px/*svg*/)/2)
  }
}

svg[invert] {
  fill: transparent;
  stroke: currentColor;
  stroke-width: $strokeWidth;
}
</style>
