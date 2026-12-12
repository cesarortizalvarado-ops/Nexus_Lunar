// H-5: enlaza alimentos de la biblioteca con productos comprados y da el
// precio real por kg para el menú. Si un alimento no tiene compras enlazadas
// en los últimos `dias` días, se queda con el precio de referencia.

import { NexusError, ERROR_CODES } from '../../shared/errors.js';
import { realFoodPrices } from '../../domain/knowledge/real-food-prices.js';

const WINDOW_DAYS = 90;

function addDaysIso(iso, days) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

export function createFoodPriceService({ repository, knowledgeLibraryService = null, actionLogService = null, nowIso = () => new Date().toISOString() }) {
  const requireText = (v, field) => {
    if (typeof v !== 'string' || !v.trim()) throw new NexusError(ERROR_CODES.VALIDATION_ERROR, `${field} es obligatorio.`, { field });
    return v.trim();
  };

  function setLink(input = {}, options = {}) {
    const food_id = requireText(input.food_id, 'food_id');
    const product_id = requireText(input.product_id, 'product_id');
    const grams = Number(input.grams_per_unit);
    if (!(grams > 0)) throw new NexusError(ERROR_CODES.VALIDATION_ERROR, 'grams_per_unit debe ser mayor a 0 (gramos del alimento por unidad del producto).', { field: 'grams_per_unit' });
    if (!repository.productExists(product_id)) throw new NexusError(ERROR_CODES.NOT_FOUND, `No existe el producto ${product_id}.`, { field: 'product_id' });
    const piece = knowledgeLibraryService?.getPiece ? knowledgeLibraryService.getPiece(food_id) : null;
    if (knowledgeLibraryService?.getPiece && (!piece || (piece.tipo ?? piece.piece_type) !== 'alimento')) {
      throw new NexusError(ERROR_CODES.NOT_FOUND, `${food_id} no es un alimento de las bibliotecas cargadas.`, { field: 'food_id' });
    }
    const row = { food_id, product_id, grams_per_unit: grams, created_at: nowIso() };
    const write = () => repository.upsert(row);
    if (actionLogService) {
      actionLogService.record({ ...options, operation_type: 'food.link.set', entity_type: 'food_product_link', entity_id: `${food_id}|${product_id}`, summary: `Enlace ${food_id} ↔ ${product_id} (${grams} g por unidad)` }, write);
    } else write();
    return { ...row };
  }

  function removeLink(input = {}, options = {}) {
    const food_id = requireText(input.food_id, 'food_id');
    const product_id = requireText(input.product_id, 'product_id');
    if (!repository.get(food_id, product_id)) throw new NexusError(ERROR_CODES.NOT_FOUND, 'Ese enlace no existe.', { field: 'food_id' });
    const write = () => repository.remove(food_id, product_id);
    if (actionLogService) {
      actionLogService.record({ ...options, operation_type: 'food.link.remove', entity_type: 'food_product_link', entity_id: `${food_id}|${product_id}`, summary: `Se quitó el enlace ${food_id} ↔ ${product_id}` }, write);
    } else write();
    return { removed: true, food_id, product_id };
  }

  function realPrices(asOfDate) {
    const until = asOfDate;
    const since = addDaysIso(asOfDate, -WINDOW_DAYS);
    return realFoodPrices({ enlaces: repository.list(), compras: repository.listLinkedPurchaseItems(since, until) });
  }

  // Copia del mapa de piezas con el precio real puesto en cada alimento enlazado
  function withRealPrices(piezas, asOfDate) {
    const reales = realPrices(asOfDate);
    if (Object.keys(reales).length === 0) return { piezas, reales };
    const out = new Map(piezas);
    for (const [food, p] of Object.entries(reales)) {
      const piece = out.get(food);
      if (!piece) continue;
      out.set(food, { ...piece, precio_referencia: { dinero_centavos_por_kg: p.dinero_centavos_por_kg, fuente: 'compras_reales', fecha: p.fecha, compras: p.compras } });
    }
    return { piezas: out, reales };
  }

  // B4: despensa por alimento (gramos y caducidad más próxima)
  const pantry = (desde = null) => (typeof repository.pantryByFood === 'function' ? repository.pantryByFood(desde) : []);
  return { listLinks: () => repository.list(), setLink, removeLink, realPrices, withRealPrices, pantry };
}
