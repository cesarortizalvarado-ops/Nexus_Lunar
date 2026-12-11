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
  const [p, pay] = await Promise.all([
    apiFetch(`/api/periods?tipo=${tipo}${fecha ? `&fecha=${encodeURIComponent(fecha)}` : ''}`).catch((err) => ({ error: err.message })),
    apiFetch('/api/periods/paydays').catch(() => ({ paydays: [15, 'ultimo'] })),
  ]);
  if (p.error) return `<article class="card"><p>No se pudo calcular: ${escapeHtml(p.error)}</p></article>`;
  const a = p.agenda;
  const tipos = Object.entries(a.por_tipo).sort((x, y) => y[1].planeados - x[1].planeados);
  return `
    <article class="card">
      <div class="card-head">
        <div>
          <h3>${tipo === 'mes' ? '🗓 Mes' : '💵 Quincena'}: ${escapeHtml(p.desde)} a ${escapeHtml(p.hasta)}</h3>
          <small>Se calcula de tus semanas aprobadas y de lo que registraste. ${p.archivado ? `Cerrado y archivado (huella ${escapeHtml(p.archivado.sha256.slice(0, 12))}…): ya no cambia.` : 'En curso: se archiva solo cuando termine.'}</small>
        </div>
      </div>
      <form id="period-nav-form" class="field-row" style="align-items:flex-end;">
        <label class="field"><span>Ver</span><select name="tipo"><option value="mes" ${tipo === 'mes' ? 'selected' : ''}>Mes</option><option value="quincena" ${tipo === 'quincena' ? 'selected' : ''}>Quincena</option></select></label>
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
    <article class="card" style="margin-top:14px;">
      <div class="card-head"><div><h3>💵 Días de pago</h3><small>Definen tus quincenas. Ahora: ${escapeHtml(PAYDAY_TEXT(pay.paydays))}</small></div></div>
      <form id="paydays-form" class="field-row" style="align-items:flex-end;">
        <label class="field"><span>Días (separados por coma; "ultimo" = último día del mes)</span><input type="text" name="paydays" value="${escapeHtml(pay.paydays.join(', '))}"></label>
        <div><button type="submit" class="btn btn-primary btn-sm">Guardar</button></div>
      </form>
    </article>`;
}

export async function handlePeriodSubmit(form, rerender) {
  if (form.id === 'period-nav-form') {
    const fd = new FormData(form);
    state.periodTipo = fd.get('tipo');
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
