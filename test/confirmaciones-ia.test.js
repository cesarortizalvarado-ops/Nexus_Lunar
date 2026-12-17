// Decidido el 2026-12-17: lo que la IA haga con el dinero espera la confirmación del usuario, con un aviso
// visible que solo se quita al confirmar, cancelar o vencer (7 días). Todo con datos ficticios.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createNexusCore } from '../src/core/nexus-core.js';

function crear(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nl-conf-'));
  let ahora = new Date('2026-12-14T18:00:00Z');
  const core = createNexusCore({ dataDir: path.join(root, 'd'), backupDir: path.join(root, 'b'), timezone: 'America/Mexico_City', nowFn: () => ahora });
  t.after(() => { core.close?.(); fs.rmSync(root, { recursive: true, force: true }); });
  const usuario = { actor_type: 'USER', source_id: 'USER_UI' };
  const op = (operation_type, payload = {}) => { const r = core.executeOperation({ operation_type, payload, source: usuario }); assert.ok(r.success, `${operation_type}: ${r.errors?.[0]?.description}`); return r.result; };
  const opAsync = async (operation_type, payload = {}) => { const r = await core.executeOperationAsync({ operation_type, payload, source: usuario }); assert.ok(r.success, `${operation_type}: ${r.errors?.[0]?.description}`); return r.result; };
  const cuenta = op('finance.accounts.create', { name: 'Débito ficticio', currency: 'MXN', account_type: 'CHECKING', spendable: true });
  const gastos = () => core.financialTransactionService.listTransactions({ transaction_type: 'EXPENSE' }).filter((x) => x.status === 'POSTED');
  const tool = (name, args, ctx = {}) => core.mcpServer.callTool(name, args, { conversationId: 'atrium:c1', model: 'modelo-ficticio', note: 'Atrium · pediste: «anota 300 de súper»', ...ctx });
  return { core, op, opAsync, cuenta, gastos, tool, avanzar: (dias) => { ahora = new Date(ahora.getTime() + dias * 86400000); } };
}
const gasto = (cuenta) => ({ account_id: cuenta.id, type: 'EXPENSE', amount: 300, category: 'comida', description: 'Súper ficticio' });

test('Finanzas viene en «pedir confirmación»; las demás áreas, en automático con deshacer', (t) => {
  const { op } = crear(t);
  const { permissions } = op('ai.permissions.get');
  assert.equal(permissions.finance, 'confirm_writes');
  for (const [area, nivel] of Object.entries(permissions)) if (area !== 'finance') assert.equal(nivel, 'auto_capture_with_undo', area);
});

test('una escritura de Finanzas no se ejecuta: queda un aviso visible hasta que se confirma', async (t) => {
  const { core, op, opAsync, cuenta, gastos, tool } = crear(t);
  const r = await tool('nexus_record_finance_transaction', gasto(cuenta));
  assert.equal(r.pendiente, true);
  assert.equal(r.executed, false);
  assert.match(r.mensaje, /Esperando tu confirmación en Nexus/);
  assert.equal(gastos().length, 0, 'no se escribió nada');
  const [aviso] = op('ai.confirmations.list');
  assert.equal(aviso.id, r.confirmacionId);
  assert.equal(aviso.area, 'finance');
  assert.match(aviso.message, /300/);

  const hecho = await opAsync('ai.confirmations.confirm', { id: aviso.id });
  assert.equal(hecho.status, 'CONFIRMED');
  assert.equal(gastos().length, 1, 'al confirmar se ejecuta');
  assert.deepEqual(op('ai.confirmations.list'), [], 'el aviso se quita al confirmar');
  const entrada = core.actionLogService.list({ limit: 20 }).find((e) => e.id === hecho.result.actionId);
  assert.match(entrada.summary, /Confirmado por el usuario/);
  assert.equal(entrada.conversation_id, 'atrium:c1', 'conserva a quien lo pidió');
  // y se puede deshacer
  const saldo = () => core.financialTransactionService.listTransactions({}).filter((x) => x.status === 'POSTED').reduce((n, x) => n + (x.transaction_type === 'EXPENSE' ? -x.amount : x.amount), 0);
  assert.equal(saldo(), -300);
  const deshecho = await core.actionLogService.undoAny(hecho.result.actionId, { origin: 'USER_DIRECT', executeOperationAsync: (req) => core.executeOperationAsync(req) });
  assert.equal(deshecho.undone, hecho.result.actionId);
  assert.equal(saldo(), 0, 'deshacer deja el dinero como estaba');
  await assert.rejects(opAsync('ai.confirmations.confirm', { id: aviso.id }), /ya estaba confirmado|No se pudo|confirmado/i);
});

test('cancelar quita el aviso y no escribe nada', async (t) => {
  const { op, cuenta, gastos, tool } = crear(t);
  const r = await tool('nexus_record_finance_transaction', gasto(cuenta));
  op('ai.confirmations.cancel', { id: r.confirmacionId });
  assert.deepEqual(op('ai.confirmations.list'), []);
  assert.equal(gastos().length, 0);
  assert.equal(op('ai.confirmations.list', { status: 'CANCELLED' }).length, 1);
});

test('el aviso vence a los 7 días: no queda pendiente ni se puede confirmar, y no cambia nada', async (t) => {
  const { op, opAsync, cuenta, gastos, tool, avanzar } = crear(t);
  const r = await tool('nexus_record_finance_transaction', gasto(cuenta));
  avanzar(6);
  assert.equal(op('ai.confirmations.list').length, 1, 'a los 6 días sigue');
  avanzar(2);
  assert.deepEqual(op('ai.confirmations.list'), [], 'a los 8 días ya venció');
  const r2 = core2(op, r);
  assert.equal(r2.length, 1);
  await assert.rejects(opAsync('ai.confirmations.confirm', { id: r.confirmacionId }), /vencido|ya estaba/i);
  assert.equal(gastos().length, 0);
});
const core2 = (op) => op('ai.confirmations.list', { status: 'EXPIRED' });

test('por conversación: «sí» confirma y «no» cancela; la IA puede dejar una duda pendiente', async (t) => {
  const { op, cuenta, gastos, tool } = crear(t);
  const r = await tool('nexus_record_finance_transaction', gasto(cuenta));
  const si = await tool('nexus_resolve_confirmation', { id: r.confirmacionId, confirm: true });
  assert.equal(si.executed, true, JSON.stringify(si));
  assert.equal(gastos().length, 1);

  const r2 = await tool('nexus_record_finance_transaction', { ...gasto(cuenta), amount: 50 });
  await tool('nexus_resolve_confirmation', { id: r2.confirmacionId, confirm: false });
  assert.equal(gastos().length, 1);

  // una duda sin acción
  const duda = await tool('nexus_leave_pending', { mensaje: '¿El cargo de 1,200 de ayer fue la renta o un depósito?' });
  const [aviso] = op('ai.confirmations.list');
  assert.equal(aviso.kind, 'duda');
  assert.match(aviso.message, /1,200/);
  assert.equal((await tool('nexus_list_pending_confirmations', {})).pendientes.length, 1);
  // una duda con acción: solo se ejecuta si el usuario confirma
  await tool('nexus_leave_pending', { mensaje: '¿Anoto este gasto de 80 que mencionaste?', herramienta: 'nexus_record_finance_transaction', argumentos: { ...gasto(cuenta), amount: 80 } });
  assert.equal(op('ai.confirmations.list').length, 2);
  assert.equal(gastos().length, 1, 'dejar una duda no escribe nada');
  assert.ok(duda.executed !== false);
  // no se puede dejar pendiente algo que no sea una escritura
  await assert.rejects(tool('nexus_leave_pending', { mensaje: 'x', herramienta: 'nexus_list_tasks' }), /no es una herramienta de escritura/);
});

test('otras áreas en automático no piden confirmación, y en solo lectura se niegan', async (t) => {
  const { op, tool, avanzar } = crear(t);
  const mem = await tool('nexus_save_memory', { content: 'Prefiero el café sin azúcar' });
  assert.equal(mem.executed, true);
  assert.equal(op('ai.confirmations.list').length, 0);
  op('ai.permissions.update', { inbox: 'read_only' });
  await assert.rejects(tool('nexus_save_memory', { content: 'otra cosa' }), /Solo Lectura/);
  avanzar(0);
});
