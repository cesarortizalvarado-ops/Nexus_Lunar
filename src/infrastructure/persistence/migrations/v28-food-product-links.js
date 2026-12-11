// v28 — Relación alimento de biblioteca ↔ producto comprado (H-5).
// Con ella, el precio real de los tickets y compras (purchase_items) llega a la
// lista de compras del menú en lugar del precio de referencia de la biblioteca.
// grams_per_unit: cuántos gramos del alimento trae una unidad del producto
// (1000 si el producto se vende por kg; 500 si es un paquete de medio kilo…).

export const migrationV28FoodProductLinks = {
  version: 28,
  name: 'food_product_links',
  description: 'food_product_links: alimento de biblioteca ↔ producto, con gramos por unidad',
  reversible: false,
  sql: `
    CREATE TABLE IF NOT EXISTS food_product_links (
      id TEXT PRIMARY KEY, -- 'food_id|product_id' (llave única para la bitácora y deshacer)
      food_id TEXT NOT NULL,
      product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
      grams_per_unit REAL NOT NULL CHECK(grams_per_unit > 0),
      created_at TEXT NOT NULL,
      UNIQUE (food_id, product_id)
    );
    CREATE INDEX IF NOT EXISTS idx_food_product_links_product ON food_product_links(product_id);
  `,
};
