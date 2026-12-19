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
  core.ecosystemHubService.updateAiPermissions({ finance: 'auto_capture_with_undo' }); // por defecto Finanzas pide confirmación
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

test('quitar un movimiento o un registro de un espacio por IA se puede deshacer', async (t) => {
  const { core, rpc, tool, meta } = await setup(t);
  const tx = (id) => core.persistenceService.getReadDatabase().prepare('SELECT status FROM financial_transactions WHERE id = ?').get(id)?.status;
  const cuenta = core.financeRepository?.listAccounts?.({ status: 'ACTIVE' })?.[0]
    ?? core.executeOperation({ operation_type: 'finance.accounts.list', payload: {}, source: { actor_type: 'USER', source_id: 'USER_UI' } }).result[0];
  // un gasto con su pago de un compromiso; se quita y se deshace
  await tool('nexus_add_commitment', { name: 'Streaming prueba', amount: 150, dueDayOfMonth: 20 });
  const pago = (await tool('nexus_record_commitment_payment', { commitmentName: 'Streaming prueba', amount: 150, account_id: cuenta.id })).result.structuredContent;
  const txId = pago.result?.financeTransaction?.id ?? pago.result?.transaction_id ?? pago.entityId;
  const gasto = (await tool('nexus_record_finance_transaction', { account_id: cuenta.id, type: 'EXPENSE', amount: 99, category: 'prueba', description: 'Gasto a quitar' })).result.structuredContent;
  const gastoId = gasto.result.transaction_id ?? gasto.result.id;
  assert.equal(tx(gastoId), 'POSTED');
  const quitado = (await tool('nexus_void_transaction', { id: gastoId })).result.structuredContent;
  assert.equal(tx(gastoId), 'VOIDED');
  assert.equal(quitado.undoSupported, true, JSON.stringify(quitado));
  assert.equal((await rpc('nexus/undo', { actionId: quitado.actionId, _meta: { nexus: meta } })).result?.deshecho, true);
  assert.equal(tx(gastoId), 'POSTED', 'el movimiento vuelve a contar');
  // el gasto de un pago: al quitarlo el pago vuelve a pendiente; al deshacer, vuelve a quedar pagado
  const pagos = () => core.specializedSpacesService.getSnapshot().commitmentPayments.filter((p) => p.commitmentName === 'Streaming prueba').length;
  assert.equal(pagos(), 1);
  assert.ok(txId, JSON.stringify(pago));
  const q1 = (await tool('nexus_void_transaction', { id: txId })).result.structuredContent;
  assert.equal(pagos(), 0, 'quitar el gasto reabre el pago');
  assert.equal((await rpc('nexus/undo', { actionId: q1.actionId, _meta: { nexus: meta } })).result?.deshecho, true);
  assert.equal(tx(txId), 'POSTED');
  assert.equal(pagos(), 1, 'al deshacer vuelve a quedar pagado');

  // un registro de un espacio: se quita y vuelve con el elemento como estaba
  const item = (core.structuredSpacesService.queryItems({ area: 'home_logistics' }).items ?? []).find((i) => i.kind === 'maintenance' && i.due_date) ?? core.structuredSpacesService.saveItem({ area: 'home_logistics', kind: 'maintenance', title: 'Filtro prueba', due_date: '2026-12-20', attrs: { recurrence_months: 3 } });
  assert.ok(item?.id, 'hay un elemento con el que probar');
  const dueAntes = item.due_date;
  const evt = core.structuredSpacesService.logEvent({ item_id: item.id, event_type: 'service', notes: 'hecho' }).event;
  const dueDespues = core.structuredSpacesService.getItem(item.id).due_date;
  const q = (await tool('nexus_space_undo_event', { id: evt.id })).result.structuredContent;
  assert.equal(core.structuredSpacesService.getItem(item.id).due_date, dueAntes);
  assert.equal(q.undoSupported, true, JSON.stringify(q));
  assert.equal((await rpc('nexus/undo', { actionId: q.actionId, _meta: { nexus: meta } })).result?.deshecho, true);
  assert.equal(core.structuredSpacesService.getItem(item.id).due_date, dueDespues, 'el elemento vuelve a quedar como después del registro');
  assert.ok(core.persistenceService.getReadDatabase().prepare('SELECT 1 FROM space_events WHERE id = ?').get(evt.id), 'el registro vuelve');
});

test('las lecturas de Atrium no piden origen ni petición, y «solo lectura» no las frena', async (t) => {
  const { tool } = await setup(t);
  const r = await tool('nexus_current_week', {}, { origen: undefined, peticion: undefined, permiso: 'lectura' });
  assert.equal(r.result?.isError, false, JSON.stringify(r));
  assert.ok((await tool('nexus_save_memory', { content: 'x' }, { permiso: 'lectura' })).error, 'una escritura declarada de lectura sí se frena');
});

test('una duda inferida sí puede quedar pendiente; cualquier otra escritura inferida sigue rechazada', async (t) => {
  const { tool, core } = await setup(t);
  const r = await tool('nexus_leave_pending', { mensaje: '¿Quisiste decir el súper de ayer?' }, { origen: 'inferido', peticion: '' });
  assert.equal(r.error, undefined, JSON.stringify(r));
  assert.equal(core.pendingConfirmationService.list({}).length, 1);
  assert.ok((await tool('nexus_save_memory', { content: 'x' }, { origen: 'inferido' })).error);
});
