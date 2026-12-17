// Puerta local de Werewolf Atrium: socket de Linux en el motor ya abierto.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { createNexusCore } from '../src/core/nexus-core.js';
import { startAtriumSocket } from '../src/interfaces/mcp/atrium-socket.js';
import { seedDemo40Database } from '../scripts/seed-demo-40.js';

async function setup(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nl-atrium-'));
  const dataDir = path.join(root, 'data');
  await seedDemo40Database({ dataDir, backupDir: path.join(root, 'b') });
  const core = createNexusCore({ dataDir, backupDir: path.join(root, 'b'), timezone: 'America/Mexico_City', nowFn: () => new Date('2026-12-14T18:00:00Z') });
  const socketPath = path.join(root, 's.sock');
  const server = await startAtriumSocket(core, socketPath);
  t.after(() => { server.close(); core.close?.(); fs.rmSync(root, { recursive: true, force: true }); });
  const rpc = (method, params) => new Promise((resolve, reject) => {
    const req = http.request({ socketPath, path: '/mcp', method: 'POST' }, (res) => {
      let raw = '';
      res.on('data', (c) => { raw += c; });
      res.on('end', () => resolve(JSON.parse(raw)));
    });
    req.on('error', reject);
    req.end(JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }));
  });
  const meta = { app: 'werewolf-atrium', conversacion: 'c1', origen: 'pedido', peticion: 'recuerda que me gusta el café' };
  const tool = (name, args, extra = {}) => rpc('tools/call', { name, arguments: args, _meta: { nexus: { ...meta, ...extra } } });
  return { core, rpc, tool, meta, socketPath };
}

test('lee, escribe con bitácora y deshace solo lo suyo', async (t) => {
  const { core, rpc, tool, meta, socketPath } = await setup(t);
  assert.equal(fs.statSync(socketPath).mode & 0o777, 0o600);
  assert.equal(await startAtriumSocket(core, socketPath), null, 'no le quita la puerta a la Nexus que ya la atiende');
  assert.equal((await tool('nexus_current_week', {})).result.isError, false);
  assert.ok((await tool('nexus_day_agenda', { date: '2026-12-15' })).result.structuredContent.fuente);
  assert.ok((await tool('nexus_dated_payments', { from: '2026-12-13', to: '2026-12-31' })).result.structuredContent.pagos.length);

  const done = (await tool('nexus_save_memory', { content: 'Me gusta el café sin azúcar' })).result.structuredContent;
  assert.equal(done.undoSupported, true, JSON.stringify(done));
  const { acciones } = (await rpc('nexus/actions', { _meta: { nexus: meta } })).result;
  const entry = acciones.find((a) => a.id === done.actionId);
  assert.match(entry.summary, /Atrium · pediste: «recuerda que me gusta el café»/);
  assert.equal(entry.conversation_id, 'atrium:c1');
  assert.equal((await rpc('nexus/undo', { actionId: done.actionId, _meta: { nexus: meta } })).result.deshecho, true);
  const ajena = core.actionLogService.list({ limit: 500 }).find((e) => !String(e.conversation_id ?? '').startsWith('atrium:'));
  assert.match((await rpc('nexus/undo', { actionId: ajena.id, _meta: { nexus: meta } })).error.message, /Solo se deshace/);
});

test('pagos y compromisos se deshacen', async (t) => {
  const { core, rpc, tool, meta } = await setup(t);
  const count = () => core.specializedSpacesService.getSnapshot().profile.recurringCommitments.length;
  const antes = count();
  const add = (await tool('nexus_add_commitment', { name: 'Gimnasio prueba', amount: 300, dueDayOfMonth: 5 })).result.structuredContent;
  assert.equal(count(), antes + 1);
  const pay = (await tool('nexus_record_commitment_payment', { commitmentName: 'Gimnasio prueba', amount: 300 })).result.structuredContent;
  for (const a of [pay, add]) {
    const r = await rpc('nexus/undo', { actionId: a.actionId, _meta: { nexus: meta } });
    assert.equal(r.result?.deshecho, true, JSON.stringify(r));
  }
  assert.equal(count(), antes);
});

test('sin identificarse no hay llamada; lo inferido y la solo lectura no escriben', async (t) => {
  const { rpc, tool } = await setup(t);
  assert.ok((await rpc('tools/list', {})).result.tools.length > 50);
  assert.ok((await rpc('tools/call', { name: 'nexus_list_tasks', arguments: {} })).error);
  assert.ok((await tool('nexus_save_memory', { content: 'x' }, { app: 'otra' })).error);
  assert.ok((await tool('nexus_save_memory', { content: 'x' }, { permiso: 'lectura' })).error);
  assert.ok((await tool('nexus_save_memory', { content: 'x' }, { origen: 'inferido' })).error);
  assert.ok((await tool('nexus_save_memory', { content: 'x' }, { peticion: '' })).error);
  assert.ok((await tool('nexus_week_approve', { weekStart: '2026-12-13' }, { origen: 'inferido' })).error);
});

test('lo prohibido no existe como herramienta', async (t) => {
  const { core } = await setup(t);
  const names = core.mcpServer.listTools().map((x) => x.name);
  assert.deepEqual(names.filter((n) => /purge|restore|delete|_import(_|ar|$)|backup|add_knowledge|permission/i.test(n)), []);
});

test('Atrium no deshace ni recupera lo que no es suyo', async (t) => {
  const { tool } = await setup(t);
  for (const name of ['nexus_undo_action', 'nexus_recover_from_trash', 'nexus_review_action']) {
    assert.match((await tool(name, { id: 'x', status: 'KEPT' })).error.message, /solo lo suyo/);
  }
});

test('el inventario auditable lista exactamente las herramientas que existen', async (t) => {
  const { core } = await setup(t);
  const doc = fs.readFileSync(new URL('../docs/integraciones/HERRAMIENTAS_MCP.md', import.meta.url), 'utf8');
  const listadas = [...doc.matchAll(/^\| `(nexus_[a-z_]+)`/gm)].map((m) => m[1]).sort();
  assert.deepEqual(listadas, core.mcpServer.listTools().map((x) => x.name).sort(), 'corre node scripts/herramientas-mcp.js');
});

test('Atrium recibe la fecha local y la zona horaria de Nexus', async (t) => {
  const { rpc } = await setup(t);
  const esperado = { hoy: '2026-12-14', hora_local: '12:00', zona_horaria: 'America/Mexico_City', ahora_utc: '2026-12-14T18:00:00.000Z' };
  assert.deepEqual((await rpc('nexus/clock', {})).result, esperado);
  const init = await rpc('initialize', { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'atrium', version: '1' } });
  assert.deepEqual(init.result.nexus, esperado);
  assert.ok(init.result.serverInfo.name);
});

test('la semana: sin frase, sin inferir y sin petición; la IA no la arma por su cuenta', async (t) => {
  const { core, tool } = await setup(t);
  const aprobar = core.mcpServer.listTools().find((x) => x.name === 'nexus_week_approve');
  assert.deepEqual(Object.keys(aprobar.inputSchema.properties), ['weekStart'], 'no pide ninguna frase');
  assert.ok((await tool('nexus_week_approve', { weekStart: '2026-12-13' }, { origen: 'inferido' })).error);
  assert.ok((await tool('nexus_week_approve', { weekStart: '2026-12-13' }, { permiso: 'lectura' })).error);
  assert.ok((await tool('nexus_week_approve', { weekStart: '2026-12-13' }, { peticion: '  ' })).error);
  // ninguna herramienta de la IA arma el plan: solo edita el borrador que arma el motor
  const nombres = core.mcpServer.listTools().map((x) => x.name);
  assert.deepEqual(nombres.filter((n) => /week.*(build|generate|create|plan_week)/i.test(n)), []);
});

test('resumen de la mañana y tickets se calculan sin IA', async (t) => {
  const { core, tool } = await setup(t);
  const ollamaLlamadas = [];
  const original = globalThis.fetch;
  globalThis.fetch = (...a) => { ollamaLlamadas.push(String(a[0])); return original(...a); };
  t.after(() => { globalThis.fetch = original; });
  const r = await tool('nexus_morning_brief', { date: '2026-12-14' });
  assert.ok(!r.error, JSON.stringify(r.error));
  assert.deepEqual(ollamaLlamadas, [], 'no se llamó a ningún modelo');
  assert.ok(core.mcpServer.listTools().some((x) => x.name === 'nexus_receipt_to_expense'));
});
