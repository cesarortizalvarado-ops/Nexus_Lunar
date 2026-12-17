// Lo comprometido: pagos que vencen antes del próximo ingreso y los vencidos sin
// pagar. Puro: sin base de datos, sin reloj, sin IA. Es el único cálculo de
// «comprometido»; de aquí sale el «disponible» de todas las pantallas.
import { addDaysIso, commitmentDueDates } from '../planning/dated-actions.js';

const norm = (s) => String(s ?? '').trim().toLowerCase();

export function upcomingPayments({ hoy, hasta, pagos_fijos = [], pagos_registrados = [], pagos_unicos = [] }) {
  const out = [];
  for (const c of pagos_fijos) {
    if (!c?.name || !(Number(c.amount) > 0)) continue;
    const paid = pagos_registrados.filter((p) => norm(p.commitmentName) === norm(c.name));
    const periods = new Set(paid.map((p) => p.periodKey));
    // Lo vencido solo cuenta si ya se lleva registro de este pago
    const firstPaid = paid.map((p) => String(p.paidAt ?? '').slice(0, 10)).filter(Boolean).sort()[0];
    const past = addDaysIso(hoy, -31);
    const desde = firstPaid ? (firstPaid > past ? firstPaid : past) : hoy;
    for (const due of commitmentDueDates(c, desde, hasta)) {
      if (periods.has(due.periodo)) continue;
      out.push({ tipo: 'fijo', periodo: due.periodo, nombre: c.name, monto_centavos: Math.round(Number(c.amount) * 100), moneda: 'MXN', vence: due.fecha, vencido: due.fecha < hoy, estimado: c.estimated === true });
    }
  }
  for (const c of pagos_unicos) {
    const vence = c?.due_date ? String(c.due_date).slice(0, 10) : null;
    if (vence && vence > hasta) continue;
    if (vence && out.some((o) => o.vence === vence && norm(o.nombre) === norm(c.description))) continue;
    out.push({ tipo: 'unico', id: c.id ?? null, nombre: c.description, monto_centavos: c.amount_minor, moneda: c.currency ?? 'MXN', vence, vencido: Boolean(vence && vence < hoy), estimado: Boolean(c.amount_estimated) });
  }
  return out.sort((a, b) => String(a.vence ?? '').localeCompare(String(b.vence ?? '')));
}
