import { apiFetch, escapeHtml, todayLocalIso } from '../api.js';
import { humanizeDomain, humanizeStatus, isEnoughData } from '../human-labels.js';
import { state } from '../state.js';
import { loadAreasData, renderHabitsTab, renderProjectsTab } from './areas-view.js';
import {
  filterLibrariesForSpace,
  loadSpaceLibraries,
  renderSpaceLibrariesSection,
  renderSpaceSubTabs,
} from './space-libraries-widget.js';

export async function renderGrowthView(contentEl) {
  const refDate = todayLocalIso(state.health?.timezone);
  const [_, projectsGoals, productivity, spaceLibs] = await Promise.all([
    loadAreasData(),
    apiFetch(`/api/dashboard/projects-goals?referenceDate=${encodeURIComponent(refDate)}`),
    apiFetch('/api/planning/productivity?days=30').catch(() => null),
    loadSpaceLibraries('growth'),
  ]);
  state.dashProjectsGoals = projectsGoals;
  state.productivity = productivity;

  const activeTab = state.spaceTabs?.growth || 'progress';
  const pgSum = projectsGoals?.summary || {};
  const feasibility = projectsGoals?.feasibility;
  const isPlanFeasible = feasibility ? feasibility.feasible !== false : null;
  const conflicts = Array.isArray(feasibility?.conflicts) ? feasibility.conflicts : [];
  const totalSamples = Number(productivity?.totalSamples || 0);
  const enoughProdData = isEnoughData(totalSamples, 3);
  const bestSlot = enoughProdData ? productivity?.recommendedSlot : null;

  let bodyHtml = '';
  if (activeTab === 'progress') {
    bodyHtml = `
      <div class="stats-grid">
        <div class="stat-box"><span>METAS ACTIVAS</span><strong>${pgSum.activeGoals ?? 0}</strong><small>${feasibility ? (isPlanFeasible ? 'Sin colisiones de recursos' : `${conflicts.length} colisión(es) detectadas`) : 'Configura impacto y perfil'}</small></div>
        <div class="stat-box"><span>PROYECTOS / TAREAS</span><strong>${pgSum.activeProjects ?? 0} / ${pgSum.pendingTasks ?? 0} pend.</strong><small>${pgSum.completedTasks ?? 0} completadas</small></div>
        <div class="stat-box"><span>HÁBITOS Y RUTINAS</span><strong>${state.habits.length} / ${state.routines.length}</strong><small>Seguimiento por ocurrencia</small></div>
        <div class="stat-box"><span>MEJOR HORARIO</span><strong>${bestSlot ? escapeHtml(bestSlot.label.split(' ')[0]) : (totalSamples > 0 ? 'Pocos datos' : 'Sin datos')}</strong><small>${bestSlot ? `${Math.round((bestSlot.completionRate ?? 0) * 100)}% cumplimiento (${bestSlot.totalObservations} bloq.)` : `Se requieren ≥3 registros (${totalSamples}/3)`}</small></div>
      </div>

      ${
        feasibility && !isPlanFeasible
          ? `
        <div class="alert-banner err" style="flex-direction:column;align-items:flex-start;">
          <strong>Colisión de recursos en tus metas (${conflicts.length})</strong>
          <div class="list-stack" style="width:100%;margin-top:6px;">
            ${conflicts
              .map(
                (c) => `
              <div class="list-row">
                <span>${escapeHtml(c.message || c.detail || c.type)}</span>
                <small style="color:var(--text-secondary);">Sugerencia: ajusta monto periódico, extiende fecha o pausa una meta</small>
              </div>
            `
              )
              .join('')}
          </div>
          <div style="display:flex;gap:8px;margin-top:6px;">
            <button type="button" class="btn btn-secondary btn-sm" data-space-tab-space="growth" data-space-tab="configure">⚙️ Ajustar metas</button>
            <button type="button" class="btn btn-secondary btn-sm" data-jump-view="plan">📅 Revisar Agenda Semanal</button>
          </div>
        </div>
      `
          : ''
      }

      ${
        productivity
          ? `
        <article class="card">
          <div class="card-head">
            <div>
              <h3>Aprendizaje de Horarios Productivos</h3>
              <small>${enoughProdData ? escapeHtml(productivity.summary) : 'Aún no hay suficientes bloques completados (mínimo 3) para recomendar un horario ganador.'}</small>
            </div>
            <span class="badge">${totalSamples} muestra(s) · ${productivity.ecosystemSignalsCount} señal(es)</span>
          </div>
          <div class="stats-grid">
            ${(productivity.slots || [])
              .map(
                (s) => `
              <div class="stat-box">
                <span>${escapeHtml(s.label)}</span>
                <strong>${s.totalObservations > 0 && s.completionRate !== null ? `${Math.round(s.completionRate * 100)}%` : 'Sin datos'}</strong>
                <small>${s.completedCount} completados · ${s.avgDurationMinutes !== null ? `~${s.avgDurationMinutes} min prom.` : 'Duración sin datos'}</small>
              </div>
            `
              )
              .join('')}
          </div>
        </article>
      `
          : ''
      }

      <div class="grid-2">
        <article class="card">
          <div class="card-head">
            <h3>Metas y Proyectos en Curso</h3>
            <button type="button" class="btn btn-secondary btn-sm" data-space-tab-space="growth" data-space-tab="configure">⚙️ Modificar metas / proyectos</button>
          </div>
          <div class="list-stack">
            ${
              state.goals
                .slice(0, 6)
                .map(
                  (g) => `
                <div class="list-row">
                  <span><strong>${escapeHtml(g.name || g.title || 'Meta')}</strong> <small>(${escapeHtml(g.area ? humanizeDomain(g.area) : 'Personal')})</small></span>
                  <span class="badge">${escapeHtml(humanizeStatus(g.status || 'ACTIVE'))}</span>
                </div>
              `
                )
                .join('') || '<small style="color:var(--text-secondary);">Sin metas registradas aún. Crea tu primera meta en Modificar.</small>'
            }
          </div>
        </article>

        <article class="card">
          <div class="card-head">
            <h3>Checkboxes de Hábitos y Tareas</h3>
            <button type="button" class="btn btn-primary btn-sm" data-space-tab-space="growth" data-space-tab="update">✏️ Registrar detalle</button>
          </div>
          <div class="list-stack">
            ${
              state.habits
                .slice(0, 5)
                .map(
                  (h) => `
                <div class="notion-check-row">
                  <button type="button" class="notion-checkbox area-habit-occ-btn" data-id="${escapeHtml(h.id)}" data-status="COMPLETED" title="Marcar hábito hecho hoy"></button>
                  <div class="notion-check-body">
                    <strong>${escapeHtml(h.name)}</strong>
                    <small>${escapeHtml(h.target_frequency || h.frequency || 'DAILY')}</small>
                  </div>
                </div>
              `
                )
                .join('') || '<small style="color:var(--text-secondary);">Sin hábitos activos aún.</small>'
            }
            ${
              state.tasks
                .filter((t) => t.status !== 'COMPLETED' && t.status !== 'CANCELLED' && t.status !== 'ARCHIVED')
                .slice(0, 6)
                .map((t) => {
                  const isEditing = state.editingTaskId === t.id;
                  return `
                <div class="notion-check-row-wrap">
                  <div class="notion-check-row">
                    <button type="button" class="notion-checkbox area-task-done-btn" data-id="${escapeHtml(t.id)}" title="Completar tarea"></button>
                    <div class="notion-check-body">
                      <strong>${escapeHtml(t.title)}</strong>
                      <small>Tarea pendiente${t.due_date ? ` · ${escapeHtml(t.due_date)}` : ''}</small>
                    </div>
                    <button type="button" class="btn btn-secondary btn-sm area-task-edit-toggle" data-id="${escapeHtml(t.id)}" title="Editar tarea en línea">✎</button>
                  </div>
                  ${
                    isEditing
                      ? `
                    <form class="notion-inline-edit area-task-edit-form" data-id="${escapeHtml(t.id)}">
                      <div class="field-row">
                        <label class="field"><span>Título</span><input type="text" name="title" required value="${escapeHtml(t.title)}"></label>
                        <label class="field"><span>Estado</span>
                          <select name="status">
                            <option value="PENDING" ${t.status === 'PENDING' ? 'selected' : ''}>PENDING</option>
                            <option value="IN_PROGRESS" ${t.status === 'IN_PROGRESS' ? 'selected' : ''}>IN_PROGRESS</option>
                            <option value="COMPLETED" ${t.status === 'COMPLETED' ? 'selected' : ''}>COMPLETED</option>
                          </select>
                        </label>
                        <label class="field"><span>Fecha</span><input type="date" name="due_date" value="${escapeHtml(t.due_date || '')}"></label>
                      </div>
                      <input type="hidden" name="urgency" value="${escapeHtml(t.urgency ?? 2)}">
                      <div style="display:flex;gap:8px;">
                        <button type="submit" class="btn btn-primary btn-sm">Guardar</button>
                        <button type="button" class="btn btn-secondary btn-sm area-edit-cancel-btn">Cancelar</button>
                      </div>
                    </form>
                  `
                      : ''
                  }
                </div>
              `;
                })
                .join('')
            }
          </div>
        </article>
      </div>
    `;
  } else if (activeTab === 'update') {
    bodyHtml = renderHabitsTab();
  } else if (activeTab === 'configure') {
    bodyHtml = renderProjectsTab();
  } else {
    bodyHtml = renderSpaceLibrariesSection('growth', { spaceTitle: 'Metas, Proyectos y Aprendizaje' });
  }

  const libCount = filterLibrariesForSpace('growth', state.libraries).length || spaceLibs.length;

  contentEl.innerHTML = `
    <section class="notion-page-hero">
      <div class="notion-hero-title">
        <div class="notion-hero-icon" aria-hidden="true">🎯</div>
        <div>
          <h2>Metas, Proyectos y Hábitos</h2>
          <p>Tus objetivos, avance real de proyectos, hábitos diarios, aprendizaje de productividad y bibliotecas del espacio.</p>
        </div>
      </div>
      <span class="badge ${isPlanFeasible === false ? 'badge-err' : isPlanFeasible === true ? 'badge-ok' : 'badge-accent'}">${feasibility ? (isPlanFeasible ? 'Metas viables' : 'Colisión de recursos') : 'Sin evaluar'}</span>
    </section>

    ${renderSpaceSubTabs('growth', activeTab, { libraries: libCount })}
    ${bodyHtml}
  `;
}
