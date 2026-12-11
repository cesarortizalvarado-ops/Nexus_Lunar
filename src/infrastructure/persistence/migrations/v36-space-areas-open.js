// v36 — Espacios nuevos (C4: Familia y cuidados, Fiscal y trámites). La lista
// de áreas válidas ya vive en el código (space-catalog.js), así que la tabla
// deja de fijarla con un CHECK: agregar un espacio no vuelve a pedir migración.
// SQLite no permite cambiar un CHECK: se reconstruyen las dos tablas con las
// mismas columnas y datos. Primero se copian los eventos (porque borrar
// space_items los borraría en cascada) y al final se devuelven.

const OLD = "CHECK(area IN ('creative', 'career', 'learning', 'home_logistics', 'social', 'health_medical'))";
const NEW = "CHECK(length(area) BETWEEN 1 AND 40)";

function rebuild(db, table, before = () => {}) {
  const row = db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = ?").get(table);
  if (!row || !row.sql.includes(OLD)) return false;
  const indexes = db.prepare("SELECT sql FROM sqlite_master WHERE type = 'index' AND tbl_name = ? AND sql IS NOT NULL").all(table).map((r) => r.sql);
  const cols = db.prepare(`PRAGMA table_info(${table})`).all().map((c) => `"${c.name}"`).join(', ');
  const tmp = `${table}_v36`;
  db.exec(row.sql.replace(new RegExp(`CREATE TABLE (IF NOT EXISTS )?${table}\\b`), `CREATE TABLE ${tmp}`).replace(OLD, NEW));
  db.exec(`INSERT INTO ${tmp} (${cols}) SELECT ${cols} FROM ${table}`);
  before();
  db.exec(`DROP TABLE ${table}`);
  db.exec(`ALTER TABLE ${tmp} RENAME TO ${table}`);
  for (const sql of indexes) db.exec(sql);
  return true;
}

export const migrationV36SpaceAreasOpen = {
  version: 36,
  name: 'space_areas_open',
  description: 'space_items y space_events aceptan los espacios nuevos (la lista de áreas vive en el código)',
  reversible: false,
  run(db) {
    const events = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'space_events'").get()
      ? db.prepare('SELECT * FROM space_events').all()
      : [];
    rebuild(db, 'space_items');
    // DROP de space_items borró en cascada los eventos: se vuelve a crear la tabla y se devuelven.
    const row = db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'space_events'").get();
    if (row) {
      const indexes = db.prepare("SELECT sql FROM sqlite_master WHERE type = 'index' AND tbl_name = 'space_events' AND sql IS NOT NULL").all().map((r) => r.sql);
      const sql = row.sql.replace(OLD, NEW);
      db.exec('DROP TABLE space_events');
      db.exec(sql);
      for (const s of indexes) db.exec(s);
      if (events.length) {
        const cols = Object.keys(events[0]);
        const ins = db.prepare(`INSERT INTO space_events (${cols.map((c) => `"${c}"`).join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`);
        for (const e of events) ins.run(...cols.map((c) => e[c]));
      }
    }
  },
};
