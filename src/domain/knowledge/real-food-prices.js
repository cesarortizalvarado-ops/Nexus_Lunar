// H-5: precio real por kg de cada alimento de la biblioteca, a partir de lo
// comprado (purchase_items) y de la relación alimento ↔ producto. Pura.
//
//   enlaces: [{ food_id, product_id, grams_per_unit }]
//   compras: [{ product_id, unit_price_minor, purchase_date }]  (las más recientes primero o en cualquier orden)
//   → { 'alimento.x': { dinero_centavos_por_kg, fecha, producto, compras } }
//
// Se usa la mediana de las últimas `maxCompras` compras de los productos
// enlazados, para que un precio raro (oferta, error de captura) no mande.

const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

export function realFoodPrices({ enlaces = [], compras = [], maxCompras = 3 } = {}) {
  const porProducto = new Map();
  for (const c of compras) {
    if (!(c.unit_price_minor > 0)) continue;
    const list = porProducto.get(c.product_id) ?? [];
    list.push(c);
    porProducto.set(c.product_id, list);
  }
  const porAlimento = new Map();
  for (const e of enlaces) {
    if (!(e.grams_per_unit > 0)) continue;
    for (const c of porProducto.get(e.product_id) ?? []) {
      const list = porAlimento.get(e.food_id) ?? [];
      list.push({ porKg: (c.unit_price_minor / e.grams_per_unit) * 1000, fecha: c.purchase_date, producto: e.product_id });
      porAlimento.set(e.food_id, list);
    }
  }
  const out = {};
  for (const [food, list] of porAlimento) {
    const recientes = list.sort((a, b) => String(b.fecha).localeCompare(String(a.fecha))).slice(0, maxCompras);
    out[food] = {
      dinero_centavos_por_kg: Math.round(median(recientes.map((x) => x.porKg))),
      fecha: recientes[0].fecha,
      producto: recientes[0].producto,
      compras: recientes.length,
    };
  }
  return out;
}
