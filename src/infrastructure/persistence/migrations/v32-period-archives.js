// v32 — Archivo de mes y quincena (fase D). Cuando un periodo termina, su
// resumen se guarda tal como quedó, con huella SHA-256, y no se modifica.

export const migrationV32PeriodArchives = {
  version: 32,
  name: 'period_archives',
  description: 'period_archives: resumen archivado de cada mes y quincena cerrados',
  reversible: false,
  sql: `
    CREATE TABLE IF NOT EXISTS period_archives (
      clave TEXT PRIMARY KEY,
      tipo TEXT NOT NULL CHECK(tipo IN ('mes','quincena')),
      desde TEXT NOT NULL,
      hasta TEXT NOT NULL,
      resumen_json TEXT NOT NULL,
      sha256 TEXT NOT NULL,
      archived_at TEXT NOT NULL
    );
    CREATE TRIGGER IF NOT EXISTS period_archives_no_update
      BEFORE UPDATE ON period_archives
      BEGIN SELECT RAISE(ABORT, 'Un periodo archivado no se modifica.'); END;
  `,
};
