import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { createNexusCore } from '../src/core/nexus-core.js';
import { createCoreHttpServer } from '../src/interfaces/http/http-server.js';
import { runCli } from '../src/interfaces/cli/nexus-cli.js';
import { seedDemo40Database } from '../scripts/seed-demo-40.js';
import { STARTER_RECIPES, STARTER_PANTRY_PRODUCTS } from '../src/domain/knowledge/starter-catalog-data.js';

function makeTempDirs() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nl-b7-test-'));
  return {
    root,
    dataDir: path.join(root, 'data'),
    backupDir: path.join(root, 'backups'),
    cleanup() {
      fs.rmSync(root, { recursive: true, force: true });
    },
  };
}

const sampleProfile = {
  biometrics: { birthDate: '1985-06-05', heightCm: 158, currentWeightKg: 80, sex: 'male' },
  employments: [
    {
      type: 'fixed',
      title: 'Trabajo Base',
      workingHoursWindows: [
        { dayOfWeek: 1, startHour: 8, endHour: 15 },
        { dayOfWeek: 1, startHour: 16, endHour: 18 },
      ],
      income: { amount: 6000, frequency: 'biweekly' },
    },
  ],
  recurringCommitments: [
    { name: 'Internet', amount: 500, frequency: 'monthly', dueDayOfMonth: 28 },
  ],
  preferences: { dislikedIngredients: [] },
};

test('BLOQUE 7 · 1 — Siembra idempotente de bibliotecas semilla MX (27 productos, 15 recetas)', async () => {
  const dirs = makeTempDirs();
  const core = createNexusCore({
    dataDir: dirs.dataDir,
    backupDir: dirs.backupDir,
    timezone: 'America/Mexico_City',
  });

  try {
    const first = await core.executeOperationAsync({ operation_type: 'knowledge.seedStarter', payload: {} });
    assert.equal(first.success, true);
    assert.equal(first.result.productsCreated, STARTER_PANTRY_PRODUCTS.length);
    assert.equal(first.result.productsExisting, 0);
    assert.equal(first.result.recipesCreated, STARTER_RECIPES.length);
    assert.equal(first.result.recipesExisting, 0);
    assert.equal(first.result.totalStarterRecipes, 15);

    const second = await core.executeOperationAsync({ operation_type: 'knowledge.seedStarter', payload: {} });
    assert.equal(second.success, true);
    assert.equal(second.result.productsCreated, 0);
    assert.equal(second.result.productsExisting, 27);
    assert.equal(second.result.recipesCreated, 0);
    assert.equal(second.result.recipesExisting, 15);
  } finally {
    core.shutdown();
    dirs.cleanup();
  }
});

test('BLOQUE 7 · 3 — Diagnóstico system.doctor por HTTP y CLI: verifica el sello de las semanas aprobadas (motor nuevo, O-28)', async () => {
  const dirs = makeTempDirs();
  // Datos FICTICIOS (Demo 40): biblioteca de piezas, perfil y una semana armada con el motor nuevo
  seedDemo40Database({ dataDir: dirs.dataDir, backupDir: dirs.backupDir });
  const core = createNexusCore({
    dataDir: dirs.dataDir,
    backupDir: dirs.backupDir,
    timezone: 'America/Mexico_City',
    nowFn: () => new Date('2026-12-05T18:00:00.000Z'),
  });
  const server = createCoreHttpServer(core);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    await core.executeOperationAsync({ operation_type: 'backup.create', payload: { reason: 'doctor-ready-test' } });
    const built = await core.executeOperationAsync({ operation_type: 'week.draft.build', payload: { weekStart: '2026-12-06' } });
    assert.equal(built.success, true);
    core.weekDraftService.approve('2026-12-06', { frase: 'apruebo la semana' });

    const docRes = await fetch(`${baseUrl}/api/system/doctor?referenceDate=2026-12-05`);
    assert.equal(docRes.status, 200);
    const report = (await docRes.json()).data;

    assert.notEqual(report.status, 'ERROR');
    assert.equal(report.checks.storage.ok, true);
    assert.equal(report.checks.baselines, undefined, 'las baselines del motor anterior ya no se revisan');
    assert.ok(report.checks.sealedWeeks.total >= 1);
    assert.equal(report.checks.sealedWeeks.validCount, report.checks.sealedWeeks.total);
    assert.deepEqual(report.checks.sealedWeeks.corruptedIds, []);
    assert.ok(report.checks.libraries.recipesCount > 0, 'cuenta las recetas de la biblioteca de piezas');
    // H-31: las 17 semanas de historia de Demo 40 también verifican su sello
    assert.ok(report.checks.sealedWeeks.total >= 18);
    // H-32: el peso del registro del día cuenta como actualización (Demo 40 se pesó hace pocos días)
    assert.equal(report.recommendations.some((r) => /sin actualizarse/.test(r)), false);
    assert.equal(report.checks.ai.configured, false);
    assert.equal(report.checks.ai.mode, 'deterministic_only');
  } finally {
    await new Promise((resolve) => server.close(resolve));
    core.shutdown();
  }

  try {
    const cliCfg = { dataDir: dirs.dataDir, backupDir: dirs.backupDir, timezone: 'America/Mexico_City' };
    const docOut = [];
    const docCode = await runCli(['doctor', '--date', '2026-12-05'], cliCfg, {
      stdout: (txt) => docOut.push(txt),
      stderr: (txt) => docOut.push(txt),
    });
    assert.equal(docCode, 0);
    const cliDocJson = JSON.parse(docOut.join(''));
    assert.notEqual(cliDocJson.status, 'ERROR');
    assert.ok(cliDocJson.checks.sealedWeeks.validCount >= 1);
  } finally {
    dirs.cleanup();
  }
});
