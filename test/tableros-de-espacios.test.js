import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { createNexusCore } from '../src/core/nexus-core.js';

test('un registro de un toque en un espacio se puede deshacer por completo', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nl-esp-'));
  const core = createNexusCore({ dataDir: path.join(root, 'data'), backupDir: path.join(root, 'backups') });
  await core.start?.();
  try {
    const s = core.structuredSpacesService;
    const cuenta = core.financialAccountService.createAccount({ name: 'Prueba', account_type: 'CHECKING', currency: 'MXN' });
    const item = s.saveItem({ area: 'home_logistics', kind: 'maintenance', title: 'Filtro ficticio', due_date: '2026-12-01', attrs: { recurrence_months: 6 } });
    const toca = () => s.getAreaSummary({ area: 'home_logistics', referenceDate: '2026-12-16' });
    assert.deepEqual(toca().proximos.map((p) => [p.title, p.accion, p.atrasado]), [['Filtro ficticio', 'servicio', true]]);

    const hecho = s.logEvent({ item_id: item.id, event_type: 'service', event_date: '2026-12-16', value_num: 200, recordExpense: true, account_id: cuenta.id });
    assert.equal(hecho.updatedItem.due_date, '2027-06-16');
    assert.equal(toca().proximos.length, 0);

    s.undoEvent(hecho.event.id);
    const vuelto = s.getItem(item.id);
    assert.deepEqual([vuelto.due_date, vuelto.status, vuelto.attrs.last_service_date], [item.due_date, item.status, undefined]);
    assert.equal(toca().recentEvents.length, 0);
    assert.equal(core.financialTransactionService.listTransactions({}).filter((t) => t.status === 'POSTED').length, 0);
  } finally {
    await core.stop?.();
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('hacer algo que no se repite lo cierra, y deshacer lo deja idéntico', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nl-uno-'));
  const core = createNexusCore({ dataDir: path.join(root, 'data'), backupDir: path.join(root, 'backups') });
  await core.start?.();
  try {
    const s = core.structuredSpacesService;
    const item = s.saveItem({ area: 'home_logistics', kind: 'maintenance', title: 'Trámite ficticio', due_date: '2026-12-10' });
    const pieza = s.saveItem({ area: 'creative', kind: 'piece', title: 'Pieza ficticia', due_date: '2026-12-20', status: 'in_production' });
    const cierres = s.getAreaSummary({ area: 'creative', referenceDate: '2026-12-16' }).proximos.map((p) => [p.title, p.cierre]);
    assert.deepEqual(cierres, [['Pieza ficticia', 'published']]);
    const antes = JSON.stringify(s.getItem(item.id));
    const hecho = s.logEvent({ item_id: item.id, event_type: 'service', event_date: '2026-12-16' });
    assert.equal(hecho.updatedItem.status, 'completed');
    s.undoEvent(hecho.event.id);
    const despues = s.getItem(item.id);
    assert.deepEqual([despues.status, despues.due_date, despues.attrs.last_service_date], ['active', '2026-12-10', undefined]);
    assert.equal(JSON.stringify({ ...despues, updated_at: null }), JSON.stringify({ ...JSON.parse(antes), updated_at: null, attrs: despues.attrs }));
    void pieza;
  } finally {
    await core.stop?.();
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('deshacer un cambio de estado repone el de antes aunque la regla de avance no lo permita', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nl-est-'));
  const core = createNexusCore({ dataDir: path.join(root, 'data'), backupDir: path.join(root, 'backups') });
  await core.start?.();
  try {
    const fila = (id) => core.taskService.listTasks({}).find((t) => t.id === id);
    const tarea = core.taskService.createTask({ title: 'Tarea ficticia', urgency: 3 });
    const antes = { ...fila(tarea.id) };
    core.taskService.changeTaskStatus(tarea.id, 'COMPLETED');
    assert.throws(() => core.taskService.changeTaskStatus(tarea.id, 'PENDING'), /Transición/);
    assert.throws(() => core.taskService.restoreTaskStatus(tarea.id, 'PENDING', 'ARCHIVED'), /cambió después/);
    core.taskService.restoreTaskStatus(tarea.id, 'PENDING', 'COMPLETED');
    const despues = fila(tarea.id);
    assert.deepEqual([despues.status, despues.completed_at, despues.archived_at], [antes.status, antes.completed_at ?? null, antes.archived_at ?? null]);
  } finally {
    await core.stop?.();
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('una persona sin «cada cuántos días» aparece al final de «Lo que toca» pidiendo el dato', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nl-persona-'));
  const core = createNexusCore({ dataDir: path.join(root, 'data'), backupDir: path.join(root, 'backups') });
  await core.start?.();
  try {
    const s = core.structuredSpacesService;
    const toca = () => s.getAreaSummary({ area: 'social', referenceDate: '2026-12-16' });
    const ana = s.saveItem({ area: 'social', kind: 'person', title: 'Ana ficticia' });
    s.saveItem({ area: 'social', kind: 'person', title: 'Beto ficticio', attrs: { contact_frequency_days: 7 } });
    assert.deepEqual(toca().proximos.map((p) => [p.title, p.accion]), [['Beto ficticio', 'contacto'], ['Ana ficticia', 'dato']]);
    assert.match(toca().proximos[1].nota, /cada cuántos días/);
    assert.equal(toca().porContactar, 1, 'solo cuenta a quien ya toca contactar');
    s.saveItem({ id: ana.id, area: 'social', kind: 'person', title: 'Ana ficticia', attrs: { contact_frequency_days: 15 } });
    assert.deepEqual(toca().proximos.map((p) => p.accion), ['contacto', 'contacto']);
  } finally {
    await core.stop?.();
    fs.rmSync(root, { recursive: true, force: true });
  }
});
