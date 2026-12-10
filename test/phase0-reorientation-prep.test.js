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

test('Fase 0 y R-1 a R-4: respaldar y restaurar por la app sin copias internas, purga aislada con token UI y sin purge en /api/operations ni MCP', async () => {
  const dataDir = createTempDir('nexus-f0-data-');
  const backupDir = createTempDir('nexus-f0-bkp-');
  const core = createNexusCore({ dataDir, backupDir });
  const server = createCoreHttpServer(core);

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // 1. R-1/R-2: respaldar entrega el archivo a la ventana; Nexus no guarda copias
    const tokenHeaders = { 'content-type': 'application/json', 'x-nexus-ui-token': server.uiSessionToken };
    const noToken = await fetch(`${baseUrl}/api/backups/archive`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
    assert.equal(noToken.status, 403, 'respaldar exige el token de la ventana');
    const archRes = await fetch(`${baseUrl}/api/backups/archive`, { method: 'POST', headers: tokenHeaders, body: '{}' });
    assert.equal(archRes.status, 200);
    assert.equal(archRes.headers.get('content-type'), 'application/gzip');
    assert.match(archRes.headers.get('content-disposition'), /attachment; filename="bkp_.*\.tar\.gz"/);
    const archiveBytes = Buffer.from(await archRes.arrayBuffer());
    assert.ok(archiveBytes.length > 1000);
    await new Promise((r) => setTimeout(r, 150)); // la copia temporal se borra al cerrar la entrega
    const work = path.join(core.config.tempDir, 'respaldos');
    assert.deepEqual(fs.existsSync(work) ? fs.readdirSync(work) : [], [], 'no queda copia temporal');
    assert.deepEqual(fs.readdirSync(backupDir), [], 'nada en la carpeta de respaldos (R-1)');

    // R-3: revisar y restaurar desde el archivo que eligió el usuario
    const binHeaders = { 'content-type': 'application/octet-stream', 'x-nexus-ui-token': server.uiSessionToken };
    const inspect = await fetch(`${baseUrl}/api/backups/inspect`, { method: 'POST', headers: binHeaders, body: archiveBytes });
    assert.equal(inspect.status, 200);
    assert.equal((await inspect.json()).data.verification.ok, true);
    const noPhrase = await fetch(`${baseUrl}/api/backups/restore`, { method: 'POST', headers: binHeaders, body: archiveBytes });
    assert.equal(noPhrase.status, 403, 'restaurar exige escribir RESTAURAR');
    const restored = await fetch(`${baseUrl}/api/backups/restore`, { method: 'POST', headers: { ...binHeaders, 'x-nexus-confirm': 'RESTAURAR' }, body: archiveBytes });
    assert.equal(restored.status, 200);
    assert.equal((await restored.json()).data.verified.ok, true);
    const garbage = await fetch(`${baseUrl}/api/backups/inspect`, { method: 'POST', headers: binHeaders, body: Buffer.from('no soy un respaldo') });
    assert.equal(garbage.status, 400, 'un archivo que no es respaldo se rechaza');
    assert.deepEqual(fs.existsSync(work) ? fs.readdirSync(work) : [], []);
    assert.deepEqual(fs.readdirSync(core.config.tempDir).filter((n) => n.startsWith('subida-')), [], 'la subida temporal se borra');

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
    assert.equal(okPurgeJson.data.backupCreated, null, 'la purga no respalda por su cuenta (R-4)');
    assert.deepEqual(fs.readdirSync(backupDir), []);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    core.shutdown();
    fs.rmSync(dataDir, { recursive: true, force: true });
    fs.rmSync(backupDir, { recursive: true, force: true });
  }
});
