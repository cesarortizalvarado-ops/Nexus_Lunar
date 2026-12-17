// Herramientas MCP que faltaban (2026-12-17): calendario, pausar hábitos, transferencias y reservas.
// Cada una queda en la bitácora y se deshace de verdad. Datos ficticios (Demo 40).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createNexusCore } from '../src/core/nexus-core.js';
import { seedDemo40Database } from '../scripts/seed-demo-40.js';

async function setup(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nl-mcp-falt-'));
  const dataDir = path.join(root, 'data');
  await seedDemo40Database({ dataDir, backupDir: path.join(root, 'b') });
  const core = createNexusCore({ dataDir, backupDir: path.join(root, 'b'), timezone: 'America/Mexico_City', nowFn: () => new Date('2026-12-14T18:00:00Z') });
  core.ecosystemHubService.updateAiPermissions({ finance: 'auto_capture_with_undo' });
  t.after(() => { core.close?.(); fs.rmSync(root, { recursive: true, force: true }); });
  const call = (name, args = {}) => core.mcpServer.callTool(name, args);
  const op = (operation_type, payload = {}) => core.executeOperation({ operation_type, payload, source: { actor_type: 'USER', source_id: 'USER_UI' } }).result;
  return { core, call, op };
}

test('calendario por MCP: crear, mover, editar, confirmar y cancelar se deshacen', async (t) => {
  const { call, op } = await setup(t);
  const creado = await call('nexus_calendar_event', { accion: 'crear', title: 'Dentista ficticio', start_at: '2026-12-18T16:00:00-06:00', end_at: '2026-12-18T17:00:00-06:00' });
  assert.equal(creado.undoSupported, true);
  const id = creado.result.id;
  assert.equal(op('calendar.getEvent', { id }).event.status, 'CONFIRMED');

  const movido = await call('nexus_calendar_event', { accion: 'mover', id, start_at: '2026-12-19T16:00:00-06:00', end_at: '2026-12-19T17:00:00-06:00' });
  assert.match(op('calendar.getEvent', { id }).event.start_at, /2026-12-19T22:00/);
  await call('nexus_undo_action', { id: movido.actionId });
  assert.match(op('calendar.getEvent', { id }).event.start_at, /2026-12-18T22:00/, 'deshacer devuelve la hora');

  const editado = await call('nexus_calendar_event', { accion: 'editar', id, title: 'Dentista (cambio)' });
  assert.equal(op('calendar.getEvent', { id }).event.title, 'Dentista (cambio)');
  await call('nexus_undo_action', { id: editado.actionId });
  assert.equal(op('calendar.getEvent', { id }).event.title, 'Dentista ficticio');

  const cancelado = await call('nexus_calendar_event', { accion: 'cancelar', id });
  assert.equal(op('calendar.getEvent', { id }).event.status, 'CANCELLED');
  await call('nexus_undo_action', { id: cancelado.actionId });
  assert.equal(op('calendar.getEvent', { id }).event.status, 'CONFIRMED');

  await call('nexus_undo_action', { id: creado.actionId });
  assert.equal(op('calendar.getEvent', { id }).event.status, 'CANCELLED', 'deshacer la creación lo cancela');
  await assert.rejects(call('nexus_calendar_event', { accion: 'volar' }), /accion debe ser/);
});

test('pausar y reanudar un hábito por MCP se deshace', async (t) => {
  const { call, op } = await setup(t);
  const h = op('habits.list', {}).find((x) => x.status === 'ACTIVE');
  const p = await call('nexus_pause_habit', { name: h.name, accion: 'pausar' });
  assert.equal(op('habits.list', {}).find((x) => x.id === h.id).status, 'PAUSED');
  await call('nexus_undo_action', { id: p.actionId });
  assert.equal(op('habits.list', {}).find((x) => x.id === h.id).status, 'ACTIVE');
});

test('transferencias y reservas por MCP se deshacen', async (t) => {
  const { call, op } = await setup(t);
  const a = op('finance.accounts.create', { name: 'Origen ficticio', currency: 'MXN', account_type: 'CHECKING', spendable: true });
  const b = op('finance.accounts.create', { name: 'Destino ficticio', currency: 'MXN', account_type: 'SAVINGS', spendable: true });
  const saldo = (id) => op('finance.accounts.list', {}).find((x) => x.id === id);
  const tr = await call('nexus_record_transfer', { account_id: a.id, counterparty_account_id: b.id, amount: 500 });
  assert.equal(tr.undoSupported, true);
  assert.equal(op('finance.transactions.list', { account_id: b.id }).filter((x) => x.status === 'POSTED').length, 1);
  await call('nexus_undo_action', { id: tr.actionId });
  assert.equal(op('finance.transactions.list', { account_id: b.id }).filter((x) => x.status === 'POSTED').length, 0);
  assert.ok(saldo(a.id));

  const r = await call('nexus_save_reserve', { accion: 'crear', name: 'Vacaciones ficticias', amount: 1000, purpose: 'viaje' });
  const lista = () => op('finance.reserves.list', {}).find((x) => x.id === r.result.id);
  assert.equal(lista().status, 'ACTIVE');
  const lib = await call('nexus_save_reserve', { accion: 'liberar', name: 'Vacaciones ficticias' });
  assert.equal(lista().status, 'RELEASED');
  await call('nexus_undo_action', { id: lib.actionId });
  assert.equal(lista().status, 'ACTIVE');
  await call('nexus_undo_action', { id: r.actionId });
  assert.equal(lista().status, 'RELEASED');
});

test('corregir un recuerdo por MCP se deshace', async (t) => {
  const { call, op } = await setup(t);
  const m = await call('nexus_save_memory', { content: 'Prefiero el té sin azúcar' });
  const id = m.result?.id ?? m.entityId;
  const c = await call('nexus_correct_memory', { id, content: 'Prefiero el té con poca azúcar' });
  assert.match(op('memory.get', { id }).content, /poca azúcar/);
  await call('nexus_undo_action', { id: c.actionId });
  assert.match(op('memory.get', { id }).content, /sin azúcar/);
});
