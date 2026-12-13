// Respaldo semanal a Google Drive (decisión del 2026-12-11).
//
// - Encendido de fábrica; se apaga en Ajustes → Respaldos.
// - Cada vez que se aprueba una semana nueva, Nexus arma el respaldo completo
//   (.tar.gz: base de datos con todos los planes, historial y bitácora).
// - Lo sube con `rclone moveto` a AsistentePersonal/NexusLunar/Respaldos en Drive,
//   una carpeta que la sincronización ignora: no baja a la computadora. rclone
//   borra la copia local solo cuando comprobó que la subida terminó bien.
// - Sin internet, el archivo espera en una sola carpeta conocida
//   (<datos>/respaldo-pendiente/) y se vuelve a intentar cada 15 minutos.
//   Nunca se acumulan: si llega uno nuevo, reemplaza al que esperaba.
// - Nexus nunca guarda respaldos en tu disco más allá de ese único pendiente.

import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { ERROR_CODES, NexusError } from '../../shared/errors.js';
import { FILTER_MISSING } from './drive-sync-guard.js';

const MODULE_ID = 'ai_prepared';
const DEFAULT_REMOTE = 'gdrive:AsistentePersonal/NexusLunar/Respaldos';
// Destino de fábrica anterior (fuera de AsistentePersonal): quien lo tenga guardado pasa al nuevo
const OLD_REMOTE = 'gdrive:NexusLunar-Respaldos';
const inShared = (r) => /(^|[:/])AsistentePersonal(\/|$)/.test(r);
const inDriveOnly = (r) => /(^|[:/])AsistentePersonal\/NexusLunar\/Respaldos(\/|$)/.test(r);
const REMOTE_RE = /^[A-Za-z0-9_.-]+:[^\0]*$/;

function defaultRunRclone(args) {
  return new Promise((resolve) => {
    execFile('rclone', args, { timeout: 30 * 60 * 1000 }, (err, stdout, stderr) => {
      resolve({ ok: !err, code: err?.code ?? 0, salida: String(stderr || stdout || err?.message || '').trim().slice(-500) });
    });
  });
}

export function createDriveBackupService({ systemRepository, backupService, weekPlanRepository, clock, dataDir, syncReady, runRclone = defaultRunRclone }) {
  const pendingDir = path.join(dataDir, 'respaldo-pendiente');
  const conf = () => systemRepository.findModuleById(MODULE_ID)?.configuration?.drive_backup ?? {};
  function save(patch) {
    const mod = systemRepository.findModuleById(MODULE_ID);
    systemRepository.saveModule({ ...mod, configuration: { ...(mod.configuration ?? {}), drive_backup: { ...conf(), ...patch } } });
  }
  const remoteOf = (c) => (c.remoto && c.remoto !== OLD_REMOTE ? c.remoto : DEFAULT_REMOTE);
  const pendingFiles = () => (fs.existsSync(pendingDir) ? fs.readdirSync(pendingDir).filter((f) => f.endsWith('.tar.gz')).sort() : []);
  const latestApprovedWeek = () => weekPlanRepository.listApproved()[0]?.week_start ?? null;

  function makePending(semana) {
    const archive = backupService.createArchive({ reason: `semanal_drive_${semana}` });
    try {
      fs.mkdirSync(pendingDir, { recursive: true });
      // Uno solo: el nuevo reemplaza al que esperaba
      for (const f of pendingFiles()) fs.rmSync(path.join(pendingDir, f), { force: true });
      const name = `nexus-lunar_semana-${semana}_${archive.created_at.slice(0, 10)}.tar.gz`;
      fs.copyFileSync(archive.filePath, path.join(pendingDir, name));
      save({ pendiente: { archivo: name, semana, creado_en: clock.nowIso(), tamano_bytes: archive.size_bytes }, ultima_semana: semana });
      return name;
    } finally {
      backupService.discardArchive(archive.workId);
    }
  }

  async function upload() {
    const [name] = pendingFiles().slice(-1);
    if (!name) return { subido: false, motivo: 'No hay respaldo pendiente.' };
    const c = conf();
    const remote = remoteOf(c).replace(/\/+$/, '');
    if (inShared(remote) && !syncReady()) {
      save({ ultimo_error: { en: clock.nowIso(), detalle: FILTER_MISSING } });
      return { subido: false, motivo: FILTER_MISSING };
    }
    const local = path.join(pendingDir, name);
    const res = await runRclone(['moveto', local, `${remote}/${name}`]);
    if (res.ok && !fs.existsSync(local)) {
      save({ pendiente: null, ultimo_subido: { archivo: name, semana: c.pendiente?.semana ?? null, en: clock.nowIso(), destino: remote }, ultimo_error: null });
      return { subido: true, archivo: name, destino: remote };
    }
    save({ ultimo_error: { en: clock.nowIso(), detalle: res.salida || 'rclone no terminó la subida' } });
    return { subido: false, motivo: `No se pudo subir a Drive; se vuelve a intentar en 15 minutos. ${res.salida ?? ''}`.trim() };
  }

  return {
    status() {
      const c = conf();
      return {
        activo: Boolean(c.activo),
        remoto: remoteOf(c),
        ultima_semana_respaldada: c.ultima_semana ?? null,
        pendiente: pendingFiles().length ? { ...(c.pendiente ?? {}), archivo: pendingFiles().slice(-1)[0], carpeta: pendingDir } : null,
        ultimo_subido: c.ultimo_subido ?? null,
        ultimo_error: c.ultimo_error ?? null,
      };
    },

    configure({ activo, remoto } = {}) {
      const patch = {};
      if (activo !== undefined) patch.activo = Boolean(activo);
      if (remoto !== undefined) {
        const r = String(remoto).trim();
        if (!REMOTE_RE.test(r)) throw new NexusError(ERROR_CODES.VALIDATION_ERROR, 'El destino debe tener la forma remoto:carpeta, por ejemplo gdrive:AsistentePersonal/NexusLunar/Respaldos.', { field: 'remoto' });
        if (inShared(r) && !inDriveOnly(r)) {
          throw new NexusError(ERROR_CODES.VALIDATION_ERROR, 'Dentro de AsistentePersonal el respaldo solo puede ir en NexusLunar/Respaldos: las demás carpetas se sincronizan con tu computadora.', { field: 'remoto' });
        }
        patch.remoto = r;
      }
      // Al activarlo, la semana aprobada actual cuenta como punto de partida
      if (patch.activo && !conf().activo && conf().ultima_semana === undefined) patch.ultima_semana = null;
      save(patch);
      return this.status();
    },

    // Encendido de fábrica: solo si nunca se ha encendido ni apagado
    applyDefault() {
      if (conf().activo !== undefined) return false;
      save({ activo: true });
      return true;
    },

    // La llama el servidor cada 15 minutos (y el botón "Respaldar a Drive ahora")
    async tick({ forzar = false } = {}) {
      const c = conf();
      if (!c.activo && !forzar) return { hecho: false, motivo: 'El respaldo semanal a Drive está apagado.' };
      const semana = latestApprovedWeek();
      let creado = null;
      if (semana && (forzar || !c.ultima_semana || semana > c.ultima_semana)) creado = makePending(semana);
      else if (forzar && !semana) creado = makePending(clock.nowIso().slice(0, 10));
      if (!pendingFiles().length) return { hecho: false, motivo: 'No hay semana aprobada nueva que respaldar.' };
      const r = await upload();
      return { hecho: r.subido, creado, ...r };
    },
  };
}
