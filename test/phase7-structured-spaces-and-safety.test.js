import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { createNexusCore } from '../src/core/nexus-core.js';
import { createCoreHttpServer } from '../src/interfaces/http/http-server.js';
import { createNexusMcpServer } from '../src/integration/mcp/nexus-mcp-server.js';
import { assertDatabaseSnapshotsEqual, captureDatabaseSnapshot } from './http-method-integrity.test.js';
import { LATEST_SCHEMA_VERSION } from '../src/infrastructure/persistence/migrations/index.js';

function makeTempDirs() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nl-phase7-'));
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
  return { status: res.status, json: text ? JSON.parse(text) : null };
}

test('Phase 7 · 1 — Esquema v26 (112 tablas), 5 espacios estructurados, recurrencia y enlace financiero', async (t) => {
  const dirs = makeTempDirs();
  const core = createNexusCore({
    dataDir: dirs.dataDir,
    backupDir: dirs.backupDir,
    timezone: 'America/Mexico_City',
    nowFn: () => new Date('2026-12-08T18:00:00.000Z'),
  });
  const { server, baseUrl } = await startServer(core);
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    core.shutdown();
    fs.rmSync(dirs.root, { recursive: true, force: true });
  });

  const health = await apiJson(baseUrl, '/health');
  assert.equal(health.status, 200);
  assert.equal(health.json.schema_version, LATEST_SCHEMA_VERSION);

  const roDb = core.persistenceService.getReadDatabase();
  const tblRow = roDb.prepare("SELECT count(*) AS cnt FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").get();
  assert.equal(tblRow.cnt, 120);

  // Cuenta base para probar enlace financiero
  core.financialAccountService.createAccount({
    name: 'Cuenta Principal',
    account_type: 'BANK',
    currency: 'MXN',
    initial_balance: 5000,
  });

  // 1. Creativo: sin movimientos enlazados -> "Sin datos", luego ingreso real enlazado
  const pieceRes = await apiJson(baseUrl, '/api/spaces/v2/items', {
    method: 'POST',
    body: {
      area: 'creative',
      kind: 'piece',
      title: 'EP Lunar Track 01',
      due_date: '2026-12-10',
      attrs: { platform: 'Spotify' },
    },
  });
  assert.equal(pieceRes.status, 201);
  const pieceId = pieceRes.json.data.id;

  const emptyFinSummary = await apiJson(baseUrl, '/api/spaces/v2/summary?area=creative');
  assert.equal(emptyFinSummary.status, 200);
  assert.equal(emptyFinSummary.json.data.kpis[2].value, 'Sin datos');

  const creativeIncome = await apiJson(baseUrl, '/api/spaces/v2/events', {
    method: 'POST',
    body: {
      item_id: pieceId,
      event_type: 'payment',
      value_num: 1200,
      recordIncome: true,
      notes: 'Regalías iniciales',
    },
  });
  assert.equal(creativeIncome.status, 201);
  assert.equal(creativeIncome.json.data.financeTx.amount, 1200);

  const linkedFinSummary = await apiJson(baseUrl, '/api/spaces/v2/summary?area=creative');
  assert.equal(linkedFinSummary.json.data.kpis[2].value, '$1200');

  // 2. Aprendizaje: curso + sesión de 45 min + enlace a nota atómica
  const courseRes = await apiJson(baseUrl, '/api/spaces/v2/items', {
    method: 'POST',
    body: { area: 'learning', kind: 'course', title: 'C++ Moderno', attrs: { progress_pct: 35 } },
  });
  const noteRes = await apiJson(baseUrl, '/api/spaces/v2/items', {
    method: 'POST',
    body: { area: 'learning', kind: 'atomic_note', title: 'RAII y punteros únicos' },
  });
  await apiJson(baseUrl, '/api/spaces/v2/events', {
    method: 'POST',
    body: { item_id: courseRes.json.data.id, event_type: 'session', duration_minutes: 45 },
  });
  const linkRes = await apiJson(baseUrl, '/api/spaces/v2/links', {
    method: 'POST',
    body: {
      source_type: 'space_item',
      source_id: noteRes.json.data.id,
      target_type: 'space_item',
      target_id: courseRes.json.data.id,
      relation: 'supports_goal',
    },
  });
  assert.equal(linkRes.status, 201);

  const learningSum = await apiJson(baseUrl, '/api/spaces/v2/summary?area=learning');
  assert.equal(learningSum.json.data.kpis[1].value, '45 min');

  // 3. Hogar/Logística: mantenimiento vencido con recurrencia de 6 meses recalcula al marcar servicio
  const oilRes = await apiJson(baseUrl, '/api/spaces/v2/items', {
    method: 'POST',
    body: {
      area: 'home_logistics',
      kind: 'maintenance',
      title: 'Cambio de aceite',
      status: 'overdue',
      due_date: '2026-12-01',
      attrs: { recurrence_months: 6 },
    },
  });
  const svcRes = await apiJson(baseUrl, '/api/spaces/v2/events', {
    method: 'POST',
    body: { item_id: oilRes.json.data.id, event_type: 'service', event_date: '2026-12-01' },
  });
  assert.equal(svcRes.status, 201);
  assert.equal(svcRes.json.data.updatedItem.due_date, '2027-06-01');
  assert.equal(svcRes.json.data.updatedItem.status, 'active');

  // 4. Social: persona pendiente de contactar -> desaparece de alerta al registrar contacto
  const momRes = await apiJson(baseUrl, '/api/spaces/v2/items', {
    method: 'POST',
    body: {
      area: 'social',
      kind: 'person',
      title: 'Mamá',
      attrs: { contact_frequency_days: 7 },
    },
  });
  const socialBefore = await apiJson(baseUrl, '/api/spaces/v2/summary?area=social');
  assert.equal(socialBefore.json.data.kpis[0].value, '1');
  await apiJson(baseUrl, '/api/spaces/v2/events', {
    method: 'POST',
    body: { item_id: momRes.json.data.id, event_type: 'contact', event_date: '2026-12-08' },
  });
  const socialAfter = await apiJson(baseUrl, '/api/spaces/v2/summary?area=social');
  assert.equal(socialAfter.json.data.kpis[0].value, '0');

  // 5. Integridad HTTP: cero escrituras en GET de espacios v2 y production-mode
  const snapBeforeGet = captureDatabaseSnapshot(roDb);
  const getPaths = [
    '/api/system/production-mode',
    '/api/spaces/v2/catalog?area=creative',
    '/api/spaces/v2/items?area=creative',
    `/api/spaces/v2/items/${pieceId}`,
    '/api/spaces/v2/summary?area=creative',
  ];
  for (const p of getPaths) {
    const r = await apiJson(baseUrl, p);
    assert.equal(r.status, 200, `GET ${p} debe responder 200`);
  }
  const snapAfterGet = captureDatabaseSnapshot(roDb);
  assertDatabaseSnapshotsEqual(snapBeforeGet, snapAfterGet, 'Los endpoints GET v2 no deben escribir en SQLite');
});

test('Phase 7 · 2 — Aislamiento is_sensitive ante MCP, Bitácora Undo v2, Seguro Producción y OCR de Tickets', async (t) => {
  const dirs = makeTempDirs();
  const core = createNexusCore({
    dataDir: dirs.dataDir,
    backupDir: dirs.backupDir,
    timezone: 'America/Mexico_City',
    nowFn: () => new Date('2026-12-08T18:00:00.000Z'),
  });
  const { server, baseUrl } = await startServer(core);
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    core.shutdown();
    fs.rmSync(dirs.root, { recursive: true, force: true });
  });

  // 1. Aislamiento de privacidad: Citas médicas son sensibles por defecto y trámites sensibles se ocultan de la IA
  const medRes = await apiJson(baseUrl, '/api/spaces/v2/items', {
    method: 'POST',
    body: {
      area: 'health_medical',
      kind: 'medical_appointment',
      title: 'Estudio clínico anual',
      due_date: '2026-12-15',
    },
  });
  assert.equal(medRes.status, 201);
  assert.equal(medRes.json.data.is_sensitive, true);

  await apiJson(baseUrl, '/api/spaces/v2/items', {
    method: 'POST',
    body: {
      area: 'home_logistics',
      kind: 'obligation',
      title: 'Póliza secreta clave',
      is_sensitive: true,
    },
  });
  await apiJson(baseUrl, '/api/spaces/v2/items', {
    method: 'POST',
    body: {
      area: 'home_logistics',
      kind: 'maintenance',
      title: 'Filtro de agua cocina',
      is_sensitive: false,
    },
  });

  // Usuario directo SÍ ve sus elementos sensibles en UI
  const uiMedical = await apiJson(baseUrl, '/api/spaces/v2/items?area=health_medical');
  assert.equal(uiMedical.json.data.items.length, 1);

  // Pero MCP nexus_space_query (forAiContext: true) EXCLUYE los is_sensitive = 1
  const mcpServer = createNexusMcpServer({ core });
  const aiMed = await mcpServer.callTool('nexus_space_query', { area: 'health_medical' });
  assert.equal(aiMed.items.length, 0);
  const aiHome = await mcpServer.callTool('nexus_space_query', { area: 'home_logistics' });
  assert.equal(aiHome.items.length, 1);
  assert.equal(aiHome.items[0].title, 'Filtro de agua cocina');

  // 2. Escritura MCP + Deshacer reversible desde Bitácora
  const createdByAi = await mcpServer.callTool('nexus_space_save', {
    area: 'creative',
    kind: 'idea',
    title: 'Podcast sobre código local',
  });
  assert.equal(createdByAi.executed, true);
  assert.equal(createdByAi.undoSupported, true);

  const undoRes = await apiJson(baseUrl, `/api/ai/actions/${encodeURIComponent(createdByAi.actionId)}/undo`, {
    method: 'POST',
    body: {},
  });
  assert.equal(undoRes.status, 200);
  const creativeAfterUndo = await apiJson(baseUrl, '/api/spaces/v2/items?area=creative');
  assert.equal(creativeAfterUndo.json.data.items.length, 0);

  // 3. Seguro "Marcar inicio de datos reales" bloquea purga accidental sin frase exacta
  const prodOn = await apiJson(baseUrl, '/api/system/production-mode', {
    method: 'POST',
    body: { enabled: true },
  });
  assert.equal(prodOn.status, 200);
  assert.equal(prodOn.json.data.enabled, true);

  const blockedPurge = await apiJson(baseUrl, '/api/system/purge', {
    method: 'POST',
    headers: { 'x-nexus-ui-token': server.uiSessionToken },
    body: { confirm: true, phrase: 'otra cosa' },
  });
  assert.equal(blockedPurge.status, 403);

  const allowedPurge = await apiJson(baseUrl, '/api/system/purge', {
    method: 'POST',
    headers: { 'x-nexus-ui-token': server.uiSessionToken },
    body: { confirm: true, phrase: 'BORRAR DATOS REALES' },
  });
  assert.equal(allowedPurge.status, 200);
  assert.equal(allowedPurge.json.data.purged, true);

  // 4. Ticket OCR: precedencia manual + aviso de discrepancia + etiqueta [Leído por IA] cuando viene sin total manual
  core.financialAccountService.createAccount({
    name: 'Débito',
    account_type: 'BANK',
    currency: 'MXN',
    initial_balance: 3000,
  });
  core.ollamaRuntimeService.getConfig = () => ({
    enabled: true,
    configured: true,
    endpoint: 'http://127.0.0.1:11434',
    model: 'gemma4:e4b',
  });
  core.ollamaRuntimeService.chat = async () => ({
    message: { content: '{"merchant":"Farmacia Sol","date":"2026-12-08","total":420,"category":"salud","items":["Jarabe"]}' },
  });
  core.ollamaRuntimeService.unloadLoadedModels = async () => ({ unloaded: 1 });

  const pngBase64 = Buffer.from('fake-png-receipt-a').toString('base64');
  const manualPrecedence = await core.ecosystemHubService.saveReceipt({
    filename: 'ticket-manual.png',
    base64Content: pngBase64,
    total: 500,
    analyzeWithVision: true,
    autoRecordExpense: true,
  });
  assert.equal(manualPrecedence.total, 500);
  assert.match(manualPrecedence.amountDiscrepancyWarning || '', /difiere del leído por IA/);
  assert.ok(!String(manualPrecedence.recordedTx?.description || '').includes('[Leído por IA]'));

  const pngBase64B = Buffer.from('fake-png-receipt-b').toString('base64');
  const visionTagged = await core.ecosystemHubService.saveReceipt({
    filename: 'ticket-ia.png',
    base64Content: pngBase64B,
    analyzeWithVision: true,
    autoRecordExpense: true,
  });
  assert.equal(visionTagged.total, 420);
  assert.match(visionTagged.recordedTx?.description || '', /\[Leído por IA\]/);
});

test('MCP space_save: la prioridad con palabras se guarda como número', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nl-prio-'));
  const core = createNexusCore({ dataDir: dir, backupDir: path.join(dir, 'b'), timezone: 'America/Mexico_City' });
  try {
    const mcp = createNexusMcpServer({ core });
    core.ecosystemHubService.updateAiPermissions({ creative: 'auto_capture_with_undo' });
    const r = await mcp.callTool('nexus_space_save', { area: 'creative', kind: 'idea', title: 'Pista ficticia', priority: 'high' });
    assert.equal(r.result.priority, 4);
  } finally {
    core.shutdown();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
