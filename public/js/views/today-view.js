// Inicio: el día de hoy, lo que toca, los avisos y los 7 días siguientes.
// Solo muestra lo que calculó el motor.
import { apiFetch, escapeHtml, todayLocalIso } from '../api.js';
import { state } from '../state.js';
import { renderWeatherNotice } from './imports-widget.js';

const DIAS = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const hhmm = (iso) => String(iso ?? '').slice(11, 16);
const fechaDe = (iso) => new Date(`${iso}T12:00:00Z`);
const sumar = (iso, n) => { const d = fechaDe(iso); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const corto = (iso) => `${DIAS[fechaDe(iso).getUTCDay()].slice(0, 3)} ${fechaDe(iso).getUTCDate()}`;

async function draftPendiente(hoy) {
  const domingo = sumar(hoy, -fechaDe(hoy).getUTCDay());
  for (const inicio of [domingo, sumar(domingo, 7)]) {
    const d = await apiFetch(`/api/week/draft?weekStart=${inicio}`).catch(() => null);
    if (d?.estado === 'DRAFT') return { inicio, version: d.version };
  }
  return null;
}

// Fechas y pagos de mañana a dentro de 7 días (puede cruzar de mes)
async function proximos(hoy) {
  const meses = [...new Set([hoy, sumar(hoy, 7)].map((d) => d.slice(0, 7)))];
  const dias = (await Promise.all(meses.map((m) => apiFetch(`/api/dashboard/calendar?year=${Number(m.slice(0, 4))}&month=${Number(m.slice(5))}`).catch(() => null))))
    .flatMap((c) => c?.days ?? []);
  return dias
    .filter((d) => d.date >= hoy && d.date <= sumar(hoy, 7))
    .flatMap((d) => (d.items ?? []).filter((i) => i.type !== 'weekly_baseline' && !i.metadata?.paid).map((i) => ({ fecha: d.date, titulo: i.title, monto: i.metadata?.amount })));
}

export async function renderTodayView(contentEl) {
  const hoy = todayLocalIso(state.health?.timezone);
  const [ctx, pendiente, fechas, clima, cuarentena, listo] = await Promise.all([
    apiFetch(`/api/night/context?date=${hoy}`).catch(() => null),
    draftPendiente(hoy),
    proximos(hoy),
    apiFetch('/api/weather').catch(() => null),
    apiFetch('/api/bridge/quarantine').catch(() => []),
    apiFetch(`/api/system/readiness?referenceDate=${hoy}`).catch(() => null),
  ]);
  const semana = fechas.filter((i) => i.fecha > hoy);
  const ayuda = (listo?.proactiveAlerts ?? []).find((a) => a.kind === 'crisis_help')?.message ?? state.lastCrisisAlert?.message;
  state.weather = clima;
  state.quarantineCount = Array.isArray(cuarentena) ? cuarentena.length : 0;
  const ahora = new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: state.health?.timezone });
  const bloques = (ctx?.bloques ?? []).filter((b) => b.tipo !== 'sleep' && !b.cancelado && !String(b.id).startsWith('fill-'));
  const actual = bloques.find((b) => hhmm(b.inicio) <= ahora && ahora < hhmm(b.fin));
  const siguiente = bloques.find((b) => hhmm(b.inicio) > ahora);
  const destacado = actual ?? siguiente;
  const d = fechaDe(hoy);
  const avisos = [
    ...fechas.filter((i) => i.fecha === hoy).map((i) => `<div class="list-row"><span>Hoy: ${escapeHtml(i.titulo)}</span><small class="muted">${i.monto ? `$${escapeHtml(i.monto)}` : ''}</small></div>`),
    ...(state.quarantineCount ? [`<div class="list-row"><span>${state.quarantineCount} cosa(s) de Gemini o Muse esperan que las revises</span><button type="button" class="btn btn-secondary btn-sm" data-jump-view="system">Revisar</button></div>`] : []),
    ...(ctx?.molestias_por_confirmar ?? []).map((m) => `<div class="list-row"><span>Molestia: ${escapeHtml(m.zona)}</span><small class="muted">desde ${escapeHtml(m.desde)}</small></div>`),
  ];

  contentEl.innerHTML = `<section class="view-stack">
    <div class="today-head"><h2>${DIAS[d.getUTCDay()]} ${d.getUTCDate()} de ${MESES[d.getUTCMonth()]}</h2></div>
    ${ayuda ? `<div class="alert-banner err" role="alert" style="flex-direction:column;align-items:flex-start;"><strong>Apoyo inmediato y líneas de ayuda</strong><div style="white-space:pre-line;">${escapeHtml(ayuda)}</div></div>` : ''}
    ${pendiente ? `<div class="alert-banner warn" role="status"><span>La semana que empieza el ${corto(pendiente.inicio)} está en borrador. Si no la apruebas, se sella sola el sábado a las 23:00.</span><button type="button" class="btn btn-primary btn-sm" data-jump-view="plan" data-open-week="${pendiente.inicio}">Revisar</button></div>` : ''}
    ${renderWeatherNotice()}
    <div class="today-grid">
      <article class="card">
        <div class="card-head"><h3>Hoy</h3></div>
        ${destacado ? `<div class="today-now"><small>${actual ? 'Ahora' : 'Sigue'} · ${hhmm(destacado.inicio)}–${hhmm(destacado.fin)}</small><strong>${escapeHtml(destacado.titulo)}</strong></div>` : ''}
        ${bloques.length
          ? `<div class="list-stack">${bloques.map((b) => `<div class="list-row${b === actual ? ' is-now' : ''}"><span><span class="mono">${hhmm(b.inicio)}</span> ${escapeHtml(b.titulo)}</span><small class="muted">${b.realidad ? 'registrado' : ''}</small></div>`).join('')}</div>`
          : '<p class="muted">No hay semana aprobada para hoy.</p>'}
        <p class="today-actions"><button type="button" class="btn btn-primary" data-jump-view="cierre">Cerrar el día</button></p>
      </article>
      <div class="view-stack">
        <article class="card">
          <div class="card-head"><h3>Avisos</h3></div>
          ${avisos.length ? `<div class="list-stack">${avisos.join('')}</div>` : '<p class="muted">Sin avisos.</p>'}
        </article>
        <article class="card">
          <div class="card-head"><h3>Próximos 7 días</h3></div>
          ${semana.length
            ? `<div class="list-stack">${semana.map((i) => `<div class="list-row"><span><span class="mono">${corto(i.fecha)}</span> ${escapeHtml(i.titulo)}</span><small class="muted">${i.monto ? `$${escapeHtml(i.monto)}` : ''}</small></div>`).join('')}</div>`
            : '<p class="muted">Nada con fecha.</p>'}
        </article>
        <button type="button" class="btn btn-secondary" data-jump-view="panorama">Ver panorama: hábitos, proyectos y calendario</button>
      </div>
    </div>
  </section>`;
}
