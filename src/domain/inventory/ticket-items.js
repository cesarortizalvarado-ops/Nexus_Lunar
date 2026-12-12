// Bloque C: renglones de un ticket → compra (cantidad en kg, l o piezas),
// alimento de la biblioteca al que corresponde y vida útil. Pura. Ante la duda
// no liga: es mejor el precio de referencia que un precio equivocado.

export const PANTRY_DEFAULT_DAYS = 14;
const NO_ES_PRODUCTO = /\b(iva|ieps|propina|subtotal|total|descuento|redondeo|cambio|efectivo|tarjeta|puntos)\b/;
const RELLENO = new Set(['de', 'del', 'la', 'el', 'con', 'en', 'y', 'kg', 'g', 'gr', 'l', 'ml', 'lt', 'pza', 'pieza', 'piezas', 'entero', 'entera', 'crudo', 'cruda', 'fresco', 'fresca', 'natural']);
const UNIDADES = { kg: ['peso', 1], kilo: ['peso', 1], kilos: ['peso', 1], g: ['peso', 0.001], gr: ['peso', 0.001], grs: ['peso', 0.001], l: ['volumen', 1], lt: ['volumen', 1], litro: ['volumen', 1], litros: ['volumen', 1], ml: ['volumen', 0.001] };

export const normalize = (s) => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9. ]+/g, ' ').replace(/\s+/g, ' ').trim();
const tokens = (s) => normalize(s).split(' ').filter((w) => w && !RELLENO.has(w) && !/^\d/.test(w));
// Plural o singular: "jitomates"/"jitomate", "limones"/"limon"
const igual = (a, b) => a === b || a === `${b}s` || b === `${a}s` || a === `${b}es` || b === `${a}es`;
const tiene = (lista, t) => lista.some((x) => igual(x, t));

// "Frijol negro 900 g" → { nombre: 'Frijol negro', tamano: ['peso', 0.9] }
function splitSize(desc) {
  const m = /(\d+(?:[.,]\d+)?)\s*(kg|kilos?|grs?|g|litros?|lt|ml|l)\b/i.exec(desc);
  if (!m) return { nombre: desc.trim(), tamano: null };
  const [familia, factor] = UNIDADES[m[2].toLowerCase()];
  return { nombre: (desc.slice(0, m.index) + desc.slice(m.index + m[0].length)).replace(/\s+/g, ' ').trim() || desc.trim(), tamano: [familia, Number(m[1].replace(',', '.')) * factor] };
}

export function parseConcept(c) {
  const desc = String(c?.descripcion ?? c?.nombre ?? '').trim();
  const precio = Number(c?.precio);
  if (!desc || !(precio > 0) || NO_ES_PRODUCTO.test(normalize(desc))) return null;
  const { nombre, tamano } = splitSize(desc);
  const unidad = UNIDADES[normalize(c.unidad)];
  const cantidad = Number(c.cantidad) > 0 ? Number(c.cantidad) : 1;
  let familia = 'pieza';
  let total = cantidad;
  // "Frijol 900 g" leído como 1 g: la cantidad son los paquetes, no los gramos
  const sonPaquetes = tamano && (!unidad || (unidad[0] === tamano[0] && cantidad * unidad[1] < tamano[1] / 2));
  if (sonPaquetes) [familia, total] = [tamano[0], cantidad * tamano[1]];
  // Menos de 20 g o ml sin tamaño a la vista no se compra: son piezas
  else if (unidad && !(unidad[1] < 1 && cantidad < 20)) [familia, total] = [unidad[0], cantidad * unidad[1]];
  const unit = familia === 'peso' ? 'kg' : familia === 'volumen' ? 'l' : 'unit';
  const quantity = Number(total.toFixed(6));
  if (!(quantity > 0)) return null;
  return { nombre, unit, quantity, precio, unit_price: precio / quantity };
}

export function matchFood(nombre, alimentos) {
  const d = [...new Set(tokens(nombre))];
  if (!d.length) return null;
  const candidatos = [];
  for (const a of alimentos) {
    const f = tokens(a.nombre);
    if (!f.length) continue;
    // El precio de lo cocido no es el de lo crudo
    if ((tiene(f, 'cocido') || tiene(f, 'cocida')) && !tiene(d, 'cocido') && !tiene(d, 'cocida')) continue;
    const completo = f.every((t) => tiene(d, t));
    const parcial = d.every((t) => tiene(f, t));
    if (completo || parcial) candidatos.push({ a, puntos: (completo && parcial ? 100 : completo ? 50 : 0) + f.filter((t) => tiene(d, t)).length });
  }
  candidatos.sort((x, y) => y.puntos - x.puntos);
  if (!candidatos.length || (candidatos[1] && candidatos[1].puntos === candidatos[0].puntos)) return null;
  return candidatos[0].a;
}

// Gramos del alimento por cada unidad del producto (kg, l o pieza)
export function gramsPerUnit(unit, alimento) {
  if (unit === 'kg' || unit === 'l') return 1000;
  return Number(alimento?.gramos_por_pieza) > 0 ? Number(alimento.gramos_por_pieza) : null;
}

export const shelfDays = (alimento) => (Number(alimento?.dias_refrigerador) > 0 ? Number(alimento.dias_refrigerador) : PANTRY_DEFAULT_DAYS);

// Bloque D: de qué compra sale cada comida marcada. Primero lo que caduca
// antes, y solo lo que ya estaba comprado y vigente ese día.
// lots: [{ food_id, product_id, units, grams_per_unit, bought, expires }]
// uses: [{ date, food_id, grams }] → { product_id: unidades consumidas }
export function allocateConsumption(lots = [], uses = []) {
  const left = lots.map((l) => ({ ...l, grams: l.units * l.grams_per_unit })).sort((a, b) => a.expires.localeCompare(b.expires) || a.bought.localeCompare(b.bought));
  const consumed = {};
  for (const use of [...uses].sort((a, b) => a.date.localeCompare(b.date))) {
    let pending = use.grams;
    for (const lot of left) {
      if (pending <= 0) break;
      if (lot.food_id !== use.food_id || lot.bought > use.date || lot.expires < use.date || lot.grams <= 0) continue;
      const take = Math.min(lot.grams, pending);
      lot.grams -= take;
      pending -= take;
      consumed[lot.product_id] = (consumed[lot.product_id] ?? 0) + take / lot.grams_per_unit;
    }
  }
  return consumed;
}
