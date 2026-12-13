// Fase D: mes y quincena. Se calculan de las semanas; al cerrar, se archivan.
import { apiFetch, escapeHtml, showToast } from '../api.js';
import { state } from '../state.js';

const KIND_LABELS = {
  work: 'Trabajo', exercise: 'Ejercicio', meal: 'Comidas', meal_prep: 'Preparar comida', habit: 'Hábitos', task: 'Tareas',
  project_work: 'Proyectos', leisure: 'Tiempo libre', rest: 'Descanso', finance_action: 'Pagos y ahorro', blocked: 'Compromisos',
};
const money = (c) => `$${(Number(c || 0) / 100).toLocaleString('es-MX', { maximumFractionDigits: 0 })}`;
const PAYDAY_TEXT = (p) => p.map((d) => (d === 'ultimo' ? 'último día' : `día ${d}`)).join(' y ');

export async function renderPeriodSubMode() {
  const tipo = state.periodTipo ?? 'mes';
  const fecha = state.periodFecha ?? '';
  const q = `tipo=${tipo}${fecha ? `&fecha=${encodeURIComponent(fecha)}` : ''}`;
  const [p, pay, o, selladas] = await Promise.all([
    apiFetch(`/api/periods?${q}`).catch((err) => ({ error: err.message })),
    apiFetch('/api/periods/paydays').catch(() => ({ paydays: [15, 'ultimo'] })),
    apiFetch(`/api/periods/outlook?${q}`).catch(() => null),
    tipo === 'mes' ? apiFetch('/api/week/approved').catch(() => []) : [],
  ]);
  if (p.error) return `<article class="card"><p>No se pudo calcular: ${escapeHtml(p.error)}</p></article>`;
  const a = p.agenda;
  const tipos = Object.entries(a.por_tipo).sort((x, y) => y[1].planeados - x[1].planeados);
  return `
    ${o && tipo === 'mes' ? renderMonthCalendar(p, o) : ''}
    ${o ? renderOutlook(o) : ''}
    <article class="card" style="margin-top:14px;">
      <div class="card-head">
        <div>
          <h3>${tipo === 'mes' ? '🗓 Mes' : '💵 Quincena'}: ${escapeHtml(p.desde)} a ${escapeHtml(p.hasta)}</h3>
          <small>Cómo va: se calcula de tus semanas aprobadas y de lo que registraste. ${p.archivado ? `Cerrado y archivado (huella ${escapeHtml(p.archivado.sha256.slice(0, 12))}…): ya no cambia.` : 'En curso: se archiva solo cuando termine.'}</small>
        </div>
      </div>
      <form id="period-nav-form" class="field-row" style="align-items:flex-end;">
        <label class="field"><span>Que incluya el día</span><input type="date" name="fecha" value="${escapeHtml(fecha)}"></label>
        <div><button type="submit" class="btn btn-secondary btn-sm">Mostrar</button></div>
      </form>
      <div class="stats-grid" style="margin-top:12px;">
        <div class="stat-box"><span>CUMPLIMIENTO</span><strong>${a.cumplimiento_pct ?? '—'}${a.cumplimiento_pct === null ? '' : ' %'}</strong><small>${a.hechos} hechos · ${a.faltados} no hechos · ${a.sin_registro} sin registrar</small></div>
        <div class="stat-box"><span>SUEÑO PROMEDIO</span><strong>${p.descanso.sueno_promedio_h ?? '—'}${p.descanso.sueno_promedio_h === null ? '' : ' h'}</strong><small>Ánimo ${p.descanso.animo_promedio ?? '—'}/5 · ${p.descanso.dias_con_registro} día(s)</small></div>
        <div class="stat-box"><span>COMIDA</span><strong>${p.comida.dentro_de_meta}/${p.comida.dias_con_cuenta}</strong><small>días dentro de tu meta (${p.comida.arriba} arriba, ${p.comida.abajo} abajo)</small></div>
        <div class="stat-box"><span>GASTADO</span><strong>${money(p.dinero.gasto_total_centavos)}</strong><small>${p.dinero.por_categoria.length} categoría(s)</small></div>
      </div>
      <div class="list-stack" style="margin-top:12px;">
        <strong>Por tipo de actividad</strong>
        ${tipos.map(([k, t]) => `<div class="list-row"><span style="flex:1;">${escapeHtml(KIND_LABELS[k] ?? k)}</span><small>${t.planeados} planeados · ${t.hechos} hechos · ${t.cumplimiento_pct ?? '—'}${t.cumplimiento_pct === null ? '' : ' %'}</small></div>`).join('') || '<small class="muted">Sin semanas aprobadas en este periodo.</small>'}
      </div>
      ${p.dinero.pagos_y_ahorro.length ? `
      <div class="list-stack" style="margin-top:12px;">
        <strong>Pagos y ahorro del periodo</strong>
        ${p.dinero.pagos_y_ahorro.map((x) => `<div class="list-row"><span style="flex:1;">${escapeHtml(x.fecha)} · ${escapeHtml(x.titulo)}</span></div>`).join('')}
      </div>` : ''}
      <div class="list-stack" style="margin-top:12px;">
        <strong>Semanas</strong>
        <small>${p.semanas.map((s) => `${escapeHtml(s.semana)} (${s.estado === 'APPROVED' || s.estado === 'CLOSED' ? 'aprobada' : 'borrador'})`).join(' · ') || 'Ninguna'}</small>
      </div>
    </article>
    ${selladas?.length ? `<article class="card" style="margin-top:14px;"><div class="card-head"><h3>Semanas aprobadas</h3></div><div class="list-stack">${selladas.slice(0, 12).map((s) => `<button type="button" class="list-row ag-row" data-jump-view="plan" data-open-week="${escapeHtml(s.week_start)}"><span>Semana del ${escapeHtml(s.week_start)}</span><small class="muted">versión ${escapeHtml(s.approved_version)}</small></button>`).join('')}</div></article>` : ''}
    ${tipo === 'mes' ? '' : `<article class="card" style="margin-top:14px;">
      <div class="card-head"><div><h3>💵 Días de pago</h3><small>Definen tus quincenas. Ahora: ${escapeHtml(PAYDAY_TEXT(pay.paydays))}</small></div></div>
      <form id="paydays-form" class="field-row" style="align-items:flex-end;">
        <label class="field"><span>Días (separados por coma; "ultimo" = último día del mes)</span><input type="text" name="paydays" value="${escapeHtml(pay.paydays.join(', '))}"></label>
        <div><button type="submit" class="btn btn-primary btn-sm">Guardar</button></div>
      </form>
    </article>`}`;
}

// El mes como calendario, con lo que tiene fecha en cada día
function renderMonthCalendar(p, o) {
  const primero = new Date(`${p.desde}T12:00:00Z`);
  const huecos = primero.getUTCDay();
  const total = new Date(Date.UTC(primero.getUTCFullYear(), primero.getUTCMonth() + 1, 0)).getUTCDate();
  const dia = (n) => `${p.desde.slice(0, 8)}${String(n).padStart(2, '0')}`;
  return `
    <article class="card">
      <div class="ag-month">
        ${['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'].map((d) => `<strong>${d}</strong>`).join('')}
        ${'<span></span>'.repeat(huecos)}
        ${Array.from({ length: total }, (_, i) => `<div class="ag-month-day"><b>${i + 1}</b>${o.eventos.filter((e) => e.fecha === dia(i + 1)).map((e) => `<span title="${escapeHtml(e.titulo)}">${escapeHtml(e.titulo)}</span>`).join('')}</div>`).join('')}
      </div>
    </article>`;
}

// R5: lo que viene (mes: fechas y pagos; quincena: cobro, apartados y margen)
const EVENT_ICON = { pago: '💳', pago_vencido: '⚠️', ahorro: '🏦', fecha_importante: '🎂' };
const cents = (c) => (c === null || c === undefined ? 'sin dato' : money(c));
function renderOutlook(o) {
  const eventos = o.eventos.length
    ? o.eventos.map((e) => `<div class="list-row"><span style="flex:1;">${EVENT_ICON[e.tipo] ?? '•'} ${escapeHtml(e.fecha)} · ${escapeHtml(e.titulo)}</span>${e.monto_centavos !== null && e.tipo !== 'fecha_importante' ? `<small>${money(e.monto_centavos)}</small>` : ''}</div>`).join('')
    : '<small class="muted">Nada con fecha en este periodo.</small>';
  if (o.tipo === 'mes') {
    return `
    <article class="card">
      <div class="card-head"><div><h3>🔭 Lo que viene en el mes</h3><small>Vista lejana: pagos, suscripciones, ahorro y fechas importantes, cada uno en su día. La semana usa estos mismos datos.</small></div></div>
      <div class="stats-grid">
        <div class="stat-box"><span>PAGOS</span><strong>${money(o.totales.pagos_centavos)}</strong></div>
        <div class="stat-box"><span>AHORRO</span><strong>${money(o.totales.ahorro_centavos)}</strong></div>
        <div class="stat-box"><span>FECHAS</span><strong>${o.totales.fechas_importantes}</strong><small>cumpleaños y fechas importantes</small></div>
      </div>
      <div class="list-stack" style="margin-top:12px;">${eventos}</div>
    </article>`;
  }
  return `
    <article class="card">
      <div class="card-head"><div><h3>🔭 Presupuesto de la quincena</h3><small>Del cobro del ${escapeHtml(o.cobro.fecha)} al siguiente día de pago: cuánto apartar, para qué y cuánto queda libre.</small></div></div>
      <div class="stats-grid">
        <div class="stat-box"><span>ENTRA</span><strong>${cents(o.cobro.monto_centavos)}</strong><small>${escapeHtml(o.cobro.partes.map((x) => x.nota).join(' · ') || 'sin ingreso en tu perfil')}</small></div>
        <div class="stat-box"><span>APARTAR</span><strong>${money(o.apartados.reduce((s, a) => s + a.monto_centavos, 0))}</strong><small>${o.apartados.length} pago(s)</small></div>
        <div class="stat-box"><span>AHORRO + COMIDA</span><strong>${money(o.ahorro_centavos + (o.comida_centavos ?? 0))}</strong><small>comida ${cents(o.comida_centavos)}</small></div>
        <div class="stat-box"><span>LIBRE</span><strong>${cents(o.margen_libre_centavos)}</strong></div>
      </div>
      ${o.avisos.length ? `<div class="alert-banner warn" style="margin-top:12px;"><span>${o.avisos.map(escapeHtml).join(' ')}</span></div>` : ''}
      <div class="list-stack" style="margin-top:12px;">
        <strong>Apartar el ${escapeHtml(o.cobro.fecha)}</strong>
        ${o.apartados.map((a) => `<div class="list-row"><span style="flex:1;">${escapeHtml(a.explicacion)}</span><small>${a.tipo === 'prorrateo' ? 'prorrateo' : a.tipo === 'vencido' ? 'vencido' : ''}</small></div>`).join('') || '<small class="muted">No vence nada en esta quincena.</small>'}
      </div>
      <div class="list-stack" style="margin-top:12px;"><strong>Fechas de la quincena</strong>${eventos}</div>
    </article>`;
}

export async function handlePeriodSubmit(form, rerender) {
  if (form.id === 'period-nav-form') {
    const fd = new FormData(form);
    state.periodFecha = fd.get('fecha') || '';
    await rerender();
    return true;
  }
  if (form.id === 'paydays-form') {
    const paydays = String(new FormData(form).get('paydays') || '').split(',').map((x) => x.trim().toLowerCase()).filter(Boolean)
      .map((x) => (x === 'ultimo' || x === 'último' ? 'ultimo' : Number(x)));
    try {
      await apiFetch('/api/periods/paydays', { method: 'PATCH', body: JSON.stringify({ paydays }) });
      showToast('Días de pago guardados.', { type: 'ok' });
    } catch (err) {
      showToast(`No se guardó: ${err.message}`, { type: 'err' });
    }
    await rerender();
    return true;
  }
  return false;
}
