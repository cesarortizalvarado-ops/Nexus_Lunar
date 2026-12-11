// v30 — Registro de eventos que llegan de fuera (móvil, agentes, bandeja de
// entrada). Cada evento tiene un id estable: si vuelve a llegar, no se aplica
// dos veces (idempotencia). Lo dudoso queda en cuarentena para que el usuario
// decida; lo inválido queda rechazado con su motivo.

export const migrationV30ExternalEvents = {
  version: 30,
  name: 'external_events',
  description: 'external_events: idempotencia, cuarentena y rechazo de eventos externos',
  reversible: false,
  sql: `
    CREATE TABLE IF NOT EXISTS external_events (
      event_id TEXT PRIMARY KEY,
      source TEXT NOT NULL,
      event_type TEXT NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('APPLIED','QUARANTINED','REJECTED','DISCARDED')),
      payload_sha256 TEXT NOT NULL,
      payload_json TEXT,
      reason TEXT,
      result_json TEXT,
      occurred_at TEXT,
      received_at TEXT NOT NULL,
      resolved_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_external_events_status ON external_events(status, received_at);
  `,
};
