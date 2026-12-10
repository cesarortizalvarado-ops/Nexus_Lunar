import {
  apiFetch,
  DAY_NAMES,
  escapeHtml,
  EXECUTION_STATUSES,
  FALLBACK_EXERCISES,
  formatHour,
  getNextSundayIso,
  isTodaySaturday,
  showToast,
  todayLocalIso,
} from '../api.js';
import { state } from '../state.js';
import { formatLocalDateTime, humanizeCategory, humanizeStatus } from '../human-labels.js';
import { loadSpacesData, renderEmploymentsCard, renderImportantDatesCard } from './spaces-view.js';
import { handleWeekChange, handleWeekClick, handleWeekSubmit, renderWeekSubMode } from './week-view.js';

const EXERCISE_DEFAULTS = {
  'ex-walk-brisk': { days: [1, 2, 3, 4, 5], hour: 6.5 },
  'ex-weightlifting-moderate': { days: [1, 3, 5], hour: 18.5 },
  'ex-stationary-bike': { days: [2, 4], hour: 7.5 },
  'ex-mobility-stretch': { days: [0, 6], hour: 8.5 },
};

async function renderActiveWeekSubMode() {
  if (state.baselines.length === 0) {
    state.selectedBaselineId = null;
    state.baselineDetail = null;
    return `
      <div class="empty-state">
        <h3>Aún no hay una Baseline semanal sellada</h3>
        <p>Configura tu perfil en Perfil y Mini-Apps y prepara la semana en Ritual del Sábado.</p>
        <div class="topbar-actions" style="justify-content:center;margin-top:12px;">
          <button type="button" class="btn btn-primary" data-plan-submode="saturday">Ir a Ritual del Sábado</button>
          <button type="button" class="btn btn-secondary" data-jump-view="spaces">Configurar Perfil</button>
        </div>
      </div>
    `;
  }

  if (!state.selectedBaselineId || !state.baselines.some((b) => b.baselineId === state.selectedBaselineId)) {
    state.selectedBaselineId = state.baselines[0].baselineId;
  }

  state.baselineDetail = await apiFetch(`/api/planning/baselines/${encodeURIComponent(state.selectedBaselineId)}`);
  const { baseline, executionLog, revisionsLog, analysis } = state.baselineDetail;

  const latestStatusByBlock = new Map();
  for (const entry of executionLog) {
    latestStatusByBlock.set(entry.blockId, entry);
  }

  const actionableBlocks = [];
  for (const day of baseline.plan.dailySchedules) {
    for (const b of day.blocks) {
      if (b.category !== 'sleep') actionableBlocks.push(b);
    }
  }

  const hasConfirmed = (analysis.effectiveConfirmedBlocks ?? analysis.confirmedBlocks) > 0;
  const effectiveRate = analysis.adjustedCompletionRate ?? analysis.confirmedCompletionRate;
  const pctText = hasConfirmed && effectiveRate !== null ? `${Math.round(effectiveRate * 100)}%` : 'Sin datos';
  const shortHash = String(baseline.integrityHash || '').slice(0, 12);

  const orderOffset = state.weekStartDay === 0 ? 0 : 1;
  const orderedDaily = [...baseline.plan.dailySchedules].sort(
    (a, b) => ((a.dayOfWeek - orderOffset + 7) % 7) - ((b.dayOfWeek - orderOffset + 7) % 7)
  );

  return `
    <article class="card">
      <div class="card-head">
        <div>
          <h2>Semana Sellada (Inmutable)</h2>
          <small style="color:var(--text-secondary);">Plan semanal aprobado y protegido contra cambios accidentales (inicio: ${state.weekStartDay === 0 ? 'Domingo' : 'Lunes'})</small>
        </div>
        <label class="field" style="min-width:250px;">
          <span>Seleccionar semana</span>
          <select id="baseline-selector">
            ${state.baselines.map((b) => `<option value="${escapeHtml(b.baselineId)}" ${b.baselineId === baseline.baselineId ? 'selected' : ''}>Semana ${escapeHtml(b.weekStartDate || b.baselineId)}</option>`).join('')}
          </select>
        </label>
      </div>
      <div class="stats-grid">
        <div class="stat-box"><span>INICIO DE SEMANA</span><strong class="mono">${escapeHtml(baseline.plan.weekStartDate)}</strong><small>Plan ${escapeHtml(baseline.baselineId)}</small></div>
        <div class="stat-box" title="Firma de integridad SHA-256: ${escapeHtml(shortHash)}..."><span>ESTADO DEL PLAN</span><strong>🔒 Plan sellado</strong><small>Aprobado el ${escapeHtml(formatLocalDateTime(baseline.approvedAt, state.health?.timezone))}</small></div>
        <div class="stat-box"><span>CUMPLIMIENTO REAL</span><strong>${pctText}</strong><small>${hasConfirmed ? `${analysis.statusCounts.completed} cumplidos de ${analysis.effectiveConfirmedBlocks ?? analysis.confirmedBlocks}${analysis.justifiedBlocks ? ` (${analysis.justifiedBlocks} justificados)` : ''}` : 'Aún sin bloques confirmados'}</small></div>
        <div class="stat-box"><span>POR CONFIRMAR</span><strong>${analysis.unconfirmedBlocks}</strong><small>Ajustes registrados: ${revisionsLog.length}</small></div>
      </div>
    </article>

    <section class="week-grid" aria-label="Calendario semanal de 7 días">
      ${orderedDaily
        .map((day) => {
          const nut = day.nutrition;
          const mealText = nut?.mealPlan?.meals
            ? `${nut.mealPlan.meals.breakfast?.name ?? ''} / ${nut.mealPlan.meals.lunch?.name ?? ''} / ${nut.mealPlan.meals.dinner?.name ?? ''}`
            : nut?.hasValidMealPlan
            ? 'Menú asignado'
            : 'Sin menú asignado';
          // Unificar bloques de descanso nocturno por día visualmente (P0-10)
          const sleepBlocks = day.blocks.filter((b) => b.category === 'sleep');
          const nonSleepBlocks = day.blocks.filter((b) => b.category !== 'sleep');
          const sleepSummary = sleepBlocks.length > 0
            ? `<div class="block-item cat-sleep"><div class="block-meta"><span class="mono">Descanso nocturno</span><span>Automático (Salud Mental)</span></div><div class="block-title">Ventana base de sueño</div></div>`
            : '';

          return `
          <article class="day-column">
            <div class="day-header">
              <h3>${escapeHtml(DAY_NAMES[day.dayOfWeek] ?? `Día ${day.dayOfWeek}`)}</h3>
              <div class="day-nutrition">
                <div>Meta: <strong>${nut?.targetCalories ?? '-'} kcal</strong> · Ejercicio: <strong>${day.exerciseCaloriesBurned ?? 0} kcal</strong></div>
                <div>${escapeHtml(mealText)}</div>
                ${nut?.hasValidMealPlan ? '<button type="button" class="btn btn-secondary btn-sm" style="margin-top:4px;padding:2px 6px;font-size:11px;" data-jump-view="nutrition" data-jump-space-tab="libraries">📖 Ver recetas en Biblioteca</button>' : ''}
              </div>
            </div>
            <div class="block-list">
              ${sleepSummary}
              ${nonSleepBlocks
                .map((block) => {
                  const exec = latestStatusByBlock.get(block.id);
                  const status = exec ? exec.status : 'unconfirmed';
                  const isExercise = block.category === 'exercise';
                  return `
                  <div class="block-item cat-${escapeHtml(block.category)}" data-block-id="${escapeHtml(block.id)}">
                    <div class="block-meta">
                      <span class="mono">${formatHour(block.startHour)}–${formatHour(block.endHour)}</span>
                      <span class="badge badge-${escapeHtml(status)}">${escapeHtml(humanizeCategory(block.category))} · ${escapeHtml(humanizeStatus(status))}</span>
                    </div>
                    <div class="block-title">${escapeHtml(block.title)}</div>
                    ${isExercise ? '<button type="button" class="btn btn-secondary btn-sm" style="margin-top:4px;padding:2px 6px;font-size:11px;" data-jump-view="health" data-jump-space-tab="libraries">🏋 Ver técnica en Biblioteca</button>' : ''}
                    ${exec?.reason ? `<small class="mono">Motivo: ${escapeHtml(exec.reason)}</small>` : ''}
                    <div class="block-controls">
                      <div class="block-controls-row">
                        <select class="exec-status-select" data-block-id="${escapeHtml(block.id)}" aria-label="Estado de ${escapeHtml(block.title)}">
                          ${EXECUTION_STATUSES.map((st) => `<option value="${st}" ${st === status ? 'selected' : ''}>${escapeHtml(humanizeStatus(st))}</option>`).join('')}
                        </select>
                        <button type="button" class="btn btn-secondary btn-sm exec-save-btn" data-block-id="${escapeHtml(block.id)}">Guardar</button>
                      </div>
                      <input type="text" class="exec-reason-input ${status === 'missed_with_reason' ? 'reason-required' : ''}" data-block-id="${escapeHtml(block.id)}" placeholder="${status === 'missed_with_reason' ? 'Motivo obligatorio...' : 'Motivo opcional...'}" value="${escapeHtml(exec?.reason ?? '')}">
                    </div>
                  </div>
                `;
                })
                .join('')}
            </div>
          </article>
        `;
        })
        .join('')}
    </section>

    <details class="collapsible">
      <summary>Registrar Reprogramación Autorizada (preserva intacta la baseline original)</summary>
      <form id="revision-form" style="margin-top:12px;">
        <p style="margin:0 0 10px;font-size:12px;color:var(--text-secondary);">La baseline original sellada permanece inmutable; esta acción registra un ajuste trazable en el historial de revisiones.</p>
        <div class="field-row">
          <label class="field">
            <span>Bloque original</span>
            <select name="originalBlockId" required>
              ${actionableBlocks.map((b) => `<option value="${escapeHtml(b.id)}">${escapeHtml(DAY_NAMES[b.dayOfWeek])} ${formatHour(b.startHour)} · ${escapeHtml(b.title)}</option>`).join('')}
            </select>
          </label>
          <label class="field"><span>Nuevo día</span>
            <select name="newDayOfWeek">${DAY_NAMES.map((name, idx) => `<option value="${idx}">${name}</option>`).join('')}</select>
          </label>
          <label class="field"><span>Hora inicio (0–24)</span><input type="number" name="newStartHour" step="0.25" min="0" max="23.75" value="19" required></label>
          <label class="field"><span>Hora fin (0–24)</span><input type="number" name="newEndHour" step="0.25" min="0.25" max="24" value="20" required></label>
        </div>
        <div class="field-row" style="margin-top:10px;">
          <label class="field"><span>Motivo de reprogramación</span><input type="text" name="reason" required placeholder="Ej. Movido por lluvia o reunión imprevista"></label>
        </div>
        <div style="margin-top:12px;"><button type="submit" class="btn btn-primary btn-sm">Registrar Reprogramación</button></div>
      </form>
      ${
        revisionsLog.length > 0
          ? `
        <div class="list-stack" style="margin-top:12px;">
          ${revisionsLog
            .map(
              (rev) => `
            <div class="list-row">
              <span><strong>${escapeHtml(rev.originalBlockId)}</strong> → ${escapeHtml(rev.reason)}</span>
              <small class="mono">${rev.newWindow ? `${DAY_NAMES[rev.newWindow.dayOfWeek]} ${formatHour(rev.newWindow.startHour)}–${formatHour(rev.newWindow.endHour)}` : ''}</small>
            </div>
          `
            )
            .join('')}
        </div>
      `
          : ''
      }
    </details>
  `;
}

function renderSaturdayReviewResult(review) {
  const draft = review.nextWeekDraft;
  const pantry = draft.sundayPrep?.pantryReport;
  const prev = review.previousWeekSummary;

  return `
    ${
      prev
        ? `
      <article class="card">
        <div class="card-head">
          <h3>Cierre de Semana Previa (${escapeHtml(prev.baselineId)})</h3>
          <span class="badge badge-accent">${Math.round((prev.confirmedCompletionRate || 0) * 100)}% completado</span>
        </div>
        <p style="margin:0 0 8px;">Bloques confirmados: <strong>${prev.confirmedBlocks}/${prev.totalTrackableBlocks}</strong> · Sin confirmar: <strong>${prev.unconfirmedBlocks}</strong></p>
        ${
          prev.documentedFrictionReasons.length > 0
            ? `
          <div class="list-stack">
            ${prev.documentedFrictionReasons
              .map(
                (f) => `
              <div class="list-row">
                <span>Fricción: <strong>${escapeHtml(f.reason)}</strong></span>
                <span class="badge badge-warn">${f.count}x</span>
              </div>
            `
              )
              .join('')}
          </div>
        `
            : '<small>Sin fricciones registradas en la semana previa.</small>'
        }
      </article>
    `
        : ''
    }

    <article class="card">
      <div class="card-head">
        <h3>Puntos a Confirmar (${review.pendingQuestions.length})</h3>
        <span class="badge ${review.pendingQuestions.length > 0 ? 'badge-warn' : 'badge-ok'}">${review.pendingQuestions.length > 0 ? 'Requiere revisión' : 'Sin alertas'}</span>
      </div>
      ${
        review.pendingQuestions.length > 0
          ? `
        <div class="list-stack">
          ${review.pendingQuestions
            .map(
              (q) => `
            <div class="alert-banner ${q.severity === 'HIGH' || q.severity === 'CRITICAL' ? 'err' : 'warn'}">
              <span><strong>[${escapeHtml(q.severity)}]</strong> ${escapeHtml(q.question)}</span>
              <span class="badge badge-${escapeHtml(q.severity)}">${escapeHtml(q.category)}</span>
            </div>
          `
            )
            .join('')}
        </div>
      `
          : '<p>No hay conflictos ni pagos omitidos pendientes.</p>'
      }
    </article>

    <div class="grid-2">
      <article class="card">
        <div class="card-head">
          <h3>Preparación Dominical — Despensa</h3>
          <span class="badge ${pantry?.isWithinBudget ? 'badge-ok' : 'badge-err'}">Costo: $${pantry?.estimatedTotalCost ?? 0} / $${pantry?.weeklyGroceryBudget ?? 0}</span>
        </div>
        ${pantry?.budgetAlert ? `<div class="alert-banner err" style="margin-bottom:10px;"><span>${escapeHtml(pantry.budgetAlert.message)}</span></div>` : ''}
        <div class="table-wrap">
          <table>
            <thead><tr><th>Ingrediente</th><th>Por comprar</th><th>Unidad</th><th>Costo est.</th></tr></thead>
            <tbody>
              ${
                (pantry?.shoppingList || [])
                  .map(
                    (item) => `
                <tr>
                  <td>${escapeHtml(item.itemName)}</td>
                  <td class="mono">${escapeHtml(item.quantityToBuy)}</td>
                  <td>${escapeHtml(item.unit)}</td>
                  <td class="mono">${item.estimatedCost !== null ? `$${item.estimatedCost}` : 'N/D'}</td>
                </tr>
              `
                  )
                  .join('') || '<tr><td colspan="4">Despensa cubierta o sin recetas en biblioteca.</td></tr>'
              }
            </tbody>
          </table>
        </div>
      </article>

      <article class="card">
        <div class="card-head"><h3>Checklist de Compromisos Recurrentes</h3></div>
        <div class="list-stack">
          ${
            (draft.sundayPrep?.recurringCommitmentsChecklist || [])
              .map(
                (c) => `
            <div class="list-row">
              <span><strong>${escapeHtml(c.name)}</strong> (${escapeHtml(c.frequency)})</span>
              <span class="mono">$${escapeHtml(c.amount)}</span>
            </div>
          `
              )
              .join('') || '<p>Sin compromisos recurrentes registrados.</p>'
          }
        </div>
      </article>
    </div>

    <article class="card">
      <div class="card-head">
        <h3>Vista Previa de los 7 Días</h3>
        <span class="badge badge-accent">Hard conflicts: ${draft.hardConflicts.length}</span>
      </div>
      <div class="week-grid">
        ${draft.dailySchedules
          .map(
            (day) => `
          <div class="day-column">
            <div class="day-header">
              <h3>${escapeHtml(DAY_NAMES[day.dayOfWeek])}</h3>
              <div class="day-nutrition">${day.nutrition?.targetCalories ?? '-'} kcal · Ej: ${day.exerciseCaloriesBurned} kcal</div>
            </div>
            <div class="block-list">
              ${day.blocks
                .map(
                  (b) => `
                <div class="block-item cat-${escapeHtml(b.category)}">
                  <div class="block-meta"><span class="mono">${formatHour(b.startHour)}–${formatHour(b.endHour)}</span><span>${escapeHtml(b.category)}</span></div>
                  <div class="block-title">${escapeHtml(b.title)}</div>
                </div>
              `
                )
                .join('')}
            </div>
          </div>
        `
          )
          .join('')}
      </div>
      <details class="collapsible" style="margin-top:14px;">
        <summary>Ver Briefing Determinista Completo (Markdown)</summary>
        <pre class="markdown-box">${escapeHtml(review.briefingMarkdown || '')}</pre>
      </details>
    </article>

    <div class="approval-bar">
      <label class="checkbox-inline">
        <input type="checkbox" id="approve-confirm-checkbox">
        <span>Revisé conflictos, menú y compromisos; autorizo sellar esta semana como Baseline inmutable</span>
      </label>
      <button type="button" class="btn btn-primary" id="approve-seal-btn" disabled>Aprobar y Sellar Baseline</button>
    </div>
  `;
}

function renderMissingPrerequisitesBox(readiness) {
  const req = readiness?.requiredMissing || [];
  if (req.length === 0) return '';
  return `
    <div class="missing-field-card" id="plan-missing-box" style="margin-bottom:14px;">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
        <strong style="color:var(--coral);">
          <span class="required-asterisk">*</span> Advertencia: faltan datos recomendados/necesarios para una agenda completa (no bloqueante)
        </strong>
        <span class="badge badge-warn">${req.length} aviso(s)</span>
      </div>
      <div class="list-stack">
        ${req
          .map(
            (item) => `
          <div class="list-row">
            <div>
              <strong><span class="required-asterisk">*</span> ${escapeHtml(item.area)}</strong>
              <div style="font-size:12px;color:var(--text-secondary);">${escapeHtml(item.message)}</div>
            </div>
            <div style="display:flex;gap:6px;flex-shrink:0;">
              ${
                item.quickAction === 'seed_starter'
                  ? '<button type="button" class="btn btn-primary btn-sm" id="plan-seed-starter-btn">Cargar Semilla MX</button>'
                  : ''
              }
              <button type="button" class="btn btn-secondary btn-sm" data-jump-view="${escapeHtml(item.targetView)}">Completar</button>
            </div>
          </div>
        `
          )
          .join('')}
      </div>
    </div>
  `;
}

function renderSaturdaySubMode() {
  const defaultNextSunday = getNextSundayIso();
  const review = state.saturdayReview;
  const exercises = state.catalog?.standardExercises || FALLBACK_EXERCISES;

  return `
    <article class="card">
      <div class="card-head">
        <div>
          <h2>Ritual del Sábado — Preparar Borrador Semanal</h2>
          <small>Cierre analítico, auditoría de espacios y cálculo de menú/despensa determinista</small>
        </div>
      </div>
      ${renderMissingPrerequisitesBox(state.readiness)}
      <form id="saturday-prepare-form">
        <div class="field-row">
          <label class="field">
            <span>Inicio de semana (YYYY-MM-DD) <span class="required-asterisk">*</span></span>
            <input type="date" name="nextWeekStartDate" required value="${escapeHtml(review?.nextWeekDraft?.weekStartDate ?? defaultNextSunday)}">
          </label>
          <label class="field">
            <span>Presupuesto semanal de despensa ($) <span class="required-asterisk">*</span></span>
            <input type="number" name="weeklyGroceryBudget" min="0" step="10" required value="${escapeHtml(review?.nextWeekDraft?.sundayPrep?.pantryReport?.weeklyGroceryBudget ?? 1200)}">
          </label>
          <label class="field">
            <span>Baseline previa (opcional)</span>
            <select name="previousBaselineId">
              <option value="">Ninguna</option>
              ${state.baselines.map((b) => `<option value="${escapeHtml(b.baselineId)}">${escapeHtml(b.baselineId)} (${escapeHtml(b.weekStartDate || '-')})</option>`).join('')}
            </select>
          </label>
        </div>

        <div style="margin-top:14px;">
          <div class="eyebrow" style="margin-bottom:8px;">RUTINAS DE EJERCICIO ESTÁNDAR</div>
          <div class="list-stack">
            ${exercises
              .map((ex) => {
                const defs = EXERCISE_DEFAULTS[ex.id] || { days: [1, 3, 5], hour: 7 };
                const dur = ex.defaultDurationMinutes ?? 30;
                return `
              <div class="list-row">
                <label class="checkbox-inline">
                  <input type="checkbox" class="sat-ex-check" data-ex-id="${escapeHtml(ex.id)}" ${ex.id === 'ex-walk-brisk' ? 'checked' : ''}>
                  <span><strong>${escapeHtml(ex.name)}</strong> <small style="color:var(--text-secondary);">(${escapeHtml(ex.mets)} METs)</small></span>
                </label>
                <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
                  <label class="field" style="width:140px;"><span>Días (0=Dom..6=Sáb)</span><input type="text" class="sat-ex-days" data-ex-id="${escapeHtml(ex.id)}" value="${defs.days.join(',')}"></label>
                  <label class="field" style="width:120px;"><span>Hora (ej. 18.5 = 18:30)</span><input type="number" class="sat-ex-hour" data-ex-id="${escapeHtml(ex.id)}" step="0.25" min="5" max="22" value="${defs.hour}"></label>
                  <label class="field" style="width:95px;"><span>Minutos</span><input type="number" class="sat-ex-dur" data-ex-id="${escapeHtml(ex.id)}" min="10" max="180" value="${dur}"></label>
                </div>
              </div>
            `;
              })
              .join('')}
          </div>
        </div>

        <div style="margin-top:14px;">
          <button type="submit" class="btn btn-primary">Generar Borrador del Sábado</button>
        </div>
      </form>
    </article>

    ${review ? renderSaturdayReviewResult(review) : ''}
  `;
}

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
  // V-6: "Semana Activa" y "Ritual del Sábado" (motor anterior) ya no se muestran; "Semana" los reemplaza
  if (state.planSubMode === 'active' || state.planSubMode === 'saturday') state.planSubMode = 'week';
  if (state.planSubMode === 'week') subContent = await renderWeekSubMode();
  else if (state.planSubMode === 'saturday') subContent = renderSaturdaySubMode();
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
  } else subContent = await renderActiveWeekSubMode();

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
      <button type="button" class="subtab ${state.planSubMode === 'schedules' ? 'active' : ''}" data-plan-submode="schedules">Horarios Fijos y Ritual Mensual</button>
      <button type="button" class="subtab ${state.planSubMode === 'dates' ? 'active' : ''}" data-plan-submode="dates">Fechas Importantes (${state.importantDates.length})</button>
    </div>
    ${subContent}
  `;
}

export async function handlePlanClick(e, rerender, onAfterApprove) {
  const subBtn = e.target.closest('[data-plan-submode]');
  if (subBtn) {
    state.planSubMode = subBtn.dataset.planSubmode;
    await rerender();
    return true;
  }

  if (state.planSubMode === 'week' && (await handleWeekClick(e, rerender))) return true;

  const execSaveBtn = e.target.closest('.exec-save-btn');
  if (execSaveBtn) {
    const blockId = execSaveBtn.dataset.blockId;
    const blockCard = execSaveBtn.closest('.block-item');
    const status = blockCard.querySelector('.exec-status-select')?.value;
    const reason = blockCard.querySelector('.exec-reason-input')?.value?.trim() || null;
    await apiFetch(`/api/planning/baselines/${encodeURIComponent(state.selectedBaselineId)}/executions`, {
      method: 'POST',
      body: JSON.stringify({ blockId, status, reason }),
    });
    showToast(`Ejecución registrada (${status}).`, { type: 'ok' });
    await rerender();
    return true;
  }

  if (e.target.id === 'approve-seal-btn') {
    const review = state.saturdayReview;
    if (!review?.nextWeekDraft) return true;
    const sealed = await apiFetch('/api/planning/saturday/approve', {
      method: 'POST',
      body: JSON.stringify({ draft: review.nextWeekDraft, approvedBy: 'user' }),
    });
    state.selectedBaselineId = sealed.baselineId;
    state.saturdayReview = null;
    state.planSubMode = 'active';
    showToast(`Baseline ${sealed.baselineId} sellada como inmutable.`, { type: 'ok' });
    await onAfterApprove();
    return true;
  }

  if (e.target.id === 'plan-seed-starter-btn') {
    const seeded = await apiFetch('/api/knowledge/seed-starter', { method: 'POST' });
    state.seedResult = seeded;
    state.planValidationBlocked = false;
    showToast('Biblioteca MX cargada para tu agenda semanal.', { type: 'ok' });
    await rerender();
    return true;
  }

  return false;
}

export async function handlePlanChange(e, rerender) {
  if (state.planSubMode === 'week' && handleWeekChange(e)) return true;
  if (e.target.id === 'baseline-selector') {
    state.selectedBaselineId = e.target.value;
    await rerender();
    return true;
  }
  if (e.target.id === 'approve-confirm-checkbox') {
    const btn = document.getElementById('approve-seal-btn');
    if (btn) btn.disabled = !e.target.checked;
    return true;
  }
  if (e.target.classList.contains('exec-status-select')) {
    const card = e.target.closest('.block-item');
    const reasonInput = card?.querySelector('.exec-reason-input');
    if (reasonInput) {
      const isMissed = e.target.value === 'missed_with_reason';
      reasonInput.classList.toggle('reason-required', isMissed);
      reasonInput.placeholder = isMissed ? 'Motivo obligatorio...' : 'Motivo opcional...';
    }
    return true;
  }
  return false;
}

export async function handlePlanSubmit(form, rerender, onDraftChange) {
  if (state.planSubMode === 'week' && (await handleWeekSubmit(form, rerender))) return true;
  const fd = new FormData(form);
  if (form.id === 'revision-form') {
    await apiFetch(`/api/planning/baselines/${encodeURIComponent(state.selectedBaselineId)}/revisions`, {
      method: 'POST',
      body: JSON.stringify({
        originalBlockId: fd.get('originalBlockId'),
        changeType: 'reschedule',
        newWindow: {
          dayOfWeek: Number(fd.get('newDayOfWeek')),
          startHour: Number(fd.get('newStartHour')),
          endHour: Number(fd.get('newEndHour')),
        },
        reason: fd.get('reason'),
        authorizedBy: 'user',
      }),
    });
    showToast('Reprogramación registrada sin alterar la baseline original.', { type: 'ok' });
    await rerender();
    return true;
  }

  if (form.id === 'saturday-prepare-form') {
    const refDate = todayLocalIso(state.health?.timezone);
    const readiness = await apiFetch(`/api/system/readiness?referenceDate=${encodeURIComponent(refDate)}`).catch(() => state.readiness);
    state.readiness = readiness;
    if (readiness && !readiness.canGenerateBasicWeeklyAgenda) {
      const missingLabels = readiness.requiredMissing.map((m) => m.area).join(', ');
      showToast(`Advertencia: faltan datos (${missingLabels}). Se intentará generar el borrador de todos modos.`, { type: 'info' });
    }

    const exerciseScheduleRequests = [];
    document.querySelectorAll('.sat-ex-check:checked').forEach((chk) => {
      const exId = chk.dataset.exId;
      const daysStr = document.querySelector(`.sat-ex-days[data-ex-id="${exId}"]`)?.value || '';
      const daysOfWeek = daysStr
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .map(Number)
        .filter((n) => Number.isInteger(n) && n >= 0 && n <= 6);
      const preferredStartHour = Number(document.querySelector(`.sat-ex-hour[data-ex-id="${exId}"]`)?.value ?? 7);
      const durationMinutes = Number(document.querySelector(`.sat-ex-dur[data-ex-id="${exId}"]`)?.value ?? 30);
      exerciseScheduleRequests.push({ exerciseId: exId, daysOfWeek, preferredStartHour, durationMinutes });
    });

    const review = await apiFetch('/api/planning/saturday/prepare', {
      method: 'POST',
      body: JSON.stringify({
        nextWeekStartDate: fd.get('nextWeekStartDate'),
        weeklyGroceryBudget: Number(fd.get('weeklyGroceryBudget') || 0),
        previousBaselineId: fd.get('previousBaselineId') || null,
        exerciseScheduleRequests,
      }),
    });
    state.saturdayReview = review;
    onDraftChange?.();
    showToast('Borrador semanal del sábado generado.', { type: 'ok' });
    await rerender();
    return true;
  }

  return false;
}
