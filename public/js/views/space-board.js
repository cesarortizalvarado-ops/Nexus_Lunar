// Tablero de un espacio: qué toca ahora, anotar en uno o dos toques y lo hecho hoy.
// Las cifras y «lo que toca» vienen del motor (resumen del espacio); aquí solo se muestran.
// Cada toque se puede deshacer.
import { apiFetch, diaMes, escapeHtml, showToast, todayLocalIso } from '../api.js';
import { state } from '../state.js';
import { icono, tituloConIcono, vacio } from '../ui-kit.js';
import { semaforo } from '../semaforo.js';

const BOTON = { servicio: 'Hecho', contacto: 'Contactado', sesion: '+30 min', hecho: 'Hecho' };
const EVENTO = { servicio: ['service', 'Mantenimiento o renovación hecho'], contacto: ['contact', 'Contacto anotado'], sesion: ['session', 'Sesión de 30 min'] };
const TIPO_EVENTO = { service: 'Hecho', contact: 'Contacto', session: 'Estudio' };

function cuando(p) {
  if (!p.due_date) return p.nota ?? '';
  const dia = diaMes(p.due_date);
  return p.atrasado ? `${semaforo('mal', `Atrasado desde el ${dia}`)}` : `el ${dia}`;
}

export function renderSpaceBoard({ spaceId, meta, summary, catalogKinds }) {
  const hoy = todayLocalIso(state.health?.timezone);
  const proximos = summary?.proximos ?? [];
  const hechosHoy = (summary?.recentEvents ?? []).filter((e) => e.event_date === hoy);
  const tipos = Object.entries(catalogKinds).filter(([k]) => k !== 'shift');
  const primeros = [...tipos].sort((a, b) => (a[0] === meta.defaultKind ? -1 : b[0] === meta.defaultKind ? 1 : 0)).slice(0, 5);
  return `<div class="tb">
    <div class="tb-dos">
      <article class="card">
        <div class="card-head">${tituloConIcono('lista', 'Lo que toca')}</div>
        <div class="list-stack">${proximos.map((p) => `<div class="list-row">
          <span><strong>${escapeHtml(p.title)}</strong> <small>${cuando(p)}</small></span>
          ${p.accion === 'dato' ? '' : `<button type="button" class="btn btn-primary btn-sm" data-board-do="${escapeHtml(p.accion)}" data-board-id="${escapeHtml(p.id)}" data-board-title="${escapeHtml(p.title)}" data-board-status="${escapeHtml(p.status)}" data-board-cierre="${escapeHtml(p.cierre ?? 'completed')}">${BOTON[p.accion]}</button>`}
        </div>`).join('') || vacio({ icon: 'habito', titulo: 'Nada pendiente por ahora', texto: 'Cuando algo de este espacio toque, aparece aquí; abajo puedes anotar algo nuevo.' })}</div>
      </article>
      <article class="card" data-board-add-box>
        <div class="card-head"><h3>Anotar algo nuevo</h3></div>
        <div class="field-row">
          <label class="field"><span>Qué</span><input type="text" data-board-new-title maxlength="120" placeholder="${escapeHtml(meta.placeholder)}"></label>
          <label class="field"><span>Para cuándo (opcional)</span><input type="date" data-board-new-date></label>
        </div>
        <p class="tb-pregunta">Escribe y toca de qué tipo es</p>
        <div class="tb-opciones">${primeros.map(([k, d]) => `<button type="button" data-board-add="${escapeHtml(k)}" data-board-area="${escapeHtml(spaceId)}">${escapeHtml(d.label.split(' (')[0])}</button>`).join('')}</div>
      </article>
    </div>
    ${hechosHoy.length ? `<article class="card">
      <div class="card-head"><h3>Hecho hoy</h3></div>
      <div class="list-stack">${hechosHoy.map((e) => `<div class="list-row">
        <span><strong>${escapeHtml(TIPO_EVENTO[e.event_type] ?? e.event_type)}</strong> <small>${escapeHtml(e.notes || '')}</small></span>
        <button type="button" class="btn btn-secondary btn-sm" data-board-undo="${escapeHtml(e.id)}">Quitar</button>
      </div>`).join('')}</div>
    </article>` : ''}
  </div>`;
}

export async function handleSpaceBoardClick(e, rerender) {
  const hacer = e.target.closest('[data-board-do]');
  if (hacer) {
    const { boardDo: accion, boardId: id, boardTitle: titulo, boardStatus: antes, boardCierre: cierre } = hacer.dataset;
    hacer.disabled = true;
    if (accion === 'hecho') {
      await apiFetch(`/api/spaces/v2/items/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify({ status: cierre }) });
      showToast(`${titulo}: hecho.`, { type: 'ok', accion: { texto: 'Deshacer', alClic: async () => { await apiFetch(`/api/spaces/v2/items/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify({ status: antes }) }); await rerender(); } } });
    } else {
      const [tipo, nota] = EVENTO[accion];
      const r = await apiFetch('/api/spaces/v2/events', { method: 'POST', body: JSON.stringify({ item_id: id, event_type: tipo, ...(tipo === 'session' ? { duration_minutes: 30 } : {}), notes: nota }) });
      showToast(`${titulo}: anotado.`, { type: 'ok', accion: { texto: 'Deshacer', alClic: async () => { await apiFetch('/api/spaces/v2/events/undo', { method: 'POST', body: JSON.stringify({ id: r.event.id }) }); await rerender(); } } });
    }
    await rerender();
    return true;
  }
  const quitar = e.target.closest('[data-board-undo]');
  if (quitar) {
    await apiFetch('/api/spaces/v2/events/undo', { method: 'POST', body: JSON.stringify({ id: quitar.dataset.boardUndo }) });
    showToast('Registro quitado.', { type: 'ok' });
    await rerender();
    return true;
  }
  const nuevo = e.target.closest('[data-board-add]');
  if (nuevo) {
    const caja = nuevo.closest('[data-board-add-box]');
    const titulo = caja.querySelector('[data-board-new-title]').value.trim();
    if (!titulo) { showToast('Escribe primero qué quieres anotar.', { type: 'warn' }); caja.querySelector('[data-board-new-title]').focus(); return true; }
    const fecha = caja.querySelector('[data-board-new-date]').value || null;
    const item = await apiFetch('/api/spaces/v2/items', { method: 'POST', body: JSON.stringify({ area: nuevo.dataset.boardArea, kind: nuevo.dataset.boardAdd, title: titulo, due_date: fecha }) });
    showToast(`Anotado: ${titulo}.`, { type: 'ok', accion: { texto: 'Deshacer', alClic: async () => { await apiFetch(`/api/spaces/v2/items/${encodeURIComponent(item.id)}`, { method: 'PATCH', body: JSON.stringify({ is_deleted: true }) }); await rerender(); } } });
    await rerender();
    return true;
  }
  return false;
}
