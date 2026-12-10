// v25 — Borrador semanal por versiones y sello inmutable (paso 11a, F1.12;
// R-03, R-04; decisiones S-2 y S-5).
//
// - week_plan_versions: una fila por versión del borrador (qué cambió, quién,
//   entregables y lo que quedó sin espacio).
// - week_plans.constraints_json: restricciones del usuario ("el miércoles nada
//   después de las 20:00").
// - Disparadores: un plan APROBADO o CERRADO no se puede modificar ni borrar,
//   ni sus bloques ni su versión aprobada, aunque algún código lo intente.
//   La única excepción es la purga total del usuario, que marca
//   seal_maintenance dentro de su propia transacción.

const SEAL_OPEN = 'NOT EXISTS (SELECT 1 FROM seal_maintenance)';

export const migrationV25WeekDraftVersionsAndSeal = {
  version: 25,
  name: 'week_draft_versions_and_seal',
  description: 'week_plan_versions, constraints_json y disparadores que protegen el plan sellado',
  reversible: false,
  run(db) {
    const cols = new Set(db.prepare('PRAGMA table_info(week_plans)').all().map((c) => c.name));
    if (!cols.has('constraints_json')) db.exec("ALTER TABLE week_plans ADD COLUMN constraints_json TEXT NOT NULL DEFAULT '[]'");
    db.exec(`
      CREATE TABLE IF NOT EXISTS week_plan_versions (
        week_plan_id TEXT NOT NULL REFERENCES week_plans(id),
        version INTEGER NOT NULL CHECK(version >= 1),
        created_at TEXT NOT NULL,
        origin TEXT NOT NULL,
        change_summary TEXT NOT NULL DEFAULT '',
        deliverables_json TEXT NOT NULL DEFAULT '{}',
        unplaced_json TEXT NOT NULL DEFAULT '[]',
        PRIMARY KEY (week_plan_id, version)
      );

      CREATE TABLE IF NOT EXISTS seal_maintenance (
        reason TEXT NOT NULL,
        started_at TEXT NOT NULL
      );

      CREATE TRIGGER IF NOT EXISTS trg_sealed_plan_no_update
      BEFORE UPDATE ON week_plans
      WHEN OLD.status IN ('APPROVED', 'CLOSED') AND ${SEAL_OPEN} AND (
        NEW.status NOT IN ('APPROVED', 'CLOSED')
        OR NEW.sealed_hash IS NOT OLD.sealed_hash
        OR NEW.sealed_snapshot_json IS NOT OLD.sealed_snapshot_json
        OR NEW.approved_version IS NOT OLD.approved_version
        OR NEW.week_start IS NOT OLD.week_start
      )
      BEGIN SELECT RAISE(ABORT, 'Plan sellado: el plan aprobado no se modifica (R-04).'); END;

      CREATE TRIGGER IF NOT EXISTS trg_sealed_plan_no_delete
      BEFORE DELETE ON week_plans
      WHEN OLD.status IN ('APPROVED', 'CLOSED') AND ${SEAL_OPEN}
      BEGIN SELECT RAISE(ABORT, 'Plan sellado: el plan aprobado no se borra (R-04).'); END;

      CREATE TRIGGER IF NOT EXISTS trg_sealed_items_no_update
      BEFORE UPDATE ON week_items
      WHEN ${SEAL_OPEN} AND EXISTS (
        SELECT 1 FROM week_plans p WHERE p.id = OLD.week_plan_id AND p.status IN ('APPROVED', 'CLOSED') AND p.approved_version = OLD.version
      )
      BEGIN SELECT RAISE(ABORT, 'Plan sellado: sus bloques no se modifican (R-04).'); END;

      CREATE TRIGGER IF NOT EXISTS trg_sealed_items_no_delete
      BEFORE DELETE ON week_items
      WHEN ${SEAL_OPEN} AND EXISTS (
        SELECT 1 FROM week_plans p WHERE p.id = OLD.week_plan_id AND p.status IN ('APPROVED', 'CLOSED') AND p.approved_version = OLD.version
      )
      BEGIN SELECT RAISE(ABORT, 'Plan sellado: sus bloques no se borran (R-04).'); END;

      CREATE TRIGGER IF NOT EXISTS trg_sealed_items_no_insert
      BEFORE INSERT ON week_items
      WHEN ${SEAL_OPEN} AND EXISTS (
        SELECT 1 FROM week_plans p WHERE p.id = NEW.week_plan_id AND p.status IN ('APPROVED', 'CLOSED') AND p.approved_version = NEW.version
      )
      BEGIN SELECT RAISE(ABORT, 'Plan sellado: no se agregan bloques a la versión aprobada (R-04).'); END;

      CREATE TRIGGER IF NOT EXISTS trg_sealed_versions_no_change
      BEFORE UPDATE ON week_plan_versions
      WHEN ${SEAL_OPEN} AND EXISTS (
        SELECT 1 FROM week_plans p WHERE p.id = OLD.week_plan_id AND p.status IN ('APPROVED', 'CLOSED') AND p.approved_version = OLD.version
      )
      BEGIN SELECT RAISE(ABORT, 'Plan sellado: su versión no se modifica (R-04).'); END;
    `);
  },
};
