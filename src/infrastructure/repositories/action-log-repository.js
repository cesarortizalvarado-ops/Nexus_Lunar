// Bitácora de acciones (action_log) y papelera (trash_items): v22 + v24.
// También sabe leer y reponer filas de las entidades que se pueden deshacer
// (L-2). Agregar una entidad = agregar su tabla y su llave aquí.

import { randomUUID } from 'node:crypto';

export const UNDOABLE_ENTITIES = Object.freeze({
  reality_entry: { table: 'reality_entries', key: 'id', label: 'registro de lo que pasó' },
  daily_check: { table: 'daily_checks', key: 'id', label: 'check propio' },
  check_answer: { table: 'check_answers', key: 'id', label: 'respuesta de un check' },
  questionnaire_answer: { table: 'questionnaire_answers', key: 'id', label: 'cuestionario contestado' },
  daily_checkin: { table: 'daily_checkins', key: 'date', label: 'registro del día' },
  personal_profile: { table: 'specialized_spaces_profile', key: 'id', label: 'perfil (gustos y datos personales)' },
  goal: { table: 'goals', key: 'id', label: 'meta' },
  habit: { table: 'nl_habits', key: 'id', label: 'hábito' },
  habit_occurrence: { table: 'nl_habit_occurrences', key: 'id', label: 'marca de un hábito' },
  task: { table: 'personal_tasks', key: 'id', label: 'tarea' },
  project: { table: 'personal_projects', key: 'id', label: 'proyecto' },
  important_date: { table: 'important_dates', key: 'id', label: 'fecha importante' },
  day_adjustment: { table: 'day_adjustments', key: 'id', label: 'ajuste del plan del día' },
  food_product_link: { table: 'food_product_links', key: 'id', label: 'enlace alimento ↔ producto' },
});

function hydrate(row) {
  if (!row) return null;
  return {
    ...row,
    before: row.before_json ? JSON.parse(row.before_json) : null,
    after: row.after_json ? JSON.parse(row.after_json) : null,
    mention_replay: row.mention_replay_json ? JSON.parse(row.mention_replay_json) : null,
    compensation_payload: row.compensation_payload_json ? JSON.parse(row.compensation_payload_json) : null,
    undoable: row.undoable === 1,
  };
}

export function createActionLogRepository(persistenceService) {
  const db = () => persistenceService.getDatabase();
  const columnsCache = new Map();

  function columnsOf(table) {
    if (!columnsCache.has(table)) {
      columnsCache.set(table, db().prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name));
    }
    return columnsCache.get(table);
  }

  function entity(entityType) {
    return UNDOABLE_ENTITIES[entityType] ?? null;
  }

  return {
    columnsOf,
    entity,

    readRow(entityType, entityId) {
      const e = entity(entityType);
      if (!e || entityId === null || entityId === undefined) return null;
      return db().prepare(`SELECT * FROM ${e.table} WHERE ${e.key} = ?`).get(entityId) ?? null;
    },

    insertRow(entityType, row) {
      const e = entity(entityType);
      const cols = columnsOf(e.table).filter((c) => Object.hasOwn(row, c));
      db().prepare(`INSERT INTO ${e.table} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`).run(...cols.map((c) => row[c]));
    },

    // UPDATE (no REPLACE): REPLACE borra la fila y dispararía borrados en cascada
    updateRow(entityType, row) {
      const e = entity(entityType);
      const cols = columnsOf(e.table).filter((c) => c !== e.key && Object.hasOwn(row, c));
      db().prepare(`UPDATE ${e.table} SET ${cols.map((c) => `${c} = ?`).join(', ')} WHERE ${e.key} = ?`).run(...cols.map((c) => row[c]), row[e.key]);
    },

    deleteRow(entityType, entityId) {
      const e = entity(entityType);
      db().prepare(`DELETE FROM ${e.table} WHERE ${e.key} = ?`).run(entityId);
    },

    // Segundo cambio que va en la misma línea (p. ej. la marca de un hábito)
    setCompanion(id, payload) {
      db().prepare('UPDATE action_log SET compensation_payload_json = ? WHERE id = ?').run(JSON.stringify(payload), id);
    },

    append(entry) {
      const id = entry.id ?? randomUUID();
      db().prepare(`
        INSERT INTO action_log (
          id, occurred_at, origin, inference_type, confidence, operation_type, entity_type, entity_id,
          summary, audit_record_id, conversation_id, model, review_status, reviewed_at,
          evidence, before_json, after_json, undoable, undo_note, undo_of,
          policy_mode, mention_state, mention_replay_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        id, entry.occurred_at, entry.origin, entry.inference_type ?? null, entry.confidence ?? null,
        entry.operation_type, entry.entity_type, entry.entity_id === null || entry.entity_id === undefined ? null : String(entry.entity_id),
        entry.summary, entry.audit_record_id ?? null, entry.conversation_id ?? null, entry.model ?? null,
        entry.review_status ?? 'UNREVIEWED', entry.reviewed_at ?? null, entry.evidence ?? null,
        entry.before === undefined || entry.before === null ? null : JSON.stringify(entry.before),
        entry.after === undefined || entry.after === null ? null : JSON.stringify(entry.after),
        entry.undoable ? 1 : 0, entry.undo_note ?? null, entry.undo_of ?? null,
        entry.policy_mode ?? null, entry.mention_state ?? null,
        entry.mention_replay === undefined || entry.mention_replay === null ? null : JSON.stringify(entry.mention_replay)
      );
      return id;
    },

    find(id) {
      return hydrate(db().prepare('SELECT * FROM action_log WHERE id = ?').get(id));
    },

    // Entradas sobre la misma cosa registradas después de `entry`
    listLaterForEntity(entry) {
      return db()
        .prepare(`
          SELECT * FROM action_log
          WHERE entity_type = ? AND entity_id = ? AND id <> ?
            AND (occurred_at > ? OR (occurred_at = ? AND rowid > (SELECT rowid FROM action_log WHERE id = ?)))
          ORDER BY occurred_at DESC, rowid DESC
        `)
        .all(entry.entity_type, entry.entity_id, entry.id, entry.occurred_at, entry.occurred_at, entry.id)
        .map(hydrate);
    },

    // Paso 12: inferencias para calcular la política (sin límite de fecha)
    listInferred() {
      return db()
        .prepare("SELECT inference_type, review_status, policy_mode, mention_state FROM action_log WHERE origin IN ('INFERRED_LLM', 'INFERRED_RULE') AND inference_type IS NOT NULL")
        .all();
    },

    setMentionState(id, state, at) {
      db().prepare('UPDATE action_log SET mention_state = ?, reviewed_at = ? WHERE id = ?').run(state, at, id);
    },

    listMentions({ state = 'PENDING', from = null, to = null } = {}) {
      const where = ["policy_mode = 'MENTION_ONLY'"];
      const params = [];
      if (state) { where.push('mention_state = ?'); params.push(state); }
      if (from) { where.push('occurred_at >= ?'); params.push(from); }
      if (to) { where.push('occurred_at <= ?'); params.push(to); }
      return db().prepare(`SELECT * FROM action_log WHERE ${where.join(' AND ')} ORDER BY occurred_at, rowid`).all(...params).map(hydrate);
    },

    // O-13: última entrada sobre una entidad desde un momento (para unir la
    // acción del asistente con lo que ya registró el despachador)
    findLatestForEntity(entityType, entityId, since) {
      return hydrate(db()
        // El despachador puede nombrar la entidad distinto (domain_record / space_item):
        // se busca por id (son UUID) y se prefiere el mismo tipo.
        .prepare('SELECT * FROM action_log WHERE entity_id = ? AND occurred_at >= ? AND undo_of IS NULL ORDER BY (entity_type = ?) DESC, occurred_at DESC, rowid DESC LIMIT 1')
        .get(String(entityId), since, entityType));
    },

    setCompensation(id, { op, payload, toolName = null, summary = null }) {
      db()
        .prepare('UPDATE action_log SET compensation_op = ?, compensation_payload_json = ?, tool_name = COALESCE(?, tool_name), summary = COALESCE(?, summary), undoable = CASE WHEN ? IS NOT NULL THEN 1 ELSE undoable END, undo_note = CASE WHEN ? IS NOT NULL THEN NULL ELSE undo_note END WHERE id = ?')
        .run(op ?? null, payload === undefined || payload === null ? null : JSON.stringify(payload), toolName, summary, op ?? null, op ?? null, id);
    },

    annotate(id, note) {
      db().prepare("UPDATE action_log SET summary = summary || ' · ' || ? WHERE id = ?").run(note, id);
    },

    setToolName(id, toolName) {
      db().prepare('UPDATE action_log SET tool_name = ? WHERE id = ?').run(toolName, id);
    },

    setReview(id, status, at) {
      db().prepare('UPDATE action_log SET review_status = ?, reviewed_at = ? WHERE id = ?').run(status, at, id);
    },

    list({ origins = null, inferenceType = null, reviewStatus = null, entityType = null, from = null, to = null, limit = 100 } = {}) {
      const where = [];
      const params = [];
      if (origins?.length) {
        where.push(`origin IN (${origins.map(() => '?').join(', ')})`);
        params.push(...origins);
      }
      if (inferenceType) { where.push('inference_type = ?'); params.push(inferenceType); }
      if (reviewStatus) { where.push('review_status = ?'); params.push(reviewStatus); }
      if (entityType) { where.push('entity_type = ?'); params.push(entityType); }
      if (from) { where.push('occurred_at >= ?'); params.push(from); }
      if (to) { where.push('occurred_at <= ?'); params.push(to); }
      const safeLimit = Math.min(Math.max(Number(limit) || 100, 1), 1000);
      return db()
        .prepare(`SELECT * FROM action_log ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY occurred_at DESC, rowid DESC LIMIT ${safeLimit}`)
        .all(...params)
        .map(hydrate);
    },

    insertTrash(item) {
      db().prepare(`
        INSERT INTO trash_items (id, entity_type, entity_id, table_name, row_json, summary, action_log_id, trashed_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `).run(item.id, item.entity_type, String(item.entity_id), item.table_name, JSON.stringify(item.row), item.summary, item.action_log_id ?? null, item.trashed_at);
    },

    findTrash(id) {
      const row = db().prepare('SELECT * FROM trash_items WHERE id = ?').get(id);
      return row ? { ...row, row: JSON.parse(row.row_json) } : null;
    },

    listTrash({ includeRestored = false } = {}) {
      return db()
        .prepare(`SELECT * FROM trash_items ${includeRestored ? '' : 'WHERE restored_at IS NULL'} ORDER BY trashed_at DESC`)
        .all()
        .map((row) => ({ ...row, row: JSON.parse(row.row_json) }));
    },

    markTrashRestored(id, at) {
      db().prepare('UPDATE trash_items SET restored_at = ? WHERE id = ?').run(at, id);
    },
  };
}
