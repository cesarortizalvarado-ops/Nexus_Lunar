// Fase E: guarda la actividad importada (Google Fit / Health Connect y
// ActivityWatch). Cada fuente llena sus columnas; reimportar el mismo día
// actualiza el valor en lugar de duplicarlo.

import { ERROR_CODES, NexusError } from '../../shared/errors.js';
import { parseActivityWatch, parseFitCsv } from '../../domain/personal/activity-import.js';

export function createActivityImportService({ persistenceService, actionLogService, clock }) {
  const db = () => persistenceService.getDatabase();

  function upsert(fecha, campos, fuente) {
    const cur = db().prepare('SELECT * FROM activity_daily WHERE date = ?').get(fecha);
    const fuentes = new Set(JSON.parse(cur?.sources_json ?? '[]'));
    fuentes.add(fuente);
    const next = { steps: cur?.steps ?? null, active_minutes: cur?.active_minutes ?? null, distance_m: cur?.distance_m ?? null, kcal: cur?.kcal ?? null, computer_minutes: cur?.computer_minutes ?? null, top_apps_json: cur?.top_apps_json ?? null, ...campos };
    db().prepare(`INSERT INTO activity_daily (date, steps, active_minutes, distance_m, kcal, computer_minutes, top_apps_json, sources_json, updated_at)
                  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                  ON CONFLICT(date) DO UPDATE SET steps = excluded.steps, active_minutes = excluded.active_minutes, distance_m = excluded.distance_m,
                    kcal = excluded.kcal, computer_minutes = excluded.computer_minutes, top_apps_json = excluded.top_apps_json,
                    sources_json = excluded.sources_json, updated_at = excluded.updated_at`)
      .run(fecha, next.steps, next.active_minutes, next.distance_m, next.kcal, next.computer_minutes, next.top_apps_json, JSON.stringify([...fuentes]), clock.nowIso());
  }

  function finish(dias, fuente, errores = []) {
    if (dias) actionLogService.recordToolAction({ toolName: `actividad.importar_${fuente}`, summary: `Importaste ${dias} día(s) de actividad (${fuente === 'fit' ? 'pasos y movimiento' : 'tiempo en la computadora'})`, entityType: 'activity_daily', origin: 'USER_DIRECT' });
    return { dias, con_error: errores.length, errores };
  }

  return {
    // R2: un día de actividad que llega del puente (Gemini o Muse)
    recordDay({ fecha, pasos, minutos_activos, kcal } = {}, fuente = 'agente') {
      const campos = {};
      if (pasos !== undefined) campos.steps = pasos;
      if (minutos_activos !== undefined) campos.active_minutes = minutos_activos;
      if (kcal !== undefined) campos.kcal = kcal;
      upsert(fecha, campos, fuente);
      actionLogService.recordToolAction({ toolName: `actividad.${fuente}`, summary: `Llegó de ${fuente === 'gemini' ? 'Gemini' : fuente === 'muse' ? 'Muse' : fuente}: actividad del ${fecha}`, entityType: 'activity_daily', entityId: fecha, origin: 'EXTERNAL_AGENT' });
      return { fecha };
    },

    importFit({ csv } = {}) {
      if (typeof csv !== 'string' || !csv.trim()) throw new NexusError(ERROR_CODES.VALIDATION_ERROR, 'Falta el contenido del CSV.', { field: 'csv' });
      const r = parseFitCsv(csv);
      if (!r.ok) throw new NexusError(ERROR_CODES.VALIDATION_ERROR, r.motivo, { field: 'csv' });
      for (const d of r.dias) {
        const campos = {};
        if (d.pasos !== undefined) campos.steps = d.pasos;
        if (d.minutos_activos !== undefined) campos.active_minutes = d.minutos_activos;
        if (d.distancia_m !== undefined) campos.distance_m = d.distancia_m;
        if (d.kcal !== undefined) campos.kcal = d.kcal;
        upsert(d.fecha, campos, 'google_fit');
      }
      return finish(r.dias.length, 'fit', r.errores);
    },

    importActivityWatch({ json } = {}) {
      let doc;
      try {
        doc = typeof json === 'string' ? JSON.parse(json) : json;
      } catch (err) {
        throw new NexusError(ERROR_CODES.VALIDATION_ERROR, `No es JSON válido: ${err.message}`, { field: 'json' });
      }
      const r = parseActivityWatch(doc, { localDate: (ms) => clock.formatDate(new Date(ms)) });
      if (!r.ok) throw new NexusError(ERROR_CODES.VALIDATION_ERROR, r.motivo, { field: 'json' });
      for (const d of r.dias) upsert(d.fecha, { computer_minutes: d.minutos_computadora, top_apps_json: JSON.stringify(d.apps) }, 'activitywatch');
      return finish(r.dias.length, 'activitywatch');
    },

    list({ desde = null, hasta = null } = {}) {
      const to = hasta || clock.todayDate();
      const d = new Date(`${to}T12:00:00Z`);
      d.setUTCDate(d.getUTCDate() - 13);
      const from = desde || d.toISOString().slice(0, 10);
      return db().prepare('SELECT * FROM activity_daily WHERE date BETWEEN ? AND ? ORDER BY date').all(from, to).map((r) => ({
        fecha: r.date, pasos: r.steps, minutos_activos: r.active_minutes, distancia_m: r.distance_m, kcal: r.kcal,
        minutos_computadora: r.computer_minutes, apps: r.top_apps_json ? JSON.parse(r.top_apps_json) : [], fuentes: JSON.parse(r.sources_json),
      }));
    },
  };
}
