// v27 — Catálogo único de bibliotecas (L-1).
// knowledge_libraries pasa a ser el catálogo de TODAS las bibliotecas: las de
// datos para Nexus (knowledge_pieces.library = slug) y las de contenido escrito
// (knowledge_documents.library_id = id). Cada una dice en qué espacios se muestra.

import { inferLibrarySpaces } from '../../../domain/knowledge/library-catalog.js';

export const migrationV27UnifiedLibraryCatalog = {
  version: 27,
  name: 'unified_library_catalog',
  description: 'knowledge_libraries.slug, spaces_json y origin; registra las bibliotecas de piezas ya cargadas',
  reversible: false,
  run(db) {
    const cols = new Set(db.prepare('PRAGMA table_info(knowledge_libraries)').all().map((c) => c.name));
    if (!cols.has('slug')) db.exec('ALTER TABLE knowledge_libraries ADD COLUMN slug TEXT');
    if (!cols.has('spaces_json')) db.exec("ALTER TABLE knowledge_libraries ADD COLUMN spaces_json TEXT NOT NULL DEFAULT '[]'");
    if (!cols.has('origin')) {
      db.exec("ALTER TABLE knowledge_libraries ADD COLUMN origin TEXT NOT NULL DEFAULT 'creada' CHECK(origin IN ('creada','importada','carpeta','semilla'))");
    }
    db.exec('CREATE UNIQUE INDEX IF NOT EXISTS ux_knowledge_libraries_slug ON knowledge_libraries(slug) WHERE slug IS NOT NULL');

    // Las bibliotecas viejas de un espacio guardan su espacio en category ("guide_short:nutrition")
    for (const row of db.prepare("SELECT id, category FROM knowledge_libraries WHERE spaces_json = '[]'").all()) {
      const space = String(row.category || '').split(':')[1];
      if (space) db.prepare('UPDATE knowledge_libraries SET spaces_json = ? WHERE id = ?').run(JSON.stringify([space]), row.id);
    }

    // Bibliotecas de piezas ya cargadas sin ficha en el catálogo
    const now = new Date().toISOString();
    const libs = db.prepare('SELECT DISTINCT library FROM knowledge_pieces').all().map((r) => r.library);
    for (const slug of libs) {
      if (db.prepare('SELECT 1 FROM knowledge_libraries WHERE slug = ?').get(slug)) continue;
      const types = db.prepare('SELECT DISTINCT piece_type FROM knowledge_pieces WHERE library = ? AND is_current = 1').all(slug).map((r) => r.piece_type);
      db.prepare(`
        INSERT INTO knowledge_libraries (id, name, description, category, version, status, created_at, updated_at, slug, spaces_json, origin)
        VALUES (?, ?, '', 'datos', 1, 'ACTIVE', ?, ?, ?, ?, 'carpeta')
      `).run(`lib_${slug}`, slug, now, now, slug, JSON.stringify(inferLibrarySpaces(types)));
    }
  },
};
