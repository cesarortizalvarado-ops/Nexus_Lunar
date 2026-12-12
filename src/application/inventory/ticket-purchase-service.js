// Bloque C: cada ticket con conceptos entra al historial de compras, actualiza
// el precio de los alimentos (para los planes siguientes) y la despensa. El
// gasto en Finanzas lo registra quien recibe el ticket, una sola vez.

import { allocateConsumption, gramsPerUnit, matchFood, normalize, parseConcept, shelfDays } from '../../domain/inventory/ticket-items.js';
import { addDaysIso } from '../../domain/planning/periods.js';

// La despensa de los tickets va aparte (con su caducidad) y se descuenta según
// las comidas que marcas en la noche
export const TICKET_LOCATION = 'ticket';

export function createTicketPurchaseService({ inventoryRepository, productService, purchaseService, inventoryService, foodPriceService, pantryRepository, knowledgeLibraryService = null, actionLogService, transactionService }) {
  const alimentos = () => (knowledgeLibraryService?.listPieces?.() ?? []).filter((p) => p.tipo === 'alimento');

  function productFor(item) {
    const same = inventoryRepository.listProducts({}).find((p) => normalize(p.name) === normalize(item.nombre) && p.unit === item.unit);
    return same ?? productService.createProduct({ name: item.nombre, unit: item.unit, category: 'ticket', description: 'Creado desde un ticket (inferido)' });
  }

  // Deja la despensa de tickets = comprado − lo que dicen las comidas marcadas.
  // Se recalcula entero, así que corregir o deshacer una comida no cuenta doble.
  function syncPantry({ reset = false } = {}) {
    const piezas = new Map((knowledgeLibraryService?.listPieces?.() ?? []).map((p) => [p.id, p]));
    const lots = pantryRepository.ticketLots().map((l) => ({ ...l, expires: addDaysIso(l.bought, shelfDays(piezas.get(l.food_id) ?? null)) }));
    const uses = reset || !lots.length ? [] : pantryRepository.eatenMeals().flatMap(({ date, comida }) => {
      const receta = piezas.get(comida.receta_real);
      return (receta?.ingredientes ?? []).map((i) => ({ date, food_id: i.alimento, grams: i.g * comida.porcion_real }));
    });
    const consumed = allocateConsumption(lots, uses);
    let cambios = 0;
    for (const row of pantryRepository.ticketStock()) {
      const current = Number(row.quantity);
      const target = Math.max(0, current - Number(row.by_meals) - (consumed[row.product_id] ?? 0));
      const delta = Number((target - current).toFixed(6));
      if (!delta) continue;
      inventoryService.adjustInventory({ product_id: row.product_id, location: TICKET_LOCATION, delta, cause: 'Según las comidas que marcaste', movement_type: 'CONSUMPTION', reference_id: 'meals' });
      cambios += 1;
    }
    return { cambios };
  }

  return {
    syncPantry,

    // → { purchase_id, renglones, ligados } o null si no había renglones útiles
    record({ comercio = '', fecha, conceptos = [], origin = null, silent = false }) {
      const items = conceptos.map(parseConcept).filter(Boolean);
      if (!items.length) return null;
      // El mismo ticket por dos caminos no es otra compra
      const total = Math.round(items.reduce((s, x) => s + x.precio, 0) * 100);
      const ya = purchaseService.listPurchases({}).find((c) => c.notes === 'Ticket' && c.status !== 'CANCELLED'
        && String(c.purchase_date).slice(0, 10) === fecha && Math.abs(c.total_amount_minor - total) <= 100);
      if (ya) return { purchase_id: ya.id, repetida: true };
      const foods = alimentos();
      return transactionService.executeAtomicOperation(() => {
        const rows = items.map((item) => {
          const product = productFor(item);
          const alimento = matchFood(item.nombre, foods);
          const gramos = alimento ? gramsPerUnit(item.unit, alimento) : null;
          // Un enlace que ya pusiste no se pisa
          if (gramos && !foodPriceService.listLinks().some((l) => l.food_id === alimento.id && l.product_id === product.id)) {
            foodPriceService.setLink({ food_id: alimento.id, product_id: product.id, grams_per_unit: gramos });
          }
          return { ...item, product, alimento: gramos ? alimento : null };
        });
        const purchase = purchaseService.createPurchase({
          purchase_date: `${fecha}T12:00:00.000Z`,
          supplier: comercio,
          currency: 'MXN',
          status: 'RECEIVED',
          notes: 'Ticket',
          items: rows.map((r) => ({ product_id: r.product.id, quantity: r.quantity, unit_price: r.unit_price })),
        });
        for (const r of rows.filter((x) => x.alimento)) {
          inventoryService.adjustInventory({
            product_id: r.product.id,
            location: TICKET_LOCATION,
            delta: r.quantity,
            cause: `Ticket${comercio ? ` de ${comercio}` : ''}`,
            movement_type: 'RECEIPT',
            reference_id: purchase.id,
            expires_on: addDaysIso(fecha, shelfDays(r.alimento)),
          });
        }
        const ligados = rows.filter((r) => r.alimento).length;
        syncPantry(); // comidas ya marcadas desde la fecha de la compra
        if (!silent) actionLogService.recordToolAction({
          toolName: 'ticket.purchase',
          summary: `Compra de un ticket${comercio ? ` de ${comercio}` : ''}: ${rows.length} renglón(es), ${ligados} ligado(s) a alimentos (precio y despensa)`,
          entityType: 'purchase',
          entityId: purchase.id,
          compensationOp: 'tickets.undo',
          compensationPayload: { purchase_id: purchase.id },
          origin,
        });
        return { purchase_id: purchase.id, renglones: rows.length, ligados };
      });
    },

    // Deshacer: la compra se cancela (ya no cuenta para precios) y sale de la despensa
    undo({ purchase_id }) {
      return transactionService.executeAtomicOperation(() => {
        syncPantry({ reset: true });
        const purchase = purchaseService.getPurchase(purchase_id);
        for (const it of purchase.items) {
          const inv = inventoryRepository.findInventoryByProductAndLocation(it.product_id, TICKET_LOCATION);
          const qty = Math.min(Number(inv?.quantity ?? 0), Number(it.quantity));
          if (qty > 0) inventoryService.adjustInventory({ product_id: it.product_id, location: TICKET_LOCATION, delta: -qty, cause: 'Se deshizo el ticket', reference_id: purchase_id });
        }
        purchaseService.cancelPurchase(purchase_id);
        syncPantry();
        return { purchase_id, cancelada: true };
      });
    },
  };
}
