// Lo propio de cada espacio: cambio entre áreas hermanas, jornada de app,
// tipo de trabajo y calendario de familia
import { apiFetch, escapeHtml, showToast, todayLocalIso } from '../api.js';
import { state } from '../state.js';

// Fiscal vive dentro de Finanzas y «Creador de contenido» dentro de Trabajo
const HERMANAS = { finance: [['finance', 'Dinero'], ['fiscal', 'Fiscal']], fiscal: [['finance', 'Dinero'], ['fiscal', 'Fiscal']], career: [['career', 'Trabajo'], ['creative', 'Creador de contenido']], creative: [['career', 'Trabajo'], ['creative', 'Creador de contenido']] };

export function renderSiblingTabs(view) {
  const lista = HERMANAS[view];
  if (!lista) return '';
  const visibles = lista.filter(([v]) => v === view || v === 'finance' || (state.enabledSpaces ?? []).includes(v));
  if (visibles.length < 2) return '';
  return `<div class="subtabs sibling-tabs" role="group" aria-label="Partes de este espacio">${visibles.map(([v, l]) => `<button type="button" class="subtab ${v === view ? 'active' : ''}" aria-pressed="${v === view}" data-jump-view="${v}">${l}</button>`).join('')}</div>`;
}

const TIPOS = { empresa: 'En una empresa', independiente: 'Independiente', creador: 'Creador de contenido', app: 'Conductor o repartidor de app' };

export function renderShiftCards(items, tipo) {
  const jornadas = items.filter((i) => i.kind === 'shift').sort((a, b) => String(b.due_date).localeCompare(String(a.due_date))).slice(0, 8);
  const hoy = todayLocalIso(state.health?.timezone);
  return `
    <article class="card">
      <div class="card-head"><div><h3>Jornada de app</h3><small>Conducir o repartir. La ganancia cuenta como ingreso; la gasolina anótala como gasto en Finanzas.</small></div></div>
      <form id="shift-form" class="field-row">
        <label class="field"><span>Fecha</span><input type="date" name="fecha" required value="${hoy}" max="${hoy}"></label>
        <label class="field"><span>Horas</span><input type="number" name="horas" required min="0.25" max="24" step="0.25"></label>
        <label class="field"><span>Ganancia ($)</span><input type="number" name="ganancia" required min="0" step="0.01"></label>
        <label class="field"><span>Kilómetros</span><input type="number" name="km" min="0" step="0.1"></label>
        <label class="field"><span>App</span><input type="text" name="app" maxlength="40"></label>
        <button type="submit" class="btn btn-primary btn-sm">Guardar jornada</button>
      </form>
      <div class="list-stack">${jornadas.map((j) => `<div class="list-row"><span><span class="mono">${escapeHtml(j.due_date ?? '')}</span> ${escapeHtml(j.title)}</span><small>${escapeHtml(j.attrs?.horas ?? '—')} h · $${escapeHtml(j.amount ?? 0)}${j.attrs?.km ? ` · ${escapeHtml(j.attrs.km)} km` : ''}</small></div>`).join('') || '<small class="muted">Sin jornadas anotadas.</small>'}</div>
    </article>
    ${renderWorkDefaultCard(tipo)}`;
}

export function renderWorkDefaultCard(tipo) {
  return `
    <article class="card">
      <label class="field"><span>Tipo de trabajo que se usa si no dices otro (opcional)</span>
        <select id="work-default-select"><option value="">Ninguno</option>${Object.entries(TIPOS).map(([v, l]) => `<option value="${v}" ${tipo === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
    </article>`;
}

const sumar = (iso, n) => { const d = new Date(`${iso}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

// Semana actual y las 3 siguientes: cumpleaños, fechas y cuidados
export function renderFamilyCalendar(items, fechas) {
  const hoy = todayLocalIso(state.health?.timezone);
  const inicio = sumar(hoy, -new Date(`${hoy}T12:00:00Z`).getUTCDay());
  const dias = Array.from({ length: 28 }, (_, i) => sumar(inicio, i));
  const del = (d) => [
    ...fechas.filter((f) => f.month === Number(d.slice(5, 7)) && f.day === Number(d.slice(8))).map((f) => `${f.category === 'birthday' ? 'Cumple: ' : ''}${f.title}`),
    ...items.filter((i) => String(i.due_date ?? '').slice(0, 10) === d && i.status !== 'archived').map((i) => i.title),
  ];
  return `
    <article class="card">
      <div class="card-head"><h3>Semana actual y las 3 siguientes</h3></div>
      <div class="ag-month">
        ${['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'].map((d) => `<strong>${d}</strong>`).join('')}
        ${dias.map((d) => `<div class="ag-month-day ${d === hoy ? 'is-today' : ''}"><b>${Number(d.slice(8))}</b>${del(d).map((t) => `<span title="${escapeHtml(t)}">${escapeHtml(t)}</span>`).join('')}</div>`).join('')}
      </div>
    </article>`;
}

export async function handleExtrasSubmit(form, rerender) {
  if (form.id !== 'shift-form') return false;
  const fd = new FormData(form);
  const app = String(fd.get('app') ?? '').trim();
  const fecha = fd.get('fecha');
  await apiFetch('/api/spaces/v2/items', {
    method: 'POST',
    body: JSON.stringify({ area: 'career', kind: 'shift', title: `Jornada ${fecha}${app ? ` · ${app}` : ''}`, due_date: fecha, amount: Number(fd.get('ganancia')), attrs: { horas: Number(fd.get('horas')), km: fd.get('km') ? Number(fd.get('km')) : null } }),
  });
  showToast('Jornada guardada.', { type: 'ok' });
  await rerender();
  return true;
}

export async function handleExtrasChange(e) {
  if (e.target.id !== 'work-default-select') return false;
  await apiFetch('/api/spaces/work-default', { method: 'PATCH', body: JSON.stringify({ tipo: e.target.value || null }) });
  showToast('Guardado.', { type: 'ok' });
  return true;
}
