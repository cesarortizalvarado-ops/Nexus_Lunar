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
    // B4: lo que hay en la despensa de cada alimento enlazado (gramos y la
    // caducidad más próxima)
    // Lo que entra por tickets no cuenta todavía para el plan: nada registra
    // que ya te lo comiste y la lista de compras saldría corta
    // Lo de tickets ya caducado antes de la fecha no cuenta
    pantryByFood(desde = null) {
      return db()
        .prepare(`
          SELECT l.food_id AS alimento, SUM(i.quantity * l.grams_per_unit) AS gramos, MIN(i.expires_on) AS vence
          FROM food_product_links l JOIN inventories i ON i.product_id = l.product_id
          WHERE i.quantity > 0 AND (i.location != 'ticket' OR ? IS NULL OR i.expires_on IS NULL OR i.expires_on >= ?)
          GROUP BY l.food_id
        `)
        .all(desde, desde)
        .map((r) => ({ alimento: r.alimento, gramos: Math.round(r.gramos), vence: r.vence ?? null }));
    },
    // Bloque D: compras de tickets, comidas marcadas y lo ya descontado por ellas
    ticketLots() {
      return db()
        .prepare(`
          SELECT l.food_id, l.grams_per_unit, pi.product_id, pi.quantity AS units, substr(pu.purchase_date, 1, 10) AS bought
          FROM purchase_items pi JOIN purchases pu ON pu.id = pi.purchase_id
          JOIN food_product_links l ON l.product_id = pi.product_id
          WHERE pu.status != 'CANCELLED' AND pu.notes = 'Ticket'
        `)
        .all();
    },
    eatenMeals() {
      return db()
        .prepare("SELECT occurred_on, details_json FROM reality_entries WHERE json_extract(details_json, '$.comida.porcion_real') > 0")
        .all()
        .map((r) => ({ date: r.occurred_on, comida: JSON.parse(r.details_json).comida }));
    },
    ticketStock() {
      return db()
        .prepare(`
          SELECT i.product_id, i.quantity,
            COALESCE((SELECT SUM(m.quantity_delta) FROM inventory_movements m WHERE m.inventory_id = i.id AND m.reference_id = 'meals'), 0) AS by_meals
          FROM inventories i WHERE i.location = 'ticket'
        `)
        .all();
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
