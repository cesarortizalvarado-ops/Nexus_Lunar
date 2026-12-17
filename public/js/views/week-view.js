import { vacio } from '../ui-kit.js';
import { renderWeatherNotice } from './imports-widget.js';
// Vista "Semana" (paso 11b, F1.12; decisiones V-1 a V-3 y V-5).
// Borrador editable por versiones, entregables, aprobación con sello y, en una
// semana sellada, las 3 capas de cada día y el cierre del día sin IA.
// La agenda la arma Nexus con reglas; aquí solo se muestra y se pide cambiar.

import { apiFetch, escapeHtml, showToast, todayLocalIso } from '../api.js';
import { state } from '../state.js';
import { ensurePlanDelivery } from '../dialogs.js';

const DAY_LABELS = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
const KIND_LABELS = { day_note: 'Nota del día',
  exercise: 'Ejercicio', habit: 'Hábito', task: 'Tarea', project_work: 'Proyecto', meal_prep: 'Cocina', review: 'Charla',
  finance_action: 'Pago o ahorro', rest: 'Descanso', leisure: 'Tiempo libre', work: 'Trabajo', sleep: 'Sueño',
  calendar_event: 'Evento', meal: 'Comida', other: 'Otro', learning: 'Aprendizaje',
};
const ENTRADAS_LABELS = { eventos: 'Eventos del calendario', compromisos: 'Compromisos con hora', habitos: 'Hábitos activos', metas: 'Metas activas', proyectos: 'Proyectos', proyectos_con_horas: 'Proyectos con horas por semana', tareas: 'Tareas pendientes', dependencias: 'Dependencias entre tareas', elementos_de_espacios: 'Elementos de tus espacios', pendientes_de_espacios: 'Pendientes que salieron de tus espacios', piezas_de_biblioteca: 'Datos de bibliotecas', pagos_y_fechas: 'Pagos y fechas', bloques_colocados: 'Bloques colocados', sin_espacio: 'Sin espacio' };
const REALITY_OPTIONS = [
  ['completed', 'Hecho'], ['partial', 'A medias'], ['off_schedule', 'Hecho a otra hora'],
  ['missed_with_reason', 'No se hizo (con motivo)'], ['missed', 'No se hizo'], ['postponed', 'Pospuesto'], ['cancelled', 'Cancelado'],
];
const MOMENTO_LABELS = { desayuno: 'Desayuno', colacion_manana: 'Colación de la mañana', comida: 'Comida', colacion_tarde: 'Colación de la tarde', cena: 'Cena', colacion_am: 'Colación AM', colacion_pm: 'Colación PM' };

const hhmm = (iso) => String(iso ?? '').slice(11, 16);
const pesos = (c) => (typeof c === 'number' ? `$${(c / 100).toLocaleString('es-MX', { maximumFractionDigits: 0 })}` : 'Sin datos');

function addDays(date, n) {
  const [y, m, d] = date.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + n));
  return dt.toISOString().slice(0, 10);
}

function sundayOf(date) {
  const [y, m, d] = date.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return addDays(date, -dt.getUTCDay());
}

function dayLabel(date) {
  const [y, m, d] = date.split('-').map(Number);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return `${DAY_LABELS[dow]} ${d}`;
}

function today() {
  return todayLocalIso(state.health?.timezone);
}

// Lo que se muestra como agenda: sin relleno ni sueño
// Las pausas ya no existen; las semanas selladas antes las guardan, pero no se muestran
const visible = (b) => !String(b.id).startsWith('fill-') && b.kind !== 'sleep' && !/^Pausa (de 10 min|de recuperación)$/.test(b.title ?? b.titulo ?? '');

async function loadDraft(weekStart) {
  try {
    return await apiFetch(`/api/week/draft?weekStart=${encodeURIComponent(weekStart)}`);
  } catch (err) {
    if (err.code === 'NOT_FOUND') return null;
    throw err;
  }
}

function renderWeekNav(weekStart) {
  return `
    <div class="week-nav" role="group" aria-label="Elegir semana">
      <button type="button" class="btn btn-secondary btn-sm" data-week-shift="-7" aria-label="Semana anterior">←</button>
      <strong>Semana del ${escapeHtml(dayLabel(weekStart))} al ${escapeHtml(dayLabel(addDays(weekStart, 6)))}</strong>
      <button type="button" class="btn btn-secondary btn-sm" data-week-shift="7" aria-label="Semana siguiente">→</button>
      <button type="button" class="btn btn-secondary btn-sm" data-week-shift="today">Esta semana</button>
    </div>
  `;
}

// L1: el sueño está en el plan; aquí se muestra en una línea corta, no como bloque largo
function sleepLines(sleepBlocks) {
  const out = { wake: null, sleep: null };
  for (const b of sleepBlocks) {
    const id = String(b.id);
    if (id.startsWith('anchor-sleep-am-')) out.wake = `Despertar ${hhmm(b.ends_at)}`;
    else if (id.startsWith('anchor-sleep-pm-')) out.sleep = `Dormir ${hhmm(b.starts_at)}`;
    else out.sleep = `Dormir ${hhmm(b.starts_at)}–${hhmm(b.ends_at)}`;
  }
  return out;
}

const PX = 56; // alto de una hora
const minutos = (iso) => Number(String(iso).slice(11, 13)) * 60 + Number(String(iso).slice(14, 16));
const reloj = (min) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
const esEditable = (b, draft) => draft.estado === 'DRAFT' && !String(b.id).startsWith('anchor-') && b.kind !== 'day_note';
const weekDays = (inicio) => [0, 1, 2, 3, 4, 5, 6].map((i) => addDays(inicio, i));

// El rango de horas sale del horario de sueño; se estira si algo cae fuera
export function gridRange(bloques) {
  const horas = [];
  for (const b of bloques) {
    const id = String(b.id);
    if (id.startsWith('anchor-sleep-am-')) horas.push(minutos(b.ends_at));
    else if (id.startsWith('anchor-sleep-pm-')) horas.push(minutos(b.starts_at));
    else if (id.startsWith('anchor-sleep-') && minutos(b.starts_at) < 360) horas.push(minutos(b.ends_at));
    else if (visible(b) && b.kind !== 'day_note') horas.push(minutos(b.starts_at), minutos(b.ends_at) || minutos(b.starts_at));
  }
  if (!horas.length) return [6, 23];
  return [Math.floor(Math.min(...horas) / 60), Math.max(Math.ceil(Math.max(...horas) / 60), Math.floor(Math.min(...horas) / 60) + 1)];
}

// Bloques que se encima comparten el ancho de la columna
function lanes(lista) {
  const ordenados = [...lista].sort((a, b) => a.desde - b.desde || a.hasta - b.hasta);
  let grupo = [];
  let fin = -1;
  const cerrar = () => { const n = Math.max(1, ...grupo.map((x) => x.lane + 1)); grupo.forEach((x) => { x.lanes = n; }); grupo = []; };
  for (const b of ordenados) {
    const alto = Math.max(b.hasta, b.desde + 20);
    if (b.desde >= fin) cerrar();
    let lane = 0;
    while (grupo.some((x) => x.lane === lane && Math.max(x.hasta, x.desde + 20) > b.desde)) lane += 1;
    b.lane = lane;
    grupo.push(b);
    fin = Math.max(fin, alto);
  }
  cerrar();
  return ordenados;
}

// Las tres capas de una semana aprobada, en el mismo formato
function layerBlocks(layer, draft, layersByDay) {
  if (layer === 'aprobado' || draft.estado === 'DRAFT') {
    return draft.bloques.filter((b) => visible(b) && b.kind !== 'day_note').map((b) => ({
      id: b.id, fecha: b.starts_at.slice(0, 10), desde: minutos(b.starts_at), hasta: minutos(b.ends_at), titulo: b.title, tipo: b.kind,
      detalle: b.explanation ?? '', editable: esEditable(b, draft), fijo: Boolean(b.details?.fijado_por_usuario),
    }));
  }
  return Object.entries(layersByDay).flatMap(([fecha, l]) => {
    if (!l || l.sin_plan) return [];
    const reales = new Map(l.real.filter((r) => r.bloque).map((r) => [r.bloque, r]));
    return l.del_dia.filter((b) => b.tipo !== 'sleep' && !String(b.id).startsWith('fill-') && !/^Pausa (de 10 min|de recuperación)$/.test(b.titulo)).map((b) => {
      const r = reales.get(b.id);
      const estado = r ? (REALITY_OPTIONS.find(([v]) => v === r.estado)?.[1] ?? r.estado) : 'Sin registrar';
      return {
        id: b.id, fecha, desde: minutos(b.inicio), hasta: minutos(b.fin), titulo: b.titulo, tipo: b.tipo,
        clase: layer === 'real' ? `real-${r ? String(r.estado).toLowerCase() : 'sin'}` : b.cancelado ? 'is-cancelled' : b.ajustes?.length || b.agregado ? 'is-changed' : '',
        detalle: layer === 'real' ? `${estado}${r?.motivo ? ` — ${r.motivo}` : ''}` : (b.ajustes ?? []).map((a) => a.motivo).join(' · ') || (b.agregado ? 'Agregado' : ''),
      };
    });
  });
}

function renderGrid(draft, days, bloques) {
  const [lo, hi] = gridRange(draft.bloques);
  const desdeMin = Math.min(lo * 60, ...bloques.map((b) => Math.floor(b.desde / 60) * 60));
  const hastaMin = Math.max(hi * 60, ...bloques.map((b) => Math.ceil(Math.max(b.hasta, b.desde) / 60) * 60));
  const alto = ((hastaMin - desdeMin) / 60) * PX;
  const marcas = [
    ...(draft.entregables?.pagos_y_fechas ?? []).filter((a) => a.tipo !== 'pago' && a.tipo !== 'ahorro').map((a) => ({ fecha: a.fecha, titulo: a.titulo })),
    ...draft.bloques.filter((b) => b.kind === 'day_note').map((b) => ({ fecha: b.starts_at.slice(0, 10), titulo: b.title })),
  ];
  const hoy = today();
  const bloque = (b) => {
    const punto = b.hasta <= b.desde;
    const top = ((b.desde - desdeMin) / 60) * PX;
    const height = punto ? 16 : Math.max(18, ((b.hasta - b.desde) / 60) * PX - 2);
    const estilo = `top:${top}px;height:${height}px;left:${(b.lane / b.lanes) * 100}%;width:${100 / b.lanes}%`;
    const texto = `<span class="ag-title${b.fijo ? ' es-fijo' : ''}">${escapeHtml(b.titulo)}</span>${height >= 34 ? `<small>${reloj(b.desde)}–${reloj(b.hasta)}</small>` : ''}`;
    const info = `${reloj(b.desde)}${punto ? ' · aviso' : `–${reloj(b.hasta)}`} ${b.titulo}${b.detalle ? ` · ${b.detalle}` : ''}`;
    const clases = `ag-block kind-${b.tipo} ${punto ? 'ag-point' : ''} ${b.clase ?? ''}`;
    return b.editable
      ? `<button type="button" class="${clases} ${state.weekEditItem === b.id ? 'is-editing' : ''}" style="${estilo}" data-week-edit="${escapeHtml(b.id)}" data-drag data-date="${b.fecha}" data-desde="${b.desde}" data-hasta="${b.hasta}" title="${escapeHtml(info)}" aria-label="Cambiar ${escapeHtml(info)}">${texto}${punto ? '' : '<span class="ag-resize" aria-hidden="true"></span>'}</button>`
      : `<div class="${clases}" style="${estilo}" title="${escapeHtml(info)}">${texto}</div>`;
  };
  return `
    <div class="ag-wrap">
      <div class="ag-grid" style="--ag-days:${days.length}" data-desde="${desdeMin}" data-hasta="${hastaMin}">
        <div class="ag-corner"></div>
        ${days.map((d) => `<div class="ag-head ${d === hoy ? 'is-today' : ''}"><button type="button" data-agenda-day="${d}" aria-label="Ver el día ${escapeHtml(dayLabel(d))}">${escapeHtml(dayLabel(d))}</button>
          ${marcas.filter((m) => m.fecha === d).map((m) => `<span class="ag-mark" title="${escapeHtml(m.titulo)}">${escapeHtml(m.titulo)}</span>`).join('')}
          ${bloques.filter((b) => b.fecha === d && b.hasta <= b.desde).map((b) => (b.editable ? `<button type="button" class="ag-extra" data-week-edit="${escapeHtml(b.id)}" title="${escapeHtml(b.titulo)}">${escapeHtml(b.titulo)}</button>` : `<span class="ag-extra" title="${escapeHtml(b.titulo)}">${escapeHtml(b.titulo)}</span>`)).join('')}</div>`).join('')}
        <div class="ag-hours" style="height:${alto}px">${Array.from({ length: (hastaMin - desdeMin) / 60 }, (_, i) => `<span style="top:${i * PX}px">${reloj(desdeMin + i * 60)}</span>`).join('')}</div>
        ${days.map((d) => `<div class="ag-col ${d === hoy ? 'is-today' : ''}" data-col="${d}" style="height:${alto}px" role="group" aria-label="${escapeHtml(dayLabel(d))}">${lanes(bloques.filter((b) => b.fecha === d && b.hasta > b.desde)).map(bloque).join('')}</div>`).join('')}
      </div>
    </div>`;
}

// Cambiar o quitar el bloque elegido (también sirve con teclado)
function renderEditPanel(draft) {
  const b = draft.estado === 'DRAFT' ? draft.bloques.find((x) => x.id === state.weekEditItem) : null;
  if (!b) return '';
  return `
    <form class="week-edit-form card" data-item-id="${escapeHtml(b.id)}">
      <h3>${escapeHtml(b.title)}</h3>
      <p class="muted">${escapeHtml(KIND_LABELS[b.kind] ?? b.kind)}${b.explanation ? ` · ${escapeHtml(b.explanation)}` : ''}</p>
      <div class="field-row">
        <label class="field"><span>Día</span><select name="date">${weekDays(draft.semana_inicio).map((d) => `<option value="${d}" ${d === b.starts_at.slice(0, 10) ? 'selected' : ''}>${escapeHtml(dayLabel(d))}</option>`).join('')}</select></label>
        <label class="field"><span>Hora</span><input type="time" name="start" step="900" value="${escapeHtml(hhmm(b.starts_at))}"></label>
        ${b.starts_at === b.ends_at ? '<input type="hidden" name="minutes" value="0">' : `<label class="field"><span>Minutos</span><input type="number" name="minutes" min="15" step="15" value="${Math.round((Date.parse(b.ends_at) - Date.parse(b.starts_at)) / 60000)}"></label>`}
      </div>
      <div class="week-edit-actions">
        <button type="submit" class="btn btn-primary btn-sm">Guardar</button>
        <button type="button" class="btn btn-secondary btn-sm" data-week-remove="${escapeHtml(b.id)}">Quitar</button>
        <button type="button" class="btn btn-secondary btn-sm" data-week-cancel-edit>Cerrar</button>
      </div>
    </form>`;
}

// La vista Día detalla todo el día: cada bloque con su porqué, menú, fechas y totales
function renderDay(draft, date, layer, layersByDay, bloques) {
  const delDia = bloques.filter((b) => b.fecha === date).sort((a, b) => a.desde - b.desde);
  const sueno = sleepLines(draft.bloques.filter((b) => b.kind === 'sleep' && b.starts_at.startsWith(date)));
  const e = draft.entregables ?? {};
  const menu = (e.menu ?? []).find((m) => m.fecha === date)?.comidas ?? [];
  const fechas = (e.pagos_y_fechas ?? []).filter((a) => a.fecha === date);
  const l = layersByDay[date];
  const totales = new Map();
  for (const b of delDia) if (b.hasta > b.desde) totales.set(b.tipo, (totales.get(b.tipo) ?? 0) + b.hasta - b.desde);
  const horas = (m) => (m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}` : `${m} min`);
  const extras = layer === 'real' && l && !l.sin_plan
    ? [...l.real.filter((r) => !r.bloque && !r.comida).map((r) => `Fuera de plan: ${r.titulo ?? r.motivo ?? r.estado}`), ...(eatenText(l.comido) ? [eatenText(l.comido)] : [])]
    : [];
  return `
    <div class="today-grid">
      <article class="card">
        ${sueno.wake ? `<div class="week-sleep">${escapeHtml(sueno.wake)}</div>` : ''}
        <div class="list-stack">
          ${delDia.filter((b) => b.hasta > b.desde).map((b) => {
            const dentro = `<span><span class="mono">${reloj(b.desde)}</span> <strong>${escapeHtml(b.titulo)}</strong>${b.detalle ? `<br><small class="muted">${escapeHtml(b.detalle)}</small>` : ''}</span><small class="muted">${b.hasta > b.desde ? horas(b.hasta - b.desde) : 'aviso'}</small>`;
            return b.editable
              ? `<button type="button" class="list-row ag-row kind-${b.tipo}" data-week-edit="${escapeHtml(b.id)}">${dentro}</button>`
              : `<div class="list-row ag-row kind-${b.tipo} ${b.clase ?? ''}">${dentro}</div>`;
          }).join('') || vacio({ icon: 'agenda', titulo: 'Sin bloques este día', texto: 'Este día no tiene nada planeado.' })}
        </div>
        ${delDia.some((b) => b.hasta <= b.desde) ? `<h4>Extras del día</h4><div class="list-stack">${delDia.filter((b) => b.hasta <= b.desde).map((b) => (b.editable ? `<button type="button" class="list-row ag-row" data-week-edit="${escapeHtml(b.id)}"><span>${escapeHtml(b.titulo)}</span></button>` : `<div class="list-row"><span>${escapeHtml(b.titulo)}</span></div>`)).join('')}</div>` : ''}
        ${sueno.sleep ? `<div class="week-sleep">${escapeHtml(sueno.sleep)}</div>` : ''}
        ${extras.map((t) => `<p>${escapeHtml(t)}</p>`).join('')}
        ${draft.estado !== 'DRAFT' && date <= today() ? `<p class="today-actions"><button type="button" class="btn btn-primary" data-jump-view="cierre" data-close-date="${date}">Cerrar este día</button></p>` : ''}
      </article>
      <div class="view-stack">
        <article class="card"><h3>Menú del día</h3>${menu.length ? `<div class="list-stack">${menu.map((c) => `<div class="list-row"><span><small>${escapeHtml(MOMENTO_LABELS[c.momento] ?? c.momento)}:</small> ${escapeHtml(c.nombre ?? c.receta)}${c.porcion && c.porcion !== 1 ? ` ×${escapeHtml(c.porcion)}` : ''}</span></div>`).join('')}</div>` : '<p class="muted">Sin menú este día.</p>'}</article>
        ${fechas.length ? `<article class="card"><h3>Pagos y fechas</h3><div class="list-stack">${fechas.map((a) => `<div class="list-row"><span>${escapeHtml(a.titulo)}</span><small class="muted">${a.monto_centavos ? pesos(a.monto_centavos) : ''}</small></div>`).join('')}</div></article>` : ''}
        ${totales.size ? `<article class="card"><h3>Totales del día</h3><div class="list-stack">${[...totales].sort((a, b) => b[1] - a[1]).map(([k, m]) => `<div class="list-row"><span>${escapeHtml(KIND_LABELS[k] ?? k)}</span><small>${horas(m)}</small></div>`).join('')}</div></article>` : ''}
      </div>
    </div>`;
}

// Arrastrar (mover) y estirar (duración): solo en el borrador
export function bindAgendaDrag(root, rerender) {
  const grid = root.querySelector('.ag-grid');
  if (!grid) return;
  grid.addEventListener('pointerdown', (ev) => {
    const el = ev.target.closest('[data-drag]');
    if (!el || ev.button !== 0) return;
    const resize = ev.target.classList.contains('ag-resize');
    const inicio = { x: ev.clientX, y: ev.clientY, height: el.offsetHeight };
    const desde = Number(el.dataset.desde);
    const hasta = Number(el.dataset.hasta);
    let movido = false;
    const mover = (m) => {
      if (!movido && Math.abs(m.clientX - inicio.x) < 5 && Math.abs(m.clientY - inicio.y) < 5) return;
      movido = true;
      el.classList.add('is-dragging');
      if (resize) el.style.height = `${Math.max(12, inicio.height + m.clientY - inicio.y)}px`;
      else el.style.transform = `translate(${m.clientX - inicio.x}px, ${m.clientY - inicio.y}px)`;
    };
    const soltar = async (u) => {
      window.removeEventListener('pointermove', mover);
      window.removeEventListener('pointerup', soltar);
      if (!movido) return;
      // Evita que el soltar cuente también como clic
      window.addEventListener('click', (c) => { c.stopPropagation(); c.preventDefault(); }, { capture: true, once: true });
      setTimeout(() => el.classList.remove('is-dragging'), 0);
      const dMin = ((u.clientY - inicio.y) / PX) * 60;
      try {
        let d;
        if (resize) {
          const nuevos = Math.max(15, Math.round((hasta - desde + dMin) / 15) * 15);
          if (nuevos === hasta - desde) return await rerender();
          d = await patch('/api/week/draft/resize', { item_id: el.dataset.weekEdit, minutes: nuevos });
        } else {
          const col = [...grid.querySelectorAll('.ag-col')].find((c) => { const r = c.getBoundingClientRect(); return u.clientX >= r.left && u.clientX < r.right; });
          const fecha = col?.dataset.col ?? el.dataset.date;
          const start = Math.min(23 * 60 + 30, Math.max(0, Math.round((desde + dMin) / 30) * 30));
          if (fecha === el.dataset.date && start === desde) return await rerender();
          d = await patch('/api/week/draft/move', { item_id: el.dataset.weekEdit, date: fecha, start: reloj(start) });
        }
        showToast(`Versión ${d.version}: ${d.cambio}`, { type: 'ok' });
      } catch (err) {
        showToast(err.message, { type: 'err', remediation: err.remediation });
      }
      await rerender();
    };
    window.addEventListener('pointermove', mover);
    window.addEventListener('pointerup', soltar);
  });
}

// Solo los hábitos se pueden cambiar con un clic; lo demás se queda como aviso
function renderSuggestion(s) {
  const texto = `<span>${escapeHtml(s.texto ?? s.titulo ?? '')}</span><small>${escapeHtml(s.sugerencia ?? '')}</small>`;
  if (s.kind !== 'habit') return `<div class="sin-tarjeta">${texto}</div>`;
  const id = escapeHtml(s.entity_id);
  const boton = (dias, etiqueta) => `<button type="button" class="btn btn-secondary btn-sm" data-suggest-habit="${id}" data-dias="${dias}">${etiqueta}</button>`;
  const botones = s.tasa_otro >= 0.5
    ? (s.alcance === 'entre_semana' ? boton('0,6', 'Solo fin de semana') : boton('1,2,3,4,5', 'Solo entre semana'))
    : `${boton('1,3,5', '3 veces por semana')}${s.alcance === 'entre_semana' ? boton('0,6', 'Solo fin de semana') : boton('1,2,3,4,5', 'Solo entre semana')}`;
  return `<div class="sin-tarjeta">${texto}<div class="week-edit-actions">${botones}
    <form class="week-suggest-time" data-habit="${id}"><input type="time" name="hora" required aria-label="Nueva hora"><button type="submit" class="btn btn-secondary btn-sm">Cambiar hora</button></form></div></div>`;
}

async function applySuggestion(id, body, rerender) {
  await apiFetch(`/api/habits/${encodeURIComponent(id)}/adjust`, { method: 'PATCH', body: JSON.stringify(body) });
  showToast('Aplicado. Rearma el borrador para verlo en la semana.', { type: 'ok' });
  await rerender();
}

function renderNotices(draft) {
  const e = draft.entregables ?? {};
  const parts = [];
  if (e.carga?.isRelief) {
    parts.push(`<div class="week-notice warn"><strong>Semana de alivio (carga al ${Math.round(e.carga.factor * 100)} %).</strong> ${(e.carga.reasons ?? []).map(escapeHtml).join(' ')}</div>`);
  }
  if (draft.sin_espacio?.length) {
    const editable = draft.estado === 'DRAFT';
    parts.push(`<div class="week-notice warn"><strong>Sin espacio${editable ? ' · clic para ponerlo en un día' : ''}</strong><div class="sin-espacio">${draft.sin_espacio.map((u) => {
      const cabeza = `<span>${escapeHtml(u.title)}</span><small>${u.missingMinutes ? `${u.missingMinutes} min · ` : ''}${escapeHtml(u.reason)}</small>`;
      if (!editable) return `<div class="sin-tarjeta">${cabeza}</div>`;
      return `<details class="sin-tarjeta"><summary>${cabeza}</summary>
        <form class="week-place-form" data-demand="${escapeHtml(u.demandId)}">
          <label class="field"><span>Día</span><select name="date">${weekDays(draft.semana_inicio).map((d) => `<option value="${d}">${escapeHtml(dayLabel(d))}</option>`).join('')}</select></label>
          <label class="field"><span>Hora</span><input type="time" name="start" step="900" value="16:00" required></label>
          <label class="field"><span>Minutos</span><input type="number" name="minutes" min="15" step="15" value="${Math.max(15, Number(u.missingMinutes) || 30)}" required></label>
          <button type="submit" class="btn btn-primary btn-sm">Poner</button>
        </form></details>`;
    }).join('')}</div></div>`);
  }
  if (e.faltantes?.length) {
    parts.push(`<div class="week-notice"><strong>Faltan datos:</strong><ul>${e.faltantes.map((f) => `<li>${escapeHtml(f)}</li>`).join('')}</ul></div>`);
  }
  const sug = e.aprendizaje?.suggestions ?? [];
  if (sug.length) {
    parts.push(`<div class="week-notice"><strong>Sugerencias (tú decides)</strong><div class="sin-espacio">${sug.map(renderSuggestion).join('')}</div></div>`);
  }
  if ((e.ajustes_por_carga ?? []).length) {
    parts.push(`<details class="week-notice"><summary>Ajustes por lo aprendido o por alivio (${e.ajustes_por_carga.length})</summary><ul>${e.ajustes_por_carga.map((a) => `<li>${escapeHtml(a.texto ?? a.motivo ?? JSON.stringify(a))}</li>`).join('')}</ul></details>`);
  }
  return parts.join('');
}

function renderChanges(draft) {
  const diff = draft.diferencias;
  if (!diff || draft.version < 2) return '';
  const items = [
    ...diff.cambiados.map((c) => `Cambió <strong>${escapeHtml(c.titulo)}</strong>: ${escapeHtml(c.de.replace('T', ' '))} → ${escapeHtml(c.a.replace('T', ' '))}`),
    ...diff.agregados.map((c) => `Se agregó <strong>${escapeHtml(c.titulo)}</strong> (${escapeHtml(c.inicio.replace('T', ' ').slice(0, 16))})`),
    ...diff.quitados.map((c) => `Se quitó <strong>${escapeHtml(c.titulo)}</strong>`),
  ];
  return `<div class="week-notice"><strong>Versión ${draft.version}:</strong> ${escapeHtml(draft.cambio)}${items.length ? `<ul>${items.slice(0, 8).map((i) => `<li>${i}</li>`).join('')}</ul>` : ''}</div>`;
}

function renderDeliverables(draft) {
  const e = draft.entregables ?? {};
  const menu = e.menu ?? [];
  const compras = e.lista_compras ?? [];
  const rutina = e.rutina;
  const costo = compras.reduce((acc, c) => acc + (c.dinero_centavos ?? 0), 0);
  return `
    <div class="week-deliverables">
      ${e.holgura ? `<p class="muted">Carga de la semana: ${e.holgura.porcentaje} % de tus horas libres (${Math.round(e.holgura.planeadas_min / 60)} h de ${Math.round(e.holgura.disponibles_min / 60)} h). Lo complementario se detiene en ${e.holgura.tope_pct} % para dejar holgura.</p>` : ''}
      ${e.entradas ? `<details class="week-notice"><summary>Qué leyó Nexus para armar esta semana</summary><ul>${Object.entries(ENTRADAS_LABELS).map(([k, l]) => `<li>${escapeHtml(l)}: ${escapeHtml(String(e.entradas[k] ?? 0))}</li>`).join('')}<li>Horario de sueño: ${e.entradas.perfil?.sueno ? 'sí' : 'no (se usó 23:00 a 06:00)'}; horarios de trabajo: ${escapeHtml(String(e.entradas.perfil?.trabajo ?? 0))}</li><li>Menú: ${e.entradas.menu ? 'sí' : 'no'}; rutina: ${e.entradas.rutina ? 'sí' : 'no'}</li></ul></details>` : ''}
      ${(e.avisos_horario ?? []).length ? `<div class="card"><strong>Ajustes a tu horario y avisos de la semana</strong>${e.avisos_horario.map((t) => `<p class="muted">${escapeHtml(t)}</p>`).join('')}</div>` : ''}
      <details class="card" open>
        <summary><strong>Menú de la semana</strong></summary>
        ${e.nutricion_metas ? `<p class="muted">Meta del día: ${Math.round(e.nutricion_metas.energia_kcal_dia ?? 0)} kcal, ${Math.round(e.nutricion_metas.proteina_g_dia ?? 0)} g de proteína${e.nutricion_metas.imc ? ` · IMC ${escapeHtml(String(e.nutricion_metas.imc.valor))} (${escapeHtml(e.nutricion_metas.imc.clase)}, referencia OMS; no es diagnóstico)` : ''}.</p>` : ''}
        ${(e.nutricion_avisos ?? []).map((t) => `<p class="muted">${escapeHtml(typeof t === 'string' ? t : t.texto ?? '')}</p>`).join('')}
        ${menu.length ? `<div class="week-menu">${menu.map((d) => `
          <div><h4>${escapeHtml(dayLabel(d.fecha))}</h4><ul>${d.comidas.map((c) => `<li><small>${escapeHtml(MOMENTO_LABELS[c.momento] ?? c.momento)}:</small> ${escapeHtml(c.nombre ?? c.receta)}${c.porcion && c.porcion !== 1 ? ` ×${escapeHtml(c.porcion)}` : ''}</li>`).join('')}</ul></div>`).join('')}</div>` : '<p class="muted">Sin menú: revisa los datos que faltan.</p>'}
      </details>
      <details class="card">
        <summary><strong>Lista de compras</strong> (${compras.length} alimentos, costo conocido ${pesos(costo)})</summary>
        <ul class="week-list">${compras.map((c) => `<li>${escapeHtml(c.nombre)}: ${c.piezas ? `${c.piezas} pzas` : `${c.gramos} g crudo`}${c.rinde_cocido_g ? ` (rinde ${c.rinde_cocido_g} g cocido)` : ''} · ${pesos(c.dinero_centavos)}</li>`).join('')}</ul>
      </details>
      <details class="card">
        <summary><strong>Rutina de ejercicio</strong></summary>
        ${rutina ? `<ul class="week-list">${rutina.sesiones.map((s) => `<li>${escapeHtml(s.dia)}: ${escapeHtml(s.nombre)}${s.minutos ? ` (${s.minutos} min)` : ''}</li>`).join('')}</ul>${(rutina.avisos ?? []).map((a) => `<p class="muted">${escapeHtml(typeof a === 'string' ? a : a.texto ?? '')}</p>`).join('')}` : '<p class="muted">Sin rutina: revisa los datos que faltan.</p>'}
      </details>
      <details class="card" open>
        <summary><strong>Pagos, ahorro y fechas</strong></summary>
        <ul class="week-list">${(e.pagos_y_fechas ?? []).map((a) => `<li>${escapeHtml(dayLabel(a.fecha))}: ${escapeHtml(a.titulo)}${a.monto_centavos ? ` (${pesos(a.monto_centavos)})` : ''}</li>`).join('') || '<li class="muted">Nada esta semana.</li>'}</ul>
      </details>
    </div>
  `;
}

function renderDraftTools(draft) {
  const days = [0, 1, 2, 3, 4, 5, 6].map((i) => addDays(draft.semana_inicio, i));
  const dayOptions = days.map((d) => `<option value="${d}">${escapeHtml(dayLabel(d))}</option>`).join('');
  return `
    <div class="week-tools">
      <form id="week-add-form" class="card">
        <h3>Agregar algo</h3>
        <div class="field-row">
          <label class="field"><span>Qué</span><input name="title" required maxlength="80"></label>
          <label class="field"><span>Día</span><select name="date">${dayOptions}</select></label>
          <label class="field"><span>Hora</span><input type="time" name="start" step="1800" required value="18:00"></label>
          <label class="field"><span>Minutos (0 = aviso a esa hora)</span><input type="number" name="minutes" min="0" step="15" value="60" required></label>
        </div>
        <button type="submit" class="btn btn-secondary btn-sm">Agregar al borrador</button>
      </form>
      <form id="week-constraint-form" class="card">
        <h3>Restricción de un día</h3>
        <div class="field-row">
          <label class="field"><span>Día</span><select name="date">${dayOptions}</select></label>
          <label class="field"><span>Nada después de</span><input type="time" name="after" step="1800"></label>
          <label class="field"><span>Nada antes de</span><input type="time" name="before" step="1800"></label>
        </div>
        <button type="submit" class="btn btn-secondary btn-sm">Aplicar y reacomodar</button>
      </form>
      ${draft.restricciones?.length ? `<p class="muted">Restricciones: ${draft.restricciones.map((c) => `${escapeHtml(dayLabel(c.date))} ${escapeHtml(c.reason)}`).join(' · ')}</p>` : ''}
      <div class="week-tools-foot">
        <button type="button" class="btn btn-secondary btn-sm" data-week-rebuild>Volver a armar</button>
      </div>
    </div>
  `;
}

// F-2 (C-4): lo comido de verdad, con su estado frente a la meta (±5 %)
const LEDGER_LABEL = { ok: 'dentro de la meta', falta: 'por debajo', sobra: 'por encima', sin_datos: 'sin datos' };
function eatenText(comido) {
  if (!comido || comido.comidas_registradas === 0) return null;
  const e = comido.libro.energia_kcal;
  if (e.valor === null) return `Comidas: ${comido.comidas_registradas} registrada(s); energía sin datos.`;
  return `Comidas: ${comido.comidas_registradas} registrada(s) · ${Math.round(e.valor).toLocaleString('es-MX')} kcal${e.meta ? ` de ${e.meta.toLocaleString('es-MX')} (${LEDGER_LABEL[e.estado]})` : ''}${comido.estimada ? ' · una parte estimada' : ''} · proteína ${comido.proteina_g ?? '—'} g`;
}
function renderEatenLine(comido) {
  const t = eatenText(comido);
  return t ? [`<li><strong>${escapeHtml(t)}</strong></li>`] : [];
}

const HABIT_OPTIONS = [['COMPLETED', 'Sí'], ['PARTIAL', 'A medias'], ['MISSED', 'No']];
const LINEA_DE_LA_VIDA = 'Línea de la Vida (México, 24 h): 800 911 2000, o emergencias 911.';

// Hábitos, checks y cuestionarios: se marcan en el mismo cierre
function renderDailyMarks(ctx) {
  const habitos = ctx.habitos ?? [];
  const checks = ctx.checks ?? [];
  const cuestionarios = ctx.cuestionarios_pendientes ?? [];
  const elegir = (opciones, actual) => `<option value="">— sin marcar —</option>${opciones.map(([v, l]) => `<option value="${escapeHtml(v)}" ${actual === v ? 'selected' : ''}>${escapeHtml(l)}</option>`).join('')}`;
  return `
    ${habitos.length ? `<h4>Hábitos</h4><div class="list-stack">${habitos.map((h) => `
      <label class="list-row"><span>${escapeHtml(h.nombre)}</span>
        <select class="night-habit" data-habit-id="${escapeHtml(h.id)}" data-antes="${escapeHtml(h.estado ?? '')}">${elegir(HABIT_OPTIONS, h.estado)}</select></label>`).join('')}</div>` : ''}
    ${checks.length ? `<h4>Checks</h4><div class="list-stack">${checks.map((c) => `
      <label class="list-row"><span>${escapeHtml(c.nombre)}</span>
        <select class="night-check" data-check-id="${escapeHtml(c.id)}" data-antes="${escapeHtml(c.respuesta ?? '')}">${elegir(c.opciones.map((o) => [o, o]), c.respuesta)}</select></label>`).join('')}</div>` : ''}
    ${cuestionarios.map((q) => `
      <details class="night-questionnaire" data-questionnaire="${escapeHtml(q.id)}">
        <summary>${escapeHtml(q.nombre)} — pendiente (opcional)</summary>
        <p class="muted">${escapeHtml(q.instrucciones)}</p>
        ${q.preguntas.map((texto, i) => `
          <label class="field"><span>${i + 1}. ${escapeHtml(texto)}</span>
            <select class="night-answer">${elegir(q.opciones.map((o) => [String(o.valor), o.texto]), '')}</select></label>`).join('')}
        ${q.dificultad ? `<label class="field"><span>${escapeHtml(q.dificultad.pregunta)}</span>
          <select class="night-difficulty">${elegir(q.dificultad.opciones.map((o, i) => [String(i), o]), '')}</select></label>` : ''}
        ${q.id === 'phq9' ? `<p class="muted">Si la pregunta 9 te pasa a ti, no esperes: ${LINEA_DE_LA_VIDA}</p>` : ''}
      </details>`).join('')}`;
}

export function renderNightForm(ctx) {
  if (!ctx || ctx.sin_plan) return '';
  // H-22: sueño, trabajo, descansos y tiempo libre no hace falta registrarlos
  const bloques = ctx.bloques.filter((b) => !['sleep', 'work', 'rest', 'leisure', 'review'].includes(b.tipo) && !b.cancelado);
  const reg = ctx.registro_del_dia ?? {};
  return `
    <form id="night-form" class="card" data-date="${escapeHtml(ctx.date)}">
      <h3>Cerrar el día — ${escapeHtml(dayLabel(ctx.date))}</h3>
      <p class="muted">Sin IA y por excepción: lo planeado cuenta como hecho; marca solo lo que salió distinto. Nexus guarda todo en la bitácora y calcula los ajustes de mañana.</p>
      <datalist id="night-causas">${(ctx.causas ?? []).map((c) => `<option value="${escapeHtml(c)}">`).join('')}</datalist>
      ${renderMentions(ctx)}
      <div class="list-stack">
        ${bloques.map((b) => `
          <div class="list-row night-row" data-item-id="${escapeHtml(b.id)}">
            <span><span class="week-block-time">${hhmm(b.inicio)}</span> ${escapeHtml(b.titulo)}</span>
            <select class="night-status" aria-label="Qué pasó con ${escapeHtml(b.titulo)}">
              <option value="">— como se planeó —</option>
              ${REALITY_OPTIONS.map(([v, l]) => `<option value="${v}" ${b.realidad?.status === v ? 'selected' : ''}>${l}</option>`).join('')}
            </select>
            <input class="night-reason" list="night-causas" placeholder="Motivo (opcional)" aria-label="Motivo de ${escapeHtml(b.titulo)}" value="${escapeHtml(b.realidad?.motivo ?? '')}">
            <label class="checkbox-inline" title="Una emergencia, el clima, otra persona… No cuenta como falla para el aprendizaje"><input type="checkbox" class="night-external" ${b.realidad?.causa_externa ? 'checked' : ''}> Pasó algo externo</label>
          </div>`).join('')}
      </div>
      <label class="checkbox-inline"><input type="checkbox" name="resto_hecho" checked> Lo que no marqué se hizo como estaba planeado</label>
      ${renderMealsSection(ctx)}
      ${ctx.ajustes_por_confirmar.length ? `
        <h4>Ajustes de hoy: ¿pasaron?</h4>
        ${ctx.ajustes_por_confirmar.map((a) => `
          <label class="checkbox-inline"><input type="checkbox" class="night-adjust" data-adjust-id="${escapeHtml(a.id)}" checked> ${escapeHtml(a.motivo)}</label>`).join('')}` : ''}
      <div class="field-row">
        <label class="field"><span>Horas de sueño</span><input type="number" name="sleep_hours" min="0" max="16" step="0.5" value="${escapeHtml(reg.sleep_hours ?? '')}"></label>
        <label class="field"><span>Ánimo (1–5)</span><input type="number" name="mood" min="1" max="5" value="${escapeHtml(reg.mood ?? '')}"></label>
        <label class="field"><span>Energía (1–5)</span><input type="number" name="energy" min="1" max="5" value="${escapeHtml(reg.energy ?? '')}"></label>
        <label class="field"><span>Peso (kg)</span><input type="number" name="body_weight_kg" min="20" max="300" step="0.1" value="${escapeHtml(reg.body_weight_kg ?? '')}"></label>
      </div>
      ${renderDailyMarks(ctx)}
      ${(ctx.molestias_por_confirmar ?? []).length ? `
        <h4>Molestias de días anteriores</h4>
        ${ctx.molestias_por_confirmar.map((mo) => `
          <fieldset class="night-molestia" data-zona="${escapeHtml(mo.zona)}">
            <legend>${escapeHtml(mo.pregunta)} <small class="muted">(desde ${escapeHtml(mo.desde)})</small></legend>
            <label class="checkbox-inline"><input type="radio" name="molestia_sigue_${escapeHtml(mo.zona)}" value="si" checked> Sí, sigue</label>
            <label class="checkbox-inline"><input type="radio" name="molestia_sigue_${escapeHtml(mo.zona)}" value="no"> Ya no</label>
          </fieldset>`).join('')}` : ''}
      <div class="field-row">
        <label class="field"><span>Molestia (zona)</span><input name="molestia_zona" placeholder="por ejemplo, rodilla"></label>
        <label class="field"><span>Nota de la molestia</span><input name="molestia_nota"></label>
      </div>
      <button type="submit" class="btn btn-primary">Cerrar el día</button>
    </form>
  `;
}

// F-1 (C-1): las 5 comidas del menú sellado
const MEAL_STATE_OPTIONS = [['comi', 'Comí'], ['no_comi', 'No comí'], ['cambie', 'Cambié por otra']];
function renderMealsSection(ctx) {
  const comidas = ctx.comidas ?? [];
  if (comidas.length === 0) return '';
  const recetas = ctx.recetas ?? [];
  return `
    <h4>Comidas de hoy</h4>
    <label class="checkbox-inline"><input type="checkbox" name="comi_todo"> Comí todo como estaba en el menú</label>
    <div class="list-stack">
      ${comidas.map((c) => `
        <div class="list-row night-meal" data-momento="${escapeHtml(c.momento)}" style="flex-wrap:wrap;gap:6px;">
          <span><small>${escapeHtml(MOMENTO_LABELS[c.momento] ?? c.momento)}:</small> ${escapeHtml(c.nombre)}</span>
          <select class="meal-state" aria-label="Qué pasó con ${escapeHtml(c.nombre)}">
            <option value="">— sin registrar —</option>
            ${MEAL_STATE_OPTIONS.map(([v, l]) => `<option value="${v}" ${c.real?.estado === v ? 'selected' : ''}>${l}</option>`).join('')}
          </select>
          <select class="meal-recipe" aria-label="Qué comiste en lugar de ${escapeHtml(c.nombre)}">
            <option value="">(si cambiaste) ¿qué comiste?</option>
            ${recetas.map((r) => `<option value="${escapeHtml(r.id)}" ${c.real?.receta_real === r.id && r.id !== c.receta ? 'selected' : ''}>${escapeHtml(r.nombre)}</option>`).join('')}
          </select>
          <label class="checkbox-inline"><input type="checkbox" class="meal-dislike" ${c.real?.motivo === 'No me gusta' ? 'checked' : ''}> No me gusta</label>
        </div>`).join('')}
    </div>`;
}

// Paso 12 (I-2, I-3): lo que Nexus solo mencionó y lo inferido que conviene revisar primero
function renderMentions(ctx) {
  const menciones = ctx.menciones ?? [];
  const destacadas = ctx.destacadas ?? [];
  if (menciones.length === 0 && destacadas.length === 0) return '';
  return `
    <div class="week-notice" role="region" aria-label="Para revisar primero">
      ${menciones.map((m) => `
        <div class="list-row" style="flex-wrap:wrap;gap:6px;">
          <span><strong>No lo anoté:</strong> ${escapeHtml(m.resumen)}${m.evidencia ? ` <small class="muted">(${escapeHtml(m.evidencia)})</small>` : ''}</span>
          <span>
            <button type="button" class="btn btn-primary btn-sm" data-mention-confirm="${escapeHtml(m.id)}">Sí, anótalo</button>
            <button type="button" class="btn btn-sm" data-mention-dismiss="${escapeHtml(m.id)}">No</button>
          </span>
        </div>`).join('')}
      ${destacadas.map((d) => `
        <div class="list-row"><span><strong>Revisa:</strong> ${escapeHtml(d.resumen)} <small class="muted">— lo anoté, pero sueles cambiarlo; puedes deshacerlo en la bitácora.</small></span></div>`).join('')}
    </div>`;
}

export function renderNightResult(res) {
  if (!res) return '';
  return `
    <div class="card week-notice ok" role="status">
      <strong>Día cerrado.</strong>
      ${(res.para_decir ?? []).length ? `<ul>${res.para_decir.map((t) => `<li>${escapeHtml(t)}</li>`).join('')}</ul>` : '<p>Todo registrado. Sin ajustes para mañana.</p>'}
    </div>
  `;
}

// Semana (cuadrícula) o Día (detalle), sobre la misma semana
export async function renderWeekSubMode(modo = 'week') {
  if (!state.weekViewStart) state.weekViewStart = sundayOf(today());
  const weekStart = state.weekViewStart;
  const t = today();
  if (!state.weekLayerDate || state.weekLayerDate < weekStart || state.weekLayerDate > addDays(weekStart, 6)) {
    state.weekLayerDate = t >= weekStart && t <= addDays(weekStart, 6) ? t : weekStart;
  }
  const date = state.weekLayerDate;
  const nav = modo === 'day' ? renderDayNav(date) : renderWeekNav(weekStart);
  const draft = await loadDraft(weekStart);
  state.weekDraft = draft;

  if (!draft) {
    return `
      ${nav}
      <div class="empty-state">
        <h3>Aún no hay borrador para esta semana</h3>
        <p>Nexus lo arma con reglas a partir de tu perfil, hábitos, metas, comida, ejercicio, pagos y lo aprendido. Después lo revisas y lo apruebas.</p>
        <button type="button" class="btn btn-primary" data-week-build>Armar borrador</button>
      </div>
    `;
  }

  const borrador = draft.estado === 'DRAFT';
  const layer = borrador ? 'aprobado' : (state.agendaLayer ?? 'aprobado');
  const seal = borrador ? null : await apiFetch(`/api/week/seal?weekStart=${encodeURIComponent(weekStart)}`).catch(() => null);
  state.weather = await apiFetch('/api/weather').catch(() => null);
  const days = modo === 'day' ? [date] : weekDays(weekStart);
  const layersByDay = {};
  if (layer !== 'aprobado') {
    await Promise.all(days.map(async (d) => { layersByDay[d] = await apiFetch(`/api/day/layers?date=${encodeURIComponent(d)}`).catch(() => null); }));
  }
  const bloques = layerBlocks(layer, draft, layersByDay);
  const capas = borrador
    ? [['aprobado', 'Borrador', true], ['dia', 'Plan del día', false], ['real', 'Lo que pasó', false]]
    : [['aprobado', 'Aprobado', true], ['dia', 'Plan del día', true], ['real', 'Lo que pasó', true]];

  return `
    ${borrador ? `
      <div class="card week-approve ag-bar" role="region" aria-label="Aprobar la semana">
        <p><strong>Esta semana está en borrador (versión ${draft.version}).</strong> Puedes arrastrar y estirar sus bloques. Al aprobar queda sellada y ya no cambia; si no la apruebas, se sella sola el sábado a las 23:00.</p>
        <label class="checkbox-inline"><input type="checkbox" id="week-approve-check"> Revisé la semana y la apruebo</label>
        <button type="button" class="btn btn-primary" id="week-approve-btn" disabled>Aprobar y sellar</button>
      </div>` : `
      <div class="card ag-bar">
        <p><strong>Semana aprobada${draft.aprobacion === 'AUTO' ? ' automáticamente' : ''} — versión ${draft.version_aprobada}.</strong> <small>Sello ${escapeHtml(String(draft.sello ?? '').slice(0, 12))}…</small> ${seal?.ok ? '<span class="badge badge-ok">verificado</span>' : '<span class="badge badge-err">no coincide</span>'}</p>
      </div>`}
    <div class="ag-controls">
      ${nav}
      <div class="subtabs" role="group" aria-label="Qué se ve">${capas.map(([v, l, hay]) => `<button type="button" class="subtab ${layer === v ? 'active' : ''}" data-agenda-layer="${v}" aria-pressed="${layer === v}" ${hay ? '' : 'disabled title="Disponible cuando la semana esté aprobada"'}>${l}</button>`).join('')}</div>
    </div>
    ${renderWeatherNotice()}
    ${renderEditPanel(draft)}
    ${borrador ? renderChanges(draft) : ''}
    ${modo === 'day' ? renderDay(draft, date, layer, layersByDay, bloques) : renderGrid(draft, days, bloques)}
    ${borrador ? renderNotices(draft) : ''}
    ${modo === 'day' ? '' : `${renderDeliverables(draft)}${borrador ? renderDraftTools(draft) : ''}`}
  `;
}

function renderDayNav(date) {
  return `
    <div class="week-nav" role="group" aria-label="Elegir día">
      <button type="button" class="btn btn-secondary btn-sm" data-day-shift="-1" aria-label="Día anterior">←</button>
      <strong>${escapeHtml(dayLabel(date))} · ${escapeHtml(date)}</strong>
      <button type="button" class="btn btn-secondary btn-sm" data-day-shift="1" aria-label="Día siguiente">→</button>
      <button type="button" class="btn btn-secondary btn-sm" data-day-shift="today">Hoy</button>
    </div>
  `;
}

async function patch(path, body) {
  return apiFetch(path, { method: 'PATCH', body: JSON.stringify({ weekStart: state.weekViewStart, ...body }) });
}

export async function handleWeekClick(e, rerender) {
  const mention = e.target.closest('[data-mention-confirm], [data-mention-dismiss]');
  if (mention) {
    const confirm = Boolean(mention.dataset.mentionConfirm);
    const id = mention.dataset.mentionConfirm || mention.dataset.mentionDismiss;
    await apiFetch(`/api/night/mention/${confirm ? 'confirm' : 'dismiss'}`, { method: 'PATCH', body: JSON.stringify({ id }) });
    showToast(confirm ? 'Anotado.' : 'Descartado; no lo anoto.', { type: 'ok' });
    await rerender();
    return true;
  }
  const shift = e.target.closest('[data-week-shift]');
  if (shift) {
    const v = shift.dataset.weekShift;
    state.weekViewStart = v === 'today' ? sundayOf(today()) : addDays(state.weekViewStart, Number(v));
    state.weekEditItem = null;
    state.weekLayerDate = null;
    await rerender();
    return true;
  }
  if (e.target.closest('[data-week-build]') || e.target.closest('[data-week-rebuild]')) {
    await apiFetch('/api/week/draft', { method: 'POST', body: JSON.stringify({ weekStart: state.weekViewStart }) });
    showToast('Borrador armado por Nexus.', { type: 'ok' });
    await rerender();
    return true;
  }
  const sugerida = e.target.closest('[data-suggest-habit]');
  if (sugerida) {
    await applySuggestion(sugerida.dataset.suggestHabit, { frequency: { type: 'SPECIFIC_DAYS', weekdays: sugerida.dataset.dias.split(',').map(Number) } }, rerender);
    return true;
  }
  const edit = e.target.closest('[data-week-edit]');
  if (edit) {
    state.weekEditItem = edit.dataset.weekEdit;
    await rerender();
    document.querySelector('.week-edit-form input[name="start"]')?.focus();
    return true;
  }
  if (e.target.closest('[data-week-cancel-edit]')) {
    state.weekEditItem = null;
    await rerender();
    return true;
  }
  const remove = e.target.closest('[data-week-remove]');
  if (remove) {
    const d = await patch('/api/week/draft/remove', { item_id: remove.dataset.weekRemove });
    showToast(`Versión ${d.version}: ${d.cambio}`, { type: 'ok' });
    await rerender();
    return true;
  }
  if (e.target.id === 'week-approve-btn') {
    const res = await apiFetch('/api/week/draft/approve', { method: 'POST', body: JSON.stringify({ weekStart: state.weekViewStart }) });
    showToast(`Semana aprobada y sellada (versión ${res.version}).`, { type: 'ok' });
    await ensurePlanDelivery(res.entrega, { apiFetch, showToast });
    await rerender();
    return true;
  }
  const dayShift = e.target.closest('[data-day-shift]');
  if (dayShift) {
    const v = dayShift.dataset.dayShift;
    state.weekLayerDate = v === 'today' ? today() : addDays(state.weekLayerDate, Number(v));
    state.weekViewStart = sundayOf(state.weekLayerDate);
    state.weekEditItem = null;
    await rerender();
    return true;
  }
  const layerBtn = e.target.closest('[data-agenda-layer]');
  if (layerBtn) {
    state.agendaLayer = layerBtn.dataset.agendaLayer;
    await rerender();
    return true;
  }
  const openDay = e.target.closest('[data-agenda-day]');
  if (openDay) {
    state.weekLayerDate = openDay.dataset.agendaDay;
    state.planSubMode = 'day';
    await rerender();
    return true;
  }
  return false;
}

export function handleWeekChange(e) {
  if (e.target.id === 'week-approve-check') {
    const btn = document.getElementById('week-approve-btn');
    if (btn) btn.disabled = !e.target.checked;
    return true;
  }
  return false;
}

export async function handleWeekSubmit(form, rerender) {
  const fd = new FormData(form);
  if (form.classList.contains('week-suggest-time')) {
    await applySuggestion(form.dataset.habit, { hora: fd.get('hora') }, rerender);
    return true;
  }
  if (form.classList.contains('week-place-form')) {
    const d = await patch('/api/week/draft/add', { demand_id: form.dataset.demand, date: fd.get('date'), start: fd.get('start'), minutes: Number(fd.get('minutes')) });
    showToast(`Versión ${d.version}: ${d.cambio}`, { type: 'ok' });
    await rerender();
    return true;
  }
  if (form.classList.contains('week-edit-form')) {
    const itemId = form.dataset.itemId;
    const item = state.weekDraft?.bloques.find((b) => b.id === itemId);
    if (!item) return true;
    const minutes = Number(fd.get('minutes'));
    const currentMinutes = Math.round((Date.parse(item.ends_at) - Date.parse(item.starts_at)) / 60000);
    let d = null;
    if (fd.get('date') !== item.starts_at.slice(0, 10) || fd.get('start') !== hhmm(item.starts_at)) {
      d = await patch('/api/week/draft/move', { item_id: itemId, date: fd.get('date'), start: fd.get('start') });
    }
    if (minutes !== currentMinutes) d = await patch('/api/week/draft/resize', { item_id: itemId, minutes });
    state.weekEditItem = null;
    if (d) showToast(`Versión ${d.version}: ${d.cambio}`, { type: 'ok' });
    await rerender();
    return true;
  }
  if (form.id === 'week-add-form') {
    const d = await patch('/api/week/draft/add', {
      title: fd.get('title'), date: fd.get('date'), start: fd.get('start'), minutes: Number(fd.get('minutes')),
    });
    showToast(`Versión ${d.version}: ${d.cambio}`, { type: 'ok' });
    await rerender();
    return true;
  }
  if (form.id === 'week-constraint-form') {
    const d = await patch('/api/week/draft/constraint', {
      date: fd.get('date'), after: fd.get('after') || null, before: fd.get('before') || null,
    });
    showToast(`Versión ${d.version}: ${d.cambio}`, { type: 'ok' });
    await rerender();
    return true;
  }
  if (form.id === 'night-form') {
    const date = form.dataset.date;
    const bloques = [...form.querySelectorAll('.night-row')]
      .map((row) => ({ item_id: row.dataset.itemId, status: row.querySelector('.night-status').value, reason: row.querySelector('.night-reason').value.trim() || null, ...(row.querySelector('.night-external')?.checked ? { details: { causa_externa: true } } : {}) }))
      .filter((b) => b.status);
    const registro = {};
    for (const f of ['sleep_hours', 'mood', 'energy', 'body_weight_kg']) if (fd.get(f)) registro[f] = Number(fd.get(f));
    const ajustes = {};
    form.querySelectorAll('.night-adjust').forEach((c) => { ajustes[c.dataset.adjustId] = c.checked; });
    const molestias = fd.get('molestia_zona') ? [{ zona: String(fd.get('molestia_zona')).trim(), nota: String(fd.get('molestia_nota') ?? '').trim() || null }] : [];
    const lista = [...form.querySelectorAll('.night-meal')]
      .map((row) => {
        const estado = row.querySelector('.meal-state').value;
        if (!estado) return null;
        const receta = row.querySelector('.meal-recipe').value || null;
        return { momento: row.dataset.momento, estado, ...(estado === 'cambie' ? { receta_real: receta } : {}), ...(row.querySelector('.meal-dislike').checked ? { motivo: 'no_le_gusta' } : {}) };
      })
      .filter(Boolean);
    const comidas = fd.get('comi_todo') ? { todas: 'comi', lista } : { lista };
    const molestias_siguen = {};
    form.querySelectorAll('.night-molestia').forEach((fs) => {
      const marcado = fs.querySelector('input[type="radio"]:checked');
      if (marcado) molestias_siguen[fs.dataset.zona] = marcado.value === 'si';
    });
    const changed = (sel, map) => [...form.querySelectorAll(sel)].filter((x) => x.value && x.value !== x.dataset.antes).map(map);
    const habitos = changed('.night-habit', (x) => ({ habit_id: x.dataset.habitId, status: x.value }));
    const checks = changed('.night-check', (x) => ({ check_id: x.dataset.checkId, valor: x.value }));
    const cuestionarios = [];
    for (const q of form.querySelectorAll('.night-questionnaire')) {
      const valores = [...q.querySelectorAll('.night-answer')].map((x) => x.value);
      if (valores.every((v) => v === '')) continue;
      if (valores.some((v) => v === '')) {
        showToast('Un cuestionario quedó a medias: contéstalo completo o déjalo en blanco.', { type: 'err' });
        return true;
      }
      const dificultad = q.querySelector('.night-difficulty')?.value;
      cuestionarios.push({ cuestionario: q.dataset.questionnaire, respuestas: valores.map(Number), dificultad: dificultad ? Number(dificultad) : null });
    }
    const res = await apiFetch('/api/night/form', { method: 'POST', body: JSON.stringify({ date, form: { bloques, registro, ajustes, molestias, molestias_siguen, comidas, habitos, checks, cuestionarios, resto_hecho: Boolean(fd.get('resto_hecho')) } }) });
    if (cuestionarios.some((c) => c.cuestionario === 'phq9' && c.respuestas[8] > 0)) res.para_decir = [LINEA_DE_LA_VIDA, ...(res.para_decir ?? [])];
    state.weekNightResult = { ...res, date };
    showToast('Día cerrado.', { type: 'ok' });
    await rerender();
    return true;
  }
  return false;
}
