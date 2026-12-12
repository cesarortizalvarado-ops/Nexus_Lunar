// Planes semanales por versiones (tablas v22 + v25). Cada versión guarda sus
// bloques completos. El id de un bloque en la base incluye semana y versión
// (week_items.id es único en toda la tabla); su "clave" lógica, estable entre
// versiones, va en details.clave.

const parse = (json, fallback) => {
  try {
    return json ? JSON.parse(json) : fallback;
  } catch {
    return fallback;
  }
};

export function dbItemId(weekStart, version, key) {
  return `${weekStart}:v${version}:${key}`;
}

function hydrateItem(row) {
  const details = parse(row.details_json, {});
  const { clave, ...rest } = details;
  return {
    id: clave ?? row.id,
    db_id: row.id,
    kind: row.kind,
    title: row.title,
    starts_at: row.starts_at,
    ends_at: row.ends_at,
    priority_tier: row.priority_tier,
    flexibility: row.flexibility,
    source_area: row.source_area,
    source_entity_type: row.source_entity_type,
    source_entity_id: row.source_entity_id,
    details: rest,
    explanation: row.explanation,
  };
}

function hydratePlan(row) {
  if (!row) return null;
  return { ...row, constraints: parse(row.constraints_json, []), load_reasons: parse(row.load_reasons_json, []) };
}

export function createWeekPlanRepository(persistenceService) {
  const db = () => persistenceService.getDatabase();
  return {
    findByWeekStart(weekStart) {
      return hydratePlan(db().prepare('SELECT * FROM week_plans WHERE week_start = ?').get(weekStart));
    },

    // O-28: semanas aprobadas (las que reemplazan a las "baselines" del motor anterior)
    listApproved() {
      return db().prepare("SELECT * FROM week_plans WHERE status IN ('APPROVED', 'CLOSED') ORDER BY week_start DESC").all().map(hydratePlan);
    },

    findById(id) {
      return hydratePlan(db().prepare('SELECT * FROM week_plans WHERE id = ?').get(id));
    },

    createPlan({ id, weekStart, timezone, at }) {
      db().prepare(`
        INSERT INTO week_plans (id, week_start, timezone, status, current_version, created_at, updated_at)
        VALUES (?, ?, ?, 'DRAFT', 0, ?, ?)
      `).run(id, weekStart, timezone, at, at);
    },

    // Guarda una versión completa del borrador y la deja como actual
    saveVersion(plan, { version, items, origin, summary, deliverables, unplaced, load, at }) {
      const ins = db().prepare(`
        INSERT INTO week_items (id, week_plan_id, version, kind, title, starts_at, ends_at, priority_tier, flexibility,
          source_area, source_entity_type, source_entity_id, details_json, explanation)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const it of items) {
        ins.run(
          dbItemId(plan.week_start, version, it.id), plan.id, version, it.kind, it.title, it.starts_at, it.ends_at,
          it.priority_tier ?? 'OPTIONAL', it.flexibility ?? 'FLEXIBLE', it.source_area ?? null, it.source_entity_type ?? null,
          it.source_entity_id === undefined || it.source_entity_id === null ? null : String(it.source_entity_id),
          JSON.stringify({ ...(it.details ?? {}), clave: it.id }), it.explanation ?? ''
        );
      }
      db().prepare(`
        INSERT INTO week_plan_versions (week_plan_id, version, created_at, origin, change_summary, deliverables_json, unplaced_json)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(plan.id, version, at, origin, summary ?? '', JSON.stringify(deliverables ?? {}), JSON.stringify(unplaced ?? []));
      db().prepare(`
        UPDATE week_plans SET current_version = ?, load_factor = ?, load_reasons_json = ?, updated_at = ? WHERE id = ?
      `).run(version, load?.factor ?? null, JSON.stringify(load?.reasons ?? []), at, plan.id);
    },

    listItems(planId, version) {
      return db().prepare('SELECT * FROM week_items WHERE week_plan_id = ? AND version = ? ORDER BY starts_at, id').all(planId, version).map(hydrateItem);
    },

    getVersion(planId, version) {
      const row = db().prepare('SELECT * FROM week_plan_versions WHERE week_plan_id = ? AND version = ?').get(planId, version);
      return row ? { ...row, deliverables: parse(row.deliverables_json, {}), unplaced: parse(row.unplaced_json, []) } : null;
    },

    listVersions(planId) {
      return db().prepare('SELECT week_plan_id, version, created_at, origin, change_summary FROM week_plan_versions WHERE week_plan_id = ? ORDER BY version').all(planId);
    },

    setConstraints(planId, constraints, at) {
      db().prepare('UPDATE week_plans SET constraints_json = ?, updated_at = ? WHERE id = ?').run(JSON.stringify(constraints), at, planId);
    },

    approve(planId, { version, hash, snapshotJson, at, origin = 'USER' }) {
      db().prepare(`
        UPDATE week_plans SET status = 'APPROVED', approved_version = ?, approved_at = ?, sealed_hash = ?, sealed_snapshot_json = ?, updated_at = ?, approval_origin = ?
        WHERE id = ? AND status = 'DRAFT'
      `).run(version, at, hash, snapshotJson, at, origin, planId);
    },
  };
}
