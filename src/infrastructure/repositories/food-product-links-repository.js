// H-5: relación alimento de biblioteca ↔ producto comprado (tabla v28) y las
// compras recientes de esos productos.

export function createFoodProductLinksRepository(persistenceService) {
  const db = () => persistenceService.getDatabase();
  return {
    list() {
      return db()
        .prepare(`
          SELECT l.food_id, l.product_id, l.grams_per_unit, l.created_at, p.name AS product_name, p.unit AS product_unit
          FROM food_product_links l LEFT JOIN products p ON p.id = l.product_id
          ORDER BY l.food_id, p.name
        `)
        .all();
    },
    get(foodId, productId) {
      return db().prepare('SELECT * FROM food_product_links WHERE food_id = ? AND product_id = ?').get(foodId, productId) ?? null;
    },
    upsert({ food_id, product_id, grams_per_unit, created_at }) {
      db()
        .prepare(`
          INSERT INTO food_product_links (id, food_id, product_id, grams_per_unit, created_at) VALUES (?, ?, ?, ?, ?)
          ON CONFLICT(food_id, product_id) DO UPDATE SET grams_per_unit = excluded.grams_per_unit
        `)
        .run(`${food_id}|${product_id}`, food_id, product_id, grams_per_unit, created_at);
    },
    remove(foodId, productId) {
      return db().prepare('DELETE FROM food_product_links WHERE food_id = ? AND product_id = ?').run(foodId, productId).changes;
    },
    productExists(productId) {
      return Boolean(db().prepare('SELECT 1 FROM products WHERE id = ?').get(productId));
    },
    // Compras (no canceladas) de los productos enlazados desde una fecha
    listLinkedPurchaseItems(sinceDate, untilDate) {
      return db()
        .prepare(`
          SELECT pi.product_id, pi.unit_price_minor, pu.purchase_date
          FROM purchase_items pi JOIN purchases pu ON pu.id = pi.purchase_id
          WHERE pu.status != 'CANCELLED' AND pu.purchase_date >= ? AND pu.purchase_date <= ?
            AND pi.product_id IN (SELECT product_id FROM food_product_links)
        `)
        .all(sinceDate, untilDate);
    },
  };
}
