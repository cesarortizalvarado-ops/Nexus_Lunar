// v24 — Bitácora con deshacer genérico y papelera (paso 8, F1.9; R-15, R-16, R-18).
//
// action_log (v22) gana: la evidencia de lo inferido, la foto de la fila antes
// y después del cambio (para deshacer sin una función por herramienta), si se
// puede deshacer y, para las entradas que son un "deshacer", cuál deshacen.
// trash_items guarda la foto completa de lo que se quita. Solo agrega: no toca datos.

export const migrationV24ActionLogUndoAndTrash = {
  version: 24,
  name: 'action_log_undo_and_trash',
  description: 'action_log con evidencia, fotos antes/después y undo_of; tabla trash_items (papelera)',
  reversible: false,
  run(db) {
    const columns = new Set(db.prepare('PRAGMA table_info(action_log)').all().map((c) => c.name));
    const add = (name, ddl) => {
      if (!columns.has(name)) db.exec(`ALTER TABLE action_log ADD COLUMN ${ddl}`);
    };
    add('evidence', 'evidence TEXT');
    add('before_json', 'before_json TEXT');
    add('after_json', 'after_json TEXT');
    add('undoable', 'undoable INTEGER NOT NULL DEFAULT 0 CHECK(undoable IN (0, 1))');
    add('undo_note', 'undo_note TEXT');
    add('undo_of', 'undo_of TEXT');
    db.exec(`
      CREATE INDEX IF NOT EXISTS idx_action_log_entity ON action_log(entity_type, entity_id, occurred_at);

      CREATE TABLE IF NOT EXISTS trash_items (
        id TEXT PRIMARY KEY,
        entity_type TEXT NOT NULL,
        entity_id TEXT NOT NULL,
        table_name TEXT NOT NULL,
        row_json TEXT NOT NULL,
        summary TEXT NOT NULL,
        action_log_id TEXT,
        trashed_at TEXT NOT NULL,
        restored_at TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_trash_items_open ON trash_items(restored_at, trashed_at);
    `);
  },
};
