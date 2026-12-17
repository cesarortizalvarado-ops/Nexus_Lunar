// Transversales: Proyectos, Metas y Hábitos, cada uno en su pantalla
import { apiFetch, escapeHtml, showToast, todayLocalIso } from '../api.js';
import { state } from '../state.js';
import { renderPanel } from './panel-cards.js';
import { loadAreasData, renderGoalsCard, renderHabitsTab, renderProjectsCard, renderTasksCard } from './areas-view.js';

const ESTADOS = { COMPLETED: ['✓', 'hecho', 'hecho'], PARTIAL: ['½', 'a medias', 'parcial'], MISSED: ['✗', 'no', 'no'] };
const SIGUIENTE = { '': 'COMPLETED', COMPLETED: 'PARTIAL', PARTIAL: 'MISSED', MISSED: 'NONE' };
const sumar = (iso, n) => { const d = new Date(`${iso}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

// Semana de domingo a sábado; se marcan los días hasta hoy
async function renderHabitWeek(hoy) {
  const domingo = sumar(hoy, -new Date(`${hoy}T12:00:00Z`).getUTCDay());
  const dias = [0, 1, 2, 3, 4, 5, 6].map((i) => sumar(domingo, i));
  const contextos = await Promise.all(dias.filter((d) => d <= hoy).map((d) => apiFetch(`/api/night/context?date=${d}`).catch(() => null)));
  const filas = new Map();
  contextos.forEach((ctx, i) => {
    for (const h of ctx?.habitos ?? []) {
      if (!filas.has(h.id)) filas.set(h.id, { nombre: h.nombre, momento: h.de_un_momento, dias: {} });
      filas.get(h.id).dias[dias[i]] = h.estado ?? '';
    }
  });
  if (!filas.size) return '';
  return `
    <article class="card">
      <div class="card-head"><div><h3>Esta semana</h3><small>Ningún hábito avisa. Se marcan aquí o en el cierre del día.</small></div></div>
      <div class="habit-week">
        <span></span>${['D', 'L', 'M', 'M', 'J', 'V', 'S'].map((d) => `<strong>${d}</strong>`).join('')}<span></span>
        ${[...filas].map(([id, f]) => `<span class="habit-name">${escapeHtml(f.nombre)}</span>${dias.map((d) => {
          const e = f.dias[d];
          if (e === undefined) return '<span class="habit-cell vacia"></span>';
          const [marca, texto, clase] = ESTADOS[e] ?? ['', 'sin marcar', ''];
          return `<button type="button" class="habit-cell ${clase}" data-habit-mark="${escapeHtml(id)}" data-date="${d}" data-estado="${escapeHtml(e)}" aria-label="${escapeHtml(`${f.nombre}, ${d}: ${texto}`)}">${marca}</button>`;
        }).join('')}<span class="habit-acciones"><button type="button" class="btn btn-secondary btn-sm" data-habit-momentary="${escapeHtml(id)}" data-momentary="${f.momento ? '1' : ''}" title="Los de un momento no apartan hueco en la agenda">${f.momento ? 'De un momento ✓' : 'Aparta hueco'}</button><button type="button" class="btn btn-secondary btn-sm" data-habit-archive="${escapeHtml(id)}" title="Deja de aparecer; se puede deshacer en la bitácora">Archivar</button></span>`).join('')}
      </div>
    </article>`;
}

export async function renderGrowthView(contentEl) {
  const hoy = todayLocalIso(state.health?.timezone);
  const seccion = state.growthSection ?? 'projects';
  const [_, panorama] = await Promise.all([
    loadAreasData(),
    apiFetch(`/api/dashboard/projects-goals?referenceDate=${encodeURIComponent(hoy)}`).catch(() => null),
  ]);
  state.dashProjectsGoals = panorama;
  const r = panorama?.summary;
  const cifra = (t, v, s = '') => `<div class="stat-box"><span>${t}</span><strong>${v}</strong><small>${s}</small></div>`;
  const cifras = !r ? '' : `<div class="stats-grid">${seccion === 'goals'
    ? cifra('Metas activas', r.activeGoals, `${r.completedGoals} lograda(s)`)
    : seccion === 'habits'
      ? cifra('Hábitos activos', state.habits.filter((h) => h.status === 'ACTIVE').length, 'Se marcan en la semana o en el cierre del día')
      : `${cifra('Proyectos en marcha', r.activeProjects, `${r.completedProjects} terminado(s)`)}${cifra('Tareas por hacer', r.pendingTasks, r.blockedTasks ? `${r.blockedTasks} bloqueada(s)` : 'Ninguna bloqueada')}${cifra('Tareas hechas', r.completedTasks)}`}</div>`;
  const choques = panorama?.feasibility?.feasible === false ? panorama.feasibility.conflicts ?? [] : [];

  let cuerpo;
  if (seccion === 'goals') {
    cuerpo = `
      ${choques.length ? `<div class="alert-banner err" style="flex-direction:column;align-items:flex-start;"><strong>Tus metas chocan entre sí (${choques.length})</strong>${choques.map((c) => `<div>${escapeHtml(c.message || c.detail || c.type)}</div>`).join('')}<small>Ajusta el monto, extiende la fecha o pausa una meta.</small></div>` : ''}
      ${renderGoalsCard()}`;
  } else if (seccion === 'habits') {
    cuerpo = `${await renderHabitWeek(hoy)}${renderHabitsTab()}`;
  } else {
    cuerpo = `${await renderPanel('proyectos_quincena')}<div class="grid-2">${renderProjectsCard()}${renderTasksCard()}</div>`;
  }
  contentEl.innerHTML = `<section class="view-stack">${cifras}${cuerpo}</section>`;
}

export async function handleGrowthClick(e, rerender) {
  const marca = e.target.closest('[data-habit-mark]');
  if (marca) {
    await apiFetch('/api/night/habit', { method: 'PATCH', body: JSON.stringify({ date: marca.dataset.date, habit_id: marca.dataset.habitMark, status: SIGUIENTE[marca.dataset.estado] ?? 'COMPLETED' }) });
    await rerender();
    return true;
  }
  const archivar = e.target.closest('[data-habit-archive]');
  if (archivar) {
    await apiFetch(`/api/habits/${encodeURIComponent(archivar.dataset.habitArchive)}/archive`, { method: 'PATCH', body: '{}' });
    showToast('Hábito archivado.', { type: 'ok' });
    await rerender();
    return true;
  }
  const momento = e.target.closest('[data-habit-momentary]');
  if (momento) {
    const momentary = !momento.dataset.momentary;
    await apiFetch('/api/night/habit/momentary', { method: 'PATCH', body: JSON.stringify({ id: momento.dataset.habitMomentary, momentary }) });
    showToast(momentary ? 'Ya no aparta hueco.' : 'Vuelve a apartar hueco.', { type: 'ok' });
    await rerender();
    return true;
  }
  return false;
}
