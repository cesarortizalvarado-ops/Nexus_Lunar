// Lo que antes solo se hacía en pantalla, ahora por MCP: cada cambio queda en la
// bitácora y de verdad se puede deshacer.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { readKnowledgeFolder } from '../src/infrastructure/knowledge/library-files.js';
import { createNexusCore } from '../src/core/nexus-core.js';
import { seedDemo40Database } from '../scripts/seed-demo-40.js';

async function setup(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nl-mcp-pantalla-'));
  const dataDir = path.join(root, 'data');
  await seedDemo40Database({ dataDir, backupDir: path.join(root, 'b') });
  const core = createNexusCore({ dataDir, backupDir: path.join(root, 'b'), timezone: 'America/Mexico_City', nowFn: () => new Date('2026-12-14T18:00:00Z') });
  core.ecosystemHubService.updateAiPermissions({ finance: 'auto_capture_with_undo' }); // por defecto Finanzas pide confirmación
  t.after(() => { core.close?.(); fs.rmSync(root, { recursive: true, force: true }); });
  const call = (name, args = {}) => core.mcpServer.callTool(name, args);
  return { core, call };
}

test('cada herramienta nueva registra y se puede deshacer', async (t) => {
  const { core, call } = await setup(t);
  const profile = () => core.specializedSpacesService.getSnapshot().profile;
  const hechas = [];
  // Hace el cambio, comprueba que se puede deshacer y (si se pide) lo deshace
  const probar = async (name, args, { deshacer = true } = {}) => {
    const r = await call(name, args);
    assert.equal(r.undoSupported, true, `${name} no quedó con deshacer: ${r.summary}`);
    if (deshacer) await call('nexus_undo_action', { id: r.actionId });
    hechas.push(name);
    return r.result;
  };

  // Proyectos, metas, hábitos
  const proyecto = await probar('nexus_save_project', { name: 'Proyecto ficticio MCP' }, { deshacer: false });
  await probar('nexus_save_project', { name: 'Proyecto ficticio MCP', status: 'PAUSED' });
  assert.equal(core.projectService.getProject(proyecto.id).status, proyecto.status);
  const meta = core.goalService.listGoals({}).find((g) => g.status === 'ACTIVE');
  await probar('nexus_set_goal_status', { name: meta.name, status: 'ON_HOLD' });
  assert.equal(core.goalService.getGoal(meta.id).status, meta.status);
  await probar('nexus_create_habit', { name: 'Hábito ficticio MCP' });
  await probar('nexus_create_routine', { name: 'Rutina ficticia MCP' });

  // Despensa
  const producto = await probar('nexus_add_product', { name: 'Avena ficticia', unit: 'g' }, { deshacer: false });
  const existencia = () => [core.inventoryService.listInventory?.({ product_id: producto.id }) ?? []].flat()[0]?.quantity;
  await probar('nexus_set_stock', { product: 'Avena ficticia', quantity: 1000 }, { deshacer: false });
  await probar('nexus_record_consumption', { product: 'Avena ficticia', quantity: 200 });
  const stock = await core.executeOperationAsync({ operation_type: 'inventory.stock.list', payload: { product_id: producto.id }, source: { actor_type: 'USER', actor_id: 'prueba' } });
  assert.equal([stock.result].flat()[0].quantity, 1000, 'deshacer el consumo devuelve la existencia');
  const { archivos } = readKnowledgeFolder(path.resolve('conocimiento-demo'));
  core.knowledgeLibraryService.loadLibrary({ library: 'conocimiento-demo', archivos });
  const foodId = 'alimento.huevo_entero';
  await probar('nexus_set_food_preference', { id: foodId, nivel: 'favorita' });
  await probar('nexus_link_food_product', { food_id: foodId, product_id: producto.id, grams_per_unit: 1 }, { deshacer: false });
  await probar('nexus_link_food_product', { food_id: foodId, product_id: producto.id, remove: true });
  await probar('nexus_set_stock', { product: 'Avena ficticia', quantity: 5 });
  await probar('nexus_add_product', { name: 'Otro ficticio', unit: 'g' });

  // Dinero
  await probar('nexus_create_account', { name: 'Cuenta ficticia MCP', confirmed_balance: 100 });
  await probar('nexus_set_paydays', { paydays: [10, 25] });
  await core.executeOperationAsync({ operation_type: 'vault.receipts.save', payload: { filename: 'ticket.txt', base64Content: Buffer.from('ficticio').toString('base64'), merchant: 'Tienda ficticia', total: 50, autoRecordExpense: false, analyzeWithVision: false }, source: { actor_type: 'USER', actor_id: 'prueba' } });
  await probar('nexus_receipt_to_expense', { merchant: 'Tienda ficticia' });

  // Trabajo y salud
  const empleos = profile().employments;
  await probar('nexus_save_employment', { employment: { type: 'freelance', title: 'App ficticia MCP', incomes: [] } });
  assert.equal(profile().employments.length, empleos.length);
  await probar('nexus_set_work_default', { tipo: 'app' });
  await probar('nexus_update_profile', { weeklyFoodBudgetMinor: 12345 });
  await probar('nexus_record_clinical_panel', { panel: { glucose: 90 } });

  // Ajustes
  core.weatherService.setLocation({ ciudad: 'Ciudad ficticia', latitud: 19, longitud: -99 });
  await probar('nexus_set_weather_city', { ciudad: '' });
  assert.equal(core.weatherService.location().ciudad, 'Ciudad ficticia');
  await probar('nexus_set_periods_publish_time', { periodos: '22:00' });
  assert.equal(core.planScheduleService.get().periodos, '23:00');

  assert.ok(hechas.length >= 18);
});

test('bitácora y papelera por MCP; la hora de aprobación semanal no se toca', async (t) => {
  const { core, call } = await setup(t);
  const creado = await call('nexus_create_habit', { name: 'Hábito para la papelera' });
  const deshecho = await call('nexus_undo_action', { id: creado.actionId });
  assert.equal(core.actionLogService.get(deshecho.actionId).origin, 'USER_REQUEST', 'no se anota como hecho a mano');
  const { papelera } = await call('nexus_list_trash');
  const item = papelera.find((p) => p.entity_id === creado.result.id);
  await call('nexus_recover_from_trash', { id: item.id });
  assert.ok((await call('nexus_list_actions', { limit: 5 })).acciones.length);
  await call('nexus_review_action', { id: core.actionLogService.list({ limit: 1 })[0].id, status: 'KEPT' });

  const antes = core.planScheduleService.get().semana;
  await call('nexus_set_periods_publish_time', { periodos: '21:00', semana: '00:00' });
  assert.equal(core.planScheduleService.get().semana, antes);

  core.ecosystemHubService.updateAiPermissions({ finance: 'read_only' });
  await assert.rejects(call('nexus_create_account', { name: 'No' }), /Solo Lectura/);
  await assert.rejects(call('nexus_undo_action', { id: creado.actionId }), /Solo Lectura/);
});

test('revisar Drive y publicar no fallan sin carpeta compartida', async (t) => {
  const { call } = await setup(t);
  for (const name of ['nexus_check_drive', 'nexus_publish_plans']) {
    const r = await call(name).catch((err) => err);
    assert.ok(r.executed || /carpeta/i.test(r.message), `${name}: ${r.message}`);
  }
});

test('deshacer el archivado de una meta la recupera como estaba, no la borra', async (t) => {
  const { core } = await setup(t);
  const meta = core.goalService.listGoals({}).find((g) => g.status === 'ACTIVE');
  const r = await core.executeOperationAsync({ operation_type: 'goals.archive', payload: { id: meta.id }, source: { actor_type: 'USER', actor_id: 'prueba' } });
  assert.equal(r.success, true, JSON.stringify(r.errors));
  const ultima = core.actionLogService.list({ limit: 50 }).find((e) => e.entity_id === meta.id);
  core.actionLogService.undo(ultima.id);
  assert.equal(core.goalService.getGoal(meta.id).status, 'ACTIVE');
});

test('archivar un hábito por MCP se puede deshacer; quitar un movimiento y un registro de espacio quedan en la bitácora', async (t) => {
  const { core, call } = await setup(t);
  const habito = core.habitService.listHabits({}).find((h) => h.status === 'ACTIVE');
  const r = await call('nexus_archive_habit', { id: habito.id });
  assert.equal(core.habitService.listHabits({}).find((h) => h.id === habito.id).status, 'ARCHIVED');
  assert.equal(r.undoSupported, true);
  await call('nexus_undo_action', { id: r.actionId });
  assert.equal(core.habitService.listHabits({}).find((h) => h.id === habito.id).status, 'ACTIVE', 'el hábito vuelve');

  const cuenta = core.financialAccountService.listAccounts({ status: 'ACTIVE' }).find((c) => c.spendable);
  const gasto = core.financialTransactionService.recordExpense({ account_id: cuenta.id, amount: 33, category: 'otros', description: 'Gasto ficticio' });
  const v = await call('nexus_void_transaction', { id: gasto.id });
  assert.ok(v.actionId, 'queda en la bitácora');
  assert.equal(core.persistenceService.getReadDatabase().prepare('SELECT status FROM financial_transactions WHERE id = ?').get(gasto.id).status, 'VOIDED');

  const item = core.structuredSpacesService.saveItem({ area: 'home_logistics', kind: 'maintenance', title: 'Revisar detector', due_date: '2026-12-30', attrs: { recurrence_months: 1 } });
  const ev = core.structuredSpacesService.logEvent({ item_id: item.id, event_type: 'service', event_date: '2026-12-14' });
  const q = await call('nexus_space_undo_event', { id: ev.event.id });
  assert.ok(q.actionId);
  assert.equal(core.structuredSpacesService.getItem(item.id).due_date, '2026-12-30', 'el vencimiento vuelve');
});
