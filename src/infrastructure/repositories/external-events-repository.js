// Eventos externos (v30): idempotencia, cuarentena y rechazo.

const hydrate = (r) => (r ? { ...r, payload: r.payload_json ? JSON.parse(r.payload_json) : null, result: r.result_json ? JSON.parse(r.result_json) : null } : null);

export function createExternalEventsRepository(persistenceService) {
  const db = () => persistenceService.getDatabase();
  return {
    find(eventId) {
      return hydrate(db().prepare('SELECT * FROM external_events WHERE event_id = ?').get(eventId));
    },
    insert(row) {
      db()
        .prepare(`INSERT INTO external_events (event_id, source, event_type, status, payload_sha256, payload_json, reason, result_json, occurred_at, received_at, resolved_at)
                  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .run(row.event_id, row.source, row.event_type, row.status, row.payload_sha256, row.payload_json ?? null, row.reason ?? null,
          row.result_json ?? null, row.occurred_at ?? null, row.received_at, row.resolved_at ?? null);
    },
    resolve(eventId, { status, reason = null, result = null, at }) {
      db()
        .prepare('UPDATE external_events SET status = ?, reason = COALESCE(?, reason), result_json = COALESCE(?, result_json), resolved_at = ? WHERE event_id = ?')
        .run(status, reason, result === null ? null : JSON.stringify(result), at, eventId);
    },
    list({ status = null, limit = 100 } = {}) {
      const safe = Math.min(Math.max(Number(limit) || 100, 1), 500);
      const rows = status
        ? db().prepare(`SELECT * FROM external_events WHERE status = ? ORDER BY received_at DESC LIMIT ${safe}`).all(status)
        : db().prepare(`SELECT * FROM external_events ORDER BY received_at DESC LIMIT ${safe}`).all();
      return rows.map(hydrate);
    },
  };
}
