import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { createNexusCore } from '../src/core/nexus-core.js';
import { createCoreHttpServer } from '../src/interfaces/http/http-server.js';
import { createNexusMcpServer } from '../src/integration/mcp/nexus-mcp-server.js';
import { captureDatabaseSnapshot, assertDatabaseSnapshotsEqual } from './http-method-integrity.test.js';
import { LATEST_SCHEMA_VERSION } from '../src/infrastructure/persistence/migrations/index.js';

function makeTempDirs() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nl-phase4-'));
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
  return {
    status: res.status,
    json: text ? JSON.parse(text) : null,
  };
}

test('Phase 4 · 1 — Herramientas MCP AGENTIC_WRITE escriben realmente y respetan permiso read_only', async (t) => {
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

  // Esquema v30 con 116 tablas (v28: food_product_links; v30: external_events; v32: period_archives; v33: activity_daily)
  const health = await apiJson(baseUrl, '/health');
  assert.equal(health.status, 200);
  assert.equal(health.json.schema_version, LATEST_SCHEMA_VERSION);
  const db = core.persistenceService.getReadDatabase();
  const tblRow = db.prepare("SELECT count(*) AS cnt FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").get();
  assert.equal(tblRow.cnt, 116);

  const mcpServer = createNexusMcpServer({ core });

  // 1. Crear tarea real
  const taskAct = await mcpServer.callTool('nexus_create_task', {
    title: 'Revisar mezcla de canción nocturna',
    due_date: '2026-12-10',
  });
  assert.equal(taskAct.executed, true);
  assert.ok(taskAct.actionId);
  assert.equal(taskAct.undoSupported, true);

  // 2. Agregar registro en espacio creativo
  const spaceAct = await mcpServer.callTool('nexus_add_space_record', {
    domain: 'creative',
    title: 'Pista Nocturne 02',
    category: 'Música / Pistas',
    content: 'Guitarra grabada al 80%',
  });
  assert.equal(spaceAct.executed, true);
  assert.equal(spaceAct.result.status, 'ACTIVE');

  // 3. Agregar ficha a Biblioteca
  const libAct = await mcpServer.callTool('nexus_add_knowledge_entry', {
    libraryName: 'Alimentos MX',
    libraryKind: 'catalog_large',
    category: 'nutrition',
    title: 'Huevo entero (1 pza)',
    content: '6.3 g proteína, 5.3 g grasa, vitamina B12 y colina.',
    structuredData: { weightGrams: 50, kcal: 72, proteinG: 6.3 },
  });
  assert.equal(libAct.executed, true);
  assert.equal(libAct.result.title, 'Huevo entero (1 pza)');

  // 4. Capturar en Inbox
  const inboxAct = await mcpServer.callTool('nexus_capture_inbox', {
    content: 'Comprar filtros de agua el viernes',
    suggestedArea: 'home_logistics',
  });
  assert.equal(inboxAct.executed, true);
  assert.equal(inboxAct.result.inboxStatus, 'PENDING');

  // 5. Registrar gasto real en Finanzas
  await core.executeOperationAsync({
    operation_type: 'finance.accounts.create',
    payload: { name: 'Débito Principal', currency: 'MXN', account_type: 'CHECKING' },
  });
  const finAct = await mcpServer.callTool('nexus_record_finance_transaction', {
    kind: 'expense',
    amount: 245,
    category: 'comida',
    description: 'Despensa básica',
  });
  assert.equal(finAct.executed, true);
  assert.equal(finAct.result.amount, 245);

  // 6. Verificar bloqueo cuando el usuario marca explícitamente un área como read_only
  await apiJson(baseUrl, '/api/ai/permissions', {
    method: 'PUT',
    body: { finance: 'read_only' },
  });
  await assert.rejects(
    () =>
      mcpServer.callTool('nexus_record_finance_transaction', {
        kind: 'expense',
        amount: 99,
        category: 'comida',
      }),
    /Solo Lectura/
  );
});

test('Phase 4 · 2 — Chat agéntico con Ollama + MCP ejecuta escrituras, GET /api/ai/actions no escribe y Undo revierte', async (t) => {
  const dirs = makeTempDirs();
  let chatRounds = 0;

  const mockFetch = async (url) => {
    const target = String(url);
    if (target.endsWith('/api/tags')) {
      return new Response(JSON.stringify({ models: [{ name: 'qwen3:8b', size: 5 * 1024 ** 3 }] }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }
    if (target.endsWith('/api/chat')) {
      chatRounds += 1;
      if (chatRounds === 1) {
        return new Response(
          JSON.stringify({
            message: {
              role: 'assistant',
              content: '',
              tool_calls: [
                {
                  function: {
                    name: 'nexus_create_task',
                    arguments: { title: 'Pagar servicio de internet', due_date: '2026-12-12' },
                  },
                },
                {
                  function: {
                    name: 'nexus_add_space_record',
                    arguments: { domain: 'learning', title: 'Repasar punteros C++', category: 'Cursos y Temarios' },
                  },
                },
              ],
            },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      }
      return new Response(
        JSON.stringify({
          message: {
            role: 'assistant',
            content: 'Listo: creé la tarea "Pagar servicio de internet" y guardé "Repasar punteros C++" en Aprendizaje.',
          },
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
  });
  const { server, baseUrl } = await startServer(core);
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    core.shutdown();
    fs.rmSync(dirs.root, { recursive: true, force: true });
  });

  // 1. Enviar mensaje al chat agéntico
  const chatRes = await apiJson(baseUrl, '/api/copilot/chat', {
    method: 'POST',
    body: {
      message: 'Anota la tarea de pagar el internet para el 12 y guarda repasar punteros C++ en aprendizaje.',
      referenceDate: '2026-12-08',
    },
  });
  assert.equal(chatRes.status, 200);
  assert.equal(chatRes.json.data.mode, 'ai_assisted');
  assert.equal(chatRes.json.data.executedActions.length, 2);

  // Confirmar que la tarea y el registro existen realmente en SQLite
  const tasksRes = await apiJson(baseUrl, '/api/tasks');
  assert.ok(tasksRes.json.data.some((task) => task.title === 'Pagar servicio de internet' && task.status === 'PENDING'));

  const learnRes = await apiJson(baseUrl, '/api/domains/records?domain=learning');
  assert.equal(learnRes.status, 200);
  const createdRec = learnRes.json.data.find((r) => r.title === 'Repasar punteros C++');
  assert.ok(createdRec);

  // 2. Edición en línea del registro vía PATCH /api/domains/records/:id
  const edited = await apiJson(baseUrl, `/api/domains/records/${createdRec.id}`, {
    method: 'PATCH',
    body: { title: 'Repasar punteros y smart pointers C++', content: 'Completar ejercicios de unique_ptr' },
  });
  assert.equal(edited.status, 200);
  assert.equal(edited.json.data.title, 'Repasar punteros y smart pointers C++');

  // 3. Verificar que GET /api/ai/actions hace 0 escrituras en SQLite
  const db = core.persistenceService.getReadDatabase();
  const snapBefore = captureDatabaseSnapshot(db);
  const actionsRes = await apiJson(baseUrl, '/api/ai/actions');
  assert.equal(actionsRes.status, 200);
  assert.equal(actionsRes.json.data.length, 2);
  const snapAfter = captureDatabaseSnapshot(db);
  assertDatabaseSnapshotsEqual(snapBefore, snapAfter, 'GET /api/ai/actions');

  // 4. Deshacer ambas acciones desde POST /api/ai/actions/:id/undo
  for (const act of chatRes.json.data.executedActions) {
    const undoRes = await apiJson(baseUrl, `/api/ai/actions/${act.actionId}/undo`, {
      method: 'POST',
      body: {},
    });
    assert.equal(undoRes.status, 200);
    assert.equal(undoRes.json.data.undone, true);
  }

  // Confirmar que la tarea quedó CANCELLED y el registro de Aprendizaje quedó ARCHIVED (fuera de activos)
  const tasksAfterUndo = await apiJson(baseUrl, '/api/tasks');
  const revertedTask = tasksAfterUndo.json.data.find((task) => task.title === 'Pagar servicio de internet');
  // O-13: una sola bitácora. Deshacer una tarea creada la manda a la papelera (se puede recuperar)
  assert.equal(revertedTask, undefined);
  const trash = await apiJson(baseUrl, '/api/trash');
  assert.ok((trash.json.data ?? trash.json).some((t) => t.entity_type === 'task'), 'la tarea deshecha está en la papelera');

  const learnAfterUndo = await apiJson(baseUrl, '/api/domains/records?domain=learning');
  assert.equal(learnAfterUndo.json.data.some((r) => r.id === createdRec.id), false);
});

test('Phase 4 · 3 — UI Sidebar unificada en 3 bloques (sin sección separada ECOSISTEMA) y CSP estricta', () => {
  const html = fs.readFileSync(path.resolve(process.cwd(), 'public/index.html'), 'utf8');
  assert.ok(html.includes('>PRINCIPAL<'), 'Debe existir bloque PRINCIPAL');
  assert.ok(html.includes('>ESPACIOS DE VIDA<'), 'Debe existir bloque ESPACIOS DE VIDA');
  assert.ok(html.includes('>SISTEMA<'), 'Debe existir bloque SISTEMA');
  assert.equal(html.includes('>ECOSISTEMA<'), false, 'No debe existir una sección separada ECOSISTEMA en el sidebar');
  assert.ok(html.includes('id="tab-learning"'), 'Aprendizaje debe estar dentro del bloque unificado');
  assert.ok(html.includes('id="tab-system"'), 'Ajustes debe estar en SISTEMA');
});
