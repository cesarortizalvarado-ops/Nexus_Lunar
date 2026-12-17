import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { createNexusCore } from '../src/core/nexus-core.js';
import { createCoreHttpServer } from '../src/interfaces/http/http-server.js';

test('Pagado en un toque anota el gasto, y deshacer lo regresa todo', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nl-pago-'));
  const core = createNexusCore({ dataDir: path.join(root, 'data'), backupDir: path.join(root, 'backups') });
  await core.start?.();
  const server = createCoreHttpServer(core);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const api = async (ruta, body = null) => {
    const res = await fetch(`${base}${ruta}`, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    const json = await res.json();
    return { status: res.status, data: json.data ?? json };
  };
  try {
    const cuenta = (await api('/api/finance/accounts', { name: 'Prueba', account_type: 'CHECKING', currency: 'MXN' })).data;
    await api('/api/finance/income', { account_id: cuenta.id, amount: 1000, category: 'salario' });
    core.financialCommitmentService.createFinancialCommitment({ description: 'Tenencia ficticia', amount: 300, currency: 'MXN' });
    const mxn = async () => (await api('/api/finance/summary')).data.currencies.MXN;

    const antes = await mxn();
    assert.equal(Number(antes.available_money), 700);
    const pago = antes.committed_items[0];
    const hecho = (await api('/api/finance/pay', { ...pago, account_id: cuenta.id })).data;
    const despues = await mxn();
    assert.deepEqual([Number(despues.calculated_balance), Number(despues.committed_amount), Number(despues.available_money)], [700, 0, 700]);
    assert.equal((await api('/api/finance/pay', { ...pago, account_id: cuenta.id })).status >= 400, true, 'no se paga dos veces');

    await api('/api/finance/transactions/void', { id: hecho.transaction_id });
    const vuelto = await mxn();
    assert.deepEqual([Number(vuelto.calculated_balance), Number(vuelto.committed_amount), Number(vuelto.total_expense)], [1000, 300, 0]);

    // Pago fijo: sale de lo que viene, no se paga dos veces y al quitar el gasto vuelve
    core.specializedSpacesService.saveProfile({
      biometrics: { sex: 'male', birthDate: '1986-06-20', heightCm: 175, currentWeightKg: 80 },
      employments: [{ id: 'emp-1', type: 'fixed', title: 'Trabajo ficticio', workingHoursWindows: [{ dayOfWeek: 1, startHour: 9, endHour: 17 }], income: { amount: 1000, frequency: 'biweekly' } }],
      recurringCommitments: [{ name: 'Internet ficticio', amount: 100, frequency: 'weekly' }],
    });
    const internet = (await mxn()).committed_items.find((p) => p.tipo === 'fijo');
    const pagado = (await api('/api/finance/pay', { ...internet, account_id: cuenta.id })).data;
    const sinEse = (await mxn()).committed_items;
    assert.equal(sinEse.some((p) => p.periodo === internet.periodo), false);
    assert.equal((await api('/api/finance/pay', { ...internet, account_id: cuenta.id })).status >= 400, true);
    await api('/api/finance/transactions/void', { id: pagado.transaction_id });
    assert.equal((await mxn()).committed_items.some((p) => p.periodo === internet.periodo), true);
    assert.equal(core.specializedSpacesService.getSnapshot().commitmentPayments.length, 0);
  } finally {
    server.close();
    await core.stop?.();
    fs.rmSync(root, { recursive: true, force: true });
  }
});
