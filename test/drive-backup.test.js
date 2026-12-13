// Respaldo semanal a Drive (decisión del 2026-12-11). rclone simulado: nunca toca un Drive real.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createNexusCore } from '../src/core/nexus-core.js';
import { createCoreHttpServer } from '../src/interfaces/http/http-server.js';
import { seedDemo40Database } from '../scripts/seed-demo-40.js';

async function setup(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nl-drive-'));
  const dataDir = path.join(root, 'data');
  await seedDemo40Database({ dataDir, backupDir: path.join(root, 'b') });
  const drive = path.join(root, 'drive');
  const state = { online: true, ready: true, calls: [] };
  // Simula `rclone moveto <local> <remoto:carpeta/archivo>`: copia y borra la copia local
  const runRclone = async (args) => {
    state.calls.push(args);
    if (!state.online) return { ok: false, salida: 'Failed to copy: no network' };
    const [, local, dest] = args;
    const rel = dest.slice(dest.indexOf(':') + 1);
    fs.mkdirSync(path.join(drive, path.dirname(rel)), { recursive: true });
    fs.copyFileSync(local, path.join(drive, rel));
    fs.rmSync(local);
    return { ok: true, salida: '' };
  };
  const core = createNexusCore({ dataDir, backupDir: path.join(root, 'b'), timezone: 'America/Mexico_City', nowFn: () => new Date('2026-12-14T18:00:00Z'), runRclone, syncReady: () => state.ready });
  t.after(() => { core.close?.(); fs.rmSync(root, { recursive: true, force: true }); });
  return { core, drive, state, pendingDir: path.join(dataDir, 'respaldo-pendiente') };
}

test('apagado por defecto: no crea nada', async (t) => {
  const { core, pendingDir, state } = await setup(t);
  assert.equal(core.driveBackupService.status().activo, false);
  const r = await core.driveBackupService.tick();
  assert.equal(r.hecho, false);
  assert.equal(fs.existsSync(pendingDir), false);
  assert.equal(state.calls.length, 0);
});

test('al activarlo sube la semana aprobada a Drive y no deja copia en la computadora', async (t) => {
  const { core, drive, pendingDir } = await setup(t);
  core.driveBackupService.configure({ activo: true });
  const r = await core.driveBackupService.tick();
  assert.equal(r.hecho, true, JSON.stringify(r));
  const subidos = fs.readdirSync(path.join(drive, 'AsistentePersonal', 'NexusLunar', 'Respaldos'));
  assert.equal(subidos.length, 1);
  assert.match(subidos[0], /^nexus-lunar_semana-\d{4}-\d{2}-\d{2}_.*\.tar\.gz$/);
  assert.deepEqual(fs.readdirSync(pendingDir), [], 'la copia local se borró al confirmar la subida');
  // La misma semana no se vuelve a respaldar
  const otra = await core.driveBackupService.tick();
  assert.equal(otra.hecho, false);
  assert.equal(fs.readdirSync(path.join(drive, 'AsistentePersonal', 'NexusLunar', 'Respaldos')).length, 1);
});

test('sin internet queda uno solo pendiente; el nuevo reemplaza al viejo y se sube al volver la conexión', async (t) => {
  const { core, drive, pendingDir, state } = await setup(t);
  core.driveBackupService.configure({ activo: true });
  state.online = false;
  const r1 = await core.driveBackupService.tick({ forzar: true });
  assert.equal(r1.hecho, false);
  assert.equal(fs.readdirSync(pendingDir).length, 1);
  assert.ok(core.driveBackupService.status().ultimo_error);
  await core.driveBackupService.tick({ forzar: true });
  assert.equal(fs.readdirSync(pendingDir).length, 1, 'no se acumulan');
  state.online = true;
  const r3 = await core.driveBackupService.tick();
  assert.equal(r3.hecho, true);
  assert.deepEqual(fs.readdirSync(pendingDir), []);
  assert.equal(fs.readdirSync(path.join(drive, 'AsistentePersonal', 'NexusLunar', 'Respaldos')).length, 1);
  assert.equal(core.driveBackupService.status().ultimo_error, null);
});

test('el destino no puede estar dentro de AsistentePersonal y la ruta pide el permiso de la pantalla', async (t) => {
  const { core } = await setup(t);
  assert.throws(() => core.driveBackupService.configure({ remoto: 'gdrive:AsistentePersonal/Respaldos' }), /AsistentePersonal/);
  assert.throws(() => core.driveBackupService.configure({ remoto: 'sin-dos-puntos' }), /remoto:carpeta/);
  assert.equal(core.driveBackupService.configure({ remoto: 'gdrive:Otra/Carpeta' }).remoto, 'gdrive:Otra/Carpeta');
  const server = createCoreHttpServer(core, { requireUiToken: true });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  t.after(() => new Promise((ok) => server.close(ok)));
  const url = `http://127.0.0.1:${server.address().port}/api/backups/drive`;
  const st = await (await fetch(url)).json();
  assert.equal(st.data.remoto, 'gdrive:Otra/Carpeta');
  const sin = await fetch(url, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ activo: true }) });
  assert.equal(sin.status, 403);
  const con = await fetch(url, { method: 'PATCH', headers: { 'content-type': 'application/json', 'x-nexus-ui-token': server.uiSessionToken }, body: JSON.stringify({ activo: true }) });
  assert.equal(con.status, 200);
});
