// Archivo de planes vencidos (decisión del 2026-12-13).
//
// - Un plan se queda en la computadora y en Drive mientras está vigente y un día
//   más. Desde el segundo día tras terminar, se mueve a PlanesVencidos, que está
//   en AsistentePersonal de Drive pero la sincronización ignora: semanas y
//   diarios el lunes, quincenas los días 17 y 2, meses el día 2.
// - Lo mismo con lo que se acumula: diferencias/, acuses/ y procesados/.
// - rclone borra la copia local solo cuando comprobó la subida; la
//   sincronización quita después la copia de la carpeta en Drive.
// - El publicador solo escribe planes vigentes, así que no los vuelve a crear.

import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { weekStartOf } from '../../domain/planning/plan-slots.js';
import { addDaysIso } from '../../domain/planning/periods.js';
import { FILTER_MISSING } from './drive-sync-guard.js';

const MODULE_ID = 'ai_prepared';
export const PLAN_ARCHIVE_REMOTE = 'gdrive:AsistentePersonal/NexusLunar/PlanesVencidos';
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

export function createPlanArchiveService({ publishedPlansRepository, systemRepository, bridgeStatus, clock, syncReady, runRclone = defaultRunRclone }) {
  const conf = () => systemRepository.findModuleById(MODULE_ID)?.configuration?.plan_archive ?? {};
  function save(patch) {
    const mod = systemRepository.findModuleById(MODULE_ID);
    systemRepository.saveModule({ ...mod, configuration: { ...(mod.configuration ?? {}), plan_archive: { ...conf(), ...patch } } });
  }

  // Lo vencido que sigue en la carpeta compartida: { origen, destino } relativos
  function expired(root) {
    const today = clock.formatDate(clock.now());
    const vencido = (fin) => today >= addDaysIso(fin, 2);
    const planes = publishedPlansRepository.list()
      .filter((r) => vencido(endOf(r)))
      .flatMap((r) => Object.keys(publishedPlansRepository.find(r.key).files))
      .map((rel) => ({ origen: `planes/${rel}`, destino: rel }));
    // diferencias/AAAA-MM-DD.md vence por su fecha; acuses y procesados, por la del archivo
    const otros = ['diferencias', 'acuses', 'procesados'].flatMap((carpeta) => {
      const dir = path.join(root, 'NexusLunar', carpeta);
      if (!fs.existsSync(dir)) return [];
      return fs.readdirSync(dir, { withFileTypes: true })
        .filter((e) => e.isFile() && !e.name.startsWith('.') && !e.name.includes('.tmp-'))
        .filter((e) => vencido(/^(\d{4}-\d{2}-\d{2})\.md$/.exec(e.name)?.[1] ?? clock.formatDate(fs.statSync(path.join(dir, e.name)).mtime)))
        .map((e) => ({ origen: `${carpeta}/${e.name}`, destino: `${carpeta}/${e.name}` }));
    });
    return [...planes, ...otros].filter((f) => fs.existsSync(path.join(root, 'NexusLunar', f.origen)));
  }

  return {
    status: () => ({ remoto: PLAN_ARCHIVE_REMOTE, ...conf() }),

    // La llama el servidor cada 15 minutos
    async tick() {
      const { carpeta, disponible } = bridgeStatus();
      if (!carpeta || !disponible) return { movidos: [], motivo: 'No hay carpeta compartida.' };
      if (!syncReady()) return { movidos: [], motivo: FILTER_MISSING };
      const now = clock.now().getTime();
      const last = conf().ultima_tanda;
      if (last && now - Date.parse(last) < BATCH_EVERY_MS) return { movidos: [], motivo: 'La tanda anterior aún no se sincroniza.' };
      const pendientes = expired(carpeta);
      if (!pendientes.length) return { movidos: [] };
      const max = Math.max(1, Math.floor(countFiles(carpeta) * BATCH_SHARE));
      const movidos = [];
      for (const { origen, destino } of pendientes.slice(0, max)) {
        const res = await runRclone(['moveto', path.join(carpeta, 'NexusLunar', origen), `${PLAN_ARCHIVE_REMOTE}/${destino}`]);
        if (!res.ok) {
          save({ ultimo_error: { en: clock.nowIso(), detalle: res.salida || 'rclone no terminó la subida' } });
          return { movidos, motivo: `No se pudo mover a Drive; se reintenta en 15 minutos. ${res.salida ?? ''}`.trim() };
        }
        movidos.push(destino);
        if (movidos.length === 1) save({ ultima_tanda: clock.nowIso(), ultimo_error: null });
      }
      return { movidos, restantes: pendientes.length - movidos.length };
    },
  };
}
