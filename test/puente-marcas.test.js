// Puente: marcar desde el teléfono lo que ya pasó (tarea hecha, pago hecho, algo en un espacio) y deshacerlo.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createNexusCore } from '../src/core/nexus-core.js';

test('puente — tarea hecha, pago hecho y registro en un espacio se aplican y se deshacen', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nl-marcas-'));
  const ap = path.join(root, 'AsistentePersonal');
  fs.mkdirSync(ap, { recursive: true });
  const core = createNexusCore({ dataDir: path.join(root, 'data'), backupDir: path.join(root, 'b'), timezone: 'America/Mexico_City', nowFn: () => new Date('2026-12-08T18:00:00Z') });
  try {
    const run = (operation_type, payload = {}) => {
      const r = core.executeOperation({ operation_type, payload, source: { actor_type: 'USER', source_id: 'USER_UI' } });
      assert.ok(r.success, `${operation_type}: ${r.errors?.[0]?.description}`);
      return r.result;
    };
    const cuenta = run('finance.accounts.create', { name: 'Débito ficticio', currency: 'MXN', account_type: 'CHECKING', spendable: true });
    run('finance.recordIncome', { account_id: cuenta.id, amount: 5000, category: 'salario', description: 'Saldo inicial' });
    const tarea = run('tasks.create', { title: 'Llamar al plomero ficticio' });
    run('finance.commitments.create', { description: 'Renta ficticia', amount: 700, due_date: '2026-12-09', currency: 'MXN' });
    const filtro = core.structuredSpacesService.saveItem({ area: 'home_logistics', kind: 'maintenance', title: 'Cambiar filtro', due_date: '2026-12-20', attrs: { recurrence_months: 3 } });

    core.bridgeService.setFolder(ap);
    const eventos = [
      ['tarea_hecha', { titulo: 'Llamar al plomero ficticio' }],
      ['pago_hecho', { nombre: 'Renta ficticia', monto: 650 }],
      ['registro_espacio', { area: 'home_logistics', elemento: 'Cambiar filtro', tipo: 'servicio', fecha: '2026-12-08', tema: 'Prueba de tema' }],
      ['tarea_hecha', { titulo: 'Esta tarea no existe' }],
      ['pago_hecho', { nombre: 'Renta ficticia', monto: -3 }],
    ].map(([tipo, datos], i) => ({ event_id: `marca-${i}`, tipo, datos }));
    fs.mkdirSync(path.join(ap, 'AGemini', 'capturas'), { recursive: true });
    fs.writeFileSync(path.join(ap, 'AGemini', 'capturas', 'm.json'), JSON.stringify({ formato: 'nexus-puente/2', origen: 'gemini', eventos }));
    run('bridge.folder.set', { carpeta: ap });
    await core.executeOperationAsync({ operation_type: 'bridge.process', payload: {}, source: { actor_type: 'SYSTEM', source_id: 'bridge-ticker' } });
    const acuse = fs.readdirSync(path.join(ap, 'NexusLunar', 'acuses')).map((f) => fs.readFileSync(path.join(ap, 'NexusLunar', 'acuses', f), 'utf8')).join('\n');
    assert.equal((acuse.match(/"aplicado"/g) ?? []).length, 3, acuse);

    assert.equal(core.taskService.listTasks({}).find((t) => t.id === tarea.id).status, 'COMPLETED');
    const gasto = core.financialTransactionService.listTransactions({ transaction_type: 'EXPENSE' }).find((t) => t.description === 'Pago: Renta ficticia');
    assert.equal(gasto.amount, 650);
    assert.equal(core.financialCommitmentService.listPendingCommitments({}).some((c) => c.description === 'Renta ficticia'), false);
    assert.equal(core.structuredSpacesService.getItem(filtro.id).due_date, '2027-03-08', 'el servicio mueve el próximo vencimiento');

    const ev = core.persistenceService.getReadDatabase().prepare("SELECT attrs_json FROM space_events WHERE item_id = ?").get(filtro.id);
    assert.equal(JSON.parse(ev.attrs_json).tema, 'Prueba de tema', 'el tema viaja en el registro');

    const log = core.actionLogService.list({ from: '2000-01-01', limit: 100 }).filter((e) => /Llegó de Gemini/.test(e.summary));
    assert.equal(log.length, 3);
    for (const e of log) {
      const r = await core.executeOperationAsync({ operation_type: 'actionlog.undo', payload: { id: e.id }, source: { actor_type: 'USER', source_id: 'USER_UI' } });
      assert.ok(r.success, `${e.summary}: ${r.errors?.[0]?.description}`);
    }
    assert.equal(core.taskService.listTasks({}).find((t) => t.id === tarea.id).status, 'PENDING');
    assert.equal(core.financialCommitmentService.listPendingCommitments({}).some((c) => c.description === 'Renta ficticia'), true, 'el pago vuelve a quedar pendiente');
    assert.equal(core.structuredSpacesService.getItem(filtro.id).due_date, '2026-12-20');
  } finally {
    core.shutdown();
    fs.rmSync(root, { recursive: true, force: true });
  }
});
