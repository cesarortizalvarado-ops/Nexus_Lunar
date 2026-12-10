import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { createNexusCore } from '../src/core/nexus-core.js';
import { readKnowledgeFolder } from '../src/infrastructure/knowledge/library-files.js';
import { createCoreHttpServer } from '../src/interfaces/http/http-server.js';
import { captureDatabaseSnapshot, assertDatabaseSnapshotsEqual } from './http-method-integrity.test.js';

function makeTempDirs() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nl-readiness-'));
  return {
    root,
    dataDir: path.join(root, 'data'),
    backupDir: path.join(root, 'backups'),
    cleanup() {
      fs.rmSync(root, { recursive: true, force: true });
    },
  };
}

test('PROACTIVE READINESS · 1 — Núcleo vacío sin IA ni apps externas detecta faltantes obligatorios (*) y se desbloquea al completar', async () => {
  const dirs = makeTempDirs();
  const core = createNexusCore({
    dataDir: dirs.dataDir,
    backupDir: dirs.backupDir,
    timezone: 'America/Mexico_City',
    nowFn: () => new Date('2026-12-07T18:00:00.000Z'),
  });

  try {
    // 1. Estado inicial vacío: no puede generar agenda semanal básica
    const r0 = core.proactiveReadinessService.evaluateReadiness({ referenceDate: '2026-12-07' });
    assert.equal(r0.canGenerateBasicWeeklyAgenda, false);
    const reqIds0 = r0.requiredMissing.map((i) => i.id);
    assert.deepEqual(reqIds0.sort(), ['employments', 'profile', 'recipes_library']);
    assert.equal(r0.stressAlert.hasData, false);
    assert.equal(r0.antExpenseAlert.hasData, false);

    // 2. Guardar perfil con empleo y cargar biblioteca semilla MX
    await core.executeOperationAsync({
      operation_type: 'spaces.profile.save',
      payload: {
        profile: {
          biometrics: { birthDate: '1992-04-12', heightCm: 174, currentWeightKg: 76, sex: 'male' },
          employments: [
            {
              type: 'fixed',
              title: 'Principal',
              workingHoursWindows: [{ dayOfWeek: 1, startHour: 9, endHour: 17 }],
              income: { amount: 12000, frequency: 'biweekly' },
            },
          ],
          recurringCommitments: [],
        },
      },
    });
    // O-28: el menú del motor nuevo usa las piezas de la biblioteca de conocimiento (ficticia)
    const demoDir = path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'conocimiento-demo');
    const load = core.knowledgeLibraryService.loadLibrary({ library: 'conocimiento-demo', archivos: readKnowledgeFolder(demoDir).archivos });
    assert.equal(load.ok, true);

    const r1 = core.proactiveReadinessService.evaluateReadiness({ referenceDate: '2026-12-07' });
    assert.equal(r1.canGenerateBasicWeeklyAgenda, true);
    assert.equal(r1.requiredMissing.length, 0);
    assert.ok(r1.recommendedMissing.some((i) => i.id === 'goals'));
  } finally {
    core.shutdown();
    dirs.cleanup();
  }
});

test('PROACTIVE READINESS · 2 — Detectores deterministas de estrés + ejercicios de biblioteca y gastos hormiga', async () => {
  const dirs = makeTempDirs();
  const core = createNexusCore({
    dataDir: dirs.dataDir,
    backupDir: dirs.backupDir,
    timezone: 'America/Mexico_City',
    nowFn: () => new Date('2026-12-07T18:00:00.000Z'),
  });
  const server = createCoreHttpServer(core);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // Biblioteca con guía de respiración para estrés
    const lib = await core.executeOperationAsync({
      operation_type: 'knowledge.libraries.create',
      payload: { name: 'Salud Mental y Descanso', category: 'wellbeing' },
    });
    await core.executeOperationAsync({
      operation_type: 'knowledge.documents.create',
      payload: {
        library_id: lib.result.id,
        title: 'Protocolo de respiración anti-estrés 4-7-8',
        description: 'Respiración guiada para bajar estrés agudo y ansiedad.',
        content: 'Inhala 4 segundos, sostén 7 segundos, exhala 8 segundos durante 4 ciclos.',
      },
    });

    // Registrar check-in emocional con estrés alto (5/5)
    await core.executeOperationAsync({
      operation_type: 'wellbeing.mood.record',
      payload: {
        entry_date: '2026-12-07',
        mood_score: 2,
        energy_level: 2,
        stress_level: 5,
        mood_label: 'stressed',
        triggers: ['entrega_proyecto'],
        notes: 'Día pesado',
      },
    });

    // Registrar cuenta y 4 gastos hormiga en categoría "cafe" ($160 c/u = $640)
    const acc = await core.executeOperationAsync({
      operation_type: 'finance.accounts.create',
      payload: { name: 'Débito', currency: 'MXN', account_type: 'CHECKING' },
    });
    await core.executeOperationAsync({
      operation_type: 'finance.recordIncome',
      payload: { account_id: acc.result.id, amount: 10000, category: 'salary', occurred_at: '2026-12-01T10:00:00Z' },
    });
    for (const day of ['02', '04', '05', '07']) {
      await core.executeOperationAsync({
        operation_type: 'finance.recordExpense',
        payload: {
          account_id: acc.result.id,
          amount: 160,
          category: 'cafe',
          description: 'Café y snack',
          occurred_at: `2026-12-${day}T12:00:00Z`,
        },
      });
    }

    // Verificar vía HTTP GET /api/system/readiness sin escribir en SQLite
    const db = core.persistenceService.getReadDatabase();
    const beforeSnap = captureDatabaseSnapshot(db);
    const httpRes = await fetch(`${baseUrl}/api/system/readiness?referenceDate=2026-12-07`);
    assert.equal(httpRes.status, 200);
    const payload = (await httpRes.json()).data;
    assertDatabaseSnapshotsEqual(captureDatabaseSnapshot(db), beforeSnap, 'GET /api/system/readiness no debe escribir en SQLite');

    assert.equal(payload.stressAlert.detected, true);
    assert.equal(payload.stressAlert.maxStressLevel, 5);
    assert.ok(payload.stressAlert.recommendedExercises.length >= 2);
    assert.ok(payload.stressAlert.recommendedDocs.some((d) => d.title.includes('respiración')));

    assert.equal(payload.antExpenseAlert.detected, true);
    assert.equal(payload.antExpenseAlert.totalMonthlyLeak, 640);
    assert.equal(payload.antExpenseAlert.annualizedLeak, 7680);
    assert.equal(payload.antExpenseAlert.categories[0].category, 'cafe');
    assert.equal(payload.antExpenseAlert.categories[0].count, 4);

    // Verificar herramienta MCP equivalente
    const mcpOut = await core.mcpServer.callTool('nexus_get_readiness_and_alerts', { referenceDate: '2026-12-07' });
    assert.equal(mcpOut.stressAlert.detected, true);
    assert.equal(mcpOut.antExpenseAlert.detected, true);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    core.shutdown();
    dirs.cleanup();
  }
});
