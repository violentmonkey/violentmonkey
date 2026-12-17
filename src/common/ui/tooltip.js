import './tooltip.css';

const GAP = 10;
/** @type {WeakMap<Element, import('vue').DirectiveBinding>} */
const bindings = new WeakMap();
/** Element under the mouse, even if its tooltip is empty or toggled off */
let hovered;
/** Element whose tooltip is shown */
let owner;
let $tip, $content;
let rafPending;

function findOwner(el) {
  while (el && !bindings.has(el)) el = el.parentElement;
  return el;
}

function show(el) {
  owner = el;
  render();
}

function hide(el) {
  if (el && el === owner) {
    owner = null;
    $tip.remove();
  }
}

function render() {
  if (!owner) return;
  const { value, modifiers } = bindings.get(owner);
  if (!value || !owner.isConnected) {
    hide(owner);
    return;
  }
  if (!$tip) {
    $tip = document.createElement('div');
    $tip.innerHTML = '<i></i><div class="vl-tooltip-wrap"><div class="vl-tooltip-content"></div></div>';
    $content = $tip.querySelector('.vl-tooltip-content');
  }
  const rect = owner.getBoundingClientRect();
  const placement = ['top', 'bottom', 'left', 'right'].find(p => modifiers[p])
    || (rect.bottom < document.body.clientHeight / 2 ? 'bottom' : 'top');
  const align = modifiers.start ? 'start' : modifiers.end ? 'end' : 'center';
  const isY = placement === 'top' || placement === 'bottom';
  const x = isY ? rect.left + rect.width / 2
    : placement === 'left' ? rect.left - GAP : rect.right + GAP;
  const y = !isY ? rect.top + rect.height / 2
    : placement === 'top' ? rect.top - GAP : rect.bottom + GAP;
  $content.textContent = value;
  $tip.className = `vl-tooltip vl-tooltip-${placement} vl-tooltip-align-${align}`;
  $tip.style.left = `${x + scrollX}px`;
  $tip.style.top = `${y + scrollY}px`;
  if (!$tip.isConnected) document.body.append($tip);
}

function setHovered(el) {
  if (el === hovered) return;
  hide(hovered);
  hovered = el;
  if (el && bindings.get(el).value) show(el);
}

function onViewportChange() {
  if (rafPending || !owner) return;
  rafPending = true;
  requestAnimationFrame(() => {
    rafPending = false;
    render();
  });
}

// Not using mouseleave as it's not sent to an element that was moved in DOM, e.g. on re-sorting
document.addEventListener('mouseover', e => setHovered(findOwner(e.target)), true);
document.addEventListener('mouseout', e => {
  if (!e.relatedTarget) setHovered(null); // the mouse left the window
}, true);
document.addEventListener('tiphide', e => hide(findOwner(e.target)));
document.addEventListener('tiptoggle', e => {
  const el = findOwner(e.target);
  if (el && el === owner) hide(el);
  else if (el) show(el);
});
document.addEventListener('scroll', onViewportChange, true);
addEventListener('resize', onViewportChange);

/**
 * Usage: `<a v-tooltip.bottom.start="text">`, falsy text disables the tooltip.
 * Placement: top, bottom, left, right (default: auto top/bottom). Alignment: start, end.
 * Wrap elements that may be disabled as they don't get mouse events in some browsers.
 */
export const vTooltip = {
  beforeMount(el, binding) {
    bindings.set(el, binding);
  },
  updated(el, binding) {
    bindings.set(el, binding);
    if (el === owner) render();
    else if (el === hovered && binding.value && !binding.oldValue) show(el);
  },
  beforeUnmount(el) {
    hide(el);
    if (el === hovered) hovered = null;
    bindings.delete(el);
  },
};
