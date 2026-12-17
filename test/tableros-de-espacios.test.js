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

test('deshacer un cambio de estado repone el de antes aunque la regla de avance no lo permita', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nl-est-'));
  const core = createNexusCore({ dataDir: path.join(root, 'data'), backupDir: path.join(root, 'backups') });
  await core.start?.();
  try {
    const tarea = core.taskService.createTask({ title: 'Tarea ficticia', urgency: 3 });
    core.taskService.changeTaskStatus(tarea.id, 'COMPLETED');
    assert.throws(() => core.taskService.changeTaskStatus(tarea.id, 'PENDING'), /Transición/);
    core.taskService.restoreTaskStatus(tarea.id, 'PENDING');
    assert.equal(core.taskService.getTask?.(tarea.id)?.status ?? core.taskService.listTasks({}).find((t) => t.id === tarea.id).status, 'PENDING');
  } finally {
    await core.stop?.();
    fs.rmSync(root, { recursive: true, force: true });
  }
});
