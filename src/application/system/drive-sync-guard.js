// Las carpetas que viven solo en Drive están dentro de AsistentePersonal, que se
// sincroniza con la computadora. Antes de mandar algo ahí, Nexus comprueba que la
// sincronización instalada las ignora; si no, bajaría todo de vuelta.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const DRIVE_ONLY_FILTERS = Object.freeze(['- /NexusLunar/PlanesVencidos/**', '- /NexusLunar/Respaldos/**']);
export const FILTER_MISSING = 'Falta instalar el filtro de sincronización: corre docs/integraciones/rclone/instalar.sh.';

export function syncIgnoresDriveOnlyFolders(home = os.homedir()) {
  try {
    const unit = fs.readFileSync(path.join(home, '.config', 'systemd', 'user', 'nexus-drive-sync.service'), 'utf8');
    const match = /--filters-file[ =](\S+)/.exec(unit);
    if (!match) return false;
    const lines = fs.readFileSync(match[1].replace('%h', home), 'utf8').split('\n').map((l) => l.trim());
    return DRIVE_ONLY_FILTERS.every((f) => lines.includes(f));
  } catch {
    return false;
  }
}
