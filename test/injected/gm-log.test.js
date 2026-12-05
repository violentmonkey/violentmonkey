import * as bridge from '@/injected/web/bridge';
import { makeGmApiWrapper } from '@/injected/web/gm-api-wrapper';
import { setLogCapture } from '@/injected/web/logs';

jest.mock('@/injected/web/bridge', () => ({
  addHandlers: jest.fn(),
  post: jest.fn(),
}));

test('GM_log reports to the host with the calling script\'s id', () => {
  setLogCapture(true);
  const { gm } = makeGmApiWrapper({
    id: 1,
    displayName: 'Test',
    meta: { grant: ['GM_log'], resources: {} },
    gmi: {},
  });
  gm.GM_log('hello');
  expect(bridge.post).toHaveBeenCalledWith('ScriptLog', { id: 1, text: 'hello' });
});
