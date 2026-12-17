function hydrateItem(row) {
  if (!row) return null;
  let attrs = {};
  if (row.attrs_json) {
    try {
      const parsed = JSON.parse(row.attrs_json);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) attrs = parsed;
    } catch {
      attrs = {};
    }
  }
  return {
    id: row.id,
    area: row.area,
    kind: row.kind,
    title: row.title,
    status: row.status,
    priority: row.priority,
    due_date: row.due_date ?? null,
    end_date: row.end_date ?? null,
    amount: row.amount ?? null,
    currency: row.currency || 'MXN',
    parent_id: row.parent_id ?? null,
    attrs,
    is_sensitive: Boolean(row.is_sensitive),
    origin: row.origin || 'human',
    is_deleted: Boolean(row.is_deleted),
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

function hydrateEvent(row) {
  if (!row) return null;
  let attrs = {};
  if (row.attrs_json) {
    try {
      const parsed = JSON.parse(row.attrs_json);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) attrs = parsed;
    } catch {
      attrs = {};
    }
  }
  return {
    id: row.id,
    item_id: row.item_id,
    area: row.area,
    event_type: row.event_type,
    event_date: row.event_date,
    value_num: row.value_num ?? null,
    unit: row.unit ?? null,
    duration_minutes: row.duration_minutes ?? null,
    notes: row.notes || '',
    attrs,
    origin: row.origin || 'human',
    created_at: row.created_at,
  };
}

export function createStructuredSpacesRepository(persistenceService) {
  return {
    findItemById(id) {
      const row = persistenceService
        .getReadDatabase()
        .prepare('SELECT * FROM space_items WHERE id = ?')
        .get(id);
      return hydrateItem(row ?? null);
    },

    queryItems({
      area = null,
      kind = null,
      status = null,
      excludeSensitive = false,
      includeDeleted = false,
      search = null,
      limit = 100,
    } = {}) {
      const safeLimit = Number.isInteger(limit) && limit > 0 ? Math.min(limit, 300) : 100;
      const likeQ = search && String(search).trim() ? `%${String(search).trim()}%` : null;
      const rows = persistenceService
        .getReadDatabase()
        .prepare(`
          SELECT * FROM space_items
          WHERE (? IS NULL OR area = ?)
            AND (? IS NULL OR kind = ?)
            AND (? IS NULL OR status = ?)
            AND (? = 0 OR is_sensitive = 0)
            AND (? = 1 OR is_deleted = 0)
            AND (? IS NULL OR title LIKE ? OR attrs_json LIKE ?)
          ORDER BY priority DESC, COALESCE(due_date, '9999-12-31') ASC, updated_at DESC
          LIMIT ?
        `)
        .all(
          area, area,
          kind, kind,
          status, status,
          excludeSensitive ? 1 : 0,
          includeDeleted ? 1 : 0,
          likeQ, likeQ, likeQ,
          safeLimit + 1
        );

      const truncated = rows.length > safeLimit;
      const items = rows.slice(0, safeLimit).map(hydrateItem);
      return { items, total: items.length, truncated };
    },

    insertItem(item) {
      persistenceService
        .getDatabase()
        .prepare(`
          INSERT INTO space_items (
            id, area, kind, title, status, priority, due_date, end_date,
            amount, currency, parent_id, attrs_json, is_sensitive, origin,
            is_deleted, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `)
        .run(
          item.id,
          item.area,
          item.kind,
          item.title,
          item.status,
          item.priority,
          item.due_date ?? null,
          item.end_date ?? null,
          item.amount ?? null,
          item.currency || 'MXN',
          item.parent_id ?? null,
          JSON.stringify(item.attrs ?? {}),
          item.is_sensitive ? 1 : 0,
          item.origin || 'human',
          item.is_deleted ? 1 : 0,
          item.created_at,
          item.updated_at
        );
      return this.findItemById(item.id);
    },

    updateItem(item) {
      persistenceService
        .getDatabase()
        .prepare(`
          UPDATE space_items
          SET title = ?, status = ?, priority = ?, due_date = ?, end_date = ?,
              amount = ?, currency = ?, parent_id = ?, attrs_json = ?,
              is_sensitive = ?, is_deleted = ?, updated_at = ?
          WHERE id = ?
        `)
        .run(
          item.title,
          item.status,
          item.priority,
          item.due_date ?? null,
          item.end_date ?? null,
          item.amount ?? null,
          item.currency || 'MXN',
          item.parent_id ?? null,
          JSON.stringify(item.attrs ?? {}),
          item.is_sensitive ? 1 : 0,
          item.is_deleted ? 1 : 0,
          item.updated_at,
          item.id
        );
      return this.findItemById(item.id);
    },

    insertEvent(evt) {
      persistenceService
        .getDatabase()
        .prepare(`
          INSERT INTO space_events (
            id, item_id, area, event_type, event_date, value_num, unit,
            duration_minutes, notes, attrs_json, origin, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `)
        .run(
          evt.id,
          evt.item_id,
          evt.area,
          evt.event_type,
          evt.event_date,
          evt.value_num ?? null,
          evt.unit ?? null,
          evt.duration_minutes ?? null,
          evt.notes ?? '',
          JSON.stringify(evt.attrs ?? {}),
          evt.origin || 'human',
          evt.created_at
        );
      const row = persistenceService
        .getReadDatabase()
        .prepare('SELECT * FROM space_events WHERE id = ?')
        .get(evt.id);
      return hydrateEvent(row);
    },

    findEventById(id) {
      return hydrateEvent(persistenceService.getReadDatabase().prepare('SELECT * FROM space_events WHERE id = ?').get(id));
    },

    // Solo para deshacer un registro recién hecho
    deleteEvent(id) {
      persistenceService.getDatabase().prepare('DELETE FROM space_events WHERE id = ?').run(id);
    },

    deleteLink(id) {
      persistenceService.getDatabase().prepare('DELETE FROM space_entity_links WHERE id = ?').run(id);
    },

    listEvents({ area = null, item_id = null, event_type = null, from = null, to = null, limit = 100 } = {}) {
      const safeLimit = Number.isInteger(limit) && limit > 0 ? Math.min(limit, 300) : 100;
      return persistenceService
        .getReadDatabase()
        .prepare(`
          SELECT * FROM space_events
          WHERE (? IS NULL OR area = ?)
            AND (? IS NULL OR item_id = ?)
            AND (? IS NULL OR event_type = ?)
            AND (? IS NULL OR event_date >= ?)
            AND (? IS NULL OR event_date <= ?)
          ORDER BY event_date DESC, created_at DESC
          LIMIT ?
        `)
        .all(area, area, item_id, item_id, event_type, event_type, from, from, to, to, safeLimit)
        .map(hydrateEvent);
    },

    insertLink(link) {
      persistenceService
        .getDatabase()
        .prepare(`
          INSERT INTO space_entity_links (
            id, source_type, source_id, target_type, target_id, relation, is_primary, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        `)
        .run(
          link.id,
          link.source_type,
          link.source_id,
          link.target_type,
          link.target_id,
          link.relation,
          link.is_primary ? 1 : 0,
          link.created_at
        );
      return persistenceService
        .getReadDatabase()
        .prepare('SELECT * FROM space_entity_links WHERE id = ?')
        .get(link.id);
    },

    listLinks({ source_id = null, target_id = null, relation = null } = {}) {
      return persistenceService
        .getReadDatabase()
        .prepare(`
          SELECT * FROM space_entity_links
          WHERE (? IS NULL OR source_id = ?)
            AND (? IS NULL OR target_id = ?)
            AND (? IS NULL OR relation = ?)
          ORDER BY created_at DESC
        `)
        .all(source_id, source_id, target_id, target_id, relation, relation);
    },
  };
}
