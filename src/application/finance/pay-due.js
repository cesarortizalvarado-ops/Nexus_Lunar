// Marcar un pago como hecho: anota el gasto y cierra el pago en el mismo paso.
// Lo usan la pantalla («Pagado»), la herramienta de la IA y el puente con Drive.
import { ERROR_CODES, NexusError } from '../../shared/errors.js';

export function createPayDue({ financialTransactionService, financialCommitmentService, specializedSpacesService, clock }) {
  function payDue({ tipo, nombre, id, periodo, monto, account_id: cuenta, paidAt = null }) {
    const amount = Number(monto);
    const cuando = paidAt ?? clock.nowIso();
    const gasto = (category) => financialTransactionService.recordExpense({ account_id: cuenta, amount, category, description: `Pago: ${nombre}`, occurred_at: cuando });
    if (tipo === 'fijo') {
      const pagados = specializedSpacesService.getSnapshot().commitmentPayments ?? [];
      if (pagados.some((p) => p.periodKey === periodo && p.commitmentName === nombre)) throw new NexusError(ERROR_CODES.CONFLICT, `"${nombre}" ya estaba marcado como pagado.`);
      const tx = gasto('recurring_commitment');
      // La nota liga el pago con su gasto: si se quita el gasto, el pago vuelve a quedar pendiente
      const payment = specializedSpacesService.recordCommitmentPayment({ commitmentName: nombre, amount, periodKey: periodo, paidAt: cuando, notes: `tx:${tx.id}` });
      return { tipo, payment_id: payment.id, transaction_id: tx.id };
    }
    if (!financialCommitmentService.listPendingCommitments().some((c) => c.id === id)) throw new NexusError(ERROR_CODES.CONFLICT, `"${nombre}" ya no está pendiente.`);
    const tx = gasto('pago_comprometido');
    financialCommitmentService.settleFinancialCommitment(id, { settled_transaction_id: tx.id });
    return { tipo: 'unico', commitment_id: id, transaction_id: tx.id };
  }

  // Por nombre (como llega de un agente): busca el pago pendiente con ese nombre
  function payDueByName({ nombre, monto = null, account_id, paidAt = null }) {
    const resumen = financialTransactionService.getFinancialSummary({ currency: 'MXN' });
    const pendientes = Object.values(resumen.currencies ?? {}).flatMap((c) => c.committed_items ?? []);
    const buscado = String(nombre).trim().toLowerCase();
    const p = pendientes.find((x) => String(x.nombre).trim().toLowerCase() === buscado);
    if (!p) throw new NexusError(ERROR_CODES.NOT_FOUND, `No encontré un pago pendiente llamado "${nombre}". Pendientes: ${pendientes.map((x) => x.nombre).join(', ') || '(ninguno)'}.`, { field: 'nombre' });
    return payDue({ ...p, monto: monto ?? p.monto, account_id, paidAt });
  }

  return { payDue, payDueByName };
}
