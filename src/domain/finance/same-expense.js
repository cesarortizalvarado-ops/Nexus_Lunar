// Un ticket puede llegar dos veces (en texto por Gemini o Muse y como imagen
// en Nexus). Mismo importe y mismo día = posible repetido: Nexus no lo cuenta
// solo, pregunta. Pura.
export function findSameExpense(transactions, { total, desde, hasta = desde }) {
  const centavos = Math.round(Number(total) * 100);
  return (transactions ?? []).find((t) => t.transaction_type === 'EXPENSE'
    && t.status !== 'VOIDED' && t.status !== 'CORRECTED'
    && Math.round(Number(t.amount) * 100) === centavos
    && String(t.occurred_at).slice(0, 10) >= desde && String(t.occurred_at).slice(0, 10) <= hasta) ?? null;
}
