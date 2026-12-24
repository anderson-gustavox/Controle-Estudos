// Baixar a cópia de segurança em arquivo (menu da conta e antes de atualizar o edital).

import { exportBackup } from './store.js';
import { toast } from './ui.js';
import { downloadBlob, todayISO } from './utils.js';

export function baixarBackup() {
  downloadBlob(new Blob([exportBackup()], { type: 'application/json' }), `zera-edital-backup-${todayISO()}.json`);
  toast('Backup exportado.');
}
