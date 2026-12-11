// H-5: el precio de lo comprado llega a la lista de compras del menú.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createNexusCore } from '../../src/core/nexus-core.js';
import { seedDemo40Database } from '../../scripts/seed-demo-40.js';
import { realFoodPrices } from '../../src/domain/knowledge/real-food-prices.js';

test('H-5 — precio real por kg: mediana de las 3 compras más recientes', () => {
  const r = realFoodPrices({
    enlaces: [{ food_id: 'alimento.huevo_entero', product_id: 'p1', grams_per_unit: 1000 }],
    compras: [
      { product_id: 'p1', unit_price_minor: 4000, purchase_date: '2026-11-01' },
      { product_id: 'p1', unit_price_minor: 5000, purchase_date: '2026-11-20' },
      { product_id: 'p1', unit_price_minor: 5200, purchase_date: '2026-11-27' },
      { product_id: 'p1', unit_price_minor: 9900, purchase_date: '2026-12-03' },
      { product_id: 'otro', unit_price_minor: 100, purchase_date: '2026-12-03' },
    ],
  });
  assert.deepEqual(Object.keys(r), ['alimento.huevo_entero']);
  assert.equal(r['alimento.huevo_entero'].dinero_centavos_por_kg, 5200, 'mediana de 9900, 5200 y 5000');
  assert.equal(r['alimento.huevo_entero'].fecha, '2026-12-03');
});

test('H-5 — con Demo 40, un alimento enlazado usa lo pagado en la lista de compras', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-precios-'));
  try {
    seedDemo40Database({ dataDir: dir, backupDir: path.join(dir, 'b') });
    const core = createNexusCore({ dataDir: dir, backupDir: path.join(dir, 'b'), timezone: 'America/Mexico_City', nowFn: () => new Date('2026-12-05T22:00:00-06:00') });
    try {
      const run = async (operation_type, payload = {}) => {
        const r = await core.executeOperationAsync({ operation_type, payload, source: { actor_type: 'USER' } });
        assert.equal(r.success, true, `${operation_type}: ${JSON.stringify(r.errors)}`);
        return r.result;
      };
      const antes = core.weekInputsService.readInputs('2026-12-06').ctx.nutritionPlan;
      const huevoAntes = antes.lista_compras.find((i) => i.alimento === 'alimento.huevo_entero');
      assert.ok(huevoAntes, 'el menú demo lleva huevo');
      assert.notEqual(huevoAntes.precio_fuente, 'compras_reales');

      // Producto y compra ficticios: 1 kg de huevo a $61.00
      const prod = core.productService.createProduct({ name: 'Huevo ficticio 1 kg', unit: 'kg' });
      const db = core.persistenceService.getDatabase();
      db.prepare("INSERT INTO purchases (id, purchase_date, supplier, total_amount_minor, currency, status, created_at, updated_at) VALUES ('compra-fic-1', '2026-12-02', 'Tienda ficticia', 6100, 'MXN', 'RECEIVED', '2026-12-02T18:00:00Z', '2026-12-02T18:00:00Z')").run();
      db.prepare("INSERT INTO purchase_items (id, purchase_id, product_id, quantity, unit, unit_price_minor, total_price_minor) VALUES ('pi-fic-1', 'compra-fic-1', ?, 1, 'kg', 6100, 6100)").run(prod.id);

      const malo = await core.executeOperationAsync({ operation_type: 'food.links.set', payload: { food_id: 'alimento.no_existe', product_id: prod.id, grams_per_unit: 1000 }, source: { actor_type: 'USER' } });
      assert.equal(malo.success, false, 'un alimento que no está en la biblioteca se rechaza');
      await run('food.links.set', { food_id: 'alimento.huevo_entero', product_id: prod.id, grams_per_unit: 1000 });
      assert.equal((await run('food.links.list')).length, 1);

      const despues = core.weekInputsService.readInputs('2026-12-06').ctx.nutritionPlan;
      const huevo = despues.lista_compras.find((i) => i.alimento === 'alimento.huevo_entero');
      assert.equal(huevo.precio_fuente, 'compras_reales');
      assert.equal(huevo.dinero_centavos, Math.round((6100 * huevo.gramos) / 1000));
      assert.ok(despues.avisos.some((a) => /1 alimento\(s\) usan lo que pagaste/.test(a)));

      await run('food.links.remove', { food_id: 'alimento.huevo_entero', product_id: prod.id });
      assert.equal((await run('food.links.list')).length, 0);
    } finally {
      core.shutdown();
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
