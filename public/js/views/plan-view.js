// Agenda: Día, Semana, Quincena y Mes
import { apiFetch } from '../api.js';
import { state } from '../state.js';
import { loadSpacesData, renderEmploymentsCard, renderImportantDatesCard } from './spaces-view.js';
import { bindAgendaDrag, handleWeekChange, handleWeekClick, handleWeekSubmit, renderWeekSubMode } from './week-view.js';
import { handlePeriodSubmit, renderPeriodSubMode } from './period-view.js';

const MODOS = [['day', 'Día'], ['week', 'Semana'], ['fortnight', 'Quincena'], ['month', 'Mes'], ['extra', 'Horarios de trabajo y fechas']];

export async function renderPlanView(contentEl, rerender) {
  if (!MODOS.some(([m]) => m === state.planSubMode)) state.planSubMode = 'week';
  const modo = state.planSubMode;
  let cuerpo;
  if (modo === 'day' || modo === 'week') cuerpo = await renderWeekSubMode(modo);
  else if (modo === 'extra') {
    await loadSpacesData().catch(() => null);
    state.approvedWeeks = await apiFetch('/api/week/approved').catch(() => []);
    cuerpo = `${renderEmploymentsCard(state.snapshot)}${renderImportantDatesCard()}`;
  } else {
    state.periodTipo = modo === 'month' ? 'mes' : 'quincena';
    cuerpo = await renderPeriodSubMode();
  }
  contentEl.innerHTML = `
    <div class="subtabs ag-modes" role="tablist" aria-label="Vista de la agenda">
      ${MODOS.map(([m, l]) => `<button type="button" role="tab" class="subtab ${modo === m ? 'active' : ''}" aria-selected="${modo === m}" data-plan-submode="${m}">${l}</button>`).join('')}
    </div>
    ${cuerpo}
  `;
  if (modo === 'week') bindAgendaDrag(contentEl, rerender);
}

export async function handlePlanClick(e, rerender) {
  const subBtn = e.target.closest('[data-plan-submode]');
  if (subBtn) {
    state.planSubMode = subBtn.dataset.planSubmode;
    await rerender();
    return true;
  }
  if (['day', 'week'].includes(state.planSubMode) && (await handleWeekClick(e, rerender))) return true;
  return false;
}

export async function handlePlanChange(e) {
  return ['day', 'week'].includes(state.planSubMode) && handleWeekChange(e);
}

export async function handlePlanSubmit(form, rerender) {
  if (['day', 'week'].includes(state.planSubMode) && (await handleWeekSubmit(form, rerender))) return true;
  if (['fortnight', 'month'].includes(state.planSubMode) && (await handlePeriodSubmit(form, rerender))) return true;
  return false;
}
