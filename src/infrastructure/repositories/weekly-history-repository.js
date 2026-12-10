// Lectura de plan y realidad de semanas pasadas (tablas v22): solo lectura.
// Lo usa el paso 7 (semana de alivio y aprendizaje, R-09, R-10).

export function createWeeklyHistoryRepository(persistenceService) {
  const db = () => persistenceService.getDatabase();
  return {
    // Registros diarios entre dos fechas (inclusive)
    listCheckins(from, to) {
      return db()
        .prepare('SELECT date, sleep_hours, sleep_quality, mood, energy, stress FROM daily_checkins WHERE date BETWEEN ? AND ? ORDER BY date')
        .all(from, to);
    },

    // Registros diarios completos (pesos y molestias) entre dos fechas
    listCheckinsFull(from, to) {
      return db().prepare('SELECT * FROM daily_checkins WHERE date BETWEEN ? AND ? ORDER BY date').all(from, to);
    },

    // Bloques de la versión aprobada de cada semana APPROVED o CLOSED que
    // empieza entre dos fechas, con su realidad (si la hay).
    listPlannedWithReality(fromWeekStart, toWeekStart) {
      return db()
        .prepare(`
          SELECT wp.week_start, wi.id AS item_id, wi.kind, wi.title, wi.starts_at, wi.ends_at,
                 wi.priority_tier, wi.source_entity_type, wi.source_entity_id,
                 re.status, re.actual_minutes, re.actual_start
          FROM week_plans wp
          JOIN week_items wi ON wi.week_plan_id = wp.id
                            AND wi.version = COALESCE(wp.approved_version, wp.current_version)
          LEFT JOIN reality_entries re ON re.item_id = wi.id
          WHERE wp.status IN ('APPROVED', 'CLOSED') AND wp.week_start BETWEEN ? AND ?
          ORDER BY wi.starts_at, wi.id
        `)
        .all(fromWeekStart, toWeekStart);
    },
  };
}
