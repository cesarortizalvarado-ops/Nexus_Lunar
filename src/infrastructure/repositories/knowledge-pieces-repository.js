// Acceso a la tabla knowledge_pieces (migración v23).

function hydrate(row) {
  if (!row) return null;
  return {
    piece_id: row.piece_id,
    version: row.version,
    piece_type: row.piece_type,
    state: row.state,
    is_current: row.is_current === 1,
    library: row.library,
    source_file: row.source_file,
    content: JSON.parse(row.content_json),
    content_hash: row.content_hash,
    loaded_at: row.loaded_at,
    retired_at: row.retired_at,
  };
}

export function createKnowledgePiecesRepository(persistenceService) {
  const db = () => persistenceService.getDatabase();
  return {
    findCurrent(pieceId) {
      return hydrate(db().prepare('SELECT * FROM knowledge_pieces WHERE piece_id = ? AND is_current = 1').get(pieceId));
    },
    findVersion(pieceId, version) {
      return hydrate(db().prepare('SELECT * FROM knowledge_pieces WHERE piece_id = ? AND version = ?').get(pieceId, version));
    },
    listCurrent({ pieceType = null, library = null } = {}) {
      const where = ['is_current = 1'];
      const args = [];
      if (pieceType) {
        where.push('piece_type = ?');
        args.push(pieceType);
      }
      if (library) {
        where.push('library = ?');
        args.push(library);
      }
      return db()
        .prepare(`SELECT * FROM knowledge_pieces WHERE ${where.join(' AND ')} ORDER BY piece_id`)
        .all(...args)
        .map(hydrate);
    },
    listLibraries() {
      return db()
        .prepare('SELECT library, COUNT(*) AS pieces FROM knowledge_pieces WHERE is_current = 1 GROUP BY library ORDER BY library')
        .all()
        .map((r) => ({ library: r.library, pieces: r.pieces }));
    },
    insert(row) {
      db().prepare(`
        INSERT INTO knowledge_pieces (
          piece_id, version, piece_type, state, is_current, library, source_file,
          content_json, content_hash, loaded_at, retired_at
        ) VALUES (?, ?, ?, ?, 1, ?, ?, ?, ?, ?, NULL)
      `).run(row.piece_id, row.version, row.piece_type, row.state, row.library, row.source_file,
        row.content_json, row.content_hash, row.loaded_at);
    },
    replaceContent(row) {
      db().prepare(`
        UPDATE knowledge_pieces
        SET state = ?, source_file = ?, content_json = ?, content_hash = ?, loaded_at = ?
        WHERE piece_id = ? AND version = ?
      `).run(row.state, row.source_file, row.content_json, row.content_hash, row.loaded_at, row.piece_id, row.version);
    },
    retire(pieceId, version, retiredAt) {
      db().prepare('UPDATE knowledge_pieces SET is_current = 0, retired_at = ? WHERE piece_id = ? AND version = ?')
        .run(retiredAt, pieceId, version);
    },
  };
}
