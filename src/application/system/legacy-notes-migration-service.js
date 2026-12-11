// Comando para pasar notas viejas (sueño, comidas, ánimo) al registro del día
// y a lo que pasó. Solo llena huecos: nunca reemplaza datos existentes. Cada
// cambio queda en la bitácora y se puede deshacer.

import { planLegacyMigration } from '../../domain/personal/legacy-notes.js';

export function createLegacyNotesMigrationService({ persistenceService, nightSessionService }) {
  const db = () => persistenceService.getDatabase();

  function read() {
    const memories = db().prepare('SELECT id, summary, content, context_json FROM memory_records WHERE archived_at IS NULL').all();
    const hasMoods = db().prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'mood_entries'").get();
    const moods = hasMoods ? db().prepare('SELECT id, entry_date, mood_score, energy_level, stress_level FROM mood_entries').all() : [];
    const checkins = db().prepare('SELECT * FROM daily_checkins').all();
    const migrated = new Set(
      db().prepare("SELECT json_extract(details_json, '$.migrado_de') AS m FROM reality_entries WHERE json_extract(details_json, '$.migrado_de') IS NOT NULL").all().map((r) => r.m)
    );
    return planLegacyMigration({ memories, moods, checkins, migratedMemoryIds: migrated });
  }

  return {
    preview: read,
    apply() {
      const plan = read();
      for (const c of plan.checkins) nightSessionService.recordCheckin(c.date, c.fields, { origin: 'SYSTEM' });
      for (const m of plan.comidas) {
        nightSessionService.recordReality(m.date, {
          title: m.titulo,
          status: 'completed',
          notes: m.nota,
          details: { comida_fuera: true, momento: m.momento, ...(m.energia_kcal_estimada !== null ? { energia_kcal_estimada: m.energia_kcal_estimada } : {}), migrado_de: m.memory_id },
        }, { origin: 'SYSTEM' });
      }
      return { registros_del_dia: plan.checkins.length, comidas: plan.comidas.length, omitidos: plan.omitidos.length };
    },
  };
}
