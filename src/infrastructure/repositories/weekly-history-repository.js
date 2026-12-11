// Lectura de plan y realidad de semanas pasadas (tablas v22): solo lectura.
// Lo usa el paso 7 (semana de alivio y aprendizaje, R-09, R-10).

export function createWeeklyHistoryRepository(persistenceService) {
  const db = () => persistenceService.getDatabase();
  return {
    // Registros diarios entre dos fechas (inclusive)
    // Fase D: gastos vigentes por categoría entre dos fechas
    expensesByCategory(fromDate, toDate) {
      return db()
        .prepare(`
          SELECT COALESCE(category, 'sin categoría') AS categoria, SUM(amount_minor) AS total_centavos, COUNT(*) AS movimientos
          FROM financial_transactions
          WHERE transaction_type = 'EXPENSE' AND status = 'POSTED' AND substr(occurred_at, 1, 10) BETWEEN ? AND ?
          GROUP BY categoria ORDER BY total_centavos DESC
        `)
        .all(fromDate, toDate)
        .map((r) => ({ ...r }));
    },

    listWeekPlans(fromWeekStart, toWeekStart) {
      return db().prepare('SELECT week_start, status FROM week_plans WHERE week_start BETWEEN ? AND ? ORDER BY week_start').all(fromWeekStart, toWeekStart).map((r) => ({ ...r }));
    },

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
    // F-4: lo gastado de verdad en una categoría (gastos vigentes, sin anulados)
    sumExpenses(fromDate, toDate, categories) {
      const marks = categories.map(() => '?').join(', ');
      const row = db()
        .prepare(`
          SELECT COALESCE(SUM(amount_minor), 0) AS total, COUNT(*) AS n FROM financial_transactions
          WHERE transaction_type = 'EXPENSE' AND status = 'POSTED'
            AND lower(category) IN (${marks}) AND substr(occurred_at, 1, 10) BETWEEN ? AND ?
        `)
        .get(...categories.map((c) => c.toLowerCase()), fromDate, toDate);
      return { total_centavos: row.total, movimientos: row.n };
    },

    listPlannedWithReality(fromWeekStart, toWeekStart) {
      return db()
        .prepare(`
          SELECT wp.week_start, wi.id AS item_id, wi.kind, wi.title, wi.starts_at, wi.ends_at,
                 wi.priority_tier, wi.source_entity_type, wi.source_entity_id,
                 re.status, re.actual_minutes, re.actual_start,
                 json_extract(re.details_json, '$.causa_externa') AS causa_externa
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
