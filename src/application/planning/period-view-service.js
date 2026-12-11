// Fase D: vistas de mes y quincena calculadas desde las semanas. Un periodo
// que ya terminó se archiva una vez, con huella SHA-256, y desde entonces se
// lee del archivo (no cambia aunque después se edite algo).

import { createHash } from 'node:crypto';
import { ERROR_CODES, NexusError } from '../../shared/errors.js';
import { DEFAULT_PAYDAYS, periodBounds, summarizePeriod, validatePaydays, weekStartsCovering } from '../../domain/planning/periods.js';

const MODULE_ID = 'finance';

export function createPeriodViewService({ persistenceService, systemRepository, weeklyHistoryRepository, nightSessionService, datedActionsService, clock }) {
  const db = () => persistenceService.getDatabase();

  function paydays() {
    return systemRepository.findModuleById(MODULE_ID)?.configuration?.paydays ?? [...DEFAULT_PAYDAYS];
  }

  function compute(bounds) {
    const weeks = weekStartsCovering(bounds.desde, bounds.hasta);
    const semanas = weeklyHistoryRepository.listWeekPlans(weeks[0], weeks.at(-1));
    const bloques = weeklyHistoryRepository.listPlannedWithReality(weeks[0], weeks.at(-1));
    const checkins = weeklyHistoryRepository.listCheckins(bounds.desde, bounds.hasta);
    const gastos = weeklyHistoryRepository.expensesByCategory(bounds.desde, bounds.hasta);
    const acciones = datedActionsService ? weeks.flatMap((w) => datedActionsService.planWeek(w).acciones ?? []) : [];
    const energia = [];
    const hoy = clock.todayDate();
    for (const s of semanas) {
      for (let i = 0; i < 7; i += 1) {
        const d = new Date(`${s.week_start}T12:00:00Z`);
        d.setUTCDate(d.getUTCDate() + i);
        const fecha = d.toISOString().slice(0, 10);
        if (fecha < bounds.desde || fecha > bounds.hasta || fecha > hoy) continue;
        const r = nightSessionService.realDay(fecha);
        energia.push({ fecha, estado: r?.libro?.energia_kcal?.estado ?? null });
      }
    }
    return summarizePeriod({ bounds, semanas, bloques, checkins, gastos, acciones, energia });
  }

  function findArchive(clave) {
    const row = db().prepare('SELECT * FROM period_archives WHERE clave = ?').get(clave);
    return row ? { ...JSON.parse(row.resumen_json), archivado: { en: row.archived_at, sha256: row.sha256 } } : null;
  }

  function archive(resumen) {
    const json = JSON.stringify(resumen);
    const sha = createHash('sha256').update(json).digest('hex');
    db().prepare('INSERT OR IGNORE INTO period_archives (clave, tipo, desde, hasta, resumen_json, sha256, archived_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(resumen.clave, resumen.tipo, resumen.desde, resumen.hasta, json, sha, clock.nowIso());
    return findArchive(resumen.clave);
  }

  return {
    paydays,

    setPaydays(list) {
      const errs = validatePaydays(list);
      if (errs.length) throw new NexusError(ERROR_CODES.VALIDATION_ERROR, errs.join(' '), { field: 'paydays' });
      const mod = systemRepository.findModuleById(MODULE_ID);
      if (!mod) throw new NexusError(ERROR_CODES.SERVICE_UNAVAILABLE, 'Módulo de finanzas no registrado.');
      systemRepository.saveModule({ ...mod, configuration: { ...(mod.configuration ?? {}), paydays: list } });
      return { paydays: list };
    },

    // tipo: 'mes' | 'quincena'; fecha: cualquier día del periodo (por defecto hoy)
    getPeriod({ tipo = 'mes', fecha = null } = {}) {
      const date = fecha || clock.todayDate();
      let bounds;
      try {
        bounds = periodBounds(tipo, date, paydays());
      } catch (err) {
        throw new NexusError(ERROR_CODES.VALIDATION_ERROR, err.message, { field: 'tipo' });
      }
      const archivado = findArchive(bounds.clave);
      if (archivado) return archivado;
      const resumen = compute(bounds);
      // Terminó (el último día ya pasó): se archiva tal como quedó
      if (bounds.hasta < clock.todayDate()) return archive(resumen);
      return { ...resumen, archivado: null, en_curso: true };
    },

    verifyArchive(clave) {
      const row = db().prepare('SELECT resumen_json, sha256 FROM period_archives WHERE clave = ?').get(clave);
      if (!row) return { clave, archivado: false };
      return { clave, archivado: true, integro: createHash('sha256').update(row.resumen_json).digest('hex') === row.sha256 };
    },
  };
}
