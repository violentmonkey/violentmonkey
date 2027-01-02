import './utils/why-alive'; // must be first
import { registerInjector } from '@/common/browser-scripts-api';
import {
  BGDATA, kAlarmRemove, kAlarmSync, kAlarmUpdate, kNotifications, pgOptions, pgPopup,
} from '@/common/consts';
import { extensionRoot } from '@/common/consts-ext';
import { onClientMessage } from '@/common/messaging-sw';
import { makeOptionsDataQuery } from '@/common/util';
import { autoSync } from './sync/sync-engine';
import { checkRemove, getData } from './utils/db';
import { addOwnCommands, init } from './utils/init';
import { removeNotification } from './utils/notifications';
import { getAllOptions } from './utils/options';
import { initPopup } from './utils/popup-tracker';
import { resolveVirtualUrl } from './utils/tab-redirector';
import { getDomain } from './utils/tld';
import { autoUpdate } from './utils/update';
import { handleCommandMessage } from '.';

const GET_DATA_URL = extensionRoot + 'get-data.js';

/**
 * @param {string} page
 * @param {FetchEvent} evt
 * @return {Promise<Response>}
 */
const makeDataResponse = async (page, { clientId }) => {
  const isOptionsPage = page === pgOptions;
  const route = (isOptionsPage || init) && (/**@type{[WindowClient]}*/
    await Promise.all([
      init,
      isOptionsPage && clients.get(clientId),
    ])
  )[1]?.url?.split('#')[1]?.split('/', 2) || [];
  const res = {
    cfg: getAllOptions(),
    [page]: await (
      page === pgPopup ? initPopup() :
      isOptionsPage && getData(makeOptionsDataQuery(...route))
    ),
  };
  return new Response(`var ${BGDATA}=${JSON.stringify(res)}`,
    { headers: { 'cache-control': 'no-cache' } });
};

/** @param {ExtendableMessageEvent} evt */
global.onactivate = evt => evt.waitUntil(clients.claim());

/** @param {FetchEvent} evt */
global.onfetch = async evt => {
  const url = evt.request.url;
  const res = url.startsWith(extensionRoot) && (
    url.startsWith(GET_DATA_URL)
      ? makeDataResponse(url.slice(GET_DATA_URL.length + 1), evt) :
    /\.user\.js#\d+$/.test(url)
      && Response.redirect(resolveVirtualUrl(url))
  );
  if (res) evt.respondWith(res);
};

global.oninstall = evt => {
  // Load tldjs on install to allow on-demand loading later as per SW spec.
  getDomain('a');
  // Not implemented in some browsers?
  evt.addRoutes?.({
    condition: { urlPattern: `${GET_DATA_URL}*` },
    source: 'fetch-event',
  });
  evt.addRoutes?.({
    condition: { not: { urlPattern: `${extensionRoot}*.user.js`, requestDestination: 'document' } },
    source: 'network',
  });
};

global.onmessage = onClientMessage.bind(null, handleCommandMessage);

chrome.alarms.onAlarm.addListener(async ({ name }) => {
  if (init) await init;
  if (name === kAlarmRemove) {
    checkRemove();
  } else if (name === kAlarmSync) {
    autoSync();
  } else if (name === kAlarmUpdate) {
    await autoUpdate(true, true);
  } else if (name.startsWith(kNotifications)) {
    removeNotification(name.slice(kNotifications.length));
  }
});

addOwnCommands({
  GetInjectorError: () => registerInjector(), // ensuring no parameters are passed
});
