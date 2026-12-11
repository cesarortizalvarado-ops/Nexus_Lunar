// v37 — Un solo sistema para los espacios (C5, R-22). Las notas de espacio que
// se guardaban en memory_records (origin DOMAIN_RECORD) pasan a ser elementos de
// espacio (space_items), los que sí llegan a la agenda. No se borra nada: la nota
// original queda archivada y guarda el id del elemento nuevo (migrado_a).

import { randomUUID } from 'node:crypto';

const KIND = { learning: 'resource', home_logistics: 'obligation', creative: 'idea', career: 'work_item', social: 'leisure' };
const DONE = { idea: 'converted' };

export const migrationV37DomainRecordsToSpaces = {
  version: 37,
  name: 'domain_records_to_spaces',
  description: 'Las notas de espacio (memory_records DOMAIN_RECORD) pasan a space_items; la original queda archivada',
  reversible: false,
  run(db) {
    const hasTables = db.prepare("SELECT COUNT(*) n FROM sqlite_master WHERE type = 'table' AND name IN ('memory_records', 'space_items')").get().n === 2;
    if (!hasTables) return { migrados: 0 };
    const rows = db.prepare("SELECT * FROM memory_records WHERE json_extract(context_json, '$.origin') = 'DOMAIN_RECORD' AND json_extract(context_json, '$.migrado_a') IS NULL").all();
    const ins = db.prepare(`INSERT INTO space_items (id, area, kind, title, status, priority, due_date, attrs_json, is_sensitive, origin, is_deleted, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, 3, ?, ?, 0, ?, ?, ?, ?)`);
    const upd = db.prepare("UPDATE memory_records SET context_json = ?, status = 'ARCHIVED', archived_at = COALESCE(archived_at, ?) WHERE id = ?");
    let migrados = 0;
    for (const r of rows) {
      let ctx = {};
      try { ctx = JSON.parse(r.context_json || '{}'); } catch { ctx = {}; }
      const kind = KIND[ctx.domain];
      if (!kind) continue;
      const id = randomUUID();
      const done = ctx.status === 'COMPLETED';
      const archived = ctx.status === 'ARCHIVED' || r.status === 'ARCHIVED';
      const status = done ? (DONE[kind] ?? 'completed') : (kind === 'idea' ? 'raw' : kind === 'obligation' || kind === 'resource' ? 'active' : 'pending');
      const attrs = {
        notes: r.content && r.content !== r.summary ? r.content : '',
        categoria: ctx.category || 'general',
        sourceApp: ctx.sourceApp || 'nexus_lunar',
        ...(ctx.metadata && Object.keys(ctx.metadata).length ? { metadata: ctx.metadata } : {}),
        ...(ctx.metadata?.progressPct !== undefined ? { progress_pct: Number(ctx.metadata.progressPct) } : {}),
        migrado_de: r.id,
      };
      ins.run(id, ctx.domain, kind, r.summary || r.content.slice(0, 120), status, ctx.dueDate || null, JSON.stringify(attrs), ctx.sourceApp && ctx.sourceApp !== 'nexus_lunar' ? String(ctx.sourceApp) : 'human', archived ? 1 : 0, r.recorded_at, r.updated_at);
      upd.run(JSON.stringify({ ...ctx, migrado_a: id }), r.updated_at, r.id);
      migrados += 1;
    }
    return { migrados };
  },
};
