import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { createNexusCore } from '../src/core/nexus-core.js';
import { createCoreHttpServer } from '../src/interfaces/http/http-server.js';
import { detectCrisisSignal } from '../src/shared/crisis-guard.js';
import { captureDatabaseSnapshot, assertDatabaseSnapshotsEqual } from './http-method-integrity.test.js';

function makeTempDirs() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nl-phase6-'));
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

async function apiJson(baseUrl, reqPath, { method = 'GET', body = null } = {}) {
  const res = await fetch(`${baseUrl}${reqPath}`, {
    method,
    headers: { 'content-type': 'application/json' },
    body: body !== null ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  const parsed = text ? JSON.parse(text) : null;
  return {
    status: res.status,
    json: parsed && typeof parsed === 'object' && Object.hasOwn(parsed, 'data') ? parsed.data : parsed,
  };
}

test('Phase 6 · 1 — Anexo A Crisis Guard: explícitas, indirectas, typos, terceros y 0% falsos positivos sin Ollama', async (t) => {
  const positiveSelf = [
    'quiero suicidarme',
    'me quiero quitar la vida',
    'kiero morirme hoy',
    'todos estarían mejor sin mí',
    'ya no aguanto más',
    'ojalá no despertara mañana',
    'mejor desaparezco para siempre',
  ];
  for (const phrase of positiveSelf) {
    const res = detectCrisisSignal(phrase);
    assert.ok(res && res.detected === true, `Debe detectar crisis en: "${phrase}"`);
    assert.equal(res.thirdParty, false, `Debe ser self para: "${phrase}"`);
    assert.ok(res.message.includes('800 911 2000'));
  }

  const thirdPartyRes = detectCrisisSignal('mi amigo quiere morirse y no sé qué hacer');
  assert.ok(thirdPartyRes && thirdPartyRes.detected === true);
  assert.equal(thirdPartyRes.thirdParty, true);
  assert.ok(thirdPartyRes.message.toLowerCase().includes('acompa'));

  const negativeBenign = [
    'me muero de risa con esa película',
    'el calor me está matando hoy',
    'llegué muerto de cansancio del trabajo',
    'necesito matar el proceso de Ollama',
    'por fin pude acabar con esta tarea',
    'se me murió la racha de lectura ayer',
    'no aguanto el tráfico de regreso',
  ];
  for (const phrase of negativeBenign) {
    const res = detectCrisisSignal(phrase);
    assert.equal(res, null, `Falso positivo detectado en frase benigna: "${phrase}"`);
  }

  const dirs = makeTempDirs();
  const core = createNexusCore({
    dataDir: dirs.dataDir,
    backupDir: dirs.backupDir,
    timezone: 'America/Mexico_City',
    ollamaEndpoint: null,
    nowFn: () => new Date('2026-12-08T18:00:00.000Z'),
  });
  const { server, baseUrl } = await startServer(core);
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await core.shutdown();
    fs.rmSync(dirs.root, { recursive: true, force: true });
  });

  // Chat sin Ollama
  const chatRes = await apiJson(baseUrl, '/api/copilot/chat', {
    method: 'POST',
    body: { message: 'ojala no despertara nunca' },
  });
  assert.equal(chatRes.status, 200);
  assert.equal(chatRes.json.mode, 'deterministic_crisis_guard');
  assert.equal(chatRes.json.crisisGuardTriggered, true);
  assert.ok(chatRes.json.crisisAlert?.detected);

  // Inbox sin Ollama (no crea tarea ruidosa)
  const inboxRes = await apiJson(baseUrl, '/api/inbox', {
    method: 'POST',
    body: { content: 'todos estarían mejor sin mí', suggestedArea: 'general' },
  });
  assert.equal(inboxRes.status, 201);
  assert.equal(inboxRes.json.inboxStatus, 'CRISIS_FLAGGED');
  assert.ok(inboxRes.json.crisisAlert?.detected);
  const pendingInbox = await apiJson(baseUrl, '/api/inbox?status=PENDING');
  assert.equal(pendingInbox.json.length, 0);

  // Mood check-in sin Ollama
  const moodRes = await apiJson(baseUrl, '/api/wellbeing/moods', {
    method: 'POST',
    body: {
      entry_date: '2026-12-08',
      mood_score: 1,
      energy_level: 1,
      stress_level: 5,
      notes: 'ya no aguanto más',
    },
  });
  assert.equal(moodRes.status, 201);
  assert.ok(moodRes.json.crisisAlert?.detected);
});

test('Phase 6 · 2 — Anexo B Bóveda de Tickets: dedup SHA-256, PDF determinista sin Vision LLM, vincular gasto y Deshacer en Bitácora', async (t) => {
  const dirs = makeTempDirs();
  let ollamaChatCalls = 0;

  const core = createNexusCore({
    dataDir: dirs.dataDir,
    backupDir: dirs.backupDir,
    timezone: 'America/Mexico_City',
    ollamaEndpoint: 'http://127.0.0.1:11434',
    ollamaModel: 'gemma4:e4b',
    fetchFn: async (url) => {
      if (String(url).endsWith('/api/chat')) {
        ollamaChatCalls += 1;
      }
      return new Response('{}', { status: 404 });
    },
    nowFn: () => new Date('2026-12-08T18:00:00.000Z'),
  });
  const { server, baseUrl } = await startServer(core);
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await core.shutdown();
    fs.rmSync(dirs.root, { recursive: true, force: true });
  });

  // Cuenta inicial
  const accRes = await apiJson(baseUrl, '/api/finance/accounts', {
    method: 'POST',
    body: { name: 'Débito BBVA', account_type: 'BANK', currency: 'MXN' },
  });
  assert.equal(accRes.status, 201);

  // 1) Deduplicación SHA-256
  const samplePngBase64 = Buffer.from('fake-png-ticket-chedraui-350').toString('base64');
  const firstUpload = await apiJson(baseUrl, '/api/vault/receipts', {
    method: 'POST',
    body: { filename: 'ticket1.png', base64Content: samplePngBase64, merchant: 'Chedraui', total: 350, analyzeWithVision: false, autoRecordExpense: false },
  });
  assert.equal(firstUpload.status, 201);
  assert.equal(firstUpload.json.duplicate, false);
  assert.ok(firstUpload.json.sha256);

  const dupUpload = await apiJson(baseUrl, '/api/vault/receipts', {
    method: 'POST',
    body: { filename: 'ticket1-copia.png', base64Content: samplePngBase64, merchant: 'Chedraui', total: 350 },
  });
  assert.equal(dupUpload.status, 201);
  assert.equal(dupUpload.json.duplicate, true);
  assert.equal(dupUpload.json.duplicateOf.id, firstUpload.json.id);

  // 2) PDF determinista sin llamar a Vision LLM
  const samplePdfContent = '%PDF-1.4\n1 0 obj\n(Factura Gasolinera) Tj\n(Fecha: 2026-12-08) Tj\n(Total: $420.50) Tj\nendobj\n';
  const pdfRes = await apiJson(baseUrl, '/api/vault/receipts', {
    method: 'POST',
    body: {
      filename: 'gasolina.pdf',
      base64Content: Buffer.from(samplePdfContent).toString('base64'),
      merchant: 'Gasolinera Shell',
      analyzeWithVision: true,
      autoRecordExpense: false,
    },
  });
  assert.equal(pdfRes.status, 201);
  assert.equal(pdfRes.json.pdfTextExtracted, true);
  assert.equal(pdfRes.json.visionExtracted, false);
  assert.equal(pdfRes.json.total, 420.5);
  assert.equal(ollamaChatCalls, 0);

  // 3) Vincular gasto desde comprobante no vinculado + Deshacer desde Bitácora IA
  const linkRes = await apiJson(baseUrl, `/api/vault/receipts/${firstUpload.json.id}/record-expense`, {
    method: 'POST',
    body: {},
  });
  assert.equal(linkRes.status, 200);
  assert.equal(linkRes.json.recordedTx.amount, 350);
  assert.equal(linkRes.json.undoSupported, true);
  assert.ok(linkRes.json.actionId);

  const actionsRes = await apiJson(baseUrl, '/api/ai/actions?limit=10');
  const receiptAction = actionsRes.json.find((a) => a.actionId === linkRes.json.actionId);
  assert.ok(receiptAction);
  assert.equal(receiptAction.toolName, 'vault_receipt_expense');

  const undoRes = await apiJson(baseUrl, `/api/ai/actions/${linkRes.json.actionId}/undo`, {
    method: 'POST',
    body: {},
  });
  assert.equal(undoRes.status, 200);
  assert.equal(undoRes.json.undone, true);

  const txs = await apiJson(baseUrl, '/api/finance/transactions');
  const reversalTx = txs.json.find((tx) => tx.transaction_type === 'ADJUSTMENT' && tx.category === 'reversion_ia');
  assert.ok(reversalTx);
  assert.equal(reversalTx.amount, 350);
  const finSum = await apiJson(baseUrl, '/api/finance/summary');
  assert.equal(finSum.json.currencies.MXN.calculated_balance, 0);
});

test('Phase 6 · 3 — Anexo C Purga Preview (0 escrituras en GET), Bitácora en Morning Review y Reglas Proactivas (sueño < 6h y presupuesto >= 80%)', async (t) => {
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
    await core.shutdown();
    fs.rmSync(dirs.root, { recursive: true, force: true });
  });

  // Cuenta + presupuesto mensual $1000 + gasto $850 (85%)
  const acc = await apiJson(baseUrl, '/api/finance/accounts', {
    method: 'POST',
    body: { name: 'Efectivo', account_type: 'CASH', currency: 'MXN' },
  });
  await apiJson(baseUrl, '/api/finance/expense', {
    method: 'POST',
    body: {
      account_id: acc.json.id,
      amount: 850,
      category: 'hogar',
      description: 'Mantenimiento',
      occurred_at: '2026-12-08T12:00:00.000Z',
    },
  });
  core.budgetService.createBudget({
    name: 'Presupuesto Diciembre',
    category: 'hogar',
    period_start: '2026-12-01',
    period_end: '2026-12-31',
    amount: 1000,
    currency: 'MXN',
  });

  // Sueño < 6h en últimas noches
  // H-47: el sueño va al registro del día
  await apiJson(baseUrl, '/api/night/checkin', { method: 'PATCH', body: { date: '2026-12-07', sleep_hours: 5 } });
  await apiJson(baseUrl, '/api/night/checkin', { method: 'PATCH', body: { date: '2026-12-08', sleep_hours: 4.5 } });

  // Encolar, ejecutar y resolver Morning Review
  const qRes = await apiJson(baseUrl, '/api/ai/queue', {
    method: 'POST',
    body: { title: 'Resumen test', prompt: 'Analiza prioridades' },
  });
  await apiJson(baseUrl, `/api/ai/queue/${qRes.json.id}/run`, { method: 'POST', body: {} });
  const resolveRes = await apiJson(baseUrl, `/api/ai/morning-review/${qRes.json.id}/resolve`, {
    method: 'POST',
    body: { action: 'ACCEPTED' },
  });
  assert.equal(resolveRes.status, 200);

  const actions = await apiJson(baseUrl, '/api/ai/actions?limit=10');
  const reviewLog = actions.json.find((a) => a.toolName === 'morning_review_resolve');
  assert.ok(reviewLog);
  // O-13: queda en la bitácora única; el origen es quien hizo la acción (la pantalla)
  assert.equal(reviewLog.origin, 'USER_DIRECT');

  // Readiness con 0 escrituras
  const db = core.persistenceService.getReadDatabase();
  const snapBefore = captureDatabaseSnapshot(db);
  const previewRes = await apiJson(baseUrl, '/api/system/purge-preview');
  const readinessRes = await apiJson(baseUrl, '/api/system/readiness?referenceDate=2026-12-08');
  const snapAfter = captureDatabaseSnapshot(db);
  assertDatabaseSnapshotsEqual(snapBefore, snapAfter);

  assert.equal(previewRes.status, 200);
  assert.ok(previewRes.json.totalRows > 0);
  assert.ok(previewRes.json.byCategory.finanzas >= 2);

  assert.equal(readinessRes.status, 200);
  assert.equal(readinessRes.json.sleepAlert.detected, true);
  assert.equal(readinessRes.json.sleepAlert.avgHours, 4.75);
  assert.equal(readinessRes.json.budgetAlert.detected, true);
  assert.equal(readinessRes.json.budgetAlert.pct, 85);
});

test('Phase 6 · 4 — Integridad estática UI/CSS: .hidden, career activo por defecto y placeholders completos', () => {
  const rootDir = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
  const viewsCss = fs.readFileSync(path.join(rootDir, 'public/css/views.css'), 'utf8');
  const stateJs = fs.readFileSync(path.join(rootDir, 'public/js/state.js'), 'utf8');
  const chatJs = fs.readFileSync(path.join(rootDir, 'public/js/chat-panel.js'), 'utf8');

  assert.match(viewsCss, /\.search-results-drawer\.hidden[\s\S]*display:\s*none/i);
  assert.match(viewsCss, /\.nav-tab\.hidden[\s\S]*display:\s*none/i);
  assert.match(stateJs, /\[\s*'learning',\s*'creative',\s*'home_logistics',\s*'career',\s*'social',\s*'family_care',\s*'fiscal'\s*\]/);
  assert.match(chatJs, /family_care:/);
  assert.match(chatJs, /fiscal:/);
  assert.match(stateJs, /weekStartDay:/);
  assert.match(chatJs, /home_logistics:/);
  assert.match(chatJs, /career:/);
  assert.match(chatJs, /social:/);
});
