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
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-phase3-test-'));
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

test('Inbox, Dominios Extendidos (5 espacios) y solo lectura estricta en GET', async (t) => {
  const dirs = makeTempDirs();
  const core = createNexusCore({
    dataDir: dirs.dataDir,
    backupDir: dirs.backupDir,
    timezone: 'America/Mexico_City',
    nowFn: () => new Date('2026-12-08T18:00:00Z'),
  });
  const { server, baseUrl } = await startServer(core);
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(dirs.root, { recursive: true, force: true });
  });

  // 1. Capturar en Inbox y convertir a Tarea real
  const cap = await apiJson(baseUrl, '/api/inbox', {
    method: 'POST',
    body: { content: 'Buscar plomero para bomba de agua', suggestedArea: 'home_logistics' },
  });
  assert.equal(cap.status, 201);
  assert.equal(cap.json.data.inboxStatus, 'PENDING');

  const resolved = await apiJson(baseUrl, `/api/inbox/${cap.json.data.id}/resolve`, {
    method: 'POST',
    body: { action: 'CONVERT_TASK' },
  });
  assert.equal(resolved.status, 200);
  assert.equal(resolved.json.data.inboxStatus, 'CONVERTED');
  assert.ok(resolved.json.data.createdTask?.id);

  // 2. Crear registros en los 5 espacios extendidos y toggle checkbox
  for (const domain of ['learning', 'home_logistics', 'creative', 'career', 'social']) {
    const rec = await apiJson(baseUrl, '/api/domains/records', {
      method: 'POST',
      body: { domain, title: `Elemento de ${domain}` },
    });
    assert.equal(rec.status, 201);
    assert.equal(rec.json.data.status, 'ACTIVE');

    const toggled = await apiJson(baseUrl, `/api/domains/records/${rec.json.data.id}`, {
      method: 'PATCH',
      body: {},
    });
    assert.equal(toggled.status, 200);
    assert.equal(toggled.json.data.status, 'COMPLETED');
  }

  // 3. Verificar que todos los GET nuevos hacen 0 escrituras en SQLite
  const db = core.persistenceService.getReadDatabase();
  const snapBefore = captureDatabaseSnapshot(db);
  for (const getPath of [
    '/api/inbox',
    '/api/ai/permissions',
    '/api/ai/queue',
    '/api/domains/records?domain=creative',
    '/api/ecosystem/feed?appId=efecto_luna_music',
  ]) {
    const res = await apiJson(baseUrl, getPath);
    assert.equal(res.status, 200, `${getPath} debe responder 200`);
  }
  const snapAfter = captureDatabaseSnapshot(db);
  assertDatabaseSnapshotsEqual(snapBefore, snapAfter, 'GET endpoints Fase 3');
});

test('Permisos de IA, Cola en Tiempos Muertos con liberación automática de VRAM y Bus Bidireccional', async (t) => {
  const dirs = makeTempDirs();
  let loadedModels = [{ name: 'gpt-oss:20b', size: 13000000000 }];
  const unloadCalls = [];

  const mockFetch = async (url, opts = {}) => {
    const u = String(url);
    if (u.endsWith('/api/ps')) {
      return new Response(JSON.stringify({ models: loadedModels }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }
    if (u.endsWith('/api/generate')) {
      const p = JSON.parse(opts.body || '{}');
      if (p.keep_alive === 0) {
        unloadCalls.push(p.model);
        loadedModels = loadedModels.filter((m) => m.name !== p.model);
      }
      return new Response(JSON.stringify({ done: true }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }
    if (u.endsWith('/api/chat')) {
      return new Response(
        JSON.stringify({
          message: { role: 'assistant', content: 'Plan de ahorro para tinaco de $2,000 MXN generado.' },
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
    ollamaModel: 'qwen2.5:3b',
    fetchFn: mockFetch,
  });
  const { server, baseUrl } = await startServer(core);
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(dirs.root, { recursive: true, force: true });
  });

  // 1. Actualizar permisos por área
  const permRes = await apiJson(baseUrl, '/api/ai/permissions', {
    method: 'PUT',
    body: { finance: 'confirm_writes', learning: 'auto_capture_with_undo' },
  });
  assert.equal(permRes.status, 200);
  assert.equal(permRes.json.data.permissions.finance, 'confirm_writes');
  assert.equal(permRes.json.data.permissions.learning, 'auto_capture_with_undo');

  // 2. Encolar tarea para tiempo muerto y ejecutarla liberando VRAM
  const enq = await apiJson(baseUrl, '/api/ai/queue', {
    method: 'POST',
    body: {
      title: 'Plan ahorro tinaco',
      prompt: 'Analiza si puedo ahorrar $2,000 en 1 mes',
      scheduleWindow: 'night_22_06',
      preferredModel: 'gpt-oss:20b',
    },
  });
  assert.equal(enq.status, 201);

  const run = await apiJson(baseUrl, `/api/ai/queue/${enq.json.data.id}/run`, {
    method: 'POST',
    body: {},
  });
  assert.equal(run.status, 200);
  assert.equal(run.json.data.jobStatus, 'COMPLETED');
  assert.equal(run.json.data.executedWithModel, 'gpt-oss:20b');
  assert.equal(run.json.data.vramReleased, true);
  assert.ok(unloadCalls.includes('gpt-oss:20b'));

  // 3. Bus bidireccional desde apps satélite + herramienta MCP nexus_get_ecosystem_feed
  const push = await apiJson(baseUrl, '/api/ecosystem/push', {
    method: 'POST',
    body: {
      appId: 'academy_owl',
      updates: [
        { type: 'domain_record', payload: { domain: 'learning', title: 'Unidad 3 C++ completada' } },
        { type: 'create_task', payload: { title: 'Practicar ejercicios de memoria dinámica' } },
      ],
    },
  });
  assert.equal(push.status, 201);
  assert.equal(push.json.data.appliedCount, 2);

  const mcpServer = createNexusMcpServer({ core });
  const mcpFeed = await mcpServer.callTool('nexus_get_ecosystem_feed', { appId: 'academy_owl' });
  assert.equal(mcpFeed.satelliteProfile.role, 'tutor_academico');
  assert.ok(mcpFeed.domainRecords.some((r) => r.title === 'Unidad 3 C++ completada'));
});
