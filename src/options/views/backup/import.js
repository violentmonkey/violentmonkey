import { getUniqId, i18n } from '@/common';
import { listenOnce } from '@/common/browser';
import { cmdUndoImport, kOrigTag, kTag, RUN_AT_RE } from '@/common/consts';
import { sendCmdDirectly } from '@/common/messaging';
import options from '@/common/options';
import { showConfirmation } from '@/common/ui';
import { ensureArray } from '@/common/util';
import { kOptionsJson, kStorageJson, kUserJs, zipOrUnzip } from '@/common/zip';
import {
  kComment, kDownloadURL, kExclude, kInclude, kMatch, kOrigExclude, kOrigInclude, kOrigMatch,
} from '../../utils';
import { state, UNDO } from '../tab-installed/vars';

const TM = 'Tampermonkey';
let undoPort;

/**
 * Only lists the scripts, their contents are unzipped in `importBackup`
 * @param {File} file
 */
export async function loadBackup(file) {
  const [vmName, files, scriptTimes] = await zipOrUnzip(file);
  let vm = {};
  let error;
  try {
    if (vmName) vm = JSON.parse(files[vmName]);
  } catch (err) {
    error = `${vmName}: ${err.message}`; // the scripts can still be imported
  }
  if (!isObject(vm.settings)) delete vm.settings;
  return { file, vm, scriptTimes, error };
}

/**
 * @param {Awaited<ReturnType<typeof loadBackup>>} backup
 * @param {string[]} selected - names of the script files
 * @param {{ text: string, name: string, type: string }[]} reports - reactive
 * @return {Promise<boolean | void>} true if there's something to undo
 */
export async function importBackup(backup, selected, reports) {
  report('', backup.file.name, 'info');
  report('', '', 'info'); // deps
  if (backup.error) report(backup.error);
  const { file, vm, scriptTimes } = backup;
  const now = Date.now();
  const importScriptData = options.get('importScriptData');
  let files = {};
  if (selected.length) try {
    [, files] = await zipOrUnzip(file, selected.flatMap(filename => {
      const name = filename.slice(0, -kUserJs.length);
      return [filename, name + kOptionsJson, importScriptData && name + kStorageJson];
    }).filter(Boolean));
  } catch (err) {
    report(err, file.name); // e.g. the file was moved or changed after opening the dialog
    return;
  }
  const optionsNames = [];
  const storageNames = [];
  const total = selected.length;
  const uriMap = {};
  const scripts = { ...vm.scripts };
  const values = {};
  let depsDone = 0;
  let depsTotal = 0;
  const depsPortId = getUniqId();
  chrome.runtime.onConnect.addListener(port => {
    if (port.name !== depsPortId) return;
    port.onMessage.addListener(([url, done]) => {
      if (done) ++depsDone; else ++depsTotal;
      reports[1].name = i18n('msgLoadingDependency', [depsDone, depsTotal]);
      if (depsDone === depsTotal) {
        url = i18n('buttonOK');
        port.disconnect();
      } else if (!done) {
        url += '...';
      }
      reports[1].text = url;
    });
  });
  // Each import is undone separately, so the previous snapshot of the db is discarded
  undoPort?.disconnect();
  undoPort = chrome.runtime.connect({ name: cmdUndoImport });
  await new Promise(resolveOnUndoMessage);
  for (const filename of selected) {
    const name = filename.slice(0, -kUserJs.length);
    for (const [ext, names] of [
      [kOptionsJson, optionsNames],
      importScriptData && [kStorageJson, storageNames],
    ].filter(Boolean)) {
      const jsonName = name + ext;
      if (files[jsonName]) try {
        files[jsonName] = JSON.parse(files[jsonName]);
        names.push(jsonName);
      } catch (e) {
        report(e, jsonName, null);
      }
    }
  }
  if (vm.settings && options.get('importSettings')) {
    const { sync, ...settings } = vm.settings; // eslint-disable-line no-unused-vars
    sendCmdDirectly('SetOptions', settings);
  }
  optionsNames.forEach(readScriptOptions);
  for (const filename of selected) {
    await readScript(filename, scriptTimes.get(filename));
  }
  if (importScriptData) {
    // Only for the scripts imported now, the other ones may be already installed
    for (const uri of Object.values(uriMap)) {
      if (vm.values?.[uri]) values[uri] = vm.values[uri];
    }
    storageNames.forEach(readScriptStorage);
    sendCmdDirectly('SetValueStores', values);
  }
  sendCmdDirectly('CheckPosition');
  reportProgress();
  state.batchAction[UNDO] = undoImport;
  return true;

  async function readScript(filename, time) {
    let decodedTime;
    const name = filename.slice(0, -kUserJs.length);
    const more = scripts[name];
    const data = {
      code: files[filename],
      portId: depsPortId,
      ...more && {
        custom: more.custom,
        config: {
          enabled: more.enabled ?? 1, // Import data from older version
          shouldUpdate: more.update ?? 1, // Import data from older version
          ...more.config,
        },
        position: more.position,
        props: {
          lastModified: more.lastModified
            || more.props?.lastModified // Import data from Tampermonkey
            || (decodedTime = time || now),
          lastUpdated: more.lastUpdated
            || more.props?.lastUpdated // Import data from Tampermonkey
            || decodedTime
            || time
            || now,
        },
      },
    };
    files[filename] = '';
    try {
      uriMap[name] = (await sendCmdDirectly('ParseScript', data)).update.props.uri;
      reportProgress(filename);
    } catch (e) {
      report(e, filename, 'script');
    }
  }
  function readScriptOptions(filename) {
    const name = filename.slice(0, -kOptionsJson.length);
    const { meta, settings = {}, options: opts } = files[filename];
    files[filename] = '';
    if (!meta || !opts) return;
    const ovr = opts.override || {};
    const tags = opts.tags;
    const origTags = ovr.orig_tags;
    const hasOrigTags = !origTags?.length || tags?.length && origTags.every(t => tags.includes(t));
    reports[0].text = TM;
    /** @type {VMScript} */
    scripts[name] = {
      config: {
        enabled: settings.enabled !== false ? 1 : 0,
        shouldUpdate: opts.check_for_updates ? 1 : 0,
      },
      custom: {
        [kDownloadURL]: typeof meta.file_url === 'string' ? meta.file_url : undefined,
        [kTag]: hasOrigTags && origTags ? tags.filter(t => !origTags.includes(t)) : tags,
        [kOrigTag]: !!hasOrigTags,
        [kComment]: ovr[kComment] || undefined,
        noframes: ovr.noframes == null ? undefined : +!!ovr.noframes,
        runAt: RUN_AT_RE.test(opts.run_at) ? opts.run_at : undefined,
        [kExclude]: toStringArray(ovr.use_excludes),
        [kInclude]: toStringArray(ovr.use_includes),
        [kMatch]: toStringArray(ovr.use_matches),
        [kOrigExclude]: ovr.merge_excludes !== false, // will also set to true if absent
        [kOrigInclude]: ovr.merge_includes !== false,
        [kOrigMatch]: ovr.merge_matches !== false,
      },
      position: +settings.position || undefined,
      props: {
        lastModified: +meta.modified,
        lastUpdated: +meta.modified,
      },
    };
  }
  function readScriptStorage(filename) {
    const name = filename.slice(0, -kStorageJson.length);
    reports[0].text = TM;
    if (uriMap[name]) values[uriMap[name]] = files[filename].data;
    files[filename] = '';
  }
  function report(text, name, type = 'critical') {
    reports.push({ text, name, type });
  }
  function reportProgress(filename = '') {
    const count = Object.keys(uriMap).length;
    const text = i18n('msgImported', [count === total ? count : `${count} / ${total}`]);
    reports[0].name = text; // keeping the message in the first column so it doesn't jump around
    reports[0].text = filename;
    return text;
  }
  function toStringArray(data) {
    return ensureArray(data).filter(item => typeof item === 'string');
  }
}

/** @return {Promise<boolean>} true if confirmed and reverted */
export async function undoImport() {
  if (!await showConfirmation(i18n('confirmUndoImport'))) return false;
  if (state.batchAction[UNDO] === undoImport) state.batchAction[UNDO] = null;
  undoPort.postMessage(true);
  await new Promise(resolveOnUndoMessage);
  return true;
}

function resolveOnUndoMessage(resolve) {
  undoPort.onMessage::listenOnce(resolve);
}
