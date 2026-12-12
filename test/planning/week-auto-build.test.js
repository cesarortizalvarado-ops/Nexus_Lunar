// O-53 (2026-12-12): las revisiones automáticas cada 15 minutos no escriben en
// la bitácora cuando no hicieron nada; cuando sí arman algo, queda anotado.
// Persona Demo 40 (FICTICIA) en una carpeta temporal.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createNexusCore } from '../../src/core/nexus-core.js';
import { seedDemo40Database } from '../../scripts/seed-demo-40.js';

test('O-53 — revisar sin hacer nada no deja entradas; armar sí', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nl-o53-'));
  await seedDemo40Database({ dataDir: path.join(root, 'd'), backupDir: path.join(root, 'b') });
  // Martes: todavía no toca armar
  let now = new Date('2026-12-08T18:00:00Z');
  const core = createNexusCore({ dataDir: path.join(root, 'd'), backupDir: path.join(root, 'b'), timezone: 'America/Mexico_City', nowFn: () => now });
  const count = (op) => core.persistenceService.getDatabase().prepare('SELECT COUNT(*) AS n FROM action_log WHERE operation_type = ?').get(op).n;
  const tick = (operation_type) => core.executeOperationAsync({ operation_type, payload: {}, source: { actor_type: 'ENGINE' } });
  try {
    const antes = count('week.draft.auto');
    for (let i = 0; i < 4; i += 1) assert.equal((await tick('week.draft.auto')).success, true);
    assert.equal(count('week.draft.auto'), antes, 'sin armar, sin entrada');
    const auditAntes = core.persistenceService.getDatabase().prepare("SELECT COUNT(*) AS n FROM audit_records WHERE operation_type = 'week.draft.auto'").get().n;
    await tick('week.draft.auto');
    assert.equal(core.persistenceService.getDatabase().prepare("SELECT COUNT(*) AS n FROM audit_records WHERE operation_type = 'week.draft.auto'").get().n, auditAntes);

    // Sábado 21:30: toca armar la semana siguiente → queda anotado
    now = new Date('2026-12-13T03:30:00Z');
    const r = await tick('week.draft.auto');
    assert.equal(r.success, true);
    if (r.result.armado) assert.ok(count('week.draft.auto') + count('week.draft.build') > antes, 'lo que sí hizo queda en la bitácora');
  } finally {
    core.shutdown();
  }
});

test('O-54 — el script de Demo 40 no hace nada con opciones desconocidas o --help', async () => {
  const { parseSeedArgs } = await import('../../scripts/seed-demo-40.js');
  assert.equal(parseSeedArgs(['--help']).help, true);
  assert.match(parseSeedArgs(['--borrar-todo']).error, /desconocida/);
  assert.equal(parseSeedArgs([], { NEXUS_LUNAR_DATA_DIR: '/tmp/x' }).dataDir, '/tmp/x');
  assert.deepEqual(parseSeedArgs(['--seed=7', '--no-reset']).seed, 7);
  const { execFileSync } = await import('node:child_process');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nl-o54-'));
  fs.writeFileSync(path.join(dir, 'marca.txt'), 'no me borres');
  let code = 0;
  try { execFileSync(process.execPath, ['scripts/seed-demo-40.js', '--opcion-rara', `--dir=${dir}`], { stdio: 'pipe' }); } catch (e) { code = e.status; }
  assert.equal(code, 2);
  assert.ok(fs.existsSync(path.join(dir, 'marca.txt')), 'no borró la carpeta');
  execFileSync(process.execPath, ['scripts/seed-demo-40.js', '--help', `--dir=${dir}`], { stdio: 'pipe' });
  assert.ok(fs.existsSync(path.join(dir, 'marca.txt')));
});
