// v42 — Quincena y mes fijos al crearse (decisión del 2026-12-13) y montos
// estimados o confirmados. Aquí queda el plan tal como se creó; lo que cambie
// después se muestra como aviso, sin reescribirlo.

export const migrationV42PeriodPlansEstimates = {
  version: 42,
  name: 'period_plans_estimates',
  description: 'period_plans (plan fijo de cada quincena y mes) y financial_commitments.amount_estimated',
  reversible: false,
  run(db) {
    db.exec(`
      CREATE TABLE IF NOT EXISTS period_plans (
        clave TEXT PRIMARY KEY,
        tipo TEXT NOT NULL CHECK(tipo IN ('mes','quincena')),
        desde TEXT NOT NULL,
        hasta TEXT NOT NULL,
        plan_json TEXT NOT NULL,
        sha256 TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
      CREATE TRIGGER IF NOT EXISTS period_plans_no_update
        BEFORE UPDATE ON period_plans
        BEGIN SELECT RAISE(ABORT, 'Un plan de periodo no se modifica.'); END;
    `);
    const cols = new Set(db.prepare('PRAGMA table_info(financial_commitments)').all().map((c) => c.name));
    if (!cols.has('amount_estimated')) db.exec('ALTER TABLE financial_commitments ADD COLUMN amount_estimated INTEGER NOT NULL DEFAULT 0');
  },
};
