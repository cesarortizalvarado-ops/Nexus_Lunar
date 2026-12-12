// B4 (2026-12-12): regla de los expertos de Nutrición — lo que caduca en 3
// días entra primero al menú, y lo que ya tienes se descuenta de la lista de
// compras. Persona Demo 40 (FICTICIA) en una carpeta temporal.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createNexusCore } from '../../src/core/nexus-core.js';
import { seedDemo40Database } from '../../scripts/seed-demo-40.js';

test('B4 — el bistec que caduca el lunes entra al menú antes de esa fecha y la despensa se descuenta', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nl-caducidad-'));
  await seedDemo40Database({ dataDir: path.join(root, 'd'), backupDir: path.join(root, 'b') });
  const core = createNexusCore({ dataDir: path.join(root, 'd'), backupDir: path.join(root, 'b'), timezone: 'America/Mexico_City', nowFn: () => new Date('2026-12-05T22:00:00Z') });
  const run = async (operation_type, payload) => {
    const r = await core.executeOperationAsync({ operation_type, payload, source: { actor_type: 'USER', source_id: 'USER_UI' } });
    assert.equal(r.success, true, `${operation_type}: ${JSON.stringify(r.errors)}`);
    return r.result;
  };
  try {
    const ws = '2026-12-06';
    const prod = await run('inventory.products.create', { name: 'Bistec de res (demo)', unit: 'kg', category: 'alimentos' });
    await run('food.links.set', { food_id: 'alimento.bistec_res_crudo', product_id: prod.id, grams_per_unit: 1000 });
    await run('inventory.stock.register', { product_id: prod.id, quantity: 0.5, unit: 'kg', expires_on: '2026-12-07' });
    const caduco = await run('inventory.products.create', { name: 'Atún (demo)', unit: 'pieza', category: 'alimentos' });
    await run('food.links.set', { food_id: 'alimento.atun_agua_lata', product_id: caduco.id, grams_per_unit: 140 });
    await run('inventory.stock.register', { product_id: caduco.id, quantity: 2, unit: 'pieza', expires_on: '2026-12-01' });

    await run('week.draft.build', { weekStart: ws });
    const v = core.persistenceService.getDatabase().prepare('SELECT deliverables_json FROM week_plan_versions ORDER BY rowid DESC LIMIT 1').get();
    const del = JSON.parse(v.deliverables_json);
    const dias = del.menu.filter((d) => d.fecha <= '2026-12-07');
    assert.ok(dias.some((d) => d.comidas.some((c) => c.receta === 'receta.bistec_nopales_frijoles')), 'el bistec entra al menú antes de caducar');
    const cad = del.caducidad.find((x) => x.alimento === 'alimento.bistec_res_crudo');
    assert.ok(cad?.cambio, 'queda explicado qué se cambió');
    assert.ok(del.nutricion_avisos.some((a) => /Atún.*caducó/i.test(a) || /caducó/.test(a)), 'lo ya caducado se avisa y no se usa');
    const despensa = del.de_tu_despensa.find((x) => x.alimento === 'alimento.bistec_res_crudo');
    assert.ok(despensa && despensa.gramos > 0 && despensa.gramos <= 500, 'se usa lo que tienes');
    const compra = del.lista_compras.find((x) => x.alimento === 'alimento.bistec_res_crudo');
    if (compra) assert.ok(compra.gramos >= 0);
    assert.ok(!del.de_tu_despensa.some((x) => x.alimento === 'alimento.atun_agua_lata'), 'lo caducado no se descuenta');

    // La caducidad se valida
    const mal = await core.executeOperationAsync({ operation_type: 'inventory.stock.adjust', payload: { product_id: prod.id, delta: 1, cause: 'compra', expires_on: '7 de dic' }, source: { actor_type: 'USER' } });
    assert.equal(mal.success, false);
  } finally {
    core.shutdown();
  }
});

test('B4 — ocio protegido: el sábado 17:00–20:00 queda libre y nada se agenda ahí', async () => {
  const { buildWeekDraft } = await import('../../src/application/planning/week-builder.js');
  const { makeDemand } = await import('../../src/domain/planning/demand-contract.js');
  const ctx = {
    weekStart: '2026-12-06',
    includeDefaultRest: false,
    anchors: { sleep: { start: '23:00', end: '06:00' }, leisure: [{ days: [6], start: '17:00', end: '20:00' }], fixed: [{ id: 'cita', title: 'Cita (demo)', startsAt: '2026-12-12T17:00:00', endsAt: '2026-12-12T18:00:00' }] },
    demands: [makeDemand({ id: 'x', kind: 'task', title: 'Pendiente largo', source: { area: 'personal', entityType: 'task', entityId: 'x' }, minutesPerWeek: 3000, session: { min: 60, ideal: 120, max: 180 } })],
  };
  const draft = buildWeekDraft(ctx);
  const sabado = draft.items.filter((it) => it.startsAt.startsWith('2026-12-12'));
  const ocio = sabado.filter((it) => it.details?.ocio_protegido);
  assert.deepEqual(ocio.map((o) => [o.startsAt.slice(11, 16), o.endsAt.slice(11, 16)]), [['18:00', '20:00']], 'la cita fija gana; el resto queda protegido');
  assert.ok(!sabado.some((it) => it.kind === 'task' && it.startsAt.slice(11, 16) >= '17:00' && it.startsAt.slice(11, 16) < '20:00'), 'no se agenda nada en el ocio');
  const { validatePlanningFields } = await import('../../src/domain/personal/planning-profile-fields.js');
  assert.throws(() => validatePlanningFields({ protectedLeisure: [{ days: [7], start: '17:00', end: '20:00' }] }), /protectedLeisure/);
  assert.throws(() => validatePlanningFields({ protectedLeisure: [{ days: [6], start: '20:00', end: '17:00' }] }), /después del inicio/);
});
