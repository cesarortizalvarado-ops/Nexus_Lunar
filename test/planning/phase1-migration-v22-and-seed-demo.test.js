import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createNexusCore } from '../../src/core/nexus-core.js';
import { seedDemoDatabase } from '../../scripts/seed-demo.js';

function makeTmpDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

test('F1.1 — Migración v22 sobre copia de la base real conserva baseline, hash y migra ejecuciones', () => {
  const realDbPath = path.resolve(process.cwd(), 'data/real/db/nexus-lunar.sqlite');
  assert.equal(fs.existsSync(realDbPath), true, 'Debe existir la copia de respaldo real en data/real/db/nexus-lunar.sqlite');

  const tmpDataDir = makeTmpDir('nexus-f11-data-');
  const tmpBackupDir = makeTmpDir('nexus-f11-bkp-');
  const tmpDbSubdir = path.join(tmpDataDir, 'db');
  fs.mkdirSync(tmpDbSubdir, { recursive: true });
  fs.copyFileSync(realDbPath, path.join(tmpDbSubdir, 'nexus-lunar.sqlite'));

  const core = createNexusCore({ dataDir: tmpDataDir, backupDir: tmpBackupDir });
  try {
    const db = core.persistenceService.getReadDatabase();
    assert.equal(core.persistenceService.getSchemaVersion(), 25);

    const tblRow = db
      .prepare("SELECT COUNT(*) AS cnt FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'")
      .get();
    assert.equal(tblRow.cnt, 112);

    const plan = db
      .prepare('SELECT * FROM week_plans WHERE id = ?')
      .get('baseline-2026-12-14-305922b9');
    assert.ok(plan, 'La baseline real debe migrarse a week_plans');
    assert.equal(plan.status, 'APPROVED');
    assert.equal(plan.week_start, '2026-12-13');
    assert.equal(
      plan.sealed_hash,
      '550a6168f68fd57f112ced00bb48883bef3ca3c632a47be6b7caa36227dfee38'
    );

    const items = db
      .prepare('SELECT starts_at, ends_at FROM week_items WHERE week_plan_id = ?')
      .all('baseline-2026-12-14-305922b9');
    assert.ok(items.length > 0, 'Deben migrarse los bloques a week_items');
    assert.ok(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:00$/.test(items[0].starts_at));

    const reality = db
      .prepare('SELECT COUNT(*) AS cnt FROM reality_entries WHERE week_plan_id = ?')
      .get('baseline-2026-12-14-305922b9');
    assert.ok(reality.cnt > 0, 'Deben migrarse las ejecuciones a reality_entries');
  } finally {
    core.shutdown();
    fs.rmSync(tmpDataDir, { recursive: true, force: true });
    fs.rmSync(tmpBackupDir, { recursive: true, force: true });
  }
});

test('F1.2 — seedDemoDatabase es determinista y siembra las 4 semanas con los 3 patrones de prueba', () => {
  const dir1 = makeTmpDir('nexus-f12-a-');
  const bkp1 = makeTmpDir('nexus-f12-bkp-a-');
  const dir2 = makeTmpDir('nexus-f12-b-');
  const bkp2 = makeTmpDir('nexus-f12-bkp-b-');

  try {
    const r1 = seedDemoDatabase({ dataDir: dir1, backupDir: bkp1, seed: 42, reset: true });
    const r2 = seedDemoDatabase({ dataDir: dir2, backupDir: bkp2, seed: 42, reset: true });

    assert.equal(r1.weeksCreated, 4);
    assert.deepEqual(r1.patterns, r2.patterns);
    assert.ok(r1.patterns.week3AvgSleep < 6, 'Semana 3 debe tener sueño promedio < 6 h');
    assert.ok(r1.patterns.week3AvgMood <= 2, 'Semana 3 debe tener ánimo <= 2');
    assert.ok(r1.patterns.morningExerciseMissRate >= 0.7, 'Ejercicio 06:30 debe fallar >= 70%');
    assert.equal(r1.patterns.mezclaDurationRatio, 1.6, 'Mezcla debe tardar 1.6x lo planeado');
  } finally {
    fs.rmSync(dir1, { recursive: true, force: true });
    fs.rmSync(bkp1, { recursive: true, force: true });
    fs.rmSync(dir2, { recursive: true, force: true });
    fs.rmSync(bkp2, { recursive: true, force: true });
  }
});
