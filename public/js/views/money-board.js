// Tablero de Finanzas: cómo vas de un vistazo y registrar en uno o dos toques.
// Cada toque pasa por el motor y se puede deshacer.
import { vacio } from '../ui-kit.js';
import { apiFetch, diaMes, escapeHtml, showToast, todayLocalIso } from '../api.js';
import { state } from '../state.js';
import { nivelDeTope, semaforo } from '../semaforo.js';
import { cifraDisponible, pesos } from './money-figure.js';

// Los pagos no se ofrecen para repetir
const DE_PAGO = new Set(['recurring_commitment', 'pago_comprometido']);
const nombreCategoria = (c) => (c === 'recurring_commitment' ? 'pagos fijos' : c === 'pago_comprometido' ? 'pagos con fecha' : String(c).replace(/_/g, ' '));

const cuentas = () => state.financeAccounts.filter((a) => a.spendable);
function cuentaElegida() {
  const lista = cuentas();
  const ultima = state.financeTransactions.find((t) => t.transaction_type === 'EXPENSE')?.account_id;
  return (lista.find((a) => a.id === state.moneyAccount) ?? lista.find((a) => a.id === ultima) ?? lista[0])?.id;
}

export function renderMoneyBoard({ summary, budget, employments, commitments }) {
  const hoy = todayLocalIso(state.health?.timezone);
  // Solo se quita a la ligera lo que se anotó hoy; lo anterior es historial
  const anotadoHoy = (t) => new Date(t.created_at).toLocaleDateString('en-CA', { timeZone: state.health?.timezone }) === hoy;
  const movimientos = state.financeTransactions.filter((t) => t.status === 'POSTED');
  const gastos = movimientos.filter((t) => t.transaction_type === 'EXPENSE');
  const delMes = gastos.filter((t) => new Date(t.occurred_at).toLocaleDateString('en-CA', { timeZone: state.health?.timezone }).slice(0, 7) === hoy.slice(0, 7));
  const gastado = Number(budget?.spent ?? 0);
  const tope = Number(budget?.budgetLimit);
  const razon = budget?.hasData && tope ? Number(budget.spent) / tope : null;
  const pagos = summary.committed_items ?? [];

  const porCategoria = Object.entries(delMes.reduce((acc, t) => ({ ...acc, [t.category]: (acc[t.category] ?? 0) + Number(t.amount) }), {}))
    .sort((a, b) => b[1] - a[1]).slice(0, 6);
  const sueltos = gastos.filter((t) => !DE_PAGO.has(t.category));
  // Un pago fijo no se ofrece para repetir: ese se marca con «Pagado»
  const fijos = commitments.map((c) => String(c.name).toLowerCase());
  const esFijo = (t) => fijos.some((n) => `${t.category} ${t.description}`.toLowerCase().includes(n));
  const repetibles = [...new Map(sueltos.filter((t) => !esFijo(t)).reverse().map((t) => [`${t.category}|${t.description}`, t])).values()].reverse().slice(0, 4);
  const usos = sueltos.reduce((acc, t) => acc.set(t.category, (acc.get(t.category) ?? 0) + 1), new Map());
  const categorias = [...new Set([...[...usos].sort((a, b) => b[1] - a[1]).map(([c]) => c), 'comida', 'transporte', 'casa', 'salud', 'otros'])].slice(0, 6);
  const cobros = employments.map((e) => ({ titulo: e.title || 'Empleo', monto: Number(e.income?.amount ?? e.fixedIncome?.amount ?? 0) })).filter((c) => c.monto > 0);

  return `<div class="tb">
    <div class="tb-cifras">
      ${cifraDisponible(summary)}
      <div class="stat-box"><span>Gastado este mes</span><strong>${pesos(gastado)}</strong>
        ${razon === null ? '<small>Sin presupuesto del mes</small>' : `${semaforo(nivelDeTope(razon)[0], `${nivelDeTope(razon)[1]}: ${Math.round(razon * 100)} %`)}<div class="tb-meter ${razon >= 1 ? 'pasado' : ''}"><i style="width:${Math.round(Math.min(1, razon) * 100)}%"></i></div><small>de ${pesos(tope)}</small>`}</div>
      <div class="stat-box"><span>Por pagar</span><strong>${pesos(summary.committed_amount)}</strong><small>${pagos.length} pago(s)${summary.committed_until ? ` hasta el ${diaMes(summary.committed_until)}` : ''}</small></div>
    </div>
    <div class="tb-dos">
      <article class="card">
        <div class="card-head"><h3>Pagos que vienen</h3></div>
        <div class="list-stack">${pagos.map((p, i) => `<div class="list-row">
          <span><strong>${escapeHtml(p.nombre)}</strong> <small>${p.vence ? `${p.vencido ? 'venció' : 'vence'} el ${diaMes(p.vence)}` : 'sin fecha'}</small>${p.vencido ? ` ${semaforo('mal', 'Vencido')}` : ''}</span>
          <span class="tb-paso">${p.tipo ? `<input type="number" min="0.01" step="0.01" value="${escapeHtml(p.monto)}" data-money-pay-amount="${i}" aria-label="Monto de ${escapeHtml(p.nombre)}${p.estimado ? ' (estimado)' : ''}" title="${p.estimado ? 'Monto estimado: escribe lo que pagaste de verdad' : 'Cambia el monto si pagaste otra cantidad'}">${p.estimado ? '<small title="Monto estimado">≈</small>' : ''}<button type="button" class="btn btn-primary btn-sm" data-money-pay="${i}">Pagado</button>` : `<span class="mono">${pesos(p.monto)}</span>`}</span>
        </div>`).join('') || '<p class="muted">Nada pendiente antes de tu próximo ingreso.</p>'}</div>
      </article>
      <article class="card">
        <div class="card-head"><h3>Anotar</h3>${cuentas().length > 1 ? `<label class="tb-paso"><small>Cuenta</small><select data-money-account aria-label="Cuenta">${cuentas().map((a) => `<option value="${escapeHtml(a.id)}" ${a.id === cuentaElegida() ? 'selected' : ''}>${escapeHtml(a.name)}</option>`).join('')}</select></label>` : ''}</div>
        ${repetibles.length ? `<p class="tb-pregunta">Repetir un gasto, un toque</p><div class="tb-opciones">${repetibles.map((t) => `<button type="button" data-money-repeat="${escapeHtml(t.id)}">${escapeHtml(t.description || nombreCategoria(t.category))} · ${pesos(t.amount)}</button>`).join('')}</div>` : ''}
        <p class="tb-pregunta">Gasto nuevo: escribe cuánto y toca en qué</p>
        <input type="number" class="tb-monto" id="money-amount" min="0.01" step="0.01" inputmode="decimal" placeholder="$" aria-label="Cuánto gastaste">
        <div class="tb-opciones">${categorias.map((c) => `<button type="button" data-money-cat="${escapeHtml(c)}">${escapeHtml(nombreCategoria(c))}</button>`).join('')}</div>
        ${cobros.length ? `<p class="tb-pregunta">Me pagaron</p><div class="tb-opciones">${cobros.map((c) => `<button type="button" data-money-income="${escapeHtml(c.titulo)}" data-monto="${c.monto}">${escapeHtml(c.titulo)} · ${pesos(c.monto)}</button>`).join('')}</div>` : ''}
      </article>
    </div>
    <div class="tb-dos">
      <article class="card">
        <div class="card-head"><h3>En qué se fue este mes</h3></div>
        ${porCategoria.map(([c, total]) => `<div class="tb-barrah"><span>${escapeHtml(nombreCategoria(c))}</span><div><i style="width:${Math.max(2, Math.round((total / porCategoria[0][1]) * 100))}%"></i></div><b>${pesos(total)}</b></div>`).join('') || '<p class="muted">Todavía no hay gastos este mes.</p>'}
      </article>
      <article class="card">
        <div class="card-head"><h3>Lo último anotado</h3></div>
        <div class="list-stack">${movimientos.slice(0, 6).map((t) => `<div class="list-row">
          <span><strong>${escapeHtml(t.description || nombreCategoria(t.category))}</strong> <small>${diaMes(t.occurred_at)}</small></span>
          <span class="tb-paso"><span class="mono">${t.transaction_type === 'EXPENSE' ? '−' : '+'} ${pesos(t.amount)}</span>${t.transaction_type === 'TRANSFER' || !anotadoHoy(t) ? '' : `<button type="button" class="btn btn-secondary btn-sm" data-money-void="${escapeHtml(t.id)}" aria-label="Quitar ${escapeHtml(t.description || t.category)}">Quitar</button>`}</span>
        </div>`).join('') || vacio({ icon: 'dinero', titulo: 'Aún no hay movimientos', texto: 'Anota tu primer gasto desde Inicio → «Anotar rápido» o con el botón de gasto.' })}</div>
      </article>
    </div>
  </div>`;
}

const post = (url, body) => apiFetch(url, { method: 'POST', body: JSON.stringify(body) });

// Registra y ofrece deshacer en el mismo aviso
async function anotar(tipo, datos, mensaje, rerender) {
  const tx = await post(`/api/finance/${tipo}`, { account_id: cuentaElegida(), ...datos });
  showToast(mensaje, { type: 'ok', accion: { texto: 'Deshacer', alClic: async () => { await post('/api/finance/transactions/void', { id: tx.id }); await rerender(); } } });
  await rerender();
}

export async function handleMoneyClick(e, rerender) {
  const b = e.target.closest('[data-money-pay],[data-money-repeat],[data-money-cat],[data-money-income],[data-money-void]');
  if (!b) return false;
  if (b.disabled) return true;
  b.disabled = true; // un doble clic no debe cobrar dos veces
  try {
    const d = b.dataset;
    if (d.moneyPay !== undefined) {
      const p = Object.values(state.financeSummary?.currencies ?? {})[0].committed_items[Number(d.moneyPay)];
      const monto = Number(document.querySelector(`[data-money-pay-amount="${d.moneyPay}"]`)?.value ?? p.monto);
      if (!(monto > 0)) { showToast('Escribe cuánto pagaste.', { type: 'err' }); b.disabled = false; return true; }
      const hecho = await post('/api/finance/pay', { ...p, monto, account_id: cuentaElegida() });
      showToast(`${p.nombre}: pagado (${pesos(monto)}).`, { type: 'ok', accion: { texto: 'Deshacer', alClic: async () => { await post('/api/finance/transactions/void', { id: hecho.transaction_id }); await rerender(); } } });
      await rerender();
    } else if (d.moneyRepeat) {
      const t = state.financeTransactions.find((x) => x.id === d.moneyRepeat);
      await anotar('expense', { amount: Number(t.amount), category: t.category, description: t.description }, `Gasto anotado: ${pesos(t.amount)}.`, rerender);
    } else if (d.moneyCat) {
      const campo = document.getElementById('money-amount');
      const amount = Number(campo.value);
      if (!(amount > 0)) { showToast('Primero escribe cuánto gastaste.', { type: 'err' }); campo.focus(); b.disabled = false; return true; }
      await anotar('expense', { amount, category: d.moneyCat, description: nombreCategoria(d.moneyCat) }, `Gasto anotado: ${pesos(amount)} en ${nombreCategoria(d.moneyCat)}.`, rerender);
    } else if (d.moneyIncome) {
      await anotar('income', { amount: Number(d.monto), category: 'salario', description: `Cobro: ${d.moneyIncome}` }, `Cobro anotado: ${pesos(d.monto)}.`, rerender);
    } else {
      await post('/api/finance/transactions/void', { id: d.moneyVoid });
      showToast('Movimiento quitado: ya no cuenta.', { type: 'ok' });
      await rerender();
    }
  } catch (err) {
    b.disabled = false;
    throw err;
  }
  return true;
}
