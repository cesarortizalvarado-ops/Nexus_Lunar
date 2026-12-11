// C4: espacios Familia/cuidados/mascotas y Fiscal/trámites, y la migración v36. Datos ficticios.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createNexusCore } from '../../src/core/nexus-core.js';
import { migrationV36SpaceAreasOpen } from '../../src/infrastructure/persistence/migrations/v36-space-areas-open.js';
import { migrationV21StructuredSpaces } from '../../src/infrastructure/persistence/migrations/v21-structured-spaces.js';
import { spaceRuleDemands } from '../../src/domain/planning/space-rules.js';

test('v36: abre las áreas sin perder elementos ni eventos', () => {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON');
  db.exec('CREATE TABLE memory_records (id TEXT, context_json TEXT)');
  db.exec(migrationV21StructuredSpaces.sql);
  db.prepare("INSERT INTO space_items (id, area, kind, title, created_at, updated_at) VALUES ('i1', 'social', 'person', 'Ana ficticia', 'x', 'x')").run();
  db.prepare("INSERT INTO space_events (id, item_id, area, event_type, event_date, created_at) VALUES ('e1', 'i1', 'social', 'contact', '2026-03-01', 'x')").run();
  assert.throws(() => db.prepare("INSERT INTO space_items (id, area, kind, title, created_at, updated_at) VALUES ('i2', 'fiscal', 'document', 'X', 'x', 'x')").run());
  db.exec('BEGIN');
  migrationV36SpaceAreasOpen.run(db);
  db.exec('COMMIT');
  assert.equal(db.prepare('SELECT COUNT(*) n FROM space_items').get().n, 1);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM space_events').get().n, 1, 'los eventos se conservan');
  db.prepare("INSERT INTO space_items (id, area, kind, title, created_at, updated_at) VALUES ('i2', 'fiscal', 'document', 'e.firma', 'x', 'x')").run();
  db.prepare('DELETE FROM space_items WHERE id = ?').run('i1');
  assert.equal(db.prepare('SELECT COUNT(*) n FROM space_events').get().n, 0, 'la cascada sigue funcionando');
  migrationV36SpaceAreasOpen.run(db); // repetirla no hace nada
});

test('C4 fiscal: documento por vencer y declaración anual avisan 60, 30 y 7 días antes', () => {
  const items = [{ id: 'f1', area: 'fiscal', kind: 'document', status: 'active', title: 'e.firma', due_date: '2026-05-10', attrs: {} }];
  const r = spaceRuleDemands({ items, weekStart: '2026-03-08' });
  assert.ok(r.avisos.some((a) => /Fiscal: "e.firma" vence el 2026-05-10 \(en 63 días\)/.test(a)) === false);
  const r2 = spaceRuleDemands({ items, weekStart: '2026-03-15' });
  assert.ok(r2.avisos.some((a) => /Fiscal: "e.firma" vence el 2026-05-10 \(en 56 días\)/.test(a)));
  const r3 = spaceRuleDemands({ items, weekStart: '2026-03-01' });
  assert.ok(r3.avisos.some((a) => /declaración anual vence el 2026-04-30 \(en 60 días\)/.test(a)));
  assert.equal(spaceRuleDemands({ items: [], weekStart: '2026-03-01' }).avisos.length, 0, 'sin espacio Fiscal no avisa');
});

test('C4 familia y fiscal en el borrador: cuidado recurrente, cita con hora, cumpleaños y trámite', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nl-c4-'));
  const core = createNexusCore({ dataDir: path.join(root, 'd'), backupDir: path.join(root, 'b'), timezone: 'America/Mexico_City', nowFn: () => new Date('2026-03-27T18:00:00Z') });
  try {
    const run = async (operation_type, payload) => {
      const r = await core.executeOperationAsync({ operation_type, payload, source: { actor_type: 'USER', actor_id: 'prueba' } });
      assert.ok(r.success, JSON.stringify(r.errors));
      return r.result;
    };
    await run('spaces.profile.save', { profile: { biometrics: { sex: 'female', birthDate: '1990-01-01', heightCm: 165, currentWeightKg: 60 }, employments: [{ type: 'fixed', title: 'Trabajo ficticio', workingHoursWindows: [], income: { amount: 9000, frequency: 'biweekly' } }], sleep: { start: '23:00', end: '06:00' } }, recordedAt: '2026-03-27T12:00:00-06:00' });
    await run('spacesV2.items.save', { area: 'family_care', kind: 'care_task', title: 'Desparasitar a Luna', attrs: { recurrence_months: 3, ultimaVez: '2025-12-20', minutosEstimados: 30 } });
    await run('spacesV2.items.save', { area: 'family_care', kind: 'appointment', title: 'Junta escolar', due_date: '2026-04-02', attrs: { hora: '17:00', duracionMin: 60 } });
    await run('spacesV2.items.save', { area: 'family_care', kind: 'pet', title: 'Luna', attrs: { cumpleanos: '04-01' } });
    await run('spacesV2.items.save', { area: 'fiscal', kind: 'tax_obligation', title: 'Declaración anual 2025', due_date: '2026-04-30', attrs: { minutosEstimados: 120 } });
    const s = await run('spacesV2.summary', { area: 'fiscal' });
    assert.equal(s.kpis[0].value, '1');
    const draft = await run('week.draft.build', { weekStart: '2026-03-29' });
    const titles = draft.bloques.map((b) => b.title);
    assert.ok(titles.includes('Desparasitar a Luna'), titles.join(' | '));
    assert.ok(titles.includes('Junta escolar'));
    assert.ok(titles.includes('Felicitar a Luna'));
    assert.ok(titles.includes('Renovar o atender: Declaración anual 2025') || draft.sin_espacio.some((u) => /Declaración anual/.test(u.title)));
  } finally {
    core.close?.();
    fs.rmSync(root, { recursive: true, force: true });
  }
});

import { migrationV37DomainRecordsToSpaces } from '../../src/infrastructure/persistence/migrations/v37-domain-records-to-spaces.js';

test('v37 (R-22): las notas viejas de espacio pasan a elementos; la original queda archivada', () => {
  const db = new DatabaseSync(':memory:');
  db.exec("CREATE TABLE memory_records (id TEXT PRIMARY KEY, content TEXT, summary TEXT, recorded_at TEXT, updated_at TEXT, status TEXT DEFAULT 'ACTIVE', context_json TEXT, archived_at TEXT)");
  db.exec(migrationV21StructuredSpaces.sql.replace(/CREATE INDEX IF NOT EXISTS idx_memory_records[\s\S]*$/, ''));
  db.exec('BEGIN'); migrationV36SpaceAreasOpen.run(db); db.exec('COMMIT');
  const add = db.prepare('INSERT INTO memory_records (id, content, summary, recorded_at, updated_at, context_json) VALUES (?, ?, ?, ?, ?, ?)');
  add.run('m1', 'Ver capítulo 3', 'Libro ficticio', 'x', 'x', JSON.stringify({ origin: 'DOMAIN_RECORD', domain: 'learning', status: 'ACTIVE', dueDate: '2026-04-01' }));
  add.run('m2', 'Idea', 'Idea ficticia', 'x', 'x', JSON.stringify({ origin: 'DOMAIN_RECORD', domain: 'creative', status: 'COMPLETED' }));
  add.run('m3', 'Otra cosa', 'No es de espacio', 'x', 'x', JSON.stringify({ origin: 'CHAT' }));
  const r = migrationV37DomainRecordsToSpaces.run(db);
  assert.equal(r.migrados, 2);
  const items = db.prepare('SELECT area, kind, title, status, due_date, attrs_json FROM space_items ORDER BY title').all();
  assert.deepEqual(items.map((i) => [i.area, i.kind, i.status]), [['creative', 'idea', 'converted'], ['learning', 'resource', 'active']]);
  assert.equal(items[1].due_date, '2026-04-01');
  assert.equal(JSON.parse(items[1].attrs_json).notes, 'Ver capítulo 3');
  assert.equal(db.prepare("SELECT status FROM memory_records WHERE id = 'm1'").get().status, 'ARCHIVED');
  assert.equal(migrationV37DomainRecordsToSpaces.run(db).migrados, 0, 'repetirla no duplica');
});

test('R-22: un registro de espacio (asistente, ecosistema o API vieja) es un elemento que llega a la agenda', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nl-r22-'));
  const core = createNexusCore({ dataDir: path.join(root, 'd'), backupDir: path.join(root, 'b'), timezone: 'America/Mexico_City', nowFn: () => new Date('2026-03-27T18:00:00Z') });
  try {
    const run = async (operation_type, payload) => {
      const r = await core.executeOperationAsync({ operation_type, payload, source: { actor_type: 'USER', actor_id: 'prueba' } });
      assert.ok(r.success, JSON.stringify(r.errors));
      return r.result;
    };
    const rec = await run('domains.records.create', { domain: 'fiscal', title: 'Constancia ficticia', dueDate: '2026-04-10' });
    const items = (await run('spacesV2.items.query', { area: 'fiscal' })).items;
    assert.ok(items.some((i) => i.id === rec.id && i.kind === 'tax_obligation'), 'se guarda como elemento de espacio');
    const done = await run('domains.records.toggle', { id: rec.id });
    assert.equal(done.status, 'COMPLETED');
    assert.equal((await run('spacesV2.items.get', { id: rec.id })).status, 'completed');
    const arch = await run('domains.records.update', { id: rec.id, status: 'ARCHIVED' });
    assert.equal(arch.status, 'ARCHIVED');
    assert.equal((await run('domains.records.list', { domain: 'fiscal' })).length, 0);
  } finally {
    core.close?.();
    fs.rmSync(root, { recursive: true, force: true });
  }
});
