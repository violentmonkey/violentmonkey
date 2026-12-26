import { reactive, ref } from 'vue';
import { getUniqId, i18n } from '@/common';
import { listenOnce } from '@/common/browser';
import { cmdUndoImport, kOrigTag, kTag, RUN_AT_RE } from '@/common/consts';
import { sendCmdDirectly } from '@/common/messaging';
import options from '@/common/options';
import { route, setRoute } from '@/common/router';
import { showConfirmation } from '@/common/ui';
import { ensureArray } from '@/common/util';
import { kOptionsJson, kStorageJson, kUserJs, zipOrUnzip } from '@/common/zip';
import {
  kComment, kDownloadURL, kExclude, kInclude, kMatch, kOrigExclude, kOrigInclude, kOrigMatch,
  processScrollTop, runInBatch,
} from '../../utils';
import { state, UNDO } from '../tab-installed/vars';

let undoPort;
/** Shown above the script list, which can still be used during the import */
export const importStatus = ref(/** @type {?ReturnType<typeof createStatus>} */ null);

const createStatus = total => reactive({
  running: true,
  canUndo: false,
  done: 0,
  total,
  depsDone: 0,
  depsTotal: 0,
  /** @type {{ text: string, name: string, type: string }[]} */
  errors: [],
});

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
 */
export async function startImport(backup, selected) {
  if (route.hash) { // a zip can be dropped on any tab
    processScrollTop(true);
    setRoute('');
  }
  const status = importStatus.value = createStatus(selected.length);
  await runInBatch(importBackup, backup, selected, status);
  status.running = false;
}

async function importBackup(backup, selected, status) {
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
  const uriMap = {};
  const scripts = { ...vm.scripts };
  const values = {};
  const depsPortId = getUniqId();
  chrome.runtime.onConnect.addListener(port => {
    if (port.name !== depsPortId) return;
    port.onMessage.addListener(([, done]) => {
      if (done) ++status.depsDone; else ++status.depsTotal;
      if (status.depsDone === status.depsTotal) port.disconnect();
    });
  });
  // Each import is undone separately, so the previous snapshot of the db is discarded
  state.batchAction[UNDO] = null;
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
  status.canUndo = true;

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
      status.done += 1;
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
    if (uriMap[name]) values[uriMap[name]] = files[filename].data;
    files[filename] = '';
  }
  function report(text, name, type = 'critical') {
    status.errors.push({ text, name, type });
  }
  function toStringArray(data) {
    return ensureArray(data).filter(item => typeof item === 'string');
  }
}

/** Also discards the snapshot of the db, so the import can't be undone anymore */
export function closeImport() {
  importStatus.value = null;
  undoPort?.disconnect();
  undoPort = null;
}

export async function undoImport() {
  if (!await showConfirmation(i18n('confirmUndoImport'))) return;
  importStatus.value.canUndo = false;
  state.batchAction[UNDO] = null; // the db is reverted so there's nothing to undo
  undoPort.postMessage(true);
  await new Promise(resolveOnUndoMessage);
  importStatus.value = null;
}

function resolveOnUndoMessage(resolve) {
  undoPort.onMessage::listenOnce(resolve);
}
