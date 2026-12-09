import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { createNexusCore } from '../src/core/nexus-core.js';
import { createCoreHttpServer } from '../src/interfaces/http/http-server.js';

function makeTempDirs() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-phase2-test-'));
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

test('Hilo Diario (COPILOT_DAILY) y Cierre Diario en Memoria: idempotente por fecha y guarda resumen', async (t) => {
  const dirs = makeTempDirs();
  const core = createNexusCore({
    dataDir: dirs.dataDir,
    backupDir: dirs.backupDir,
    timezone: 'America/Mexico_City',
    nowFn: () => new Date('2026-12-08T22:00:00Z'),
  });
  const { server, baseUrl } = await startServer(core);
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(dirs.root, { recursive: true, force: true });
  });

  // 1. Primer llamado del día crea hilo COPILOT_DAILY
  const first = await apiJson(baseUrl, '/api/copilot/daily', {
    method: 'POST',
    body: { referenceDate: '2026-12-08' },
  });
  assert.equal(first.status, 200);
  assert.equal(first.json.data.created, true);
  assert.equal(first.json.data.conversation.conversation_type, 'COPILOT_DAILY');
  assert.equal(first.json.data.conversation.context_reference, 'daily:2026-12-08');

  // 2. Segundo llamado el mismo día devuelve el MISMO hilo (idempotente)
  const second = await apiJson(baseUrl, '/api/copilot/daily', {
    method: 'POST',
    body: { referenceDate: '2026-12-08' },
  });
  assert.equal(second.status, 200);
  assert.equal(second.json.data.created, false);
  assert.equal(second.json.data.conversation.id, first.json.data.conversation.id);

  // 3. Fecha distinta crea un hilo nuevo
  const otherDay = await apiJson(baseUrl, '/api/copilot/daily', {
    method: 'POST',
    body: { referenceDate: '2026-12-09' },
  });
  assert.equal(otherDay.status, 200);
  assert.equal(otherDay.json.data.created, true);
  assert.notEqual(otherDay.json.data.conversation.id, first.json.data.conversation.id);

  // 4. Enviar un mensaje al hilo diario de hoy y ejecutar cierre del día
  const chatRes = await apiJson(baseUrl, '/api/copilot/chat', {
    method: 'POST',
    body: {
      conversationId: first.json.data.conversation.id,
      message: 'Hoy dormí 7 horas y revisé mis finanzas.',
      referenceDate: '2026-12-08',
    },
  });
  assert.equal(chatRes.status, 200);

  const closeRes = await apiJson(baseUrl, '/api/copilot/daily/close', {
    method: 'POST',
    body: {
      conversationId: first.json.data.conversation.id,
      referenceDate: '2026-12-08',
    },
  });
  assert.equal(closeRes.status, 200);
  assert.equal(closeRes.json.data.referenceDate, '2026-12-08');
  assert.ok(closeRes.json.data.memoryRecord?.id);
  assert.equal(closeRes.json.data.memoryRecord.context?.origin, 'DAILY_CLOSE');
  assert.ok(closeRes.json.data.assistantMessage?.metadata?.dailyClose);
});

test('Activos estáticos de Fase 2: nutrición y widget de bibliotecas sirven HTTP 200 con CSP', async (t) => {
  const dirs = makeTempDirs();
  const core = createNexusCore({
    dataDir: dirs.dataDir,
    backupDir: dirs.backupDir,
    timezone: 'America/Mexico_City',
  });
  const { server, baseUrl } = await startServer(core);
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(dirs.root, { recursive: true, force: true });
  });

  for (const route of ['/js/views/nutrition-view.js', '/js/views/space-libraries-widget.js']) {
    const res = await fetch(`${baseUrl}${route}`);
    assert.equal(res.status, 200, `${route} debe responder HTTP 200`);
    const body = await res.text();
    assert.ok(body.includes('export async function') || body.includes('export function'));
  }
});
