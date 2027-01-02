import { i18n } from '@/common';
import {
  __CODE, FETCH_OPTS, kAlarmUpdate, METABLOCK_RE, MULTI, NO_CACHE, TIMEOUT_MAX,
} from '@/common/consts';
import { normalizeUpdateCron } from '@/common/cron';
import { kUpdateCron, kUpdateEnabledScriptsOnly } from '@/common/options-defaults';
import { getScriptName, getScriptUpdateUrl } from '@/common/script';
import { trueJoin } from '@/common/string';
import { compareVersion } from '@/common/util';
import broadcast from './broadcast';
import { fetchResources, getScriptById, notifyToOpenScripts, parseScript } from './db';
import { addOwnCommands, init } from './init';
import { aliveScripts, parseMeta } from './script';
import { getOption, hookOptions, setOption } from './options';
import { requestNewer } from './storage-fetch';
import { decide } from './update-scheduler';

const processes = {};
const FAST_CHECK = {
  ...NO_CACHE,
  // Smart servers like OUJS send a subset of the metablock without code
  headers: { Accept: 'text/x-userscript-meta,*/*' },
};
const kChecking = 'checking';
let autoUpdateTimer;
let scheduledAt;
let lastSchedule = '';
let autoUpdateTask = Promise.resolve();

init.then(() => autoUpdate());
hookOptions(changes => kUpdateCron in changes && autoUpdate());

/** @namespace commands */
addOwnCommands({
  CheckUpdate: checkUpdate,

  /**
   * @param {{ id: number } & VMScriptSourceOptions} opts
   * @return {Promise<?string>}
   */
  UpdateDeps: opts => fetchResources(getScriptById(opts.id), {
    [FETCH_OPTS]: { ...NO_CACHE },
    update: {},
    ...opts
  }),
});

/**
 * @param {{}} [_]
 * @param {number[]} [_.ids] - when omitted, all scripts are checked
 * @param {boolean} [_.auto] - scheduled auto update
 * @param {boolean} [_.force] - force (ignore checks)
 * @return {Promise<number>} number of updated scripts
 */
async function checkUpdate({ ids, force, auto } = {}) {
  const isAll = auto || !ids;
  const scripts = isAll ? aliveScripts : ids.map(getScriptById).filter(Boolean);
  const scriptsNum = __.DEBUG && scripts.length;
  const urlOpts = {
    all: true,
    allowedOnly: isAll,
    enabledOnly: isAll && getOption(kUpdateEnabledScriptsOnly),
  };
  const opts = {
    force,
    [FETCH_OPTS]: {
      ...NO_CACHE,
      [MULTI]: auto ? 'auto' : isAll,
      ...(auto && { updateLastCheck: getOption('lastUpdate') }),
    },
  };
  const jobs = scripts.map(script => {
    const curId = script.props.id;
    const urls = getScriptUpdateUrl(script, urlOpts);
    return urls
      ? processes[curId] ??= doCheckUpdate(curId, script, urls, opts)
      : force && fetchResources(script, { update: {}, ...opts });
  }).filter(Boolean);
  const results = await Promise.all(jobs);
  const notes = results.filter(r => r?.text);
  if (notes.length) {
    notifyToOpenScripts(
      notes.some(n => n.err) ? i18n('msgOpenUpdateErrors')
        : IS_FIREFOX ? i18n('optionUpdate')
          : '', // Chrome confusingly shows the title next to message using the same font
      notes.map(n => `* ${n.text}\n`).join(''),
      notes.map(n => n.script.props.id),
    );
  }
  if (isAll) setOption('lastUpdate', Date.now());
  if (__.DEBUG) console.info('update check finished', {
    auto,
    scripts: scriptsNum,
    updated: results.filter(r => r === true).length,
  });
  return results.reduce((num, r) => num + (r === true), 0);
}

async function doCheckUpdate(id, script, urls, opts) {
  let res;
  let msgOk;
  let msgErr;
  try {
    const { update } = await parseScript({
      id,
      code: await downloadUpdate(script, urls, opts),
      bumpDate: true,
      update: { [kChecking]: false },
      ...opts,
    });
    msgOk = i18n('msgScriptUpdated', [getScriptName(update)]);
    res = true;
  } catch (update) {
    msgErr = update.error
      || !update[kChecking] && await fetchResources(script, opts);
    if (__.DEBUG) console.error(update);
  } finally {
    if (canNotify(script) && (msgOk || msgErr)) {
      res = {
        script,
        text: [msgOk, msgErr]::trueJoin('\n'),
        err: !!msgErr,
      };
    }
    delete processes[id];
  }
  return res;
}

async function downloadUpdate(script, urls, opts) {
  let errorMessage;
  const { meta, props: { id } } = script;
  const [downloadURL, updateURL] = urls;
  const fetchOpts = opts[FETCH_OPTS] || opts;
  const update = {};
  const result = { update, where: { id } };
  announce(i18n('msgCheckingForUpdate'));
  try {
    if (opts.force) {
      announceUpdate();
      return (await requestNewer(downloadURL || updateURL, fetchOpts)).data;
    }
    const { data } = await requestNewer(updateURL, { ...FAST_CHECK, ...fetchOpts }) || {};
    const { version, [__CODE]: metaStr } = data ? parseMeta(data, { retMetaStr: true }) : {};
    if (compareVersion(meta.version, version) >= 0) {
      announce(i18n('msgNoUpdate'), { [kChecking]: false });
    } else if (!downloadURL) {
      announce(i18n('msgNewVersion'), { [kChecking]: false });
    } else if (downloadURL === updateURL && data?.replace(METABLOCK_RE, '').trim()) {
      // Code is present, so this is not a smart server, hence the response is the entire script
      announce(i18n('msgUpdated'));
      return data;
    } else {
      announceUpdate();
      return downloadURL === updateURL && metaStr.trim() !== data.trim()
        ? data
        : (await requestNewer(downloadURL, fetchOpts)).data;
    }
  } catch (error) {
    if (__.DEBUG) console.error(error);
    announce(errorMessage || i18n('msgErrorFetchingUpdateInfo'), { error });
  }
  throw update;
  function announce(message, { error, [kChecking]: checking = !error } = {}) {
    Object.assign(update, {
      message,
      [kChecking]: checking,
      error: error ? `${i18n('genericError')} ${error.status}, ${error.url}` : null,
      // `null` is transferable in Chrome unlike `undefined`
    });
    broadcast('UpdateScript', result);
  }
  function announceUpdate() {
    announce(i18n('msgUpdating'));
    errorMessage = i18n('msgErrorFetchingScript');
  }
}

function canNotify(script) {
  const allowed = getOption('notifyUpdates');
  return getOption('notifyUpdatesGlobal')
    ? allowed
    : script.config.notifyUpdates ?? allowed;
}

/** @param {'start' | 'alarm'} [event] */
export function autoUpdate(event = 'start') {
  autoUpdateTask = autoUpdateTask
    .then(async () => {
      if (init) await init;
      return handleUpdateEvent(event);
    })
    .catch(err => {
      if (__.DEBUG) console.error('update scheduler', err);
    });
  return autoUpdateTask;
}

async function handleUpdateEvent(event) {
  const cron = getUpdateSchedule();
  const { check, wakeAt } = decide(event, {
    cron,
    lastUpdate: getOption('lastUpdate'),
    now: Date.now(),
    scheduledAt,
  });
  if (check) {
    if (__.DEBUG) console.info('update check started', cron);
    try {
      await checkUpdate({ auto: true });
    } finally {
      await handleUpdateEvent('checked');
    }
    return;
  }
  await clearAutoUpdate();
  if (!wakeAt) {
    if (__.DEBUG && cron) console.error('update schedule has no future occurrence', cron);
    return;
  }
  if (__.MV3) {
    await chrome.alarms.create(kAlarmUpdate, { when: wakeAt });
  } else {
    scheduledAt = wakeAt; // the timer may fire earlier due to TIMEOUT_MAX
    autoUpdateTimer = setTimeout(
      () => autoUpdate('alarm'),
      Math.min(TIMEOUT_MAX, wakeAt - Date.now()),
    );
  }
  if (__.DEBUG) console.info('update scheduled', { cron, next: new Date(wakeAt).toISOString() });
}

async function clearAutoUpdate() {
  if (__.MV3) {
    await chrome.alarms.clear(kAlarmUpdate);
  } else {
    clearTimeout(autoUpdateTimer);
    autoUpdateTimer = 0;
    scheduledAt = null;
  }
}

function getUpdateSchedule() {
  try {
    lastSchedule = normalizeUpdateCron(getOption(kUpdateCron));
  } catch (err) {
    if (__.DEBUG) console.error('invalid update schedule', err);
  }
  return lastSchedule;
}
