// v26 — Política de inferencias (paso 12, F1.13; R-16, R-17).
// action_log guarda con qué modo se trató cada inferencia y, si solo se
// mencionó, su estado (pendiente, anotada por el usuario o descartada) y lo
// necesario para anotarla si el usuario dice que sí.

export const migrationV26InferencePolicy = {
  version: 26,
  name: 'inference_policy',
  description: 'action_log.policy_mode, mention_state y mention_replay_json',
  reversible: false,
  run(db) {
    const cols = new Set(db.prepare('PRAGMA table_info(action_log)').all().map((c) => c.name));
    if (!cols.has('policy_mode')) {
      db.exec("ALTER TABLE action_log ADD COLUMN policy_mode TEXT CHECK(policy_mode IS NULL OR policy_mode IN ('APPLY','APPLY_AND_HIGHLIGHT','MENTION_ONLY'))");
    }
    if (!cols.has('mention_state')) {
      db.exec("ALTER TABLE action_log ADD COLUMN mention_state TEXT CHECK(mention_state IS NULL OR mention_state IN ('PENDING','CONFIRMED','DISMISSED'))");
    }
    if (!cols.has('mention_replay_json')) db.exec('ALTER TABLE action_log ADD COLUMN mention_replay_json TEXT');
    db.exec('CREATE INDEX IF NOT EXISTS idx_action_log_inference ON action_log(inference_type, policy_mode, review_status)');
  },
};
