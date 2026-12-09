import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createNexusCore } from '../src/core/nexus-core.js';
import { createCoreHttpServer } from '../src/interfaces/http/http-server.js';
import { createNexusMcpServer } from '../src/integration/mcp/nexus-mcp-server.js';

function createTempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

test('Fase 0 (F0.2 y F0.3): respaldo diario no rota pre-*, purga aislada con token UI y sin purge en /api/operations ni MCP', async () => {
  const dataDir = createTempDir('nexus-f0-data-');
  const backupDir = createTempDir('nexus-f0-bkp-');
  const core = createNexusCore({ dataDir, backupDir });
  const server = createCoreHttpServer(core);

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // 1. F0.2: ensureDaily crea respaldo diario y pruneBackups nunca rota pre-* ni retention === Infinity
    const daily1 = core.backupService.ensureDaily();
    assert.equal(daily1.created, true);
    assert.ok(daily1.backup?.id);

    const daily2 = core.backupService.ensureDaily();
    assert.equal(daily2.created, false);

    const preSnap = core.backupService.createBackup({
      reason: 'pre-reorientation-real-snapshot',
      retention: Infinity,
    });

    // Crear 10 respaldos diarios para activar rotación interna y verificar que pre-* sobrevive
    for (let i = 0; i < 10; i += 1) {
      core.backupService.createBackup({ reason: `auto-daily-sim-${i}` });
    }
    const remainingIds = core.backupService.listBackups().map((b) => b.id);
    assert.ok(remainingIds.includes(preSnap.id), 'El respaldo pre-* con retention Infinity nunca debe rotarse');

    // 2. F0.3: GET / inyecta <meta name="nexus-ui-token">
    const htmlRes = await fetch(`${baseUrl}/`);
    assert.equal(htmlRes.status, 200);
    const html = await htmlRes.text();
    assert.ok(
      html.includes(`<meta name="nexus-ui-token" content="${server.uiSessionToken}">`),
      'GET / debe inyectar meta nexus-ui-token'
    );

    // 3. F0.3: /api/operations rechaza system.purgeTestData y MCP no expone herramienta de purga
    const opRes = await fetch(`${baseUrl}/api/operations`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        operation_type: 'system.purgeTestData',
        payload: { confirm: true },
      }),
    });
    assert.notEqual(opRes.status, 200);

    const mcp = createNexusMcpServer({ core });
    const toolNames = mcp.listTools().map((t) => t.name);
    assert.equal(
      toolNames.some((n) => n.toLowerCase().includes('purge')),
      false,
      'MCP no debe exponer ninguna herramienta de purga'
    );

    // 4. F0.3: POST /api/system/purge exige x-nexus-ui-token válido y frase de confirmación
    const noTokenRes = await fetch(`${baseUrl}/api/system/purge`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ confirm: true, phrase: 'BORRAR TODO' }),
    });
    assert.equal(noTokenRes.status, 403);

    const badPhraseRes = await fetch(`${baseUrl}/api/system/purge`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-nexus-ui-token': server.uiSessionToken,
      },
      body: JSON.stringify({ confirm: true, phrase: 'INCORRECTA' }),
    });
    assert.equal(badPhraseRes.status, 403);

    const okPurgeRes = await fetch(`${baseUrl}/api/system/purge`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-nexus-ui-token': server.uiSessionToken,
      },
      body: JSON.stringify({ confirm: true, phrase: 'BORRAR TODO' }),
    });
    assert.equal(okPurgeRes.status, 200);
    const okPurgeJson = await okPurgeRes.json();
    assert.equal(okPurgeJson.data.purged, true);
    assert.ok(okPurgeJson.data.backupCreated?.id);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    core.shutdown();
    fs.rmSync(dataDir, { recursive: true, force: true });
    fs.rmSync(backupDir, { recursive: true, force: true });
  }
});
