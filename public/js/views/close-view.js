// Cierre del día en una sola pantalla (el formulario es el mismo de la semana)
import { apiFetch, escapeHtml, todayLocalIso } from '../api.js';
import { state } from '../state.js';
import { renderNightForm, renderNightResult } from './week-view.js';

export async function renderCloseView(contentEl) {
  const date = state.closeDate || todayLocalIso(state.health?.timezone);
  const ctx = await apiFetch(`/api/night/context?date=${encodeURIComponent(date)}`);
  const resultado = state.weekNightResult?.date === date ? renderNightResult(state.weekNightResult) : '';
  contentEl.innerHTML = `<section class="view-stack">${resultado}${
    ctx.sin_plan
      ? `<div class="card"><h3>El ${escapeHtml(date)} no hay semana aprobada</h3><p class="muted">El cierre compara contra el plan aprobado. Revisa y aprueba la semana en Agenda.</p><button type="button" class="btn btn-primary" data-jump-view="plan">Ir a la Agenda</button></div>`
      : renderNightForm(ctx)
  }</section>`;
}
