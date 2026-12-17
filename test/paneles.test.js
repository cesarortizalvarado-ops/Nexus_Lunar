import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { createNexusCore } from '../src/core/nexus-core.js';

test('los paneles calculan con datos de Nexus y no escriben nada', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nl-pan-'));
  const core = createNexusCore({ dataDir: path.join(root, 'data'), backupDir: path.join(root, 'backups') });
  await core.start?.();
  try {
    const hoy = core.clock.todayDate();
    const cuenta = core.financialAccountService.createAccount({ name: 'Débito', account_type: 'BANK', currency: 'MXN', spendable: true });
    const ahorro = core.financialAccountService.createAccount({ name: 'Fondo', account_type: 'SAVINGS', currency: 'MXN', spendable: false });
    const inversion = core.financialAccountService.createAccount({ name: 'CETES', account_type: 'INVESTMENT', currency: 'MXN', spendable: false });
    const T = core.financialTransactionService;
    T.recordIncome({ account_id: cuenta.id, amount: 10000, category: 'salario', occurred_at: `${hoy}T15:00:00.000Z` });
    T.recordExpense({ account_id: cuenta.id, amount: 800, category: 'salud', description: 'Dentista', occurred_at: `${hoy}T16:00:00.000Z` });
    T.recordExpense({ account_id: cuenta.id, amount: 300, category: 'familia', description: 'Útiles', occurred_at: `${hoy}T16:00:00.000Z` });
    T.recordIncome({ account_id: ahorro.id, amount: 6000, category: 'ahorro', occurred_at: `${hoy}T15:00:00.000Z` });
    T.recordIncome({ account_id: inversion.id, amount: 2000, category: 'ahorro', occurred_at: `${hoy}T15:00:00.000Z` });
    core.structuredSpacesService.saveItem({ area: 'family_care', kind: 'emergency_contact', title: 'Mamá (ficticia)', attrs: { notes: '555 000 0000' } });
    const curso = core.structuredSpacesService.saveItem({ area: 'learning', kind: 'course', title: 'Inglés ficticio' });
    core.structuredSpacesService.logEvent({ item_id: curso.id, event_type: 'metric', value_num: 55, unit: 'aciertos', attrs: { tema: 'Verbos' }, event_date: hoy });

    const antes = JSON.stringify(core.persistenceService.getReadDatabase().prepare('SELECT COUNT(*) AS n FROM financial_transactions').get());
    const p = (id) => core.panelsService.get(id);
    const d = p('dinero');
    assert.equal(d.ahorro_del_mes.tasa_pct, 89);
    assert.equal(d.ahorro_del_mes.aportado_a_ahorro_e_inversion, 8000);
    assert.equal(d.colchon.ahorrado, 6000);
    assert.equal(d.inversiones.total, 2000);
    assert.equal(p('cuidado').gasto_mes, 300);
    assert.deepEqual(p('cuidado').contactos_de_emergencia, [{ nombre: 'Mamá (ficticia)', dato: '555 000 0000' }]);
    const f = p('fiscal');
    assert.deepEqual(f.posibles_deducibles.map((x) => [x.rubro, x.total]), [['Honorarios médicos, dentales y hospitalarios', 800]]);
    assert.ok(f.para_el_contador.some((x) => x.descripcion === 'Dentista' && x.posible_deducible));
    assert.match(f.aviso, /no asesoría fiscal/);
    assert.deepEqual(p('aciertos').por_repasar.map((t) => [t.tema, t.promedio_pct]), [['Verbos', 55]]);
    assert.equal(p('desperdicio').caducados.length, 0);
    assert.equal(p('ayuda').ayudan.length, 0);
    assert.deepEqual(p('proyectos_quincena').proyectos, []);
    // Meses cortos y de otro mes: no deben fallar
    for (const f of ['2027-02-10', '2026-11-15', '2028-02-29']) for (const id of core.panelsService.ids) assert.doesNotThrow(() => core.panelsService.get(id, { fecha: f }), `${id} ${f}`);
    assert.equal(core.panelsService.get('dinero', { fecha: '2027-02-10' }).mes, '2027-02');
    assert.throws(() => p('nada'), /Panel desconocido/);
    assert.equal(JSON.stringify(core.persistenceService.getReadDatabase().prepare('SELECT COUNT(*) AS n FROM financial_transactions').get()), antes);
  } finally {
    await core.stop?.();
    fs.rmSync(root, { recursive: true, force: true });
  }
});
