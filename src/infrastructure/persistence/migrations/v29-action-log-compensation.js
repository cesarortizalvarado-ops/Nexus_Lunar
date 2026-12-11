// v29 — Una sola bitácora (O-13, O-19).
// La bitácora vieja del asistente (memory_records con origen ai_agent_action)
// guardaba, para lo que no se puede reponer fila por fila (un gasto, un enlace
// entre espacios), una operación que lo compensa. Esa misma información pasa
// a action_log, que queda como la única bitácora.

export const migrationV29ActionLogCompensation = {
  version: 29,
  name: 'action_log_compensation',
  description: 'action_log.compensation_op y compensation_payload_json (deshacer por operación inversa)',
  reversible: false,
  run(db) {
    const cols = new Set(db.prepare('PRAGMA table_info(action_log)').all().map((c) => c.name));
    if (!cols.has('compensation_op')) db.exec('ALTER TABLE action_log ADD COLUMN compensation_op TEXT');
    if (!cols.has('compensation_payload_json')) db.exec('ALTER TABLE action_log ADD COLUMN compensation_payload_json TEXT');
    if (!cols.has('tool_name')) db.exec('ALTER TABLE action_log ADD COLUMN tool_name TEXT');
  },
};
