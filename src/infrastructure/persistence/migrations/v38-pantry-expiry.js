// v38 — Caducidad de la despensa (B4, regla de los expertos de Nutrición:
// "lo que caduca en 3 días entra primero al menú"). Fecha opcional por
// existencia; junto con food_product_links (v28) el menú sabe qué alimento de
// la biblioteca tienes, cuánto y cuándo caduca.

export const migrationV38PantryExpiry = {
  version: 38,
  name: 'pantry_expiry',
  description: 'inventories.expires_on: fecha de caducidad opcional de lo que hay en la despensa',
  reversible: false,
  run(db) {
    const cols = new Set(db.prepare('PRAGMA table_info(inventories)').all().map((c) => c.name));
    if (!cols.has('expires_on')) db.exec('ALTER TABLE inventories ADD COLUMN expires_on TEXT CHECK(expires_on IS NULL OR length(expires_on) = 10)');
  },
};
