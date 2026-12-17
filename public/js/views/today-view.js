// Inicio: el día de hoy, lo que toca, los avisos y los 7 días siguientes.
// Solo muestra lo que calculó el motor.
import { icono, vacio, tituloConIcono } from '../ui-kit.js';
import { semaforo } from '../semaforo.js';
import { apiFetch, escapeHtml, showToast, todayLocalIso } from '../api.js';
import { humanizeDomain } from '../human-labels.js';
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

// Lo que falta para armar bien la agenda y lo que el motor detectó
function faltantes(listo) {
  if (!listo) return [];
  const ir = (vista) => (vista && vista !== 'dashboard' ? `<button type="button" class="btn btn-secondary btn-sm" data-jump-view="${escapeHtml(vista)}">Ir</button>` : '');
  const fila = (texto, vista) => `<div class="list-row"><span>${texto}</span>${ir(vista)}</div>`;
  return [
    ...(listo.requiredMissing ?? []).map((i) => fila(`<strong>Falta para tu agenda · ${escapeHtml(i.area)}:</strong> ${escapeHtml(i.message)}`, i.targetView)),
    ...(listo.recommendedMissing ?? []).map((i) => fila(`${escapeHtml(i.area)}: ${escapeHtml(i.message)}`, i.targetView)),
    ...(listo.stressAlert?.detected ? [fila(escapeHtml(listo.stressAlert.message), 'mental')] : []),
    ...(listo.antExpenseAlert?.detected ? [fila(escapeHtml(listo.antExpenseAlert.message), 'finance')] : []),
    ...(listo.proactiveAlerts ?? []).filter((a) => !['stress', 'ant_expense', 'crisis_help'].includes(a.kind)).map((a) => fila(escapeHtml(a.message), a.targetView)),
  ];
}

function renderInbox(pendientes) {
  const areas = [['general', 'General'], ['finance', 'Finanzas'], ['nutrition', 'Nutrición'], ['health', 'Salud física'], ['learning', 'Aprendizaje'], ['home_logistics', 'Hogar'], ['creative', 'Creativo']];
  return `
    <article class="card">
      <div class="card-head"><h3>Bandeja de entrada (${pendientes.length})</h3></div>
      <form id="dash-inbox-form" class="field-row" style="align-items:end;">
        <label class="field" style="flex:1;"><span>Apunta algo al vuelo</span><input type="text" name="content" required></label>
        <label class="field"><span>Área</span><select name="suggestedArea">${areas.map(([v, t]) => `<option value="${v}">${t}</option>`).join('')}</select></label>
        <button type="submit" class="btn btn-primary btn-sm">Apuntar</button>
      </form>
      <div class="list-stack">${pendientes.slice(0, 5).map((i) => `<div class="list-row"><span>${escapeHtml(i.content)} <small class="muted">${escapeHtml(humanizeDomain(i.suggestedArea))}</small></span><span style="display:flex;gap:6px;"><button type="button" class="btn btn-secondary btn-sm" data-inbox-to-task="${escapeHtml(i.id)}">A tarea</button><button type="button" class="btn btn-secondary btn-sm" data-inbox-archive="${escapeHtml(i.id)}">Listo</button></span></div>`).join('')}</div>
    </article>`;
}

const CATEGORIAS_RAPIDAS = ['comida', 'transporte', 'casa', 'salud', 'otros'];
const pesosMx = (n) => new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(n);

// Anotar sin cambiar de pantalla: un gasto en dos toques y el peso de hoy
function renderAnotarRapido(cuenta) {
  return `<article class="card">
    <div class="card-head"><h3>Anotar rápido</h3></div>
    ${cuenta
      ? `<p class="tb-pregunta">Gasto: escribe cuánto y toca en qué fue</p>
         <input type="number" id="today-gasto-monto" min="0.01" step="0.01" placeholder="$ 0.00" aria-label="Cuánto gastaste">
         <div class="tb-opciones">${CATEGORIAS_RAPIDAS.map((c) => `<button type="button" data-today-gasto="${c}" data-cuenta="${escapeHtml(cuenta.id)}">${c}</button>`).join('')}</div>`
      : '<p class="muted">Crea una cuenta en Finanzas para anotar gastos desde aquí.</p>'}
    <form id="today-peso-form" class="tb-paso" style="margin-top:10px;"><input type="number" name="peso" step="0.1" min="20" max="400" placeholder="Peso de hoy (kg)" aria-label="Peso de hoy en kilos" required><button type="submit" class="btn btn-secondary btn-sm">Anotar peso</button></form>
  </article>`;
}

export async function handleTodayClick(e, rerender) {
  const gasto = e.target.closest('[data-today-gasto]');
  if (gasto) {
    const campo = document.getElementById('today-gasto-monto');
    const amount = Number(campo?.value);
    if (!(amount > 0)) { showToast('Primero escribe cuánto gastaste.', { type: 'err' }); campo?.focus(); return true; }
    gasto.disabled = true;
    try {
      const tx = await apiFetch('/api/finance/expense', { method: 'POST', body: JSON.stringify({ account_id: gasto.dataset.cuenta, amount, category: gasto.dataset.todayGasto, description: gasto.dataset.todayGasto }) });
      showToast(`Gasto anotado: ${pesosMx(amount)} en ${gasto.dataset.todayGasto}.`, { type: 'ok', accion: { texto: 'Deshacer', alClic: async () => { await apiFetch('/api/finance/transactions/void', { method: 'POST', body: JSON.stringify({ id: tx.id }) }); await rerender(); } } });
      await rerender();
    } catch (err) { gasto.disabled = false; throw err; }
    return true;
  }
  const boton = e.target.closest('[data-inbox-archive], [data-inbox-to-task]');
  if (!boton) return false;
  const tarea = boton.dataset.inboxToTask;
  await apiFetch(`/api/inbox/${encodeURIComponent(tarea ?? boton.dataset.inboxArchive)}/resolve`, { method: 'POST', body: JSON.stringify({ action: tarea ? 'CONVERT_TASK' : 'ARCHIVE' }) });
  showToast(tarea ? 'Convertido en tarea.' : 'Atendido.', { type: 'ok' });
  await rerender();
  return true;
}

export async function handleTodayChange(e, rerender) {
  const box = e.target.closest('[data-today-habit]');
  if (!box) return false;
  try {
    await apiFetch('/api/night/habit', { method: 'PATCH', body: JSON.stringify({ date: box.dataset.date, habit_id: box.dataset.todayHabit, status: box.checked ? 'COMPLETED' : 'NONE' }) });
  } catch (err) {
    showToast(err.message, { type: 'err' });
  }
  await rerender();
  return true;
}

export async function handleTodaySubmit(form, rerender) {
  if (form.id === 'today-peso-form') {
    const kg = Number(new FormData(form).get('peso'));
    await apiFetch('/api/night/checkin', { method: 'PATCH', body: JSON.stringify({ date: todayLocalIso(state.health?.timezone), body_weight_kg: kg }) });
    showToast(`Peso anotado: ${kg} kg. Si te equivocaste, vuelve a anotarlo: queda el último.`, { type: 'ok' });
    await rerender();
    return true;
  }
  if (form.id !== 'dash-inbox-form') return false;
  const fd = new FormData(form);
  const res = await apiFetch('/api/inbox', { method: 'POST', body: JSON.stringify({ content: fd.get('content'), suggestedArea: fd.get('suggestedArea') || 'general' }) });
  if (res?.crisisAlert) {
    state.lastCrisisAlert = res.crisisAlert;
    showToast('Aviso de apoyo inmediato activado en pantalla.', { type: 'err' });
  } else {
    showToast('Apuntado.', { type: 'ok' });
  }
  await rerender();
  return true;
}

export async function renderTodayView(contentEl) {
  const hoy = todayLocalIso(state.health?.timezone);
  const [ctx, pendiente, fechas, clima, cuarentena, listo, resumen, bandeja, analisis, charla, cuentas] = await Promise.all([
    apiFetch(`/api/night/context?date=${hoy}`).catch(() => null),
    draftPendiente(hoy),
    proximos(hoy),
    apiFetch('/api/weather').catch(() => null),
    apiFetch('/api/bridge/quarantine').catch(() => []),
    apiFetch(`/api/system/readiness?referenceDate=${hoy}`).catch(() => null),
    apiFetch(`/api/morning/brief?date=${hoy}`).catch(() => null),
    apiFetch('/api/inbox?status=PENDING').catch(() => []),
    apiFetch('/api/ai/morning-review').catch(() => []),
    apiFetch('/api/night-talk').catch(() => null),
    apiFetch('/api/finance/accounts').catch(() => []),
  ]);
  const cuentaRapida = (Array.isArray(cuentas) ? cuentas : []).find((c) => c.spendable && c.status === 'ACTIVE' && c.currency === 'MXN') ?? null;
  const semana = fechas.filter((i) => i.fecha > hoy);
  const ayuda = (listo?.proactiveAlerts ?? []).find((a) => a.kind === 'crisis_help')?.message ?? state.lastCrisisAlert?.message;
  state.weather = clima;
  state.quarantineCount = Array.isArray(cuarentena) ? cuarentena.length : 0;
  const ahora = new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: state.health?.timezone });
  const habitos = ctx?.habitos ?? [];
  const deUnMomento = new Set(habitos.filter((h) => h.de_un_momento).map((h) => h.nombre));
  const delDia = (ctx?.bloques ?? []).filter((b) => b.tipo !== 'sleep' && !b.cancelado && !String(b.id).startsWith('fill-')
    && !(b.tipo === 'habit' && deUnMomento.has(b.titulo)) && !/^Pausa (de 10 min|de recuperación)$/.test(b.titulo));
  // Lo que no pide tiempo (pagos, ahorro) va aparte, sin hora
  const bloques = delDia.filter((b) => b.inicio !== b.fin);
  // La charla de la noche siempre está, aunque la semana se haya sellado antes de existir
  if (charla && !bloques.some((b) => b.tipo === 'review')) {
    const [h, m] = charla.hora.split(':').map(Number);
    const fin = h * 60 + m + charla.minutos;
    bloques.push({ id: 'charla', tipo: 'review', titulo: 'Charla de actualización', inicio: `${hoy}T${charla.hora}:00`, fin: `${hoy}T${String(Math.floor(fin / 60) % 24).padStart(2, '0')}:${String(fin % 60).padStart(2, '0')}:00` });
    bloques.sort((a, b) => a.inicio.localeCompare(b.inicio));
  }
  const puntuales = delDia.filter((b) => b.inicio === b.fin);
  const extras = [
    ...puntuales.map((b) => ({ titulo: b.titulo, monto: null })),
    ...fechas.filter((i) => i.fecha === hoy && !puntuales.some((b) => b.titulo.includes(i.titulo) || i.titulo.includes(b.titulo))).map((i) => ({ titulo: i.titulo, monto: i.monto })),
  ];
  const actual = bloques.find((b) => hhmm(b.inicio) <= ahora && ahora < hhmm(b.fin));
  const siguiente = bloques.find((b) => hhmm(b.inicio) > ahora);
  const destacado = actual ?? siguiente;
  const d = fechaDe(hoy);
  const avisos = [
    ...(state.quarantineCount ? [`<div class="list-row"><span>${state.quarantineCount} cosa(s) de Gemini o Muse esperan que las revises</span><button type="button" class="btn btn-secondary btn-sm" data-jump-view="system" data-system-group="privacy">Revisar</button></div>`] : []),
    ...(ctx?.molestias_por_confirmar ?? []).map((m) => `<div class="list-row"><span>Molestia: ${escapeHtml(m.zona)}</span><small class="muted">desde ${escapeHtml(m.desde)}</small></div>`),
    ...(analisis?.length ? [`<div class="list-row"><span>${analisis.length} análisis de la noche por revisar</span><button type="button" class="btn btn-secondary btn-sm" data-jump-view="system" data-system-group="ai">Revisar</button></div>`] : []),
    ...faltantes(listo),
  ];
  const pendientes = Array.isArray(bandeja) ? bandeja : [];

  contentEl.innerHTML = `<section class="view-stack">
    <div class="today-head"><h2>${DIAS[d.getUTCDay()]} ${d.getUTCDate()} de ${MESES[d.getUTCMonth()]}</h2></div>
    ${ayuda ? `<div class="alert-banner err" role="alert" style="flex-direction:column;align-items:flex-start;"><strong>Apoyo inmediato y líneas de ayuda</strong><div style="white-space:pre-line;">${escapeHtml(ayuda)}</div></div>` : ''}
    ${pendiente ? `<div class="alert-banner warn" role="status"><span>La semana que empieza el ${corto(pendiente.inicio)} está en borrador. Si no la apruebas, se sella sola el sábado a las 23:00.</span><button type="button" class="btn btn-primary btn-sm" data-jump-view="plan" data-open-week="${pendiente.inicio}">Revisar</button></div>` : ''}
    ${renderWeatherNotice()}
    <div class="today-grid">
      <article class="card">
        <div class="card-head">${tituloConIcono('agenda', 'Hoy')}</div>
        ${destacado ? `<div class="today-now"><small>${actual ? 'Ahora' : 'Sigue'} · ${hhmm(destacado.inicio)}–${hhmm(destacado.fin)}</small><strong>${escapeHtml(destacado.titulo)}</strong></div>` : ''}
        ${bloques.length
          ? `<div class="list-stack">${bloques.map((b) => `<div class="list-row${b === actual ? ' is-now' : ''}"><span><span class="mono">${hhmm(b.inicio)}</span> ${escapeHtml(b.titulo)}</span>${b.tipo === 'review' ? '<button type="button" class="btn btn-primary btn-sm" data-jump-view="cierre">Empezar</button>' : `<small class="muted">${b.realidad ? 'registrado' : ''}</small>`}</div>`).join('')}</div>`
          : vacio({ icon: 'agenda', titulo: 'Hoy no hay agenda aprobada', texto: 'Aprueba la semana para ver aquí tus bloques.', accion: { texto: 'Ir a la Agenda', vista: 'plan' } })}
        ${extras.length ? `<h4 class="today-extras">Extras del día</h4><div class="list-stack">${extras.map((x) => `<div class="list-row"><span>${escapeHtml(x.titulo)}</span><small class="muted">${x.monto ? `$${escapeHtml(x.monto)}` : ''}</small></div>`).join('')}</div>` : ''}
        ${resumen?.texto ? `<details class="collapsible"><summary>Resumen del día</summary><pre class="today-brief-text">${escapeHtml(resumen.texto)}</pre></details>` : ''}
        <p class="today-actions"><button type="button" class="btn btn-primary" data-jump-view="cierre">Cerrar el día</button></p>
      </article>
      <div class="view-stack">
        ${habitos.length ? `<article class="card">
          <div class="card-head">${tituloConIcono('habito', 'Hábitos de hoy')}<small class="muted">${habitos.every((h) => h.estado === 'COMPLETED') ? semaforo('bien', 'Todos hechos') : `${habitos.filter((h) => h.estado === 'COMPLETED').length} de ${habitos.length}`}</small></div>
          <div class="list-stack">${habitos.map((h) => `<label class="list-row check-row"><span><input type="checkbox" data-today-habit="${escapeHtml(h.id)}" data-date="${hoy}" ${h.estado === 'COMPLETED' ? 'checked' : ''}> ${escapeHtml(h.nombre)}</span><small class="muted">${h.estado === 'PARTIAL' ? 'a medias' : h.estado === 'MISSED' ? 'no' : ''}</small></label>`).join('')}</div>
        </article>` : ''}
        ${renderAnotarRapido(cuentaRapida)}
        <article class="card">
          <div class="card-head">${tituloConIcono('aviso', 'Avisos')}</div>
          ${avisos.length ? `<div class="list-stack">${avisos.join('')}</div>` : vacio({ icon: 'aviso', titulo: 'Todo en orden', texto: 'No hay avisos por ahora.' })}
        </article>
        <article class="card">
          <div class="card-head">${tituloConIcono('agenda', 'Próximos 7 días')}</div>
          ${semana.length
            ? `<div class="list-stack">${semana.map((i) => `<div class="list-row"><span><span class="mono">${corto(i.fecha)}</span> ${escapeHtml(i.titulo)}</span><small class="muted">${i.monto ? `$${escapeHtml(i.monto)}` : ''}</small></div>`).join('')}</div>`
            : '<p class="muted">Nada con fecha.</p>'}
        </article>
        ${renderInbox(pendientes)}
      </div>
    </div>
  </section>`;
}
