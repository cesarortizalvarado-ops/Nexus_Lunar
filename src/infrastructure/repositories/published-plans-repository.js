// Planes ya publicados (v39). Solo se insertan: no hay actualizar ni borrar
// (la purga total del usuario es la única que vacía la tabla).

import { createHash } from 'node:crypto';

export function createPublishedPlansRepository(persistenceService) {
  const db = () => persistenceService.getDatabase();
  const hydrate = (r) => (r ? { ...r, files: JSON.parse(r.files_json) } : null);
  return {
    find(key) {
      return hydrate(db().prepare('SELECT * FROM published_plans WHERE key = ?').get(key));
    },
    insert({ key, tipo, desde, hasta, files, at }) {
      const json = JSON.stringify(files);
      db().prepare('INSERT OR IGNORE INTO published_plans (key, tipo, desde, hasta, files_json, sha256, published_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .run(key, tipo, desde, hasta, json, createHash('sha256').update(json).digest('hex'), at);
      return this.find(key);
    },
    list() {
      return db().prepare('SELECT key, tipo, desde, hasta, sha256, published_at FROM published_plans ORDER BY desde, key').all();
    },
  };
}
