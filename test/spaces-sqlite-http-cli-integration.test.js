import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';

import { createNexusCore } from '../src/core/nexus-core.js';
import { createCoreHttpServer } from '../src/interfaces/http/http-server.js';
import { runCli } from '../src/interfaces/cli/nexus-cli.js';
import { LATEST_SCHEMA_VERSION } from '../src/infrastructure/persistence/migrations/index.js';

function makeTempDirs() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nl-spaces-b5-'));
  return {
    root,
    dataDir: path.join(root, 'data'),
    backupDir: path.join(root, 'backups'),
    cleanup() {
      fs.rmSync(root, { recursive: true, force: true });
    },
  };
}

function sendHttp(port, { method = 'GET', reqPath = '/health', headers = {}, body = null } = {}) {
  return new Promise((resolve, reject) => {
    const payloadStr = body === null ? null : (typeof body === 'string' ? body : JSON.stringify(body));
    const finalHeaders = {
      Host: `127.0.0.1:${port}`,
      ...(payloadStr !== null ? { 'content-type': 'application/json', 'content-length': Buffer.byteLength(payloadStr) } : {}),
      ...headers,
    };
    const req = http.request(
      { host: '127.0.0.1', port, method, path: reqPath, headers: finalHeaders },
      (res) => {
        let data = '';
        res.on('data', (chunk) => {
          data += chunk;
        });
        res.on('end', () => {
          let json = null;
          try {
            json = JSON.parse(data);
          } catch {
            // ignore non-json
          }
          resolve({ statusCode: res.statusCode, headers: res.headers, rawBody: data, json });
        });
      }
    );
    req.on('error', reject);
    if (payloadStr !== null) req.write(payloadStr);
    req.end();
  });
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
    {
      type: 'freelance',
      title: 'Audio Lab',
      targetWeeklyHours: 4,
      historicalIncomes: [{ amount: 2000 }],
    },
  ],
  recurringCommitments: [
    { name: 'Netflix', amount: 220, frequency: 'monthly', dueDayOfMonth: 15 },
  ],
  preferences: { dislikedIngredients: ['hígado'] },
};

test('BLOQUE 5 · 1 — SQLite v18 + Respaldo y Restauración íntegra de Espacios Especializados', async () => {
  const dirs = makeTempDirs();
  const core = createNexusCore({
    dataDir: dirs.dataDir,
    backupDir: dirs.backupDir,
    timezone: 'America/Mexico_City',
    nowFn: () => new Date('2026-11-21T18:00:00.000Z'),
  });

  try {
    assert.equal(core.persistenceService.getSchemaVersion(), LATEST_SCHEMA_VERSION);

    const saveProf = await core.executeOperationAsync({
      operation_type: 'spaces.profile.save',
      payload: { profile: sampleProfile, recordedAt: '2026-11-01T10:00:00.000Z' },
    });
    assert.equal(saveProf.success, true);

    const updBio = await core.executeOperationAsync({
      operation_type: 'spaces.biometrics.update',
      payload: { currentWeightKg: 79.5, recordedAt: '2026-11-20T10:00:00.000Z' },
    });
    assert.equal(updBio.success, true);

    const labRes = await core.executeOperationAsync({
      operation_type: 'spaces.clinical.record',
      payload: { triglycerides: 185, recordedAt: '2026-11-18T09:00:00.000Z' },
    });
    assert.equal(labRes.success, true);
    assert.equal(labRes.result.evaluation.hasAlerts, true);

    const payRes = await core.executeOperationAsync({
      operation_type: 'spaces.commitments.pay',
      payload: { commitmentName: 'Netflix', amount: 220, paidAt: '2026-11-21T12:00:00.000Z' },
    });
    assert.equal(payRes.success, true);

    // Respaldar: archivo que el usuario guarda donde quiere (R-2)
    const bkpRes = await core.executeOperationAsync({
      operation_type: 'backup.archive.create',
      payload: { reason: 'pre-corruption-v18' },
    });
    assert.equal(bkpRes.success, true);
    const savedArchive = path.join(dirs.root, 'mi-usb', bkpRes.result.filename);
    fs.mkdirSync(path.dirname(savedArchive), { recursive: true });
    fs.copyFileSync(bkpRes.result.filePath, savedArchive);
    await core.executeOperationAsync({ operation_type: 'backup.archive.discard', payload: { workId: bkpRes.result.workId } });
    // Mutación posterior que queremos revertir al restaurar
    const corruptWeight = await core.executeOperationAsync({
      operation_type: 'spaces.biometrics.update',
      payload: { currentWeightKg: 99.9, recordedAt: '2026-11-22T10:00:00.000Z' },
    });
    assert.equal(corruptWeight.success, true);
    assert.equal(core.specializedSpacesService.getSnapshot().profile.biometrics.currentWeightKg, 99.9);

    // Restaurar desde el archivo con confirmación explícita (R-3)
    const restoreRes = await core.executeOperationAsync({
      operation_type: 'restore.fromArchive',
      payload: { filePath: savedArchive },
      authorization: { approved: true, authorized_by: 'dante', scope: 'restore.fromArchive' },
    });
    assert.equal(restoreRes.success, true);

    // Verificar recuperación intacta desde SQLite
    const restoredSnap = await core.executeOperationAsync({
      operation_type: 'spaces.snapshot',
      payload: { referenceDate: '2026-11-21' },
    });
    assert.equal(restoredSnap.success, true);
    assert.equal(restoredSnap.result.profile.biometrics.currentWeightKg, 79.5);
    assert.equal(restoredSnap.result.latestClinicalPanel.triglycerides, 185);
    assert.equal(restoredSnap.result.unpaidCommitments.length, 0);

  } finally {
    core.shutdown();
    dirs.cleanup();
  }
});

// O-28: BLOQUE 5 · 2 probaba el ensamblador del motor anterior y se retiró con él.

test('BLOQUE 5 · 3 — Flujo HTTP REST + Guardias NL-SEC-HTTP-001 y bloqueo de aprobación por IA', async () => {
  const dirs = makeTempDirs();
  const core = createNexusCore({
    dataDir: dirs.dataDir,
    backupDir: dirs.backupDir,
    timezone: 'America/Mexico_City',
    nowFn: () => new Date('2026-11-21T18:00:00.000Z'),
  });
  const server = createCoreHttpServer(core);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();

  try {
    const resProf = await sendHttp(port, {
      method: 'POST',
      reqPath: '/api/spaces/profile',
      body: { profile: sampleProfile, recordedAt: '2026-11-01T10:00:00.000Z' },
    });
    assert.equal(resProf.statusCode, 201);

    const resBio = await sendHttp(port, {
      method: 'PATCH',
      reqPath: '/api/spaces/biometrics',
      body: { currentWeightKg: 78.8, recordedAt: '2026-11-20T10:00:00.000Z' },
    });
    assert.equal(resBio.statusCode, 200);

    const resClin = await sendHttp(port, {
      method: 'POST',
      reqPath: '/api/spaces/clinical',
      body: { triglycerides: 180, recordedAt: '2026-11-20T11:00:00.000Z' },
    });
    assert.equal(resClin.statusCode, 201);

    const resSnap = await sendHttp(port, {
      method: 'GET',
      reqPath: '/api/spaces/snapshot?referenceDate=2026-11-21',
    });
    assert.equal(resSnap.statusCode, 200);
    assert.equal(resSnap.json.data.profile.biometrics.currentWeightKg, 78.8);

    // O-28: las rutas y operaciones del motor anterior ya no existen
    for (const [method, reqPath] of [
      ['POST', '/api/planning/saturday/prepare'],
      ['POST', '/api/planning/saturday/approve'],
      ['GET', '/api/planning/baselines'],
      ['GET', '/api/planning/baselines/wk-http-01'],
      ['POST', '/api/planning/baselines/wk-http-01/executions'],
    ]) {
      const res = await sendHttp(port, { method, reqPath, body: method === 'POST' ? {} : undefined });
      assert.equal(res.statusCode, 404, `${method} ${reqPath} ya no debe existir`);
    }
    for (const operation_type of ['saturday.review.prepare', 'saturday.baseline.approve', 'spaces.baselines.list', 'week.execution.record']) {
      const res = await sendHttp(port, { method: 'POST', reqPath: '/api/operations', body: { operation_type, payload: {} } });
      assert.ok(res.statusCode >= 400 && res.statusCode < 500, `${operation_type} ya no debe existir (${res.statusCode})`);
    }

    const resCopilot = await sendHttp(port, {
      method: 'POST',
      reqPath: '/api/copilot/proposals',
      body: { text: 'Hoy peso 78.5 kg y pagué Netflix 220' },
    });
    assert.equal(resCopilot.statusCode, 200);
    assert.equal(resCopilot.json.data.mode, 'deterministic_fallback');
    assert.equal(resCopilot.json.data.acceptedProposals.length, 2);

    // NL-SEC-HTTP-001: GET a /api/operations con mutación bloqueado con 405
    const badGetMutation = await sendHttp(port, {
      method: 'GET',
      reqPath: '/api/operations?operation_type=spaces.profile.save',
    });
    assert.equal(badGetMutation.statusCode, 405);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    core.shutdown();
    dirs.cleanup();
  }
});

test('BLOQUE 5 · 4 — Flujo CLI para spaces y copilot devuelve código 0 y JSON válido', async () => {
  const dirs = makeTempDirs();
  const cfg = { dataDir: dirs.dataDir, backupDir: dirs.backupDir };

  try {
    const out1 = [];
    const code1 = await runCli(['spaces', 'snapshot'], cfg, {
      stdout: (txt) => out1.push(txt),
      stderr: (txt) => out1.push(txt),
    });
    assert.equal(code1, 0);
    const snapJson = JSON.parse(out1.join(''));
    assert.equal(snapJson.profile, null);
    assert.equal(snapJson.baselines, undefined, 'O-28: el snapshot ya no trae baselines');

    const out2 = [];
    const code2 = await runCli(['copilot', 'draft', '--text', 'Hoy peso 79 kg'], cfg, {
      stdout: (txt) => out2.push(txt),
      stderr: (txt) => out2.push(txt),
    });
    assert.equal(code2, 0);
    const copilotJson = JSON.parse(out2.join(''));
    assert.equal(copilotJson.mode, 'deterministic_fallback');
    assert.equal(copilotJson.acceptedProposals.length, 1);
    assert.equal(copilotJson.acceptedProposals[0].type, 'update_weight');
    assert.equal(copilotJson.acceptedProposals[0].payload.currentWeightKg, 79);
  } finally {
    dirs.cleanup();
  }
});
