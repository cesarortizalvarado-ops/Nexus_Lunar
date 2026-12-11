// v31 — La bitácora acepta el origen EXTERNAL_AGENT ("llegó de un agente"):
// lo que entra por la bandeja de entrada del puente (fase C) queda marcado así.
// SQLite no permite cambiar un CHECK: se reconstruye la tabla con las mismas
// columnas y datos, y se recrean sus índices.

const OLD = "CHECK(origin IN ('USER_DIRECT','USER_REQUEST','INFERRED_LLM','INFERRED_RULE','ENGINE','SYSTEM'))";
const NEW = "CHECK(origin IN ('USER_DIRECT','USER_REQUEST','INFERRED_LLM','INFERRED_RULE','ENGINE','SYSTEM','EXTERNAL_AGENT'))";

export const migrationV31ActionLogExternalOrigin = {
  version: 31,
  name: 'action_log_external_origin',
  description: "action_log.origin acepta EXTERNAL_AGENT (eventos del puente de agentes)",
  reversible: false,
  run(db) {
    const row = db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'action_log'").get();
    if (!row || row.sql.includes("'EXTERNAL_AGENT'")) return;
    if (!row.sql.includes(OLD)) throw new Error('action_log no tiene la restricción de origen esperada.');
    const indexes = db.prepare("SELECT sql FROM sqlite_master WHERE type = 'index' AND tbl_name = 'action_log' AND sql IS NOT NULL").all().map((r) => r.sql);
    const cols = db.prepare('PRAGMA table_info(action_log)').all().map((c) => `"${c.name}"`).join(', ');
    db.exec(row.sql.replace('CREATE TABLE action_log', 'CREATE TABLE action_log_v31').replace('CREATE TABLE IF NOT EXISTS action_log', 'CREATE TABLE action_log_v31').replace(OLD, NEW));
    db.exec(`INSERT INTO action_log_v31 (${cols}) SELECT ${cols} FROM action_log`);
    db.exec('DROP TABLE action_log');
    db.exec('ALTER TABLE action_log_v31 RENAME TO action_log');
    for (const sql of indexes) db.exec(sql);
  },
};
