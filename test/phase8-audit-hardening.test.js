import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { createNexusCore } from '../src/core/nexus-core.js';
import { createCoreHttpServer } from '../src/interfaces/http/http-server.js';
import { createNexusMcpServer } from '../src/integration/mcp/nexus-mcp-server.js';
import { detectCrisisSignal } from '../src/shared/crisis-guard.js';

function makeTempDirs() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nl-phase8-'));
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
  return { status: res.status, json: text ? JSON.parse(text) : null };
}

test('Phase 8 · 1 (A1–A4, M-7, Frontend) — Parser rápido no escribe frases ambiguas y fixes de UI', async (t) => {
  const dirs = makeTempDirs();
  const core = createNexusCore({
    dataDir: dirs.dataDir,
    backupDir: dirs.backupDir,
    timezone: 'America/Mexico_City',
    nowFn: () => new Date('2026-12-09T18:00:00.000Z'),
  });
  const { server, baseUrl } = await startServer(core);
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    core.shutdown();
    fs.rmSync(dirs.root, { recursive: true, force: true });
  });

  core.financialAccountService.createAccount({
    name: 'Cuenta Base',
    account_type: 'BANK',
    currency: 'MXN',
    initial_balance: 5000,
  });

  const ambiguousPhrases = [
    'Gasté 200 en comida?',
    'gasté 200 en comida ayer',
    'pagué 5000 en renta del mes pasado',
    'gasté 90 en café anoche',
    'gasté 1.250 en gasolina',
    'gasté 20 en spotify usd',
    'gasté 200 en comida si no me equivoco',
    'compré 3 en el súper',
  ];

  for (const msg of ambiguousPhrases) {
    const res = await apiJson(baseUrl, '/api/copilot/chat', {
      method: 'POST',
      body: { message: msg, referenceDate: '2026-12-09' },
    });
    assert.equal(res.status, 200);
    assert.equal(
      res.json.data.executedActions?.length || 0,
      0,
      `Parser rápido NO debe escribir ante frase ambigua: "${msg}"`
    );
  }
  assert.equal(core.financialTransactionService.listTransactions({}).length, 0);

  // Frase limpia con separador de miles en coma sí debe funcionar en parser rápido
  const validRes = await apiJson(baseUrl, '/api/copilot/chat', {
    method: 'POST',
    body: { message: 'pagué $1,250 en renta', referenceDate: '2026-12-09' },
  });
  assert.equal(validRes.status, 200);
  assert.equal(validRes.json.data.executedActions.length, 1);
  assert.equal(core.financialTransactionService.listTransactions({})[0].amount, 1250);

  // Verificación estática de los 4 bugs de frontend reportados por Germán y Claudio
  const financeView = fs.readFileSync(path.resolve('public/js/views/finance-view.js'), 'utf8');
  assert.ok(financeView.includes('recurringCommitments'), 'finance-view debe leer recurringCommitments');

  const dashboardView = fs.readFileSync(path.resolve('public/js/views/dashboard-view.js'), 'utf8');
  const submitFnBlock = dashboardView.slice(dashboardView.indexOf('export async function handleDashboardSubmit'));
  assert.ok(!submitFnBlock.includes('e.target'), 'handleDashboardSubmit no debe referenciar e.target no definido');

  const appJs = fs.readFileSync(path.resolve('public/app.js'), 'utf8');
  const searchFn = appJs.slice(appJs.indexOf('function renderSearchDrawer'), appJs.indexOf('searchFormEl?.addEventListener'));
  assert.ok(searchFn.includes('escapeHtml(state.globalSearchQuery)'), 'renderSearchDrawer debe escapar búsqueda');
  assert.ok(searchFn.includes('escapeHtml(r.title)'), 'renderSearchDrawer debe escapar títulos');

  const mentalView = fs.readFileSync(path.resolve('public/js/views/mental-view.js'), 'utf8');
  assert.ok(!mentalView.includes('name="sleep_hours" step="0.5" min="1" max="16" value="7.5"'), 'sleep_hours no debe venir prellenado con 7.5');
});

test('Phase 8 · 2 (A5–A10, Gepeto, M-9/M-10) — Bóveda sin techo 300, Deshacer ticket, Purga total y Crisis expandida', async (t) => {
  const dirs = makeTempDirs();
  const core = createNexusCore({
    dataDir: dirs.dataDir,
    backupDir: dirs.backupDir,
    timezone: 'America/Mexico_City',
    nowFn: () => new Date('2026-12-09T18:00:00.000Z'),
  });
  const { server, baseUrl } = await startServer(core);
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    core.shutdown();
    fs.rmSync(dirs.root, { recursive: true, force: true });
  });

  core.financialAccountService.createAccount({
    name: 'Banco MX',
    account_type: 'BANK',
    currency: 'MXN',
    initial_balance: 7000,
  });

  // A5/A6: Ticket OCR respeta categoría y fecha manual, y rechaza fechas inválidas (2026-02-31 / 2019-01-01)
  core.ollamaRuntimeService.getConfig = () => ({
    enabled: true,
    configured: true,
    endpoint: 'http://127.0.0.1:11434',
    model: 'gemma4:e4b',
  });
  core.ollamaRuntimeService.unloadLoadedModels = async () => ({ unloaded: 1 });
  core.ollamaRuntimeService.chat = async () => ({
    message: {
      content: '{"merchant":"Tienda IA","date":"2019-01-01","subtotal":100,"tax":16,"tip":0,"total":116,"category":"lujos","items":["Café"]}',
    },
  });

  const savedReceipt = await core.ecosystemHubService.saveReceipt({
    filename: 'ticket-a5.png',
    base64Content: Buffer.from('img-a5-unique').toString('base64'),
    merchant: 'Cafetería Real',
    category: 'alimentos',
    date: '2026-12-09',
    analyzeWithVision: true,
    autoRecordExpense: true,
  });
  assert.equal(savedReceipt.merchant, 'Cafetería Real');
  assert.equal(savedReceipt.category, 'alimentos');
  assert.equal(savedReceipt.date, '2026-12-09');
  assert.ok(savedReceipt.actionId);

  // Sin total manual ni cuenta / total=0 devuelve autoRecordSkippedReason
  core.ollamaRuntimeService.chat = async () => {
    throw new Error('offline vision');
  };
  const skippedReceipt = await core.ecosystemHubService.saveReceipt({
    filename: 'ticket-skip.png',
    base64Content: Buffer.from('img-skip-unique').toString('base64'),
    analyzeWithVision: true,
    autoRecordExpense: true,
  });
  assert.ok(skippedReceipt.visionError);
  assert.ok(skippedReceipt.autoRecordSkippedReason);

  // A7: Superar 320 registros en memory_records no oculta comprobantes ni rompe dedup SHA-256
  for (let i = 0; i < 325; i += 1) {
    core.memoryService.createMemory({
      information_type: 'USER_STATEMENT',
      summary: `Nota relleno ${i}`,
      content: `Contenido de prueba ${i}`,
      context: { origin: 'INBOX', inboxStatus: 'PENDING' },
    });
  }
  const receiptsAfter325 = core.ecosystemHubService.listReceipts({ limit: 50 });
  assert.ok(receiptsAfter325.some((r) => r.id === savedReceipt.id), 'El comprobante debe seguir visible tras 325 notas');
  const dupAttempt = await core.ecosystemHubService.saveReceipt({
    filename: 'mismo-archivo-otro-nombre.png',
    base64Content: Buffer.from('img-a5-unique').toString('base64'),
  });
  assert.equal(dupAttempt.duplicate, true, 'La detección de duplicado SHA-256 debe seguir funcionando');

  // A8: Deshacer gasto de ticket desvincula recordedTxId y permite volver a registrarlo
  const undoTicketRes = await apiJson(baseUrl, `/api/ai/actions/${encodeURIComponent(savedReceipt.actionId)}/undo`, {
    method: 'POST',
    body: {},
  });
  assert.equal(undoTicketRes.status, 200);
  const receiptListAfterUndo = core.ecosystemHubService.listReceipts({ limit: 50 });
  const reloadedA5 = receiptListAfterUndo.find((r) => r.id === savedReceipt.id);
  assert.equal(reloadedA5.linkedToFinance, false);
  assert.equal(reloadedA5.recordedTxId, null);

  const reRecord = await apiJson(baseUrl, `/api/vault/receipts/${encodeURIComponent(savedReceipt.id)}/record-expense`, {
    method: 'POST',
    body: { amount: 116 },
  });
  assert.equal(reRecord.status, 200);

  // A9: Detector de crisis ampliado + exclusiones benignas + sensibilidad SENSITIVE en Inbox + space_items
  assert.equal(detectCrisisSignal('Quiero matar el tiempo'), null);
  assert.equal(detectCrisisSignal('Ya no aguanto más el tráfico'), null);
  assert.equal(detectCrisisSignal('Voy a matar a mi hermano si no limpia'), null);

  const newPhrases = [
    'Quiero que todo termine',
    'Ojalá me muriera',
    'Mejor me muero',
    'Quiero dejar de existir',
    'No vale la pena seguir',
    'No quiero estar aquí',
    'Me haré daño',
    'Me quiero ir de este mundo',
  ];
  for (const p of newPhrases) {
    const sig = detectCrisisSignal(p, { timezone: 'America/Mexico_City' });
    assert.ok(sig && sig.detected, `Debe detectar crisis en: "${p}"`);
    assert.ok(sig.resources.some((r) => r.includes('800 911 2000')));
    assert.ok(!sig.resources.some((r) => r.includes('988') || r.includes('024')), 'Para México no debe incluir 988/024');
  }

  const inboxCrisis = core.ecosystemHubService.captureInbox({ content: 'Ya no vale la pena vivir' });
  assert.ok(inboxCrisis.crisisAlert);
  const storedCrisisMem = core.memoryService.getMemory(inboxCrisis.id);
  assert.equal(storedCrisisMem.sensitivity, 'SENSITIVE');

  const spaceCrisis = core.structuredSpacesService.saveItem({
    area: 'social',
    kind: 'plan',
    title: 'Nota personal',
    attrs: { notes: 'Quisiera desaparecer' },
  });
  assert.ok(spaceCrisis.crisisAlert);

  // Gepeto + M-9/M-10: parent_id cíclico, expected_updated_at conflicto, permisos por área real de BD y área desconocida denegada
  const parentItem = core.structuredSpacesService.saveItem({
    area: 'learning',
    kind: 'course',
    title: 'Curso Base',
    attrs: { progress_pct: 40 },
  });
  assert.throws(
    () => core.structuredSpacesService.saveItem({ id: parentItem.id, parent_id: parentItem.id }),
    (err) => err.code === 'VALIDATION_ERROR'
  );
  assert.throws(
    () => core.structuredSpacesService.saveItem({ id: parentItem.id, title: 'Otro', expected_updated_at: '1999-01-01T00:00:00.000Z' }),
    (err) => err.code === 'CONFLICT'
  );

  // M-9: Si 'creative' está en read_only, un agente MCP no puede escribir usando otro area falso junto al id de un item creative
  const creativeItem = core.structuredSpacesService.saveItem({ area: 'creative', kind: 'idea', title: 'Idea protegida' });
  core.ecosystemHubService.updateAiPermissions({ creative: 'read_only' });
  const mcpServer = createNexusMcpServer({ core });
  await assert.rejects(
    () => mcpServer.callTool('nexus_space_save', { id: creativeItem.id, area: 'learning', kind: 'idea', title: 'Bypass intento' }),
    (err) => err.code === 'PERMISSION_DENIED'
  );

  // A10: Purga completa vacía audit_records, archivos físicos en files/vault y todas las tablas de usuario
  const purgeRes = core.purgeService.purgeAll({ confirm: true, phrase: 'BORRAR TODO' });
  assert.equal(purgeRes.purged, true);
  assert.ok(purgeRes.deletedVaultFiles >= 2);
  const roDb = core.persistenceService.getReadDatabase();
  const auditCount = roDb.prepare('SELECT COUNT(*) AS c FROM audit_records').get().c;
  const memCount = roDb.prepare('SELECT COUNT(*) AS c FROM memory_records').get().c;
  const txCount = roDb.prepare('SELECT COUNT(*) AS c FROM financial_transactions').get().c;
  const spCount = roDb.prepare('SELECT COUNT(*) AS c FROM space_items').get().c;
  assert.equal(auditCount, 0);
  assert.equal(memCount, 0);
  assert.equal(txCount, 0);
  assert.equal(spCount, 0);
  assert.equal(fs.existsSync(path.join(dirs.dataDir, 'files', 'vault')), false);
});

test('Phase 8 · 3 (M-1, M-2, M-3, M-4, M-6) — Productividad en hora local y métricas reales sin inflar', () => {
  const dirs = makeTempDirs();
  const core = createNexusCore({
    dataDir: dirs.dataDir,
    backupDir: dirs.backupDir,
    timezone: 'America/Mexico_City',
    nowFn: () => new Date('2026-12-09T18:00:00.000Z'),
  });
  try {
    // M-3: 13:00Z = 07:00 America/Mexico_City -> debe clasificar en 'morning', NO 'afternoon'
    const act = core.activityService.createActivity({ name: 'Bloque matutino' });
    const ex = core.executionService.startExecution({ related_entity_type: 'activity', related_entity_id: act.id });
    const db = core.persistenceService.getDatabase();
    db.prepare('UPDATE executions SET started_at = ?, completed_at = ?, execution_status = ? WHERE id = ?').run(
      '2026-12-08T13:00:00.000Z',
      '2026-12-08T13:45:00.000Z',
      'COMPLETED',
      ex.id
    );

    const profile = core.productivityLearner.analyzeProductivity({ days: 30 });
    const morning = profile.slots.find((s) => s.id === 'morning');
    assert.equal(morning.completedCount, 1);
    assert.equal(profile.minSamplesRequired, 3);
    assert.equal(profile.hasEnoughData, false);

    // M-4 y M-6: Creativo published30 filtra >30 días y Career soporta turno nocturno que cruza medianoche
    const oldPiece = core.structuredSpacesService.saveItem({
      area: 'creative',
      kind: 'piece',
      title: 'Pieza vieja',
      status: 'published',
      attrs: { published_at: '2026-09-01' },
    });
    assert.ok(oldPiece.id);
    const creativeSum = core.structuredSpacesService.getAreaSummary({ area: 'creative', referenceDate: '2026-12-09' });
    assert.equal(creativeSum.kpis[0].value, '0');

    core.specializedSpacesService.saveProfile({
      biometrics: { birthDate: '1990-01-01', heightCm: 175, currentWeightKg: 75, sex: 'male' },
      employments: [
        {
          id: 'emp_split',
          title: 'Turno Dividido',
          type: 'fixed',
          workingHoursWindows: [
            { dayOfWeek: 1, startHour: 22, endHour: 24 },
            { dayOfWeek: 2, startHour: 0, endHour: 6 },
          ],
          income: { amount: 6000, frequency: 'biweekly' },
        },
      ],
    });
    const careerSum = core.structuredSpacesService.getAreaSummary({ area: 'career', referenceDate: '2026-12-09' });
    assert.equal(careerSum.kpis[0].value, '8 h');
  } finally {
    core.shutdown();
    fs.rmSync(dirs.root, { recursive: true, force: true });
  }
});
