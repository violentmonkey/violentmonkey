import * as bridge from '@/injected/web/bridge';
import { onRequestCreate } from '@/injected/web/requests';

let posted;
beforeEach(() => {
  posted = [];
  bridge.setPost((cmd, { data }) => posted.push(data));
});
const request = (opts, async) => onRequestCreate(
  Object.assign(Object.create(null), { url: 'https://example.com/' }, opts),
  { id: 1, async },
);
/** The background script sends only the requested events and `loadend` */
const notify = type => {
  const { id, events } = posted[0];
  const data = { readyState: 4, status: 0 };
  const send = evt => bridge.onHandle({
    cmd: 'HttpRequested',
    data: { id, type: evt, data: events[0][evt] ? data : null },
  });
  if (events[0][type]) send(type);
  send('loadend');
};
const getState = promise => Promise.race([
  promise.then(() => 'resolved', () => 'rejected'),
  new Promise(resolve => { setTimeout(resolve, 0, 'pending'); }),
]);

test.each([
  ['load', 'resolved'],
  ['error', 'rejected'],
  ['timeout', 'rejected'],
  ['abort', 'rejected'],
])('GM.xmlHttpRequest promise is settled on %s', async (type, state) => {
  const cb = jest.fn();
  const res = request({ [`on${type}`]: cb }, true);
  notify(type);
  expect(await getState(res)).toBe(state);
  expect(cb).toHaveBeenCalledTimes(1);
  posted = [];
  const resNoCallback = request({}, true);
  notify(type);
  expect(await getState(resNoCallback)).toBe(state);
});

test('GM_xmlhttpRequest asks only for the events with a callback', () => {
  request({ ontimeout() {} });
  expect(Object.keys(posted[0].events[0])).toEqual(['timeout']);
});
