// Lectura y escritura de la capa "plan del día" y "realidad" (tablas v22)
// para la sesión nocturna (paso 9). El plan aprobado solo se lee: nunca cambia.

import { randomUUID } from 'node:crypto';

const parse = (json, fallback) => {
  try {
    return json ? JSON.parse(json) : fallback;
  } catch {
    return fallback;
  }
};

function hydrateItem(row) {
  return { ...row, details: parse(row.details_json, {}) };
}

function hydrateAdjustment(row) {
  return { ...row, new_values: parse(row.new_values_json, {}) };
}

function hydrateReality(row) {
  return { ...row, details: parse(row.details_json, {}) };
}

export function createNightRepository(persistenceService) {
  const db = () => persistenceService.getDatabase();

  return {
    // Plan aprobado (o cerrado) que contiene la fecha
    findApprovedPlanForDate(date) {
      return db()
        .prepare(`
          SELECT * FROM week_plans
          WHERE status IN ('APPROVED', 'CLOSED') AND week_start <= ? AND date(week_start, '+6 days') >= ?
          ORDER BY week_start DESC LIMIT 1
        `)
        .get(date, date) ?? null;
    },

    listApprovedItemsForDate(plan, date) {
      if (!plan) return [];
      return db()
        .prepare(`
          SELECT * FROM week_items
          WHERE week_plan_id = ? AND version = ? AND substr(starts_at, 1, 10) = ?
          ORDER BY starts_at, id
        `)
        .all(plan.id, plan.approved_version ?? plan.current_version, date)
        .map(hydrateItem);
    },

    // Ajustes que tocan un día: los de sus bloques y los agregados para ese día
    listAdjustmentsForDate(plan, date) {
      if (!plan) return [];
      return db()
        .prepare(`
          SELECT a.* FROM day_adjustments a
          LEFT JOIN week_items wi ON wi.id = a.target_item_id
          WHERE a.week_plan_id = ?
            AND (substr(wi.starts_at, 1, 10) = ? OR (a.target_item_id IS NULL AND substr(json_extract(a.new_values_json, '$.starts_at'), 1, 10) = ?))
          ORDER BY a.created_at, a.rowid
        `)
        .all(plan.id, date, date)
        .map(hydrateAdjustment);
    },

    findAdjustment(id) {
      const row = db().prepare('SELECT * FROM day_adjustments WHERE id = ?').get(id);
      return row ? hydrateAdjustment(row) : null;
    },

    insertAdjustment(adj) {
      const id = adj.id ?? randomUUID();
      db().prepare(`
        INSERT INTO day_adjustments (id, week_plan_id, target_item_id, change_type, new_values_json, reason, origin, status, action_log_id, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, 'PLANNED', ?, ?)
      `).run(id, adj.week_plan_id, adj.target_item_id ?? null, adj.change_type, JSON.stringify(adj.new_values ?? {}), adj.reason ?? '', adj.origin, adj.action_log_id ?? null, adj.created_at);
      return id;
    },

    // O-45: cambios de rutina por molestia todavía pendientes en días posteriores
    listPlannedReplacementsAfter(date) {
      return db()
        .prepare(`
          SELECT a.* FROM day_adjustments a JOIN week_items wi ON wi.id = a.target_item_id
          WHERE a.status = 'PLANNED' AND a.change_type = 'REPLACE' AND substr(wi.starts_at, 1, 10) > ?
          ORDER BY wi.starts_at
        `)
        .all(date)
        .map(hydrateAdjustment);
    },

    setAdjustmentStatus(id, status, at) {
      db().prepare('UPDATE day_adjustments SET status = ?, resolved_at = ? WHERE id = ?').run(status, at, id);
    },

    listRealitiesForDate(date) {
      return db().prepare('SELECT * FROM reality_entries WHERE occurred_on = ? ORDER BY recorded_at, rowid').all(date).map(hydrateReality);
    },

    // F-2: realidades de varios días con el tipo y detalles del bloque (si tenían)
    listRealitiesWithItems(from, to) {
      return db()
        .prepare(`
          SELECT re.*, wi.kind AS item_kind, wi.details_json AS item_details_json
          FROM reality_entries re LEFT JOIN week_items wi ON wi.id = re.item_id
          WHERE re.occurred_on BETWEEN ? AND ?
          ORDER BY re.occurred_on, re.recorded_at, re.rowid
        `)
        .all(from, to)
        .map((row) => ({ ...hydrateReality(row), item_details: parse(row.item_details_json, {}) }));
    },

    // F-2: metas de comida guardadas en la versión aprobada
    findApprovedDeliverables(plan) {
      if (!plan) return null;
      const row = db()
        .prepare('SELECT deliverables_json FROM week_plan_versions WHERE week_plan_id = ? AND version = ?')
        .get(plan.id, plan.approved_version ?? plan.current_version);
      return parse(row?.deliverables_json, null);
    },

    findRealityForItem(itemId) {
      const row = db().prepare('SELECT * FROM reality_entries WHERE item_id = ? ORDER BY recorded_at DESC, rowid DESC LIMIT 1').get(itemId);
      return row ? hydrateReality(row) : null;
    },

    // F-1: menú del día según la versión aprobada (sellada) del plan
    findApprovedMenuDay(plan, date) {
      if (!plan) return null;
      const row = db()
        .prepare('SELECT deliverables_json FROM week_plan_versions WHERE week_plan_id = ? AND version = ?')
        .get(plan.id, plan.approved_version ?? plan.current_version);
      const menu = parse(row?.deliverables_json, {})?.menu ?? [];
      return menu.find((d) => d.fecha === date) ?? null;
    },

    listMealRealitiesForDate(date) {
      return db()
        .prepare("SELECT * FROM reality_entries WHERE occurred_on = ? AND json_extract(details_json, '$.comida.momento') IS NOT NULL ORDER BY recorded_at, rowid")
        .all(date)
        .map(hydrateReality);
    },

    listRejectionRealities() {
      return db()
        .prepare("SELECT * FROM reality_entries WHERE json_extract(details_json, '$.rechazo.receta') IS NOT NULL ORDER BY occurred_on")
        .all()
        .map(hydrateReality);
    },

    insertReality(r) {
      db().prepare(`
        INSERT INTO reality_entries (id, week_plan_id, item_id, occurred_on, status, actual_start, actual_minutes, reason, notes, origin, recorded_at, details_json)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(r.id, r.week_plan_id ?? null, r.item_id ?? null, r.occurred_on, r.status, r.actual_start ?? null, r.actual_minutes ?? null,
        r.reason ?? null, r.notes ?? null, r.origin, r.recorded_at, JSON.stringify(r.details ?? {}));
    },

    updateReality(r) {
      db().prepare(`
        UPDATE reality_entries SET status = ?, actual_start = ?, actual_minutes = ?, reason = ?, notes = ?, origin = ?, recorded_at = ?, details_json = ?
        WHERE id = ?
      `).run(r.status, r.actual_start ?? null, r.actual_minutes ?? null, r.reason ?? null, r.notes ?? null, r.origin, r.recorded_at, JSON.stringify(r.details ?? {}), r.id);
    },

    listCheckins(from, to) {
      return db().prepare('SELECT * FROM daily_checkins WHERE date BETWEEN ? AND ? ORDER BY date').all(from, to);
    },

    findCheckin(date) {
      return db().prepare('SELECT * FROM daily_checkins WHERE date = ?').get(date) ?? null;
    },

    upsertCheckin(row) {
      const cols = ['date', 'sleep_hours', 'sleep_quality', 'mood', 'energy', 'stress', 'body_weight_kg', 'pain_notes', 'night_summary', 'morning_brief_json', 'origin', 'updated_at'];
      const exists = this.findCheckin(row.date);
      if (exists) {
        const set = cols.filter((c) => c !== 'date');
        db().prepare(`UPDATE daily_checkins SET ${set.map((c) => `${c} = ?`).join(', ')} WHERE date = ?`).run(...set.map((c) => row[c] ?? null), row.date);
      } else {
        db().prepare(`INSERT INTO daily_checkins (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`).run(...cols.map((c) => row[c] ?? null));
      }
    },

    readProfile() {
      const row = db().prepare("SELECT profile_json FROM specialized_spaces_profile WHERE id = 'default'").get();
      return row ? parse(row.profile_json, {}) : null;
    },

    writeProfile(profile, at) {
      const exists = db().prepare("SELECT 1 FROM specialized_spaces_profile WHERE id = 'default'").get();
      if (exists) {
        db().prepare("UPDATE specialized_spaces_profile SET profile_json = ?, updated_at = ? WHERE id = 'default'").run(JSON.stringify(profile), at);
      } else {
        db().prepare("INSERT INTO specialized_spaces_profile (id, profile_json, updated_at) VALUES ('default', ?, ?)").run(JSON.stringify(profile), at);
      }
    },
  };
}
