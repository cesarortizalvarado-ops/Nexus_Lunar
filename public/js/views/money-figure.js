// «Disponible»: la misma cifra en todas las pantallas, con su cuenta a la vista.
import { diaMes, escapeHtml } from '../api.js';
import { semaforo } from '../semaforo.js';

export const pesos = (n) => new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN', maximumFractionDigits: 0 }).format(Number(n));

export function cifraDisponible(c) {
  const hasta = c.committed_until ? diaMes(c.committed_until) : null;
  const fila = (texto, monto, clase = '') => `<li class="${clase}"><span>${texto}</span><span class="mono">${monto}</span></li>`;
  const pagos = (c.committed_items ?? []).map((p) => fila(
    `${escapeHtml(p.nombre)}${p.vence ? ` · ${p.vencido ? 'venció' : 'vence'} ${diaMes(p.vence)}` : ' · sin fecha'}`, `− ${pesos(p.monto)}`)).join('');
  const disponible = Number(c.available_money);
  return `<div class="stat-box"><span>Disponible</span><strong>${pesos(disponible)}</strong>
    ${disponible < 0 ? semaforo('mal', 'No alcanza') : semaforo('bien', 'Alcanza')}
    <details class="calculo"><summary>Cómo se calcula</summary><ul>
      ${fila('Saldo de tus cuentas para gastar', pesos(c.spendable_balance))}
      ${Number(c.reserved_amount) ? fila('Apartado', `− ${pesos(c.reserved_amount)}`) : ''}
      ${pagos || fila(`Sin pagos pendientes${hasta ? ` hasta el ${hasta}` : ''}`, pesos(0))}
      ${fila('Disponible', pesos(disponible), 'total')}
    </ul>
    ${hasta ? `<small>Se restan los pagos que vencen hasta tu próximo ingreso (${hasta}).</small>` : ''}
    ${Number(c.spendable_balance) < 0 ? '<small>El saldo es negativo porque hay más gastos que ingresos anotados. Si falta tu saldo inicial, anótalo como ingreso.</small>' : ''}
    </details></div>`;
}
