// v39 — Planes publicados (bloque C, decisión del 2026-12-12): cada plan
// (día, semana, quincena, mes) se publica UNA sola vez y no se reescribe
// nunca. Aquí queda guardado lo que se publicó, para volver a escribir el
// mismo archivo si falta y para compararlo con lo que pasó de verdad.
// week_plans.approval_origin distingue lo que aprobaste tú de lo que se
// aprobó solo el sábado a las 23:00.

export const migrationV39PublishedPlans = {
  version: 39,
  name: 'published_plans',
  description: 'published_plans (planes publicados una sola vez) y week_plans.approval_origin',
  reversible: false,
  run(db) {
    db.exec(`
      CREATE TABLE IF NOT EXISTS published_plans (
        key TEXT PRIMARY KEY,
        tipo TEXT NOT NULL CHECK(tipo IN ('diario', 'semana', 'quincena', 'mes')),
        desde TEXT NOT NULL,
        hasta TEXT NOT NULL,
        files_json TEXT NOT NULL,
        sha256 TEXT NOT NULL,
        published_at TEXT NOT NULL
      )
    `);
    const cols = new Set(db.prepare('PRAGMA table_info(week_plans)').all().map((c) => c.name));
    if (!cols.has('approval_origin')) db.exec("ALTER TABLE week_plans ADD COLUMN approval_origin TEXT CHECK(approval_origin IS NULL OR approval_origin IN ('USER', 'AUTO'))");
  },
};
