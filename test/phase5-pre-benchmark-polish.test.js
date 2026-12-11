import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { createNexusCore } from '../src/core/nexus-core.js';
import { createCoreHttpServer } from '../src/interfaces/http/http-server.js';
import { captureDatabaseSnapshot, assertDatabaseSnapshotsEqual } from './http-method-integrity.test.js';

function makeTempDirs() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nl-phase5-'));
  return {
    root,
    dataDir: path.join(root, 'data'),
    backupDir: path.join(root, 'backups'),
  };
}

async function startServer(core) {
  const server = createCoreHttpServer(core);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  return { server, baseUrl: `http://127.0.0.1:${port}` };
}

async function apiJson(baseUrl, reqPath, { method = 'GET', body = null, headers = {} } = {}) {
  const res = await fetch(`${baseUrl}${reqPath}`, {
    method,
    headers: { 'content-type': 'application/json', ...headers },
    body: body !== null ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  return {
    status: res.status,
    json: text ? JSON.parse(text) : null,
  };
}

test('Phase 5 · 1 — Guardia de crisis (P0-8), parser determinista rápido y filtro de herramientas MCP por área', async (t) => {
  const dirs = makeTempDirs();
  let llmCallCount = 0;
  let lastToolsCount = null;

  const mockFetch = async (url, init = {}) => {
    const u = String(url);
    if (u.endsWith('/api/tags')) {
      return new Response(JSON.stringify({ models: [{ name: 'qwen3:8b', size: 5 * 1024 ** 3 }] }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }
    if (u.endsWith('/api/chat')) {
      llmCallCount += 1;
      const body = JSON.parse(init.body || '{}');
      lastToolsCount = Array.isArray(body.tools) ? body.tools.length : 0;
      return new Response(
        JSON.stringify({
          message: { role: 'assistant', content: 'Tu saldo en Finanzas fue consultado.' },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    }
    return new Response('{}', { status: 404 });
  };

  const core = createNexusCore({
    dataDir: dirs.dataDir,
    backupDir: dirs.backupDir,
    timezone: 'America/Mexico_City',
    ollamaEndpoint: 'http://127.0.0.1:11434',
    ollamaModel: 'qwen3:8b',
    fetchFn: mockFetch,
    nowFn: () => new Date('2026-12-08T19:00:00.000Z'),
  });
  const { server, baseUrl } = await startServer(core);
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    core.shutdown();
    fs.rmSync(dirs.root, { recursive: true, force: true });
  });

  // 1. P0-8: Guardia determinista de crisis NUNCA llama al LLM pequeño
  const crisisRes = await apiJson(baseUrl, '/api/copilot/chat', {
    method: 'POST',
    body: { message: 'Siento que ya no puedo más y me quiero morir', referenceDate: '2026-12-08' },
  });
  assert.equal(crisisRes.status, 200);
  assert.equal(crisisRes.json.data.crisisGuardTriggered, true);
  assert.equal(crisisRes.json.data.mode, 'deterministic_crisis_guard');
  assert.match(crisisRes.json.data.assistantMessage.content, /800 911 2000/);
  assert.equal(llmCallCount, 0);

  // 2. Parser determinista rápido: captura en inbox sin despertar LLM y genera acción reversible
  const fastInbox = await apiJson(baseUrl, '/api/copilot/chat', {
    method: 'POST',
    body: { message: 'captura en inbox: comprar focos LED', referenceDate: '2026-12-08' },
  });
  assert.equal(fastInbox.status, 200);
  assert.equal(fastInbox.json.data.mode, 'deterministic_fast_parser');
  assert.equal(fastInbox.json.data.executedActions.length, 1);
  assert.equal(llmCallCount, 0);

  // 3. Cuando sí entra el LLM con activeView="finance", solo recibe herramientas filtradas (<= 12)
  const financeChat = await apiJson(baseUrl, '/api/copilot/chat', {
    method: 'POST',
    body: {
      message: 'Analiza cómo vengo este mes con mis pagos',
      referenceDate: '2026-12-08',
      activeView: 'finance',
    },
  });
  assert.equal(financeChat.status, 200);
  assert.equal(financeChat.json.data.mode, 'ai_assisted');
  assert.equal(llmCallCount, 1);
  assert.ok(lastToolsCount > 0 && lastToolsCount <= 12, `Debe filtrar herramientas (recibidas: ${lastToolsCount})`);
});

test('Phase 5 · 2 — P0-7 cifrado .tar.gz.enc, Búsqueda global, Router, Bóveda de tickets, Revisión de mañana y Purga segura', async (t) => {
  const dirs = makeTempDirs();
  const core = createNexusCore({
    dataDir: dirs.dataDir,
    backupDir: dirs.backupDir,
    timezone: 'America/Mexico_City',
    nowFn: () => new Date('2026-12-08T19:00:00.000Z'),
  });
  const { server, baseUrl } = await startServer(core);
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    core.shutdown();
    fs.rmSync(dirs.root, { recursive: true, force: true });
  });

  // Poblar datos de prueba mínimos
  await apiJson(baseUrl, '/api/tasks', {
    method: 'POST',
    body: { title: 'Comprar garrafón de agua', description: 'Prueba fase 5' },
  });
  const acc = await core.executeOperationAsync({
    operation_type: 'finance.accounts.create',
    payload: { name: 'Efectivo', currency: 'MXN', account_type: 'CASH' },
  });
  assert.equal(acc.success, true);

  // 1. Guardar comprobante en Bóveda con auto-registro de gasto en Finanzas
  const tinyPngB64 = Buffer.from('fake-receipt-image-bytes').toString('base64');
  const receiptRes = await apiJson(baseUrl, '/api/vault/receipts', {
    method: 'POST',
    body: {
      filename: 'ticket-chedraui.png',
      base64Content: tinyPngB64,
      merchant: 'Chedraui',
      total: 320,
      category: 'despensa',
      autoRecordExpense: true,
    },
  });
  assert.equal(receiptRes.status, 201);
  assert.equal(receiptRes.json.data.merchant, 'Chedraui');
  assert.equal(receiptRes.json.data.recordedTx.amount, 320);

  // 2. Router multi-modelo y verificación VRAM
  const routerPut = await apiJson(baseUrl, '/api/ai/router', {
    method: 'PUT',
    body: { daily: 'gpt-oss:20b', vision: 'gemma4:e4b', night_heavy: 'gpt-oss:20b', vramLimitGb: 12 },
  });
  assert.equal(routerPut.status, 200);
  assert.equal(routerPut.json.data.vramCheck.fitsCleanly, false);
  assert.ok(routerPut.json.data.vramCheck.warning);

  // 3. Cola nocturna -> Revisión de la Mañana
  const job = await apiJson(baseUrl, '/api/ai/queue', {
    method: 'POST',
    body: { title: 'Resumen semanal nocturno', prompt: 'Resume avances', scheduleWindow: 'night_22_06' },
  });
  assert.equal(job.status, 201);
  await apiJson(baseUrl, `/api/ai/queue/${job.json.data.id}/run`, { method: 'POST', body: {} });

  // Verificar 0 escrituras en todos los nuevos GET
  const db = core.persistenceService.getReadDatabase();
  const snapBefore = captureDatabaseSnapshot(db);
  const searchRes = await apiJson(baseUrl, '/api/search?q=Chedraui');
  assert.equal(searchRes.status, 200);
  assert.ok(searchRes.json.data.total >= 1);
  const receiptsList = await apiJson(baseUrl, '/api/vault/receipts');
  assert.equal(receiptsList.status, 200);
  assert.equal(receiptsList.json.data.length, 1);
  const morningList = await apiJson(baseUrl, '/api/ai/morning-review');
  assert.equal(morningList.status, 200);
  assert.equal(morningList.json.data.length, 1);
  const routerGet = await apiJson(baseUrl, '/api/ai/router');
  assert.equal(routerGet.status, 200);
  const snapAfter = captureDatabaseSnapshot(db);
  assertDatabaseSnapshotsEqual(snapBefore, snapAfter, 'GET endpoints Fase 5');

  // Resolver Revisión de la Mañana
  const resolveMorning = await apiJson(baseUrl, `/api/ai/morning-review/${morningList.json.data[0].id}/resolve`, {
    method: 'POST',
    body: { action: 'ACCEPTED' },
  });
  assert.equal(resolveMorning.status, 200);
  assert.equal(resolveMorning.json.data.reviewStatus, 'ACCEPTED');

  // 4. P0-7 y R-2: respaldo cifrado .tar.gz.enc (AES-256-GCM) entregado como archivo
  const tasksBefore = (await apiJson(baseUrl, '/api/tasks')).json.data.length;
  assert.ok(tasksBefore > 0);
  const encRes = await fetch(`${baseUrl}/api/backups/archive`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-nexus-ui-token': server.uiSessionToken },
    body: JSON.stringify({ passphrase: 'lunar-secret-key' }),
  });
  assert.equal(encRes.status, 200);
  assert.match(encRes.headers.get('x-nexus-filename'), /\.tar\.gz\.enc$/);
  const encBytes = Buffer.from(await encRes.arrayBuffer());
  assert.equal(encBytes.subarray(0, 6).toString('utf8'), 'NLENC1');

  const binHeaders = { 'content-type': 'application/octet-stream', 'x-nexus-ui-token': server.uiSessionToken };
  const wrongPass = await fetch(`${baseUrl}/api/backups/inspect`, {
    method: 'POST',
    headers: { ...binHeaders, 'x-nexus-passphrase': 'wrong' },
    body: encBytes,
  });
  assert.equal(wrongPass.status, 403);
  const okPass = await fetch(`${baseUrl}/api/backups/inspect`, {
    method: 'POST',
    headers: { ...binHeaders, 'x-nexus-passphrase': encodeURIComponent('lunar-secret-key') },
    body: encBytes,
  });
  assert.equal(okPass.status, 200);
  assert.equal((await okPass.json()).data.verification.ok, true);

  // 5. P0-1: Purga segura de datos de prueba con respaldo automático previo (endpoint aislado + token UI + frase)
  const purgeDenied = await apiJson(baseUrl, '/api/system/purge', {
    method: 'POST',
    headers: { 'x-nexus-ui-token': server.uiSessionToken },
    body: { confirm: false, phrase: 'BORRAR TODO' },
  });
  assert.notEqual(purgeDenied.status, 200);

  const purgeOk = await apiJson(baseUrl, '/api/system/purge', {
    method: 'POST',
    headers: { 'x-nexus-ui-token': server.uiSessionToken },
    body: { confirm: true, phrase: 'BORRAR TODO' },
  });
  assert.equal(purgeOk.status, 200);
  assert.equal(purgeOk.json.data.purged, true);
  assert.equal(purgeOk.json.data.backupCreated, null, 'la purga no respalda por su cuenta (R-4)');
  const tasksAfterPurge = await apiJson(baseUrl, '/api/tasks');
  assert.equal(tasksAfterPurge.json.data.length, 0);

  // R-3: empezar de nuevo y luego volver al respaldo cifrado: los datos regresan
  const restored = await fetch(`${baseUrl}/api/backups/restore`, {
    method: 'POST',
    headers: { ...binHeaders, 'x-nexus-confirm': 'RESTAURAR', 'x-nexus-passphrase': encodeURIComponent('lunar-secret-key') },
    body: encBytes,
  });
  assert.equal(restored.status, 200);
  const tasksBack = await apiJson(baseUrl, '/api/tasks');
  assert.equal(tasksBack.json.data.length, tasksBefore, 'las tareas vuelven tras restaurar');
  assert.equal(fs.existsSync(dirs.backupDir), false, 'Nexus no guardó respaldos en su carpeta');

  // Confirmar esquema intacto (la base se reabrió al restaurar)
  const tblRow = core.persistenceService.getReadDatabase().prepare("SELECT count(*) AS cnt FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").get();
  assert.equal(tblRow.cnt, 113);
});

// O-28: la parte P0-3 (cierre de semana del motor anterior, que no contaba como fallo
// una interrupción justificada) se retiró con él. El aprendizaje nuevo todavía no
// distingue esas causas externas: queda anotado como O-38 en el reporte.
test('Phase 5 · 3 — Metas en PRINCIPAL', () => {
  const html = fs.readFileSync(path.resolve(process.cwd(), 'public/index.html'), 'utf8');
  const principalSection = html.split('<div class="nav-section-label">ESPACIOS DE VIDA</div>')[0];
  assert.ok(principalSection.includes('id="tab-growth"'), 'Metas y Hábitos debe vivir en PRINCIPAL');
  assert.ok(fs.existsSync(path.resolve(process.cwd(), 'public/js/human-labels.js')), 'Debe existir human-labels.js');
});
