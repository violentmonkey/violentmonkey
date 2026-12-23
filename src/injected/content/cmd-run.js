import * as bridge from './bridge';
import { sendSetPopup } from './gm-api-content';
import { restoreMcp } from './mcp';
import { nextTask, sendCmd } from './util';
import { DOC_TOP_REIFY, DOC_TOP_REIFY_DONE } from '../util';

const getPersisted = describeProperty(PageTransitionEvent[PROTO], 'persisted').get;
let pending = topRenderMode === 2; // wait until reified if pre-rendered
let resolveOnReify;
let runningIds = [];
let off;
let sent;

bridge.onScripts.push(() => {
  bridge.addHandlers({ Run });
});
on('pageshow', onShown);
if (pending) {
  document::on('prerenderingchange', onShown.bind(null), { once: true });
  bridge.setReify(new SafePromise(resolve => (resolveOnReify = resolve)));
}

function onShown(evt) {
  // isTrusted is `unforgeable` per DOM spec
  if (evt.isTrusted) {
    if (!this) {
      topRenderMode = DOC_TOP_REIFY; // eslint-disable-line no-global-assign
      sent = false;
      bridge.setReify(false);
      resolveOnReify();
      report();
      topRenderMode = DOC_TOP_REIFY_DONE; // eslint-disable-line no-global-assign
    } else if (evt::getPersisted()) {
      restoreMcp();
      report(0, 'bfcache');
    }
  }
}

export function Run(id, realm) {
  safePush(runningIds, id);
  bridge.ids[id] = realm || PAGE;
  if (!pending) pending = report(2);
}

async function report(delay, reset = !sent) {
  while (--delay >= 0) await nextTask();
  // not awaiting to clear `pending` immediately
  sendCmd('Run', { reset, ids: runningIds, off });
  sendSetPopup(!!pending);
  pending = false;
  sent = true;
}

export function finish(injectInto) {
  if (pending || sent) return;
  if (injectInto === SKIP_SCRIPTS || injectInto === 'off') {
    off = injectInto;
  }
  report();
}
