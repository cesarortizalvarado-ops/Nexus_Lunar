import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createNexusCore } from '../../src/core/nexus-core.js';
import { seedDemoDatabase } from '../../scripts/seed-demo.js';
import { createConfig } from '../../src/config.js';
import { createPersistenceService } from '../../src/infrastructure/persistence/persistence-service.js';
import { createMigrationService } from '../../src/infrastructure/persistence/migration-service.js';
import { getAllMigrations } from '../../src/infrastructure/persistence/migrations/index.js';
import { LATEST_SCHEMA_VERSION } from '../../src/infrastructure/persistence/migrations/index.js';

function makeTmpDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

// H-50: antes copiaba la base REAL (data/real) y fallaba en una instalación limpia.
// Ahora arma, en una carpeta temporal, una base v21 con una semana sellada FICTICIA
// del motor anterior y comprueba que la migración v22 la conserva.
function buildFictitiousV21(dataDir) {
  const cfg = createConfig({ dataDir, backupDir: path.join(dataDir, 'b') });
  const persistence = createPersistenceService(cfg);
  persistence.initializeStorage();
  const migrations = createMigrationService({
    persistenceService: persistence,
    migrations: getAllMigrations().filter((m) => m.version <= 21),
  });
  migrations.executeMigration({ skipPreBackup: true });
  assert.equal(persistence.getSchemaVersion(), 21);
  const db = persistence.getDatabase();
  const baselineJson = JSON.stringify({
    plan: {
      dailySchedules: [
        { dayOfWeek: 1, blocks: [{ id: 'blk_lun_ej', title: 'Ejercicio (ficticio)', category: 'exercise', startHour: 18, endHour: 19 }] },
        { dayOfWeek: 2, blocks: [{ id: 'blk_mar_trab', title: 'Trabajo (ficticio)', category: 'work', startHour: 9, endHour: 17.5, hard: true }] },
      ],
    },
  });
  db.prepare(`INSERT INTO specialized_weekly_baselines (baseline_id, week_start_date, status, approved_at, approved_by, integrity_hash, baseline_json)
    VALUES (?, ?, ?, ?, ?, ?, ?)`).run('baseline-ficticia-2026-11-16', '2026-11-16', 'APPROVED', '2026-11-14T22:00:00.000Z', 'usuario_demo', 'hash-ficticio-0001', baselineJson);
  db.prepare(`INSERT INTO specialized_baseline_executions (baseline_id, block_id, status, reason, notes, recorded_at)
    VALUES (?, ?, ?, ?, ?, ?)`).run('baseline-ficticia-2026-11-16', 'blk_lun_ej', 'skipped', 'cansancio', null, '2026-11-16T03:00:00.000Z');
  persistence.shutdownStorage();
}

test('F1.1 — Migración v22 sobre una base v21 ficticia conserva la semana sellada, su hash y migra ejecuciones', () => {
  const tmpDataDir = makeTmpDir('nexus-f11-data-');
  const tmpBackupDir = makeTmpDir('nexus-f11-bkp-');
  buildFictitiousV21(tmpDataDir);

  const core = createNexusCore({ dataDir: tmpDataDir, backupDir: tmpBackupDir });
  try {
    const db = core.persistenceService.getReadDatabase();
    assert.equal(core.persistenceService.getSchemaVersion(), LATEST_SCHEMA_VERSION);

    const plan = db.prepare('SELECT * FROM week_plans WHERE id = ?').get('baseline-ficticia-2026-11-16');
    assert.ok(plan, 'La semana sellada debe migrarse a week_plans');
    assert.equal(plan.status, 'APPROVED');
    assert.equal(plan.week_start, '2026-11-15');
    assert.equal(plan.sealed_hash, 'hash-ficticio-0001');

    const items = db.prepare('SELECT id, kind, starts_at, ends_at, flexibility FROM week_items WHERE week_plan_id = ? ORDER BY starts_at').all('baseline-ficticia-2026-11-16');
    assert.equal(items.length, 2, 'Deben migrarse los bloques a week_items');
    assert.equal(items[0].starts_at, '2026-11-16T18:00:00');
    assert.equal(items[1].flexibility, 'FIXED');
    assert.ok(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:00$/.test(items[1].ends_at));

    const reality = db.prepare('SELECT * FROM reality_entries WHERE week_plan_id = ?').all('baseline-ficticia-2026-11-16');
    assert.equal(reality.length, 1, 'Deben migrarse las ejecuciones a reality_entries');
    assert.equal(reality[0].item_id, 'baseline-ficticia-2026-11-16::blk_lun_ej');
    assert.equal(reality[0].reason, 'cansancio');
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
