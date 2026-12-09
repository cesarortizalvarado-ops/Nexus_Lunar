import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { createNexusCore } from '../src/core/nexus-core.js';
import { createCoreHttpServer } from '../src/interfaces/http/http-server.js';
import { createNexusMcpServer } from '../src/integration/mcp/nexus-mcp-server.js';
import { captureDatabaseSnapshot, assertDatabaseSnapshotsEqual } from './http-method-integrity.test.js';

function makeTempDirs() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-redesign-test-'));
  return {
    root,
    dataDir: path.join(root, 'data'),
    backupDir: path.join(root, 'backups'),
  };
}

async function startServer(core) {
  const server = createCoreHttpServer(core);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  return {
    server,
    baseUrl: `http://127.0.0.1:${addr.port}`,
  };
}

async function apiJson(baseUrl, reqPath, { method = 'GET', body = null } = {}) {
  const headers = { Accept: 'application/json' };
  if (body !== null) {
    headers['Content-Type'] = 'application/json';
  }
  const res = await fetch(`${baseUrl}${reqPath}`, {
    method,
    headers,
    body: body !== null ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  return {
    status: res.status,
    json: text ? JSON.parse(text) : null,
  };
}

test('Productivity learner: analiza señales de apps externas y ejecuciones sin escribir en SQLite al consultar GET', async (t) => {
  const dirs = makeTempDirs();
  const core = createNexusCore({
    dataDir: dirs.dataDir,
    backupDir: dirs.backupDir,
    timezone: 'America/Mexico_City',
    nowFn: () => new Date('2026-12-08T15:00:00Z'),
  });
  const { server, baseUrl } = await startServer(core);
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(dirs.root, { recursive: true, force: true });
  });

  const mcpServer = createNexusMcpServer({ core });

  // Tres señales del ecosistema en horario nocturno (alineado con MIN_SAMPLES = 3 en UI y learner)
  await mcpServer.callTool('nexus_receive_ecosystem_signal', {
    source_app: 'efecto_luna_music',
    external_reference: 'luna://track/nocturno-1',
    summary: 'Avance de mezcla en pista Nocturno',
    content: 'Se completó la batería y el bajo en 90 minutos.',
    metadata: { productiveWindow: '21:00-22:30', minutesSpent: 90, progressPct: 65 },
  });

  await mcpServer.callTool('nexus_receive_ecosystem_signal', {
    source_app: 'owl_study',
    external_reference: 'owl://cpp/punteros',
    summary: 'Temario C++: punteros y memoria',
    content: 'Unidad 3 completada sin bloqueos.',
    metadata: { productiveWindow: '20:00-21:00', minutesSpent: 60, progressPct: 80 },
  });

  await mcpServer.callTool('nexus_receive_ecosystem_signal', {
    source_app: 'owl_investigacion',
    external_reference: 'owl://notes/arquitectura',
    summary: 'Notas atómicas de arquitectura',
    content: 'Resumen técnico completado.',
    metadata: { productiveWindow: '22:00-23:15', minutesSpent: 75, progressPct: 90 },
  });

  const db = core.persistenceService.getReadDatabase();
  const snapBeforeGet = captureDatabaseSnapshot(db);
  const res = await apiJson(baseUrl, '/api/planning/productivity?days=30');
  const snapAfterGet = captureDatabaseSnapshot(db);
  assertDatabaseSnapshotsEqual(snapBeforeGet, snapAfterGet, 'GET /api/planning/productivity');

  assert.equal(res.status, 200);
  const profile = res.json.data;
  assert.equal(profile.hasEnoughData, true);
  assert.ok(profile.totalSamples >= 3);
  assert.equal(profile.ecosystemSignalsCount, 3);
  assert.equal(profile.recommendedSlot.id, 'night');
  assert.equal(profile.recommendedSlot.avgDurationMinutes, 75);
  assert.ok(profile.domainAverages.some((d) => d.domain === 'efecto_luna_music' && d.avgDurationMinutes === 90));
  assert.ok(profile.domainAverages.some((d) => d.domain === 'owl_study' && d.avgDurationMinutes === 60));
});

test('Knowledge & AI bridge: add_knowledge_entry via MCP + importación directa MARKDOWN', async (t) => {
  const dirs = makeTempDirs();
  const core = createNexusCore({
    dataDir: dirs.dataDir,
    backupDir: dirs.backupDir,
    timezone: 'America/Mexico_City',
    nowFn: () => new Date('2026-12-08T15:00:00Z'),
  });
  const { server, baseUrl } = await startServer(core);
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(dirs.root, { recursive: true, force: true });
  });

  const mcpServer = createNexusMcpServer({ core });

  // 1. Verificar formatos soportados sin escribir en DB
  const formatsRes = await apiJson(baseUrl, '/api/knowledge/formats');
  assert.equal(formatsRes.status, 200);
  const formatsList = formatsRes.json.data?.formats || formatsRes.json.data;
  assert.ok(Array.isArray(formatsList));
  for (const fmt of ['MARKDOWN', 'CSV', 'JSON', 'XLSX']) {
    assert.ok(formatsList.includes(fmt), `Falta formato esperado: ${fmt}`);
  }

  // 2. Propuesta IA add_knowledge_entry vía MCP + aplicación humana
  const propResult = await mcpServer.callTool('nexus_propose_operation', {
    type: 'add_knowledge_entry',
    rationale: 'Agregar alimento base de nutrición solicitado por el usuario',
    payload: {
      libraryName: 'Alimentos Base',
      libraryKind: 'catalog_large',
      category: 'foods',
      title: 'Pechuga de pollo',
      summary: 'Proteína magra estándar por 100g',
      content: 'Peso promedio: 100g | 165 kcal | Proteína 31g | Potasio 256mg.',
      structuredData: {
        averageWeightGrams: 100,
        calories: 165,
        mineralsAndNutrients: 'Potasio 256mg, Fósforo 228mg',
      },
    },
  });

  assert.ok(propResult?.proposal?.id);
  const applyRes = await apiJson(baseUrl, `/api/copilot/proposals/${propResult.proposal.id}/apply`, {
    method: 'POST',
    body: { approved: true },
  });
  assert.equal(applyRes.status, 200);

  const libsRes = await apiJson(baseUrl, '/api/libraries');
  assert.equal(libsRes.status, 200);
  const libs = libsRes.json.data;
  const foodsLib = libs.find((l) => l.name === 'Alimentos Base');
  assert.ok(foodsLib, 'Debe haberse creado la biblioteca Alimentos Base');

  const docsRes = await apiJson(baseUrl, `/api/knowledge/documents?library_id=${encodeURIComponent(foodsLib.id)}`);
  assert.equal(docsRes.status, 200);
  assert.ok(docsRes.json.data.some((d) => d.title === 'Pechuga de pollo'));

  // 3. Importación directa MARKDOWN en biblioteca
  const importRes = await apiJson(baseUrl, '/api/knowledge/import-content', {
    method: 'POST',
    body: {
      library_id: foodsLib.id,
      source_format: 'MARKDOWN',
      filename: 'guia.md',
      content: '# Guía Nutricional\nBajar 0.5 kg por semana de forma sostenible.\n',
    },
  });
  assert.equal(importRes.status, 201);
  assert.equal(importRes.json.data.status, 'COMPLETED');
  assert.ok(importRes.json.data.result_summary.imported_count >= 1);
});

test('Android Sync API & Voz local: bundle GET solo lectura, push de actualizaciones y fallback TTS', async (t) => {
  const dirs = makeTempDirs();
  const core = createNexusCore({
    dataDir: dirs.dataDir,
    backupDir: dirs.backupDir,
    timezone: 'America/Mexico_City',
    nowFn: () => new Date('2026-12-08T15:00:00Z'),
  });
  const { server, baseUrl } = await startServer(core);
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(dirs.root, { recursive: true, force: true });
  });

  // 1. GET /api/sync/bundle sin escrituras
  const db = core.persistenceService.getReadDatabase();
  const snapBefore = captureDatabaseSnapshot(db);
  const bundleRes = await apiJson(baseUrl, '/api/sync/bundle?referenceDate=2026-12-08');
  const snapAfter = captureDatabaseSnapshot(db);
  assertDatabaseSnapshotsEqual(snapBefore, snapAfter, 'GET /api/sync/bundle');

  assert.equal(bundleRes.status, 200);
  const bundle = bundleRes.json.data;
  assert.equal(bundle.schemaVersion, '1.0');
  assert.ok(Array.isArray(bundle.syncTransports));
  assert.ok(bundle.readiness);

  // 2. POST /api/sync/push aplica mood_checkin y ecosystem_signal
  const pushRes = await apiJson(baseUrl, '/api/sync/push', {
    method: 'POST',
    body: {
      deviceId: 'pixel-dante',
      updates: [
        {
          type: 'mood_checkin',
          payload: {
            entry_date: '2026-12-08',
            mood_score: 4,
            energy_level: 4,
            stress_level: 2,
            mood_label: 'calm',
          },
        },
        {
          type: 'ecosystem_signal',
          payload: {
            summary: 'Caminata móvil',
            content: '30 min al aire libre registrados desde Android',
            metadata: { minutesSpent: 30 },
          },
        },
      ],
    },
  });
  assert.equal(pushRes.status, 201);
  assert.equal(pushRes.json.data.deviceId, 'pixel-dante');
  assert.equal(pushRes.json.data.appliedCount, 2);
  assert.equal(pushRes.json.data.errorCount, 0);

  // 3. Capacidades de voz y fallback TTS limpio sin endpoint neuronal configurado
  const capsRes = await apiJson(baseUrl, '/api/voice/capabilities');
  assert.equal(capsRes.status, 200);
  assert.equal(capsRes.json.data.tts.externalLocalTtsConfigured, false);
  assert.equal(capsRes.json.data.tts.supportsCustomClonedVoice, true);
  assert.equal(capsRes.json.data.tts.browserFallbackAvailable, true);

  const speakRes = await apiJson(baseUrl, '/api/voice/speak', {
    method: 'POST',
    body: { text: 'Hola Dante' },
  });
  assert.equal(speakRes.status, 200);
  assert.equal(speakRes.json.data.synthesized, false);
  assert.equal(speakRes.json.data.fallbackBrowserTts, true);
});
