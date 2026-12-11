import { apiFetch, escapeHtml, isTodaySaturday, todayLocalIso } from '../api.js';
import { state } from '../state.js';
import { loadSpacesData, renderEmploymentsCard, renderImportantDatesCard } from './spaces-view.js';
import { handleWeekChange, handleWeekClick, handleWeekSubmit, renderWeekSubMode } from './week-view.js';
import { handlePeriodSubmit, renderPeriodSubMode } from './period-view.js';

// O-28: las subpestañas del motor anterior ("Semana Activa" y "Ritual del Sábado") se retiraron;
// la vista "Semana" (week-view.js) las reemplaza.

export async function renderPlanView(contentEl) {
  const refDate = todayLocalIso(state.health?.timezone);
  const [approvedWeeks, readiness, _snap, finSummary, goalsList] = await Promise.all([
    apiFetch('/api/week/approved').catch(() => []),
    apiFetch(`/api/system/readiness?referenceDate=${encodeURIComponent(refDate)}`).catch(() => null),
    loadSpacesData().catch(() => null),
    apiFetch('/api/finance/summary').catch(() => null),
    apiFetch('/api/goals').catch(() => []),
  ]);
  state.approvedWeeks = Array.isArray(approvedWeeks) ? approvedWeeks : [];
  state.readiness = readiness;
  state.planValidationBlocked = false;
  const isSat = isTodaySaturday(state.health);
  const currencies = Object.values(finSummary?.currencies || {});
  const primaryFin = currencies[0] || { available_money: 0, total_income: 0, total_expense: 0, currency: 'MXN' };
  const activeGoalsCount = Array.isArray(goalsList) ? goalsList.filter((g) => g.status === 'ACTIVE').length : 0;

  let subContent = '';
  if (!['week', 'period', 'dates', 'schedules'].includes(state.planSubMode)) state.planSubMode = 'week';
  if (state.planSubMode === 'week') subContent = await renderWeekSubMode();
  else if (state.planSubMode === 'period') subContent = await renderPeriodSubMode();
  else if (state.planSubMode === 'dates') subContent = renderImportantDatesCard();
  else if (state.planSubMode === 'schedules') {
    const snap = state.snapshot;
    const bio = snap?.profile?.biometrics;
    const netFlow = Number(primaryFin.total_income || 0) - Number(primaryFin.total_expense || 0);
    subContent = `
      ${renderEmploymentsCard(snap)}
      <article class="card" style="margin-top:14px;">
        <div class="card-head">
          <div>
            <h3>🗓 Ritual Mensual y Revisión de Rumbo</h3>
            <small>Cifras deterministas reales acumuladas para tu evaluación mensual</small>
          </div>
          <span class="badge">${state.approvedWeeks.length} semana(s) sellada(s)</span>
        </div>
        <div class="stats-grid" style="margin-bottom:12px;">
          <div class="stat-box"><span>INGRESOS / GASTOS</span><strong>$${escapeHtml(primaryFin.total_income)} / $${escapeHtml(primaryFin.total_expense)}</strong><small>Flujo neto: ${netFlow >= 0 ? '+' : ''}$${escapeHtml(netFlow)}</small></div>
          <div class="stat-box"><span>PESO ACTUAL</span><strong>${bio ? `${escapeHtml(bio.currentWeightKg)} kg` : 'Sin datos'}</strong><small>${snap?.biometricFreshness?.daysSinceUpdate !== undefined && snap?.biometricFreshness?.daysSinceUpdate !== null ? `Actualizado hace ${snap.biometricFreshness.daysSinceUpdate} d` : 'Sin actualización reciente'}</small></div>
          <div class="stat-box"><span>METAS ACTIVAS</span><strong>${activeGoalsCount}</strong><small>En seguimiento</small></div>
          <div class="stat-box"><span>SEMANAS SELLADAS</span><strong>${state.approvedWeeks.length}</strong><small>Histórico inmutable</small></div>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button type="button" class="btn btn-secondary btn-sm" data-jump-view="finance">💳 Revisar Finanzas del mes</button>
          <button type="button" class="btn btn-secondary btn-sm" data-jump-view="health">🫀 Revisar evolución física</button>
          <button type="button" class="btn btn-secondary btn-sm" data-jump-view="growth">🎯 Evaluar Metas y Colisiones</button>
        </div>
      </article>
    `;
  }

  contentEl.innerHTML = `
    <section class="notion-page-hero">
      <div class="notion-hero-title">
        <div class="notion-hero-icon" aria-hidden="true">📅</div>
        <div>
          <h2>Agenda Semanal y Fechas Importantes</h2>
          <p>Organiza tu semana, comidas, ejercicios, horarios fijos y fechas clave del mes.</p>
        </div>
      </div>
    </section>
    <div class="subtabs" role="tablist" aria-label="Modos de Plan Semanal">
      <button type="button" class="subtab ${state.planSubMode === 'week' ? 'active' : ''}" data-plan-submode="week">
        Semana ${isSat ? '<span class="badge badge-warn">Revisión del sábado</span>' : ''}
      </button>
      <button type="button" class="subtab ${state.planSubMode === 'period' ? 'active' : ''}" data-plan-submode="period">Mes y quincena</button>
      <button type="button" class="subtab ${state.planSubMode === 'schedules' ? 'active' : ''}" data-plan-submode="schedules">Horarios Fijos y Ritual Mensual</button>
      <button type="button" class="subtab ${state.planSubMode === 'dates' ? 'active' : ''}" data-plan-submode="dates">Fechas Importantes (${state.importantDates.length})</button>
    </div>
    ${subContent}
  `;
}

export async function handlePlanClick(e, rerender) {
  const subBtn = e.target.closest('[data-plan-submode]');
  if (subBtn) {
    state.planSubMode = subBtn.dataset.planSubmode;
    await rerender();
    return true;
  }
  if (state.planSubMode === 'week' && (await handleWeekClick(e, rerender))) return true;
  return false;
}

export async function handlePlanChange(e) {
  if (state.planSubMode === 'week' && handleWeekChange(e)) return true;
  return false;
}

export async function handlePlanSubmit(form, rerender) {
  if (state.planSubMode === 'week' && (await handleWeekSubmit(form, rerender))) return true;
  if (state.planSubMode === 'period' && (await handlePeriodSubmit(form, rerender))) return true;
  return false;
}
