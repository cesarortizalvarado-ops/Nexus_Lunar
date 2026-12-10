import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { createNexusCore } from '../src/core/nexus-core.js';
import { createCoreHttpServer } from '../src/interfaces/http/http-server.js';
import { captureDatabaseSnapshot, assertDatabaseSnapshotsEqual } from './http-method-integrity.test.js';

function makeTempDirs() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-phase1-test-'));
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

test('Control real de VRAM: GET /api/ai/ollama/loaded sin escrituras y POST /api/ai/ollama/unload con keep_alive: 0 y polling /api/ps', async (t) => {
  const dirs = makeTempDirs();
  let psCalls = 0;
  let loadedModels = [
    { name: 'gemma4:12b', size: 8000000000, size_vram: 8000000000 },
    { name: 'qwen3.5:9b', size: 6600000000, size_vram: 6600000000 },
  ];
  const unloadRequests = [];

  const mockFetch = async (url, opts = {}) => {
    const u = String(url);
    if (u.endsWith('/api/ps')) {
      psCalls += 1;
      // En la segunda consulta después de pedir descarga, simulamos que solo queda keepModel si corresponde
      return new Response(JSON.stringify({ models: loadedModels }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }
    if (u.endsWith('/api/generate')) {
      const payload = JSON.parse(opts.body || '{}');
      unloadRequests.push(payload);
      if (payload.keep_alive === 0) {
        loadedModels = loadedModels.filter((m) => m.name !== payload.model);
      }
      return new Response(JSON.stringify({ done: true }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }
    return new Response('{}', { status: 404 });
  };

  const core = createNexusCore({
    dataDir: dirs.dataDir,
    backupDir: dirs.backupDir,
    timezone: 'America/Mexico_City',
    ollamaEndpoint: 'http://127.0.0.1:11434',
    fetchFn: mockFetch,
  });
  const { server, baseUrl } = await startServer(core);
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(dirs.root, { recursive: true, force: true });
  });

  // 1. GET /api/ai/ollama/loaded no modifica SQLite
  const db = core.persistenceService.getReadDatabase();
  const snapBefore = captureDatabaseSnapshot(db);
  const loadedRes = await apiJson(baseUrl, '/api/ai/ollama/loaded');
  const snapAfter = captureDatabaseSnapshot(db);
  assertDatabaseSnapshotsEqual(snapBefore, snapAfter, 'GET /api/ai/ollama/loaded');

  assert.equal(loadedRes.status, 200);
  assert.equal(loadedRes.json.data.available, true);
  assert.equal(loadedRes.json.data.loadedModels.length, 2);

  // 2. POST /api/ai/ollama/unload descargando todo excepto qwen3.5:9b
  const unloadRes = await apiJson(baseUrl, '/api/ai/ollama/unload', {
    method: 'POST',
    body: { keepModel: 'qwen3.5:9b' },
  });
  assert.equal(unloadRes.status, 200);
  assert.equal(unloadRes.json.data.clean, true);
  assert.deepEqual(unloadRes.json.data.unloaded, ['gemma4:12b']);
  assert.equal(unloadRes.json.data.remainingLoaded.length, 1);
  assert.equal(unloadRes.json.data.remainingLoaded[0].name, 'qwen3.5:9b');
  assert.ok(unloadRequests.some((r) => r.model === 'gemma4:12b' && r.keep_alive === 0));
  assert.ok(psCalls >= 3);
});

test('Respaldo portátil .tar.gz: exportar, importar en limpio con verificación SHA-256 y rechazar paquete inválido', async (t) => {
  const dirsA = makeTempDirs();
  const dirsB = makeTempDirs();

  const coreA = createNexusCore({
    dataDir: dirsA.dataDir,
    backupDir: dirsA.backupDir,
    timezone: 'America/Mexico_City',
  });
  const srvA = await startServer(coreA);

  const coreB = createNexusCore({
    dataDir: dirsB.dataDir,
    backupDir: dirsB.backupDir,
    timezone: 'America/Mexico_City',
  });
  const srvB = await startServer(coreB);

  t.after(async () => {
    await new Promise((resolve) => srvA.server.close(resolve));
    await new Promise((resolve) => srvB.server.close(resolve));
    fs.rmSync(dirsA.root, { recursive: true, force: true });
    fs.rmSync(dirsB.root, { recursive: true, force: true });
  });

  // 1. Sembrar un dato en A y respaldar: A entrega un solo archivo y no guarda copia (R-1, R-2)
  const g0 = await apiJson(srvA.baseUrl, '/api/goals', {
    method: 'POST',
    body: { name: 'Meta Portable Test', area: 'FINANCE', target_date: '2027-01-01' },
  });
  assert.ok(g0.status < 300, `la meta de prueba se crea en A (${g0.status})`);
  const archRes = await fetch(`${srvA.baseUrl}/api/backups/archive`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-nexus-ui-token': srvA.server.uiSessionToken },
    body: '{}',
  });
  assert.equal(archRes.status, 200);
  assert.ok(archRes.headers.get('x-nexus-filename').endsWith('.tar.gz'));
  const bytes = Buffer.from(await archRes.arrayBuffer());
  assert.ok(bytes.length > 100);
  assert.equal(fs.existsSync(dirsA.backupDir), false, 'A no guarda respaldos en su carpeta');

  // 2. Restaurar en B (instalación nueva) desde el archivo
  const binHeaders = { 'content-type': 'application/octet-stream', 'x-nexus-ui-token': srvB.server.uiSessionToken };
  const restoreRes = await fetch(`${srvB.baseUrl}/api/backups/restore`, {
    method: 'POST',
    headers: { ...binHeaders, 'x-nexus-confirm': 'RESTAURAR' },
    body: bytes,
  });
  assert.equal(restoreRes.status, 200);
  const goalsB = await apiJson(srvB.baseUrl, '/api/goals');
  assert.ok(goalsB.json.data.some((g) => (g.name ?? g.title) === 'Meta Portable Test'), 'la meta de A aparece en B');

  // 3. Rechazar archivo corrupto
  const badRes = await fetch(`${srvB.baseUrl}/api/backups/inspect`, {
    method: 'POST',
    headers: binHeaders,
    body: Buffer.from('not-a-valid-tar-gz'),
  });
  assert.ok(badRes.status >= 400);
});
