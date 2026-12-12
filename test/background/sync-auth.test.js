jest.mock('@/background/utils/dnr', () => ({
  DNR_ID_IDENTITY: 99,
  updateSessionRules: jest.fn(async () => {}),
}));
// Not used by the auth flow; they would otherwise need a full extension environment
jest.mock('@/background/utils/db', () => ({}));
jest.mock('@/background/utils/tabs', () => ({
  tabOpen: jest.fn(async () => ({ id: TAB_ID })),
  tabsOnRemoved: mockEvent(),
}));
jest.mock('@/background/plugin', () => ({}));
jest.mock('@usync/sync', () => ({}), { virtual: true });
jest.mock('@usync/oauth2', () => ({}), { virtual: true });
jest.mock('@usync/drive', () => ({}), { virtual: true });

const { openAuthPageMV3 } = require('@/background/sync/sync-auth');
const { updateSessionRules } = require('@/background/utils/dnr');
const { tabOpen } = require('@/background/utils/tabs');

const AUTH_URL = 'https://accounts.example.com/auth';
const REDIRECT_URI = 'http://127.0.0.1:45678/';
const TAB_ID = 7;

function mockEvent() {
  const listeners = new Set();
  return {
    addListener: jest.fn((fn) => listeners.add(fn)),
    removeListener: jest.fn((fn) => listeners.delete(fn)),
    fire: (...args) => listeners.forEach((fn) => fn(...args)),
    get size() { return listeners.size; },
  };
}

let identity, tabs, webRequest;

beforeEach(() => {
  updateSessionRules.mockClear();
  identity = { launchWebAuthFlow: jest.fn(), getRedirectURL: () => 'https://id.chromiumapp.org/' };
  webRequest = { onBeforeRequest: mockEvent(), onBeforeRedirect: mockEvent() };
  tabs = {
    // Navigating the tab is when the auth page would start redirecting
    update: jest.fn(async () => {}),
    remove: jest.fn(async () => {}),
  };
  Object.assign(global.browser, { identity, tabs, webRequest });
  global.__.MV3 = true;
});

/** Waits until the auth tab is navigating, i.e. the listeners are in place. */
const untilNavigating = () => new Promise((resolve) => {
  tabs.update.mockImplementation(async () => { setTimeout(resolve); });
});

test('uses launchWebAuthFlow when it works', async () => {
  identity.launchWebAuthFlow.mockResolvedValue('https://id.chromiumapp.org/?code=1');
  await expect(openAuthPageMV3(AUTH_URL, REDIRECT_URI)).resolves.toBe('https://id.chromiumapp.org/?code=1');
  expect(tabOpen).not.toHaveBeenCalled();
});

test('rethrows unrelated launchWebAuthFlow errors, e.g. a cancelled sign-in', async () => {
  identity.launchWebAuthFlow.mockRejectedValue(new Error('The user did not approve access.'));
  await expect(openAuthPageMV3(AUTH_URL, REDIRECT_URI)).rejects.toThrow('did not approve');
  expect(tabOpen).not.toHaveBeenCalled();
});

test.each([
  "Couldn't create a browser window to display an authorization page.",
  'identity.launchWebAuthFlow not implemented',
])('falls back to a tab when launchWebAuthFlow fails with "%s"', async (message) => {
  identity.launchWebAuthFlow.mockRejectedValue(new Error(message));
  const navigating = untilNavigating();
  const result = openAuthPageMV3(AUTH_URL, REDIRECT_URI);
  await navigating;
  webRequest.onBeforeRedirect.fire({ redirectUrl: `${REDIRECT_URI}?code=abc` });
  await expect(result).resolves.toBe(`${REDIRECT_URI}?code=abc`);
  expect(tabs.update).toHaveBeenCalledWith(TAB_ID, { url: AUTH_URL });
});
