import { h } from 'vue';
import { i18n } from '@/common';
import { showErrorMessage, showModal } from '@/common/ui';
import { store } from '../../utils';
import ExportDialog from './export-dialog';
import { loadBackup } from './import';
import ImportDialog from './import-dialog';
import ImportErrors from './import-errors';

function showDialog(component, props) {
  const modal = showModal(() => h(component, {
    ...props,
    onClose: () => modal.close(),
  }), {
    backdrop: { close: true },
    transition: 'in-out',
  });
}

/** @param {UIScript[]} scripts */
export function showExportDialog(scripts) {
  showDialog(ExportDialog, { scripts });
}

/** @param {File} file */
export async function showImportDialog(file) {
  if (!file || store.batch || document.querySelector('.backup-dialog')) return;
  try {
    const backup = await loadBackup(file);
    if (!backup.scriptTimes.size && !backup.vm.settings) throw i18n('labelNoSearchScripts');
    showDialog(ImportDialog, { backup });
  } catch (err) {
    showErrorMessage(err);
  }
}

/** @param {{ text: string, name: string, type: string }[]} errors */
export function showImportErrors(errors) {
  showDialog(ImportErrors, { errors });
}

export function pickBackup() {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = 'application/zip,.zip'; // the MIME type is for Android
  input.onchange = () => showImportDialog(input.files[0]);
  input.click();
}
