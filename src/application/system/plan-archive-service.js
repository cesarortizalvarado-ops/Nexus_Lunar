// Archivo de planes vencidos (decisión del 2026-12-13).
//
// - Un plan se queda en la computadora y en Drive mientras está vigente y un día
//   más. Desde el segundo día tras terminar, se mueve a una carpeta que solo
//   está en Drive (fuera de AsistentePersonal): semanas el lunes, quincenas los
//   días 17 y 2, meses el día 2. Los planes diarios se van con su semana.
// - rclone borra la copia local solo cuando comprobó la subida; la
//   sincronización quita después la copia de AsistentePersonal en Drive.
// - El publicador solo escribe planes vigentes, así que no los vuelve a crear.

import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { weekStartOf } from '../../domain/planning/plan-slots.js';
import { addDaysIso } from '../../domain/planning/periods.js';

const MODULE_ID = 'ai_prepared';
export const PLAN_ARCHIVE_REMOTE = 'gdrive:NexusLunar-Historial';
// bisync se detiene si una pasada borra más de la mitad de los archivos: se mueve
// como mucho la quinta parte en cada tanda, y una tanda por pasada de bisync (1 h).
const BATCH_SHARE = 0.2;
const BATCH_EVERY_MS = 65 * 60 * 1000;

// Último día de vigencia de un plan publicado (el diario vive lo que su semana)
const endOf = (row) => (row.tipo === 'diario' ? addDaysIso(weekStartOf(row.desde), 6) : row.hasta);

function defaultRunRclone(args) {
  return new Promise((resolve) => {
    execFile('rclone', args, { timeout: 5 * 60 * 1000 }, (err, stdout, stderr) => {
      resolve({ ok: !err, salida: String(stderr || stdout || err?.message || '').trim().slice(-500) });
    });
  });
}

function countFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true })
    .reduce((n, e) => n + (e.isDirectory() ? countFiles(path.join(dir, e.name)) : 1), 0);
}

export function createPlanArchiveService({ publishedPlansRepository, systemRepository, bridgeStatus, clock, runRclone = defaultRunRclone }) {
  const conf = () => systemRepository.findModuleById(MODULE_ID)?.configuration?.plan_archive ?? {};
  function save(patch) {
    const mod = systemRepository.findModuleById(MODULE_ID);
    systemRepository.saveModule({ ...mod, configuration: { ...(mod.configuration ?? {}), plan_archive: { ...conf(), ...patch } } });
  }

  // Archivos de planes vencidos que siguen en la carpeta compartida
  function expired(root) {
    const today = clock.formatDate(clock.now());
    return publishedPlansRepository.list()
      .filter((r) => today >= addDaysIso(endOf(r), 2))
      .flatMap((r) => Object.keys(publishedPlansRepository.find(r.key).files))
      .filter((rel) => fs.existsSync(path.join(root, 'NexusLunar', 'planes', rel)));
  }

  return {
    status: () => ({ remoto: PLAN_ARCHIVE_REMOTE, ...conf() }),

    // La llama el servidor cada 15 minutos
    async tick() {
      const { carpeta, disponible } = bridgeStatus();
      if (!carpeta || !disponible) return { movidos: [], motivo: 'No hay carpeta compartida.' };
      const now = clock.now().getTime();
      const last = conf().ultima_tanda;
      if (last && now - Date.parse(last) < BATCH_EVERY_MS) return { movidos: [], motivo: 'La tanda anterior aún no se sincroniza.' };
      const pendientes = expired(carpeta);
      if (!pendientes.length) return { movidos: [] };
      const max = Math.max(1, Math.floor(countFiles(carpeta) * BATCH_SHARE));
      const movidos = [];
      for (const rel of pendientes.slice(0, max)) {
        const res = await runRclone(['moveto', path.join(carpeta, 'NexusLunar', 'planes', rel), `${PLAN_ARCHIVE_REMOTE}/planes/${rel}`]);
        if (!res.ok) {
          save({ ultimo_error: { en: clock.nowIso(), detalle: res.salida || 'rclone no terminó la subida' } });
          return { movidos, motivo: `No se pudo mover a Drive; se reintenta en 15 minutos. ${res.salida ?? ''}`.trim() };
        }
        movidos.push(rel);
        if (movidos.length === 1) save({ ultima_tanda: clock.nowIso(), ultimo_error: null });
      }
      return { movidos, restantes: pendientes.length - movidos.length };
    },
  };
}
