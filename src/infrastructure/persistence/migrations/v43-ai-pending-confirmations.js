// v43 — Avisos de la IA que esperan al usuario (2026-12-17): una escritura de un área en
// «pedir confirmación» y las dudas que la IA deja pendientes. Se quitan solo al confirmar,
// cancelar o vencer (7 días).

export const migrationV43AiPendingConfirmations = {
  version: 43,
  name: 'ai_pending_confirmations',
  description: 'ai_pending_confirmations: acciones y dudas de la IA que esperan la decisión del usuario',
  reversible: false,
  run(db) {
    db.exec(`
      CREATE TABLE IF NOT EXISTS ai_pending_confirmations (
        id TEXT PRIMARY KEY,
        kind TEXT NOT NULL CHECK(kind IN ('confirmacion','duda')),
        area TEXT,
        tool_name TEXT,
        args_json TEXT,
        message TEXT NOT NULL,
        conversation_id TEXT,
        model TEXT,
        note TEXT,
        status TEXT NOT NULL DEFAULT 'PENDING' CHECK(status IN ('PENDING','CONFIRMED','CANCELLED','EXPIRED')),
        created_at TEXT NOT NULL,
        expires_at TEXT NOT NULL,
        resolved_at TEXT,
        result_json TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_ai_pending_status ON ai_pending_confirmations(status, created_at);
    `);
  },
};
