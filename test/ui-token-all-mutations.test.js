// O-46: con requireUiToken (así arranca la app real, src/index.js), todo cambio
// de datos por HTTP exige el token de la ventana, salvo las rutas de otros
// programas locales (MACHINE_MUTATION_ROUTES).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createNexusCore } from '../src/core/nexus-core.js';
import { createCoreHttpServer, MACHINE_MUTATION_ROUTES } from '../src/interfaces/http/http-server.js';

test('O-46 — rutas que cambian datos exigen el token; las de máquinas no', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-token-'));
  const core = createNexusCore({ dataDir: dir, backupDir: path.join(dir, 'b'), timezone: 'America/Mexico_City' });
  const server = createCoreHttpServer(core, { requireUiToken: true });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const json = { 'content-type': 'application/json' };
  const tok = { ...json, 'x-nexus-ui-token': server.uiSessionToken };
  try {
    const body = JSON.stringify({ date: '2026-12-01', sleep_hours: 7 });
    // Cerrar el día, deshacer, mover bloques: sin token → 403
    assert.equal((await fetch(`${base}/api/night/checkin`, { method: 'PATCH', headers: json, body })).status, 403);
    assert.equal((await fetch(`${base}/api/operations`, { method: 'POST', headers: json, body: JSON.stringify({ operation_type: 'night.recordCheckin', payload: { date: '2026-12-01', sleep_hours: 7 } }) })).status, 403);
    // Con el token de la ventana sí
    const ok = await fetch(`${base}/api/night/checkin`, { method: 'PATCH', headers: tok, body });
    assert.equal(ok.status, 200);
    // Leer no necesita token
    assert.equal((await fetch(`${base}/api/night/checkins`)).status, 200);
    // Las rutas de otros programas locales no se bloquean por el token (pueden fallar por otros motivos)
    assert.deepEqual([...MACHINE_MUTATION_ROUTES].sort(), ['POST /api/ecosystem/push', 'POST /api/sync/push']);
    const eco = await fetch(`${base}/api/ecosystem/push`, { method: 'POST', headers: json, body: JSON.stringify({ appId: 'app_ficticia', updates: [] }) });
    assert.notEqual(eco.status, 403);
  } finally {
    await new Promise((r) => server.close(r));
    core.shutdown();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('O-46 — la app real arranca con el token obligatorio', () => {
  const src = fs.readFileSync(new URL('../src/index.js', import.meta.url), 'utf8');
  assert.match(src, /createCoreHttpServer\(core, \{ requireUiToken: true \}\)/);
});
