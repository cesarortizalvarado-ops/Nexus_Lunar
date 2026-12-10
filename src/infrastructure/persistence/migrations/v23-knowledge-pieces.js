// v23 — Piezas de conocimiento externo (docs/conocimiento/PROTOCOLO_BIBLIOTECAS.md)
// y detalles estructurados en la realidad (hallazgo H-1 de PRUEBA_PUNTA_A_PUNTA.md).
//
// Una sola tabla para todas las piezas del protocolo: cada fila es una versión de
// una pieza. Solo una versión por id está vigente; las anteriores se conservan
// porque un plan sellado puede seguir nombrándolas. Solo agrega: no toca datos.

export const migrationV23KnowledgePieces = {
  version: 23,
  name: 'knowledge_pieces',
  description: 'Tabla knowledge_pieces (bibliotecas del protocolo, versionadas) y reality_entries.details_json',
  reversible: false,
  run(db) {
    db.exec(`
      CREATE TABLE IF NOT EXISTS knowledge_pieces (
        piece_id TEXT NOT NULL,
        version INTEGER NOT NULL CHECK(version >= 1),
        piece_type TEXT NOT NULL,
        state TEXT NOT NULL,
        is_current INTEGER NOT NULL DEFAULT 1 CHECK(is_current IN (0, 1)),
        library TEXT NOT NULL,
        source_file TEXT NOT NULL,
        content_json TEXT NOT NULL,
        content_hash TEXT NOT NULL,
        loaded_at TEXT NOT NULL,
        retired_at TEXT,
        PRIMARY KEY (piece_id, version)
      );
      CREATE UNIQUE INDEX IF NOT EXISTS ux_knowledge_pieces_current ON knowledge_pieces(piece_id) WHERE is_current = 1;
      CREATE INDEX IF NOT EXISTS idx_knowledge_pieces_type ON knowledge_pieces(piece_type, is_current);
    `);
    const columns = db.prepare('PRAGMA table_info(reality_entries)').all().map((c) => c.name);
    if (!columns.includes('details_json')) {
      db.exec(`ALTER TABLE reality_entries ADD COLUMN details_json TEXT NOT NULL DEFAULT '{}'`);
    }
  },
};
