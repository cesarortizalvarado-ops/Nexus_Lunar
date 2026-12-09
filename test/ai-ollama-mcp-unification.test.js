import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { createNexusCore } from '../src/core/nexus-core.js';
import { createCoreHttpServer } from '../src/interfaces/http/http-server.js';
import { validateAiProposal } from '../src/integration/ai/copilot-proposal-bridge.js';

function makeTempDirs() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nl-ai-mcp-'));
  return {
    root,
    dataDir: path.join(root, 'data'),
    backupDir: path.join(root, 'backups'),
    cleanup() {
      fs.rmSync(root, { recursive: true, force: true });
    },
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
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  return {
    status: res.status,
    json: text ? JSON.parse(text) : null,
  };
}

test('AI-MCP · 1 — Configuración dinámica de Ollama, actualización en vivo de modelos y bloqueo SEC-004', async () => {
  const dirs = makeTempDirs();
  const downloadedModels = [
    { name: 'qwen3.6:27b', size: 17 * 1024 ** 3, modified_at: '2026-12-07T10:00:00Z', details: { family: 'qwen3', parameter_size: '27B' } },
    { name: 'gemma4:26b', size: 16 * 1024 ** 3, modified_at: '2026-12-07T10:05:00Z', details: { family: 'gemma4', parameter_size: '26B' } },
  ];

  const mockFetch = async (url) => {
    if (String(url).endsWith('/api/tags')) {
      return new Response(JSON.stringify({ models: downloadedModels }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }
    throw new Error(`Unexpected fetch URL: ${url}`);
  };

  const core = createNexusCore({
    dataDir: dirs.dataDir,
    backupDir: dirs.backupDir,
    timezone: 'America/Mexico_City',
    fetchFn: mockFetch,
  });
  const { server, baseUrl } = await startServer(core);

  try {
    // 1. Estado inicial determinista
    const health0 = await apiJson(baseUrl, '/health');
    assert.equal(health0.status, 200);
    assert.equal(health0.json.ai_integrated, false);
    assert.equal(health0.json.ollama_configured, false);

    // 2. Descubrimiento en vivo de modelos descargados
    const models1 = await apiJson(baseUrl, '/api/ai/ollama/models');
    assert.equal(models1.status, 200);
    assert.equal(models1.json.data.available, true);
    assert.deepEqual(models1.json.data.modelNames, ['qwen3.6:27b', 'gemma4:26b']);

    // 3. Simular descarga de un modelo nuevo sin reiniciar Nexus Lunar
    downloadedModels.push({
      name: 'qwen3.8:27b',
      size: 18 * 1024 ** 3,
      modified_at: '2026-12-07T22:00:00Z',
      details: { family: 'qwen3', parameter_size: '27B' },
    });
    const models2 = await apiJson(baseUrl, '/api/ai/ollama/models');
    assert.equal(models2.status, 200);
    assert.equal(models2.json.data.modelNames.includes('qwen3.8:27b'), true);

    // 4. Bloqueo SEC-004 para endpoints externos
    const badCfg = await apiJson(baseUrl, '/api/ai/config', {
      method: 'PUT',
      body: { enabled: true, endpoint: 'http://8.8.8.8:11434', model: 'qwen3.8:27b' },
    });
    assert.equal(badCfg.status, 403);
    assert.equal(badCfg.json.error.code, 'PERMISSION_DENIED');

    // 5. Activar Ollama con el nuevo modelo en caliente
    const savedCfg = await apiJson(baseUrl, '/api/ai/config', {
      method: 'PUT',
      body: { enabled: true, endpoint: 'http://127.0.0.1:11434', model: 'qwen3.8:27b' },
    });
    assert.equal(savedCfg.status, 200);
    assert.equal(savedCfg.json.data.configured, true);
    assert.equal(savedCfg.json.data.model, 'qwen3.8:27b');

    const health1 = await apiJson(baseUrl, '/health');
    assert.equal(health1.json.ai_integrated, true);
    assert.equal(health1.json.ollama_configured, true);
    assert.equal(health1.json.ollama_model, 'qwen3.8:27b');

    const aiStatus = await apiJson(baseUrl, '/api/ai/status');
    assert.equal(aiStatus.status, 200);
    assert.equal(aiStatus.json.data.interaction.real_model_integrated, true);
    assert.equal(aiStatus.json.data.interaction.ollama_model, 'qwen3.8:27b');

    const docRes = await apiJson(baseUrl, '/api/system/doctor?referenceDate=2026-12-07');
    assert.equal(docRes.status, 200);
    assert.equal(docRes.json.data.checks.ai.mode, 'ai_ready');
    assert.equal(docRes.json.data.checks.ai.selectedModel, 'qwen3.8:27b');
  } finally {
    await new Promise((resolve) => server.close(resolve));
    core.shutdown();
  }

  // 6. Verificar persistencia al reiniciar el núcleo sobre el mismo dataDir
  const coreReboot = createNexusCore({
    dataDir: dirs.dataDir,
    backupDir: dirs.backupDir,
    timezone: 'America/Mexico_City',
    fetchFn: mockFetch,
  });
  try {
    const persisted = coreReboot.ollamaRuntimeService.getConfig();
    assert.equal(persisted.configured, true);
    assert.equal(persisted.endpoint, 'http://127.0.0.1:11434');
    assert.equal(persisted.model, 'qwen3.8:27b');
  } finally {
    coreReboot.shutdown();
    dirs.cleanup();
  }
});

test('AI-MCP · 2 — Persistencia, validación, aplicación de los 5 tipos de propuesta y rechazo seguro', async () => {
  const dirs = makeTempDirs();
  const core = createNexusCore({
    dataDir: dirs.dataDir,
    backupDir: dirs.backupDir,
    timezone: 'America/Mexico_City',
    nowFn: () => new Date('2026-12-07T18:00:00.000Z'),
  });
  const { server, baseUrl } = await startServer(core);

  try {
    // Validaciones directas de contrato para los 5 tipos y bloqueo de acciones prohibidas
    assert.equal(validateAiProposal({ type: 'add_commitment', payload: { name: 'Spotify', amount: 199, frequency: 'monthly', dueDayOfMonth: 10 } }).valid, true);
    assert.equal(validateAiProposal({ type: 'add_commitment', payload: { name: '', amount: -10 } }).valid, false);
    assert.equal(validateAiProposal({ type: 'propose_goal_adjustment', payload: { goalTitle: 'Laptop', monthlySavingsTarget: 4000 } }).valid, true);
    assert.equal(validateAiProposal({ type: 'execute_bank_transfer', payload: { amount: 1000 } }).valid, false);

    // Sembrar perfil, meta y baseline semanal
    await core.executeOperationAsync({
      operation_type: 'spaces.profile.save',
      payload: {
        profile: {
          biometrics: { birthDate: '1990-05-10', heightCm: 175, currentWeightKg: 82, sex: 'male' },
          employments: [
            {
              type: 'fixed',
              title: 'Principal',
              workingHoursWindows: [{ dayOfWeek: 1, startHour: 9, endHour: 17 }],
              income: { amount: 15000, frequency: 'biweekly' },
            },
          ],
          recurringCommitments: [
            { name: 'Netflix', amount: 219, frequency: 'monthly', dueDayOfMonth: 15 },
          ],
        },
        recordedAt: '2026-12-01T10:00:00.000Z',
      },
    });

    const goalRes = await core.executeOperationAsync({
      operation_type: 'goals.create',
      payload: {
        name: 'Fondo Equipo Audio',
        horizon: 'MEDIUM_TERM',
        resourceImpact: {
          time: { weeklyHoursRequired: 4 },
          financial: { targetAmount: 20000, periodicContribution: 1500, currency: 'MXN', frequency: 'biweekly' },
        },
      },
    });
    const goalId = goalRes.result.id;

    const prepRes = await apiJson(baseUrl, '/api/planning/saturday/prepare', {
      method: 'POST',
      body: { referenceDate: '2026-12-05', nextWeekStartDate: '2026-12-07' },
    });
    assert.equal(prepRes.status, 200);
    const approveRes = await apiJson(baseUrl, '/api/planning/saturday/approve', {
      method: 'POST',
      body: { draft: prepRes.json.data.nextWeekDraft, baselineId: 'wk-ai-test-01', approvedBy: 'user' },
    });
    assert.equal(approveRes.status, 201);
    const firstBlockId =
      approveRes.json.data.plan.dailySchedules.find((d) => Array.isArray(d.blocks) && d.blocks.length > 0).blocks[0].id;

    // 1. Chat determinista extrae 3 propuestas (peso, pago y nuevo compromiso) y las persiste sin aplicarlas
    const chatRes = await apiJson(baseUrl, '/api/copilot/chat', {
      method: 'POST',
      body: {
        message: 'Hoy peso 80.5 kg, pagué Netflix 219 y agregar suscripción Spotify 199',
        referenceDate: '2026-12-07',
      },
    });
    assert.equal(chatRes.status, 200);
    assert.equal(chatRes.json.data.acceptedProposals.length, 3);

    // 2. Crear también propuestas log_execution y propose_goal_adjustment vía MCP
    const mcpExecProp = await apiJson(baseUrl, '/api/mcp', {
      method: 'POST',
      body: {
        jsonrpc: '2.0',
        id: 'p1',
        method: 'tools/call',
        params: {
          name: 'nexus_propose_operation',
          arguments: {
            type: 'log_execution',
            payload: { baselineId: 'wk-ai-test-01', blockId: firstBlockId, status: 'completed' },
          },
        },
      },
    });
    assert.equal(mcpExecProp.status, 200);
    assert.equal(mcpExecProp.json.data.result.structuredContent.status, 'pending_human_approval');

    const mcpGoalProp = await apiJson(baseUrl, '/api/mcp', {
      method: 'POST',
      body: {
        jsonrpc: '2.0',
        id: 'p2',
        method: 'tools/call',
        params: {
          name: 'nexus_propose_operation',
          arguments: {
            type: 'propose_goal_adjustment',
            payload: { goalId, monthlySavingsTarget: 5000, weeklyHours: 6, notes: 'Acelerar compra' },
          },
        },
      },
    });
    assert.equal(mcpGoalProp.status, 200);

    // 3. Cola persistente devuelve las 5 propuestas pendientes (sobrevive recarga)
    const pendingList = await apiJson(baseUrl, '/api/copilot/proposals');
    assert.equal(pendingList.status, 200);
    assert.equal(pendingList.json.data.length, 5);
    // Verificar que el peso aún NO cambió antes de confirmar
    assert.equal(core.specializedSpacesService.getSnapshot().profile.biometrics.currentWeightKg, 82);

    // 4. Confirmar y aplicar las 5 propuestas
    for (const prop of pendingList.json.data) {
      const applyRes = await apiJson(baseUrl, `/api/copilot/proposals/${prop.id}/apply`, {
        method: 'POST',
        body: {},
      });
      assert.equal(applyRes.status, 200, `Debe aplicar propuesta ${prop.type}`);
      assert.equal(applyRes.json.data.proposal.authorizationStatus, 'EXECUTED');
    }

    const snapAfter = core.specializedSpacesService.getSnapshot();
    assert.equal(snapAfter.profile.biometrics.currentWeightKg, 80.5);
    assert.equal(snapAfter.commitmentPayments.some((p) => p.commitmentName === 'Netflix'), true);
    assert.equal(snapAfter.profile.recurringCommitments.some((c) => c.name === 'Spotify' && c.amount === 199), true);
    assert.equal(snapAfter.executionLogs['wk-ai-test-01'].length, 1);

    const updatedGoal = core.goalService.getGoal(goalId);
    assert.equal(updatedGoal.resourceImpact.financial.periodicContribution, 2500);
    assert.equal(updatedGoal.resourceImpact.time.weeklyHoursRequired, 6);

    // 5. Probar rechazo explícito de propuesta
    const rejPropRes = await apiJson(baseUrl, '/api/mcp', {
      method: 'POST',
      body: {
        jsonrpc: '2.0',
        id: 'p3',
        method: 'tools/call',
        params: {
          name: 'nexus_propose_operation',
          arguments: { type: 'update_weight', payload: { currentWeightKg: 79 } },
        },
      },
    });
    const rejId = rejPropRes.json.data.result.structuredContent.proposal.id;
    const rejHttp = await apiJson(baseUrl, `/api/copilot/proposals/${rejId}/reject`, { method: 'POST' });
    assert.equal(rejHttp.status, 200);
    assert.equal(rejHttp.json.data.authorizationStatus, 'REJECTED');
  } finally {
    await new Promise((resolve) => server.close(resolve));
    core.shutdown();
    dirs.cleanup();
  }
});

test('AI-MCP · 3 — Traductor Ollama con tool-calling de solo lectura + Servidor MCP ecosistema', async () => {
  const dirs = makeTempDirs();
  let chatRounds = 0;

  const mockFetch = async (url, init = {}) => {
    const target = String(url);
    if (target.endsWith('/api/tags')) {
      return new Response(JSON.stringify({ models: [{ name: 'qwen3.6:27b', size: 17 * 1024 ** 3 }] }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }
    if (target.endsWith('/api/generate')) {
      const body = JSON.parse(init.body || '{}');
      if (body.prompt?.includes('Extrae propuestas')) {
        return new Response(JSON.stringify({ response: JSON.stringify({ proposals: [] }) }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      return new Response(JSON.stringify({ response: JSON.stringify({ reply: 'Respuesta JSON fallback.' }) }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }
    if (target.endsWith('/api/chat')) {
      chatRounds += 1;
      const body = JSON.parse(init.body || '{}');
      assert.equal(body.model, 'qwen3.6:27b');
      if (chatRounds === 1) {
        return new Response(
          JSON.stringify({
            message: {
              role: 'assistant',
              content: '',
              tool_calls: [{ function: { name: 'nexus_get_finance_summary', arguments: {} } }],
            },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      }
      const toolMsg = body.messages.find((m) => m.role === 'tool');
      assert.ok(toolMsg && toolMsg.content.includes('5500'));
      return new Response(
        JSON.stringify({
          message: {
            role: 'assistant',
            content: 'Tu saldo calculado actual es de $5,500 MXN según los registros de Finanzas.',
          },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    }
    throw new Error(`Unexpected URL: ${target}`);
  };

  const core = createNexusCore({
    dataDir: dirs.dataDir,
    backupDir: dirs.backupDir,
    timezone: 'America/Mexico_City',
    ollamaEndpoint: 'http://127.0.0.1:11434',
    ollamaModel: 'qwen3.6:27b',
    fetchFn: mockFetch,
  });
  const { server, baseUrl } = await startServer(core);

  try {
    // Crear cuenta e ingreso real para que el tool-call MCP lea $5500
    const acc = await core.executeOperationAsync({
      operation_type: 'finance.accounts.create',
      payload: { name: 'Cuenta Principal', currency: 'MXN', account_type: 'CHECKING' },
    });
    await core.executeOperationAsync({
      operation_type: 'finance.recordIncome',
      payload: { account_id: acc.result.id, amount: 5500, category: 'salary', description: 'Quincena' },
    });

    // 1. Chat usa Ollama + loop MCP READ_ONLY como traductor
    const chatRes = await apiJson(baseUrl, '/api/copilot/chat', {
      method: 'POST',
      body: { message: '¿Cuánto dinero tengo disponible?', referenceDate: '2026-12-07' },
    });
    assert.equal(chatRes.status, 200);
    assert.equal(chatRes.json.data.mode, 'ai_assisted');
    assert.equal(chatRes.json.data.aiAvailable, true);
    assert.equal(chatRes.json.data.model, 'qwen3.6:27b');
    assert.match(chatRes.json.data.assistantMessage.content, /5,500/);
    assert.equal(chatRounds, 2);

    // 2. Protocolo MCP JSON-RPC 2.0 completo
    const initRpc = await apiJson(baseUrl, '/api/mcp', {
      method: 'POST',
      body: { jsonrpc: '2.0', id: 1, method: 'initialize', params: {} },
    });
    assert.equal(initRpc.status, 200);
    assert.equal(initRpc.json.data.result.serverInfo.name, 'nexus-lunar-mcp');

    const toolsListRpc = await apiJson(baseUrl, '/api/mcp', {
      method: 'POST',
      body: { jsonrpc: '2.0', id: 2, method: 'tools/list' },
    });
    assert.ok(toolsListRpc.json.data.result.tools.length >= 18);

    const statusResRpc = await apiJson(baseUrl, '/api/mcp', {
      method: 'POST',
      body: { jsonrpc: '2.0', id: 3, method: 'resources/read', params: { uri: 'nexus://status' } },
    });
    assert.ok(statusResRpc.json.data.result.contents[0].text.includes('nexus-lunar'));

    // 3. Señales de aplicaciones del ecosistema (Efecto Luna Music y Owl Study)
    const musicSignal = await apiJson(baseUrl, '/api/mcp', {
      method: 'POST',
      body: {
        jsonrpc: '2.0',
        id: 4,
        method: 'tools/call',
        params: {
          name: 'nexus_receive_ecosystem_signal',
          arguments: {
            source_app: 'efecto_luna_music',
            external_reference: 'music://track/nocturne-01',
            summary: 'Avance de canción Nocturne 01 (65%)',
            content: 'Sesión nocturna de mezcla completada: 90 minutos productivos entre 21:00 y 22:30.',
            metadata: { progressPct: 65, minutesSpent: 90, productiveWindow: '21:00-22:30' },
          },
        },
      },
    });
    assert.equal(musicSignal.status, 200);
    assert.equal(musicSignal.json.data.result.structuredContent.information_type, 'HYPOTHESIS');

    const studySignal = await apiJson(baseUrl, '/api/mcp', {
      method: 'POST',
      body: {
        jsonrpc: '2.0',
        id: 5,
        method: 'tools/call',
        params: {
          name: 'nexus_receive_ecosystem_signal',
          arguments: {
            source_app: 'owl_study',
            external_reference: 'study://cpp-roadmap',
            summary: 'Temario C++: 12 de 30 temas completados (40%)',
            content: 'Completado módulo de punteros y referencias en 45 minutos.',
            metadata: { completedTopics: 12, totalTopics: 30, progressPct: 40 },
          },
        },
      },
    });
    assert.equal(studySignal.status, 200);
    assert.equal(studySignal.json.data.result.structuredContent.information_type, 'HYPOTHESIS');

    const memSearch = await core.executeOperationAsync({
      operation_type: 'memory.search',
      payload: { q: 'Nocturne' },
    });
    assert.equal(memSearch.result.length, 1);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    core.shutdown();
    dirs.cleanup();
  }
});

test('AI-MCP · 4 — Control del proceso local Ollama (encender, estado, apagar, detección de proceso externo)', async () => {
  const dirs = makeTempDirs();
  let serverOnline = false;
  let spawnedCount = 0;
  let killedSignals = [];

  const mockFetch = async (url) => {
    if (String(url).endsWith('/api/tags')) {
      if (!serverOnline) {
        throw new Error('fetch failed');
      }
      return new Response(
        JSON.stringify({ models: [{ name: 'qwen3.6:27b' }, { name: 'gemma4:26b' }] }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    }
    throw new Error(`Unexpected fetch URL: ${url}`);
  };

  const mockSpawn = (cmd, args) => {
    assert.equal(cmd, 'ollama');
    assert.deepEqual(args, ['serve']);
    spawnedCount += 1;
    const child = new EventEmitter();
    child.pid = 42420;
    child.killed = false;
    child.exitCode = null;
    child.stderr = new EventEmitter();
    child.kill = (sig = 'SIGTERM') => {
      killedSignals.push(sig);
      child.killed = true;
      child.exitCode = 0;
      serverOnline = false;
      queueMicrotask(() => child.emit('exit', 0));
      return true;
    };
    setTimeout(() => {
      serverOnline = true;
    }, 30);
    return child;
  };

  const core = createNexusCore({
    dataDir: dirs.dataDir,
    backupDir: dirs.backupDir,
    timezone: 'America/Mexico_City',
    fetchFn: mockFetch,
    spawnFn: mockSpawn,
    ollamaPollIntervalMs: 20,
    ollamaStartTimeoutMs: 1000,
  });
  const { server, baseUrl } = await startServer(core);

  try {
    // 1. Apagado inicialmente
    const st0 = await apiJson(baseUrl, '/api/ai/ollama/process');
    assert.equal(st0.status, 200);
    assert.equal(st0.json.data.running, false);
    assert.equal(st0.json.data.managedByApp, false);

    // 2. Encender desde la app
    const startRes = await apiJson(baseUrl, '/api/ai/ollama/start', { method: 'POST', body: {} });
    assert.equal(startRes.status, 200);
    assert.equal(startRes.json.data.running, true);
    assert.equal(startRes.json.data.started, true);
    assert.equal(startRes.json.data.managedByApp, true);
    assert.equal(startRes.json.data.modelsCount, 2);
    assert.equal(spawnedCount, 1);

    // 3. Estado verde y gestionado por la app
    const st1 = await apiJson(baseUrl, '/api/ai/ollama/process');
    assert.equal(st1.status, 200);
    assert.equal(st1.json.data.running, true);
    assert.equal(st1.json.data.managedByApp, true);
    assert.equal(st1.json.data.pid, 42420);

    // 4. Apagar desde la app
    const stopRes = await apiJson(baseUrl, '/api/ai/ollama/stop', { method: 'POST' });
    assert.equal(stopRes.status, 200);
    assert.equal(stopRes.json.data.running, false);
    assert.equal(stopRes.json.data.stopped, true);
    assert.deepEqual(killedSignals, ['SIGTERM']);

    // 5. Detección limpia si Ollama fue iniciado externamente
    serverOnline = true;
    const extStop = await apiJson(baseUrl, '/api/ai/ollama/stop', { method: 'POST' });
    assert.equal(extStop.status, 200);
    assert.equal(extStop.json.data.running, true);
    assert.equal(extStop.json.data.externalProcess, true);
    assert.equal(extStop.json.data.stopped, false);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    core.shutdown();
    dirs.cleanup();
  }
});

test('AI-MCP · 5 — Reintento sin tools si el modelo no los soporta y reporte explícito de aiError', async () => {
  const dirs = makeTempDirs();
  let modeBehavior = 'no_tools_400';
  let chatCalls = 0;

  const mockFetch = async (url, init = {}) => {
    const target = String(url);
    if (target.endsWith('/api/chat')) {
      chatCalls += 1;
      const body = JSON.parse(init.body || '{}');
      assert.equal(body.keep_alive, '10m');
      if (modeBehavior === 'no_tools_400' && Array.isArray(body.tools) && body.tools.length > 0) {
        return new Response(JSON.stringify({ error: 'registry.ollama.ai/library/model does not support tools' }), {
          status: 400,
          headers: { 'content-type': 'application/json' },
        });
      }
      if (modeBehavior === 'all_fail') {
        return new Response('server overloaded', { status: 503 });
      }
      return new Response(
        JSON.stringify({ message: { role: 'assistant', content: 'Hola Dante, todo en orden en tu núcleo local.' } }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    }
    if (target.endsWith('/api/generate')) {
      if (modeBehavior === 'all_fail') {
        return new Response('server overloaded', { status: 503 });
      }
      return new Response(JSON.stringify({ response: JSON.stringify({ reply: 'Fallback JSON' }) }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }
    throw new Error(`Unexpected URL: ${target}`);
  };

  const core = createNexusCore({
    dataDir: dirs.dataDir,
    backupDir: dirs.backupDir,
    timezone: 'America/Mexico_City',
    ollamaEndpoint: 'http://127.0.0.1:11434',
    ollamaModel: 'gpt-oss:20b',
    fetchFn: mockFetch,
  });
  const { server, baseUrl } = await startServer(core);

  try {
    // 1. Modelo devuelve 400 "does not support tools" -> reintenta sin tools y responde ai_assisted
    const r1 = await apiJson(baseUrl, '/api/copilot/chat', {
      method: 'POST',
      body: { message: 'Hola, como estas', referenceDate: '2026-12-07' },
    });
    assert.equal(r1.status, 200);
    assert.equal(r1.json.data.mode, 'ai_assisted');
    assert.equal(r1.json.data.aiError, null);
    assert.equal(chatCalls, 2);
    assert.match(r1.json.data.assistantMessage.content, /Hola Dante/);

    // 2. Si Ollama falla completamente -> degrada a determinista pero expone aiError
    modeBehavior = 'all_fail';
    const r2 = await apiJson(baseUrl, '/api/copilot/chat', {
      method: 'POST',
      body: { message: 'como estamos ahora', referenceDate: '2026-12-07' },
    });
    assert.equal(r2.status, 200);
    assert.equal(r2.json.data.mode, 'deterministic_local');
    assert.equal(r2.json.data.aiAvailable, false);
    assert.ok(r2.json.data.aiError && r2.json.data.aiError.includes('503'));
  } finally {
    await new Promise((resolve) => server.close(resolve));
    core.shutdown();
    dirs.cleanup();
  }
});
