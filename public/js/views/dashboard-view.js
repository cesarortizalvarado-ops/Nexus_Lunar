import { apiFetch, DAY_NAMES, escapeHtml, showToast, todayLocalIso } from '../api.js';
import {
  renderHabitsMoodHeatmap,
  renderMoodEnergySparkline,
  renderProgressBarSvg,
} from '../charts-svg.js';
import { state } from '../state.js';
import { humanizeDomain, humanizeStatus, isEnoughData } from '../human-labels.js';

const MONTH_NAMES = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre',
];

const MOOD_LABELS = [
  ['great', 'Excelente'],
  ['good', 'Bien'],
  ['calm', 'Tranquilo'],
  ['focused', 'Enfocado'],
  ['neutral', 'Neutral'],
  ['tired', 'Cansado'],
  ['stressed', 'Estresado'],
  ['anxious', 'Ansioso'],
  ['low', 'Bajo'],
  ['very_low', 'Muy bajo'],
];

const CALENDAR_TYPE_LABELS = {
  important_date: 'Fecha importante',
  recurring_payment: 'Pago recurrente',
  financial_commitment: 'Compromiso económico',
  calendar_event: 'Evento',
  time_commitment: 'Compromiso horario',
  weekly_baseline: 'Semana sellada',
};

function subtractDaysIso(dateStr, days) {
  const [y, m, d] = String(dateStr).split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d - days));
  return dt.toISOString().slice(0, 10);
}

function renderDayInspectorHtml(dailyMatrix, selectedDate) {
  if (!selectedDate) {
    return '<div class="day-inspector"><small style="color:var(--text-secondary);">Haz clic en cualquier celda del mapa de calor para inspeccionar hábitos fallados, estado de ánimo, disparadores y notas de ese día.</small></div>';
  }
  const day = dailyMatrix.find((d) => d.date === selectedDate);
  if (!day) {
    return '<div class="day-inspector"><small>Día fuera del rango actual.</small></div>';
  }

  return `
    <div class="day-inspector" id="dash-day-inspector">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
        <strong>Inspector del día · <span class="mono">${escapeHtml(day.date)}</span> (${escapeHtml(DAY_NAMES[day.dayOfWeek] || '')})</strong>
        <span class="badge">Completados: ${day.habits.completed} · Fallados: ${day.habits.missed + day.habits.skipped} · Sin confirmar: ${day.habits.unknown}</span>
      </div>
      ${
        day.mood
          ? `
        <div style="font-size:13px;">
          Ánimo: <strong>${escapeHtml(day.mood.mood_score)}/5</strong> (${escapeHtml(day.mood.mood_label)}) ·
          Energía: <strong>${escapeHtml(day.mood.energy_level)}/5</strong> ·
          Estrés: <strong>${escapeHtml(day.mood.stress_level)}/5</strong>
          ${day.mood.triggers?.length ? `<div style="margin-top:4px;">Disparadores: ${day.mood.triggers.map((t) => `<span class="badge">${escapeHtml(t)}</span>`).join(' ')}</div>` : ''}
          ${day.mood.notes ? `<div style="margin-top:4px;color:var(--text-secondary);">Nota: ${escapeHtml(day.mood.notes)}</div>` : ''}
        </div>
      `
          : '<small style="color:var(--text-secondary);">Sin check-in emocional registrado para este día.</small>'
      }
      ${
        day.failures?.length
          ? `
        <div class="list-stack">
          ${day.failures
            .map(
              (f) => `
            <div class="alert-banner warn">
              <span><strong>${escapeHtml(f.habitName)}</strong> (${escapeHtml(humanizeStatus(f.status))})</span>
              <small>${escapeHtml(f.notes || 'Sin nota registrada')}</small>
            </div>
          `
            )
            .join('')}
        </div>
      `
          : '<small style="color:var(--text-secondary);">Sin fallos registrados en este día.</small>'
      }
    </div>
  `;
}

function renderCalendarGrid(calendar) {
  const days = calendar.days || [];
  if (!days.length) return '';
  const weekStart = state.weekStartDay === 0 ? 0 : 1;
  const firstDow = days[0].dayOfWeek ?? 0;
  const padCount = weekStart === 1 ? (firstDow - 1 + 7) % 7 : firstDow;
  const orderedHeaders = weekStart === 1 ? [1, 2, 3, 4, 5, 6, 0].map((i) => DAY_NAMES[i]) : DAY_NAMES;
  const pads = Array.from({ length: padCount }, () => '<div class="cal-day-cell pad" aria-hidden="true"></div>').join('');

  const cells = days
    .map((d) => {
      const isSelected = d.date === state.selectedCalendarDate;
      const tags = (d.items || [])
        .slice(0, 3)
        .map((it) => {
          const paidCls = it.type === 'recurring_payment' && it.metadata?.paid ? 'paid' : '';
          const suffix =
            it.type === 'important_date' && it.metadata?.turnsAge !== undefined
              ? ` (${it.metadata.turnsAge}a)`
              : it.type === 'recurring_payment'
              ? ` $${it.metadata.amount}`
              : '';
          return `<div class="cal-tag type-${escapeHtml(it.type)} ${paidCls}" title="${escapeHtml(it.title + suffix)}">${escapeHtml(it.title + suffix)}</div>`;
        })
        .join('');
      const moreCount = (d.items?.length ?? 0) - 3;
      return `
        <button type="button" class="cal-day-cell ${d.isSaturday ? 'is-saturday' : ''} ${isSelected ? 'selected' : ''}" data-calendar-date="${escapeHtml(d.date)}">
          <div class="cal-day-top">
            <strong class="mono">${escapeHtml(String(d.dayOfMonth).padStart(2, '0'))}</strong>
            ${d.isSaturday ? '<span class="badge badge-warn">Sáb</span>' : ''}
          </div>
          <div class="cal-tag-list">
            ${tags}
            ${moreCount > 0 ? `<small style="font-size:10px;color:var(--text-muted);">+${moreCount} más</small>` : ''}
          </div>
        </button>
      `;
    })
    .join('');

  return `
    <div class="cal-weekdays" aria-hidden="true">
      ${orderedHeaders.map((name) => `<div class="cal-weekday-head">${escapeHtml(name.slice(0, 3))}</div>`).join('')}
    </div>
    <div class="cal-month-grid">${pads}${cells}</div>
  `;
}

function renderCalendarInspectorHtml(calendar, selectedDate) {
  if (!selectedDate) {
    return '<div class="day-inspector"><small style="color:var(--text-secondary);">Haz clic en cualquier fecha del calendario mensual para inspeccionar cumpleaños, pagos, eventos y bloques de ese día.</small></div>';
  }
  const day = (calendar.days || []).find((d) => d.date === selectedDate);
  if (!day) {
    return '<div class="day-inspector"><small>Fecha fuera del mes mostrado.</small></div>';
  }
  return `
    <div class="day-inspector" id="dash-calendar-inspector">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
        <strong>Detalle del <span class="mono">${escapeHtml(day.date)}</span> (${escapeHtml(DAY_NAMES[day.dayOfWeek] || '')})</strong>
        ${day.isSaturday ? '<span class="badge badge-warn">Día de Ritual Semanal del Sábado</span>' : ''}
      </div>
      ${
        day.items.length > 0
          ? `
        <div class="list-stack">
          ${day.items
            .map((item) => {
              const typeLabel = CALENDAR_TYPE_LABELS[item.type] || item.type;
              let detail = '';
              if (item.type === 'important_date' && item.metadata?.turnsAge !== undefined) {
                detail = `Cumple ${item.metadata.turnsAge} años`;
              } else if (item.type === 'recurring_payment') {
                detail = `$${item.metadata.amount} (${item.metadata.frequency}) · ${item.metadata.paid ? 'Pagado' : 'Pendiente'}`;
              } else if (item.type === 'calendar_event' && item.metadata?.startTime) {
                detail = `${item.metadata.startTime}–${item.metadata.endTime || ''}`;
              } else if (item.type === 'weekly_baseline') {
                detail = item.metadata.approvedAt ? `Aprobada el ${String(item.metadata.approvedAt).slice(0, 10)}` : 'Aprobada';
              }
              return `
                <div class="list-row">
                  <span><strong>${escapeHtml(item.title)}</strong>${detail ? ` <small style="color:var(--text-secondary);">· ${escapeHtml(detail)}</small>` : ''}</span>
                  <span class="badge ${item.metadata?.paid === false ? 'badge-warn' : 'badge-accent'}">${escapeHtml(typeLabel)}</span>
                </div>
              `;
            })
            .join('')}
        </div>
      `
          : '<small style="color:var(--text-secondary);">Sin eventos, cumpleaños o pagos programados en esta fecha.</small>'
      }
    </div>
  `;
}

const FREQ_SHORT = { weekly: 'sem', biweekly: 'quinc', monthly: 'mes', annual: 'año' };

function formatGoalResourceSummary(goal) {
  const ri = goal.resourceImpact;
  if (!ri) return 'Sin impacto de recursos configurado';
  const parts = [];
  if (ri.financial?.periodicContribution) {
    const freqLabel = FREQ_SHORT[ri.financial.frequency || 'biweekly'] || ri.financial.frequency;
    parts.push(`$${ri.financial.periodicContribution}/${freqLabel}${ri.financial.targetAmount ? ` (meta $${ri.financial.targetAmount})` : ''}`);
  }
  if (ri.time?.weeklyHoursRequired) {
    parts.push(`${ri.time.weeklyHoursRequired} h/sem`);
  }
  if (ri.health?.metricType) {
    const label = ri.health.metricType === 'weight_kg' ? 'Peso objetivo' : ri.health.metricType;
    parts.push(`${label}: ${ri.health.targetMetric ?? '-'} kg (${ri.health.weeklyTargetDelta ?? 0} kg/sem)`);
  }
  return parts.join(' · ') || 'Impacto configurado';
}

function renderCrisisBannerIfAny() {
  if (!state.lastCrisisAlert) return '';
  return `
    <div class="alert-banner err" style="margin-bottom:14px;flex-direction:column;align-items:flex-start;">
      <div style="display:flex;width:100%;justify-content:space-between;align-items:center;gap:8px;">
        <strong>Apoyo Inmediato y Líneas de Ayuda</strong>
        <button type="button" class="btn btn-secondary btn-sm" id="dismiss-crisis-alert-btn">Cerrar aviso</button>
      </div>
      <div style="white-space:pre-line;font-size:13px;">${escapeHtml(state.lastCrisisAlert.message)}</div>
    </div>
  `;
}

function renderProactiveReadinessCard(readiness) {
  if (!readiness) return '';
  const req = readiness.requiredMissing || [];
  const rec = readiness.recommendedMissing || [];
  const stress = readiness.stressAlert;
  const ant = readiness.antExpenseAlert;
  const extraProactive = (readiness.proactiveAlerts || []).filter(
    (a) => a.kind !== 'stress' && a.kind !== 'ant_expense'
  );

  const hasAnything =
    req.length > 0 || rec.length > 0 || Boolean(stress?.detected) || Boolean(ant?.detected) || extraProactive.length > 0;
  if (!hasAnything) {
    return `
      <article class="card">
        <div class="card-head">
          <div>
            <h2>Asistente Determinista Proactivo</h2>
            <small>Opera autónomamente sin IA ni apps externas</small>
          </div>
          <span class="badge badge-ok">Listo para Agenda Semanal</span>
        </div>
        <div class="alert-banner ok"><span>${escapeHtml(readiness.proactivePrompt)}</span></div>
      </article>
    `;
  }

  return `
    <article class="card">
      <div class="card-head">
        <div>
          <h2>Asistente Determinista — Señalización y Alertas</h2>
          <small>Funciona sin IA: los puntos con <span class="required-asterisk">*</span> señalan información faltante recomendada (no bloqueante)</small>
        </div>
        <span class="badge ${req.length > 0 ? 'badge-err' : 'badge-warn'}">
          ${req.length > 0 ? `${req.length} obligatorio(s) faltante(s)` : `${rec.length} recomendado(s)`}
        </span>
      </div>

      ${
        req.length > 0
          ? `
        <div class="missing-field-card" style="margin-bottom:10px;">
          <strong>Información obligatoria faltante (<span class="required-asterisk">*</span>) para la agenda semanal:</strong>
          <div class="list-stack">
            ${req
              .map(
                (item) => `
              <div class="list-row">
                <div>
                  <strong style="color:var(--coral);"><span class="required-asterisk">*</span> ${escapeHtml(item.area)}</strong>
                  <div style="font-size:12px;color:var(--text-secondary);">${escapeHtml(item.message)}</div>
                </div>
                <div style="display:flex;gap:6px;flex-shrink:0;">
                  ${
                    item.quickAction === 'seed_starter'
                      ? '<button type="button" class="btn btn-primary btn-sm" id="dash-seed-starter-btn">Cargar Semilla MX</button>'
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
      `
          : ''
      }

      ${
        rec.length > 0
          ? `
        <div class="list-stack" style="margin-bottom:10px;">
          ${rec
            .map(
              (item) => `
            <div class="alert-banner warn">
              <span><strong>${escapeHtml(item.area)}:</strong> ${escapeHtml(item.message)}</span>
              <button type="button" class="btn btn-secondary btn-sm" data-jump-view="${escapeHtml(item.targetView)}">Ir</button>
            </div>
          `
            )
            .join('')}
        </div>
      `
          : ''
      }

      ${
        stress?.detected
          ? `
        <div class="alert-banner err" style="margin-bottom:10px;flex-direction:column;align-items:flex-start;">
          <strong>Detector de Estrés (${escapeHtml(stress.maxStressLevel)}/5 el ${escapeHtml(stress.latestEntryDate)}):</strong>
          <span>${escapeHtml(stress.message)}</span>
          ${
            stress.recommendedExercises?.length
              ? `<small>Ejercicios sugeridos: ${stress.recommendedExercises.map((e) => `${escapeHtml(e.name)} (${e.defaultDurationMinutes} min)`).join(' · ')}</small>`
              : ''
          }
          ${
            stress.recommendedDocs?.length
              ? `<small>Guías en Bibliotecas: ${stress.recommendedDocs.map((d) => escapeHtml(d.title)).join(', ')}</small>`
              : ''
          }
        </div>
      `
          : ''
      }

      ${
        ant?.detected
          ? `
        <div class="alert-banner warn" style="flex-direction:column;align-items:flex-start;margin-bottom:8px;">
          <strong>Detector de Gastos Hormiga / Fugas de Dinero:</strong>
          <span>${escapeHtml(ant.message)}</span>
          <small>Categorías detectadas: ${ant.categories.map((c) => `${escapeHtml(c.category)}: ${c.count} veces ($${c.total})`).join(' · ')}</small>
        </div>
      `
          : ''
      }

      ${extraProactive
        .map(
          (al) => `
        <div class="alert-banner ${al.severity === 'err' ? 'err' : 'warn'}" style="margin-top:6px;">
          <span>${escapeHtml(al.message)}</span>
          <button type="button" class="btn btn-secondary btn-sm" data-jump-view="${escapeHtml(al.targetView || 'dashboard')}">Revisar</button>
        </div>
      `
        )
        .join('')}
    </article>
  `;
}

export async function renderDashboardView(contentEl) {
  const refDate = todayLocalIso(state.health?.timezone);
  const fromDate = subtractDaysIso(refDate, Math.max(1, state.habitsMoodDays - 1));

  const [habitsMood, projectsGoals, calendar, readiness, inboxItems, morningReview, pendingTasks, allHabits, todayBrief] = await Promise.all([
    apiFetch(`/api/dashboard/habits-mood?from=${encodeURIComponent(fromDate)}&to=${encodeURIComponent(refDate)}`),
    apiFetch(`/api/dashboard/projects-goals?referenceDate=${encodeURIComponent(refDate)}`),
    apiFetch(`/api/dashboard/calendar?year=${state.calendarYear}&month=${state.calendarMonth}`),
    apiFetch(`/api/system/readiness?referenceDate=${encodeURIComponent(refDate)}`).catch(() => null),
    apiFetch('/api/inbox?status=PENDING').catch(() => []),
    apiFetch('/api/ai/morning-review').catch(() => []),
    apiFetch('/api/tasks?status=PENDING').catch(() => []),
    apiFetch('/api/habits').catch(() => []),
    // V-4: resumen del día calculado por Nexus (paso 10), sin esperar a la IA
    apiFetch(`/api/morning/brief?date=${encodeURIComponent(refDate)}`).catch(() => null),
  ]);

  state.dashHabitsMood = habitsMood;
  state.dashProjectsGoals = projectsGoals;
  state.dashCalendar = calendar;
  state.readiness = readiness;
  state.inboxItems = Array.isArray(inboxItems) ? inboxItems : [];
  state.morningReview = Array.isArray(morningReview) ? morningReview : [];
  const todayTasks = Array.isArray(pendingTasks) ? pendingTasks : [];
  const activeHabits = Array.isArray(allHabits) ? allHabits.filter((h) => h.status === 'ACTIVE') : [];

  if (!state.selectedHeatmapDate || !(habitsMood.dailyMatrix || []).some((d) => d.date === state.selectedHeatmapDate)) {
    state.selectedHeatmapDate = refDate;
  }
  if (!state.selectedCalendarDate || !(calendar.days || []).some((d) => d.date === state.selectedCalendarDate)) {
    state.selectedCalendarDate = (calendar.days || []).find((d) => d.date === refDate)?.date || calendar.days?.[0]?.date || null;
  }

  const moodSum = habitsMood.moodSummary || {};
  const pgSum = projectsGoals.summary || {};
  const currencies = Object.values(projectsGoals.financeSummary?.currencies || {});
  const matrix = habitsMood.dailyMatrix || [];
  const todayMood = matrix.find((d) => d.date === refDate)?.mood || null;
  const feasibility = projectsGoals.feasibility;
  const todayCalItems = (calendar.days || []).find((d) => d.date === refDate)?.items || [];

  const showWellbeing = state.dashboardSection === 'all' || state.dashboardSection === 'wellbeing';
  const showProjects = state.dashboardSection === 'all' || state.dashboardSection === 'projects';
  const showCalendar = state.dashboardSection === 'all' || state.dashboardSection === 'calendar';

  contentEl.innerHTML = `
    <section class="notion-page-hero">
      <div class="notion-hero-title">
        <div class="notion-hero-icon" aria-hidden="true">◐</div>
        <div>
          <h2>Hoy · <span class="mono">${escapeHtml(refDate)}</span></h2>
          <p>Tu resumen accionable del día: qué toca hoy, ritual matutino y nocturno, inbox y alertas reales.</p>
        </div>
      </div>
      <span class="badge ${todayTasks.length > 0 ? 'badge-accent' : 'badge-ok'}">${todayTasks.length} tarea(s) abierta(s)</span>
    </section>

    <div class="subtabs" role="tablist" aria-label="Secciones de Inicio">
      <button type="button" class="subtab ${state.dashboardSection === 'all' ? 'active' : ''}" data-dash-section="all">Hoy y Panorama</button>
      <button type="button" class="subtab ${state.dashboardSection === 'wellbeing' ? 'active' : ''}" data-dash-section="wellbeing">Hábitos y Emociones</button>
      <button type="button" class="subtab ${state.dashboardSection === 'projects' ? 'active' : ''}" data-dash-section="projects">Proyectos, Metas y Factibilidad</button>
      <button type="button" class="subtab ${state.dashboardSection === 'calendar' ? 'active' : ''}" data-dash-section="calendar">Calendario Mensual</button>
    </div>

    ${renderCrisisBannerIfAny()}

    <article class="card notion-page today-brief" aria-labelledby="today-brief-title">
      <div class="card-head">
        <div>
          <h3 id="today-brief-title">☀️ Tu día</h3>
          <small>Calculado por Nexus con tu semana aprobada y los ajustes de anoche</small>
        </div>
        <button type="button" class="btn btn-secondary btn-sm" data-jump-view="plan">Ver la semana</button>
      </div>
      ${
        todayBrief?.texto
          ? `<pre>${escapeHtml(todayBrief.texto)}</pre>`
          : '<p class="muted">Todavía no hay una semana aprobada para hoy. Ármala y apruébala en Plan → Semana.</p>'
      }
    </article>

    <article class="card notion-page">
      <div class="card-head">
        <div>
          <h3>🗂️ Resultados de tareas de fondo (${state.morningReview.length})</h3>
          <small>Análisis ejecutados en horarios muertos mientras no usabas tu equipo; acepta o descarta en un clic</small>
        </div>
        ${
          state.morningReview.length > 0
            ? '<span class="badge badge-accent">Pendiente de revisar</span>'
            : '<button type="button" class="btn btn-secondary btn-sm" data-jump-view="system">Ir a Cola Nocturna</button>'
        }
      </div>
      <div class="list-stack">
        ${
          state.morningReview.length > 0
            ? state.morningReview
                .map(
                  (rev) => `
            <div class="panel-elevated">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
                <strong>${escapeHtml(rev.title)}</strong>
                <div style="display:flex;gap:6px;">
                  <button type="button" class="btn btn-primary btn-sm" data-morning-resolve="${escapeHtml(rev.id)}" data-morning-action="ACCEPTED">✓ Aceptar</button>
                  <button type="button" class="btn btn-secondary btn-sm" data-morning-resolve="${escapeHtml(rev.id)}" data-morning-action="DISMISSED">Descartar</button>
                </div>
              </div>
              <p style="margin:6px 0 0;font-size:13px;color:var(--text-secondary);">${escapeHtml(String(rev.resultText || '').slice(0, 260))}</p>
            </div>
          `
                )
                .join('')
            : '<small style="color:var(--text-secondary);">Sin resultados nocturnos pendientes. Programa o ejecuta una tarea de prueba desde Ajustes → Cola de IA.</small>'
        }
      </div>
    </article>

    <div class="grid-2">
      <article class="card notion-page">
        <div class="card-head">
          <div>
            <h3>🌙 Ritual Nocturno y Checklist de Hoy</h3>
            <small>Valida en un clic tus hábitos y tareas pendientes o dicta el resumen por voz</small>
          </div>
          <button type="button" class="btn btn-secondary btn-sm" data-jump-view="plan">Ver Agenda</button>
        </div>
        <div class="list-stack">
          ${todayHabitsOrTasksList(activeHabits, todayTasks)}
          ${
            todayCalItems.length > 0
              ? `
            <div style="margin-top:6px;padding-top:6px;border-top:1px dashed var(--border);">
              <small style="color:var(--text-secondary);">Eventos / pagos de hoy:</small>
              ${todayCalItems.map((it) => `<div class="list-row" style="margin-top:4px;"><span>${escapeHtml(it.title)}</span><span class="badge">${escapeHtml(CALENDAR_TYPE_LABELS[it.type] || 'Hoy')}</span></div>`).join('')}
            </div>
          `
              : ''
          }
        </div>
      </article>

      <article class="card">
        <div class="card-head">
          <div>
            <h3>📥 Bandeja de Entrada rápida (Inbox)</h3>
            <small>Captura cualquier idea, gasto o pendiente al vuelo antes de enviarlo a su área</small>
          </div>
          <span class="badge ${state.inboxItems.length > 0 ? 'badge-accent' : 'badge-ok'}">${state.inboxItems.length} pendiente(s)</span>
        </div>
        <form id="dash-inbox-form" class="field-row" style="align-items:end;margin-bottom:10px;">
          <label class="field" style="flex:1;"><span>Captura rápida</span><input type="text" name="content" required placeholder="Ej. Comprar bomba de agua o repasar unidad 3..."></label>
          <label class="field" style="min-width:140px;"><span>Área</span>
            <select name="suggestedArea">
              <option value="general">General</option>
              <option value="finance">Finanzas</option>
              <option value="nutrition">Nutrición</option>
              <option value="health">Salud Física</option>
              <option value="learning">Aprendizaje</option>
              <option value="home_logistics">Hogar</option>
              <option value="creative">Creativo</option>
            </select>
          </label>
          <button type="submit" class="btn btn-primary btn-sm">Capturar</button>
        </form>
        <div class="list-stack">
          ${
            state.inboxItems.length > 0
              ? state.inboxItems
                  .slice(0, 5)
                  .map(
                    (item) => `
                <div class="notion-check-row">
                  <button type="button" class="notion-checkbox" data-inbox-archive="${escapeHtml(item.id)}" title="Marcar procesado"> </button>
                  <div class="notion-check-body">
                    <strong>${escapeHtml(item.content)}</strong>
                    <small>${escapeHtml(humanizeDomain(item.suggestedArea))}</small>
                  </div>
                  <button type="button" class="btn btn-secondary btn-sm" data-inbox-to-task="${escapeHtml(item.id)}">→ A Tarea</button>
                </div>
              `
                  )
                  .join('')
              : '<small style="color:var(--text-secondary);">Bandeja limpia. Lo que captures por texto, voz o móvil aparecerá aquí.</small>'
          }
        </div>
      </article>
    </div>

    ${renderProactiveReadinessCard(readiness)}

    <div class="stats-grid">
      <div class="stat-box">
        <span>ÁNIMO PROMEDIO (${state.habitsMoodDays}D)</span>
        <strong>${isEnoughData(moodSum.entriesCount, 1) && moodSum.averageMood !== null ? `${escapeHtml(moodSum.averageMood)}/5` : 'Sin datos'}</strong>
        <small>${moodSum.entriesCount ?? 0} registros${isEnoughData(moodSum.entriesCount, 3) ? ` · Energía ${moodSum.averageEnergy ?? '-'} · Estrés ${moodSum.averageStress ?? '-'}` : ' · Pocos datos para tendencia'}</small>
      </div>
      <div class="stat-box">
        <span>METAS / PROYECTOS</span>
        <strong>${pgSum.activeGoals ?? 0} / ${pgSum.activeProjects ?? 0}</strong>
        <small>Pendientes: ${pgSum.pendingTasks ?? 0} · Completadas: ${pgSum.completedTasks ?? 0} · Bloqueadas: ${pgSum.blockedTasks ?? 0}</small>
      </div>
      <div class="stat-box">
        <span>DISPONIBLE EN FINANZAS</span>
        <strong>${currencies.length > 0 ? `$${escapeHtml(currencies[0].available_money)} ${escapeHtml(currencies[0].currency)}` : 'Sin cuentas'}</strong>
        <small>${currencies.length > 0 ? `Saldo calculado: $${escapeHtml(currencies[0].calculated_balance)}` : 'Agrega una cuenta en Finanzas'}</small>
      </div>
      <div class="stat-box">
        <span>CALENDARIO DEL MES</span>
        <strong>${calendar.totalItems ?? 0} elementos</strong>
        <small>${escapeHtml(MONTH_NAMES[(calendar.month || 1) - 1])} ${escapeHtml(calendar.year)}</small>
      </div>
    </div>

    ${
      showWellbeing
        ? `
      <article class="card">
        <div class="card-head">
          <div>
            <h2>Check-in Matutino + Hábitos</h2>
            <small>Rango ${escapeHtml(habitsMood.period?.from || '')} a ${escapeHtml(habitsMood.period?.to || '')}</small>
          </div>
          <label class="field" style="min-width:175px;">
            <span>Ventana temporal</span>
            <select id="dash-range-select">
              <option value="14" ${state.habitsMoodDays === 14 ? 'selected' : ''}>Últimos 14 días</option>
              <option value="30" ${state.habitsMoodDays === 30 ? 'selected' : ''}>Últimos 30 días</option>
              <option value="60" ${state.habitsMoodDays === 60 ? 'selected' : ''}>Últimos 60 días</option>
            </select>
          </label>
        </div>

        ${
          todayMood && !state.showMoodForm
            ? `
          <div class="alert-banner ok" style="margin-bottom:14px;">
            <span>✓ <strong>Check-in de hoy listo:</strong> Ánimo ${escapeHtml(todayMood.mood_score)}/5 · Energía ${escapeHtml(todayMood.energy_level)}/5 · Estrés ${escapeHtml(todayMood.stress_level)}/5</span>
            <button type="button" class="btn btn-secondary btn-sm" id="dash-toggle-mood-form">Editar check-in</button>
          </div>
        `
            : `
          <form id="dash-mood-checkin-form" class="panel-elevated" style="margin-bottom:14px;">
            <div class="field-row">
              <label class="field"><span>Fecha</span><input type="date" name="entry_date" value="${escapeHtml(refDate)}" required></label>
              <label class="field"><span>Ánimo (1–5)</span><input type="number" name="mood_score" min="1" max="5" value="${todayMood?.mood_score ?? ''}" placeholder="1–5" required></label>
              <label class="field"><span>Energía (1–5)</span><input type="number" name="energy_level" min="1" max="5" value="${todayMood?.energy_level ?? ''}" placeholder="1–5" required></label>
              <label class="field"><span>Estrés (1–5)</span><input type="number" name="stress_level" min="1" max="5" value="${todayMood?.stress_level ?? ''}" placeholder="1–5" required></label>
              <label class="field"><span>Horas de sueño</span><input type="number" name="sleep_hours" min="0" max="24" step="0.5" placeholder="Ej. 7.5"></label>
            </div>
            <div class="field-row" style="margin-top:10px;align-items:end;">
              <label class="field"><span>Estado</span>
                <select name="mood_label">
                  <option value="" ${!todayMood?.mood_label ? 'selected' : ''}>Selecciona cómo te sientes...</option>
                  ${MOOD_LABELS.map(([val, lbl]) => `<option value="${val}" ${todayMood?.mood_label === val ? 'selected' : ''}>${escapeHtml(lbl)}</option>`).join('')}
                </select>
              </label>
              <label class="field"><span>Disparadores (coma)</span><input type="text" name="triggers" value="${escapeHtml((todayMood?.triggers || []).join(', '))}" placeholder="sueño, ejercicio, trabajo"></label>
              <label class="field"><span>Nota breve</span><input type="text" name="notes" value="${escapeHtml(todayMood?.notes ?? '')}" placeholder="Cómo despertaste o dormiste hoy..."></label>
              <button type="submit" class="btn btn-primary btn-sm">Guardar Check-in</button>
              ${todayMood ? '<button type="button" class="btn btn-secondary btn-sm" id="dash-cancel-mood-form">Colapsar</button>' : ''}
            </div>
          </form>
        `
        }

        <div class="grid-2">
          <div>
            <div class="eyebrow" style="margin-bottom:8px;">Heatmap Hábitos + Ánimo (clic en un día)</div>
            ${renderHabitsMoodHeatmap(matrix, { selectedDate: state.selectedHeatmapDate })}
          </div>
          <div>
            <div class="eyebrow" style="margin-bottom:8px;">Tendencia Ánimo (violeta) vs Energía (esmeralda)</div>
            ${renderMoodEnergySparkline(matrix)}
          </div>
        </div>

        ${renderDayInspectorHtml(matrix, state.selectedHeatmapDate)}

        <div class="table-wrap" style="margin-top:14px;">
          <table>
            <thead>
              <tr><th>Hábito</th><th>Racha actual</th><th>Mejor racha</th><th>Cumplimiento</th><th>Sin confirmar</th><th>Fallos</th></tr>
            </thead>
            <tbody>
              ${(habitsMood.habitsSummary || [])
                .map(
                  (h) => `
                <tr>
                  <td><strong>${escapeHtml(h.name)}</strong></td>
                  <td class="mono">${escapeHtml(h.currentStreak)}</td>
                  <td class="mono">${escapeHtml(h.bestStreak)}</td>
                  <td class="mono">${h.completionRateOfKnown !== null ? `${Math.round(h.completionRateOfKnown * 100)}%` : 'Sin datos'}</td>
                  <td class="mono">${escapeHtml(h.counts?.UNKNOWN ?? 0)}</td>
                  <td class="mono">${escapeHtml((h.counts?.MISSED ?? 0) + (h.counts?.SKIPPED ?? 0))}</td>
                </tr>
              `
                )
                .join('') || '<tr><td colspan="6">Sin hábitos activos registrados.</td></tr>'}
            </tbody>
          </table>
        </div>
      </article>
    `
        : ''
    }

    ${
      showProjects
        ? `
      <article class="card">
        <div class="card-head">
          <div>
            <h2>Avance de Proyectos, Metas y Factibilidad</h2>
            <small>Cálculo determinista exacto basado en tareas y recursos reales</small>
          </div>
          ${
            feasibility
              ? `<span class="badge ${feasibility.feasible !== false ? 'badge-ok' : 'badge-err'}">${feasibility.feasible !== false ? 'Plan viable' : 'Colisión detectada'}</span>`
              : '<span class="badge">Configura tu perfil en Salud Física para evaluar</span>'
          }
        </div>

        ${
          feasibility
            ? `
          <div class="alert-banner ${feasibility.feasible !== false ? 'ok' : 'err'}" style="margin-bottom:14px;">
            <span>
              ${
                feasibility.feasible !== false
                  ? (feasibility.totals?.weeklyHoursRequired ?? 0) === 0 && (feasibility.totals?.biweeklyContributionRequired ?? 0) === 0
                    ? 'Metas viables: sin carga adicional de horas o dinero configurada todavía.'
                    : `Metas viables: carga ${feasibility.totals?.weeklyHoursRequired ?? 0} h/sem y $${feasibility.totals?.biweeklyContributionRequired ?? 0} quincenales.`
                  : `Colisión de recursos: ${(feasibility.conflicts || []).map((c) => c.message || c.type).join(' · ') || 'Tus metas actuales superan tu capacidad disponible.'}`
              }
            </span>
          </div>
        `
            : ''
        }

        <div class="grid-2">
          <div>
            <div class="eyebrow" style="margin-bottom:8px;">Proyectos Activos (${projectsGoals.projects?.length ?? 0})</div>
            <div class="list-stack">
              ${(projectsGoals.projects || [])
                .map((p) => {
                  const hasTasks = p.total_active_tasks > 0;
                  const ratioLabel = hasTasks ? `${Math.round((p.task_completion_ratio ?? 0) * 100)}%` : 'Sin tareas';
                  return `
                  <div class="panel-elevated">
                    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:6px;">
                      <strong>${escapeHtml(p.name)}</strong>
                      <div style="display:flex;gap:6px;">
                        ${p.overdueTasksCount > 0 ? `<span class="badge badge-err">${p.overdueTasksCount} vencidas</span>` : ''}
                        <span class="badge">${escapeHtml(p.completed_tasks)}/${escapeHtml(p.total_active_tasks)} tareas</span>
                      </div>
                    </div>
                    ${renderProgressBarSvg(hasTasks ? p.task_completion_ratio : null, ratioLabel)}
                    ${!hasTasks ? '<small style="color:var(--text-secondary);">Este proyecto aún no tiene tareas activas asignadas.</small>' : ''}
                  </div>
                `;
                })
                .join('') || '<small style="color:var(--text-secondary);">Sin proyectos activos.</small>'}
            </div>
          </div>

          <div>
            <div class="eyebrow" style="margin-bottom:8px;">Metas e Impacto en Recursos (${projectsGoals.goals?.length ?? 0})</div>
            <div class="list-stack">
              ${(projectsGoals.goals || [])
                .map(
                  (g) => `
                <div class="panel-elevated">
                  <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
                    <strong>${escapeHtml(g.name)}</strong>
                    <span class="badge">${escapeHtml(humanizeStatus(g.status))}</span>
                  </div>
                  <small style="color:var(--text-secondary);">${escapeHtml(formatGoalResourceSummary(g))}</small>
                </div>
              `
                )
                .join('') || '<small style="color:var(--text-secondary);">Sin metas registradas.</small>'}
            </div>
          </div>
        </div>
      </article>
    `
        : ''
    }

    ${
      showCalendar
        ? `
      <article class="card">
        <div class="card-head">
          <div>
            <h2>Calendario Mensual — ${escapeHtml(MONTH_NAMES[(calendar.month || 1) - 1])} ${escapeHtml(calendar.year)}</h2>
            <small>Cumpleaños, pagos recurrentes, compromisos, eventos y sábados de revisión</small>
          </div>
          <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
            <button type="button" class="btn btn-secondary btn-sm" id="dash-cal-prev-btn">← Mes anterior</button>
            <button type="button" class="btn btn-secondary btn-sm" id="dash-cal-today-btn">Hoy</button>
            <button type="button" class="btn btn-secondary btn-sm" id="dash-cal-next-btn">Mes siguiente →</button>
          </div>
        </div>

        ${renderCalendarGrid(calendar)}
        ${renderCalendarInspectorHtml(calendar, state.selectedCalendarDate)}
      </article>
    `
        : ''
    }
  `;
}

function todayHabitsOrTasksList(habits, tasks) {
  const habitRows = habits.slice(0, 4).map(
    (h) => `
    <div class="notion-check-row">
      <button type="button" class="notion-checkbox" data-dash-habit-done="${escapeHtml(h.id)}" title="Marcar hábito cumplido hoy"></button>
      <div class="notion-check-body">
        <strong>${escapeHtml(h.name)}</strong>
        <small>Hábito · ${escapeHtml(humanizeDomain(h.category || 'general'))}</small>
      </div>
    </div>
  `
  );
  const taskRows = tasks.slice(0, 4).map(
    (t) => `
    <div class="notion-check-row">
      <button type="button" class="notion-checkbox" data-dash-task-done="${escapeHtml(t.id)}" title="Completar tarea"></button>
      <div class="notion-check-body">
        <strong>${escapeHtml(t.title)}</strong>
        <small>Tarea pendiente${t.due_date ? ` · ${escapeHtml(t.due_date)}` : ''}</small>
      </div>
    </div>
  `
  );
  const combined = [...habitRows, ...taskRows];
  return combined.length > 0
    ? combined.join('')
    : '<small style="color:var(--text-secondary);">Sin hábitos ni tareas pendientes hoy. Puedes capturar pendientes en el Inbox o en Metas y Hábitos.</small>';
}

export async function handleDashboardClick(e, rerender) {
  const secBtn = e.target.closest('[data-dash-section]');
  if (secBtn) {
    state.dashboardSection = secBtn.dataset.dashSection;
    await rerender();
    return true;
  }

  const heatmapCell = e.target.closest('[data-heatmap-date]');
  if (heatmapCell) {
    state.selectedHeatmapDate = heatmapCell.dataset.heatmapDate;
    await rerender();
    return true;
  }

  const calCell = e.target.closest('[data-calendar-date]');
  if (calCell) {
    state.selectedCalendarDate = calCell.dataset.calendarDate;
    await rerender();
    return true;
  }

  if (e.target.id === 'dash-cal-prev-btn') {
    if (state.calendarMonth === 1) {
      state.calendarMonth = 12;
      state.calendarYear -= 1;
    } else {
      state.calendarMonth -= 1;
    }
    state.selectedCalendarDate = null;
    await rerender();
    return true;
  }

  if (e.target.id === 'dash-cal-next-btn') {
    if (state.calendarMonth === 12) {
      state.calendarMonth = 1;
      state.calendarYear += 1;
    } else {
      state.calendarMonth += 1;
    }
    state.selectedCalendarDate = null;
    await rerender();
    return true;
  }

  if (e.target.id === 'dash-cal-today-btn') {
    const today = todayLocalIso(state.health?.timezone);
    const [y, m] = today.split('-').map(Number);
    state.calendarYear = y;
    state.calendarMonth = m;
    state.selectedCalendarDate = today;
    await rerender();
    return true;
  }

  if (e.target.id === 'dash-seed-starter-btn') {
    const seeded = await apiFetch('/api/knowledge/seed-starter', { method: 'POST' });
    state.seedResult = seeded;
    showToast('Recetario e insumos base MX cargados.', { type: 'ok' });
    await rerender();
    return true;
  }

  const inboxArch = e.target.closest('[data-inbox-archive]');
  if (inboxArch) {
    await apiFetch(`/api/inbox/${encodeURIComponent(inboxArch.dataset.inboxArchive)}/resolve`, {
      method: 'POST',
      body: JSON.stringify({ action: 'ARCHIVE' }),
    });
    showToast('Elemento marcado como atendido en Inbox.', { type: 'ok' });
    await rerender();
    return true;
  }

  const inboxToTask = e.target.closest('[data-inbox-to-task]');
  if (inboxToTask) {
    await apiFetch(`/api/inbox/${encodeURIComponent(inboxToTask.dataset.inboxToTask)}/resolve`, {
      method: 'POST',
      body: JSON.stringify({ action: 'CONVERT_TASK' }),
    });
    showToast('Convertido a tarea pendiente en Metas y Hábitos.', { type: 'ok' });
    await rerender();
    return true;
  }

  const morningBtn = e.target.closest('[data-morning-resolve]');
  if (morningBtn) {
    await apiFetch(`/api/ai/morning-review/${encodeURIComponent(morningBtn.dataset.morningResolve)}/resolve`, {
      method: 'POST',
      body: JSON.stringify({ action: morningBtn.dataset.morningAction }),
    });
    showToast(morningBtn.dataset.morningAction === 'ACCEPTED' ? 'Revisión aceptada.' : 'Revisión descartada.', { type: 'ok' });
    await rerender();
    return true;
  }

  const dashHabitBtn = e.target.closest('[data-dash-habit-done]');
  if (dashHabitBtn) {
    await apiFetch(`/api/habits/${encodeURIComponent(dashHabitBtn.dataset.dashHabitDone)}/occurrences`, {
      method: 'POST',
      body: JSON.stringify({
        scheduled_date: todayLocalIso(state.health?.timezone),
        status: 'COMPLETED',
      }),
    });
    showToast('Hábito marcado hoy.', { type: 'ok' });
    await rerender();
    return true;
  }

  const dashTaskBtn = e.target.closest('[data-dash-task-done]');
  if (dashTaskBtn) {
    await apiFetch(`/api/tasks/${encodeURIComponent(dashTaskBtn.dataset.dashTaskDone)}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status: 'COMPLETED' }),
    });
    showToast('Tarea completada.', { type: 'ok' });
    await rerender();
    return true;
  }

  if (e.target.id === 'dash-toggle-mood-form') {
    state.showMoodForm = true;
    await rerender();
    return true;
  }

  if (e.target.id === 'dash-cancel-mood-form') {
    state.showMoodForm = false;
    await rerender();
    return true;
  }

  if (e.target.id === 'dismiss-crisis-alert-btn') {
    state.lastCrisisAlert = null;
    await rerender();
    return true;
  }

  return false;
}

export async function handleDashboardChange(e, rerender) {
  if (e.target.id === 'dash-range-select') {
    state.habitsMoodDays = Number(e.target.value) || 30;
    await rerender();
    return true;
  }
  return false;
}

export async function handleDashboardSubmit(form, rerender) {
  if (form.id === 'dash-inbox-form') {
    const fd = new FormData(form);
    const res = await apiFetch('/api/inbox', {
      method: 'POST',
      body: JSON.stringify({
        content: fd.get('content'),
        suggestedArea: fd.get('suggestedArea') || 'general',
      }),
    });
    if (res?.crisisAlert) {
      state.lastCrisisAlert = res.crisisAlert;
      showToast('Aviso de apoyo inmediato activado en pantalla.', { type: 'err' });
    } else {
      showToast('Capturado en Bandeja de Entrada.', { type: 'ok' });
    }
    await rerender();
    return true;
  }

  if (form.id === 'dash-mood-checkin-form') {
    const fd = new FormData(form);
    const triggers = String(fd.get('triggers') || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const selectedLabel = String(fd.get('mood_label') || '').trim();
    const moodRes = await apiFetch('/api/wellbeing/moods', {
      method: 'POST',
      body: JSON.stringify({
        entry_date: fd.get('entry_date'),
        mood_score: Number(fd.get('mood_score')),
        energy_level: Number(fd.get('energy_level')),
        stress_level: Number(fd.get('stress_level')),
        ...(selectedLabel ? { mood_label: selectedLabel } : {}),
        triggers,
        notes: fd.get('notes') || '',
      }),
    });
    if (moodRes?.crisisAlert) {
      state.lastCrisisAlert = moodRes.crisisAlert;
      showToast('Aviso de apoyo inmediato activado en pantalla.', { type: 'err' });
    }
    const sleepHours = fd.get('sleep_hours');
    if (sleepHours !== null && String(sleepHours).trim() !== '') {
      await apiFetch('/api/memory', {
        method: 'POST',
        body: JSON.stringify({
          information_type: 'FACT',
          summary: `Sueño ${fd.get('entry_date')}: ${sleepHours}h`,
          content: `Registrado en check-in matutino (${fd.get('entry_date')}): ${sleepHours} horas de sueño.`,
          context: { origin: 'MORNING_SLEEP', date: fd.get('entry_date'), sleepHours: Number(sleepHours) },
        }),
      }).catch(() => {});
    }
    state.showMoodForm = false;
    state.selectedHeatmapDate = fd.get('entry_date');
    showToast('Check-in emocional guardado.', { type: 'ok' });
    await rerender();
    return true;
  }

  return false;
}
