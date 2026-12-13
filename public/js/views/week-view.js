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
  exercise: 'Ejercicio', habit: 'Hábito', task: 'Tarea', project_work: 'Proyecto', meal_prep: 'Cocina',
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
const visible = (b) => !String(b.id).startsWith('fill-') && b.kind !== 'sleep';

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

function renderBlock(b, draft) {
  const editable = draft.estado === 'DRAFT' && !String(b.id).startsWith('anchor-') && b.kind !== 'day_note';
  const editing = state.weekEditItem === b.id;
  const fijo = b.details?.fijado_por_usuario ? '<span class="badge badge-accent" title="Lo fijaste tú">fijo</span>' : '';
  return `
    <li class="week-block kind-${escapeHtml(b.kind)}">
      <div class="week-block-head">
        <span class="week-block-time">${b.kind === 'day_note' ? 'Todo el día' : b.starts_at === b.ends_at ? `${escapeHtml(hhmm(b.starts_at))} · aviso` : `${escapeHtml(hhmm(b.starts_at))}–${escapeHtml(hhmm(b.ends_at))}`}</span>
        <strong>${escapeHtml(b.title)}</strong> ${fijo}
      </div>
      <small class="week-block-why">${escapeHtml(KIND_LABELS[b.kind] ?? b.kind)}${b.explanation ? ` · ${escapeHtml(b.explanation)}` : ''}</small>
      ${
        editable
          ? editing
            ? `
        <form class="week-edit-form" data-item-id="${escapeHtml(b.id)}">
          <label class="field"><span>Día</span>
            <select name="date">${[0, 1, 2, 3, 4, 5, 6].map((i) => {
              const d = addDays(draft.semana_inicio, i);
              return `<option value="${d}" ${d === b.starts_at.slice(0, 10) ? 'selected' : ''}>${escapeHtml(dayLabel(d))}</option>`;
            }).join('')}</select>
          </label>
          <label class="field"><span>Hora</span><input type="time" name="start" step="1800" value="${escapeHtml(hhmm(b.starts_at))}"></label>
          ${b.starts_at === b.ends_at ? '<input type="hidden" name="minutes" value="0">' : `<label class="field"><span>Minutos</span><input type="number" name="minutes" min="15" step="15" value="${Math.round((Date.parse(b.ends_at) - Date.parse(b.starts_at)) / 60000)}"></label>`}
          <div class="week-edit-actions">
            <button type="submit" class="btn btn-primary btn-sm">Guardar</button>
            <button type="button" class="btn btn-secondary btn-sm" data-week-cancel-edit>Cancelar</button>
          </div>
        </form>`
            : `
        <div class="week-block-actions">
          <button type="button" class="btn btn-secondary btn-sm" data-week-edit="${escapeHtml(b.id)}" aria-label="Cambiar ${escapeHtml(b.title)}">Cambiar</button>
          <button type="button" class="btn btn-secondary btn-sm" data-week-remove="${escapeHtml(b.id)}" aria-label="Quitar ${escapeHtml(b.title)}">Quitar</button>
        </div>`
          : ''
      }
    </li>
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

function renderAgenda(draft) {
  const days = [0, 1, 2, 3, 4, 5, 6].map((i) => addDays(draft.semana_inicio, i));
  const acciones = draft.entregables?.pagos_y_fechas ?? [];
  return `
    <div class="week-grid">
      ${days
        .map((d) => {
          const blocks = draft.bloques.filter((b) => b.starts_at.startsWith(d) && visible(b));
          const marcas = acciones.filter((a) => a.fecha === d && a.tipo !== 'pago' && a.tipo !== 'ahorro');
          const sueno = sleepLines(draft.bloques.filter((b) => b.kind === 'sleep' && b.starts_at.startsWith(d)));
          return `
          <section class="week-day" aria-label="${escapeHtml(dayLabel(d))}">
            <h3>${escapeHtml(dayLabel(d))}</h3>
            ${marcas.map((a) => `<div class="week-mark" title="${escapeHtml(a.explicacion ?? '')}">🔔 ${escapeHtml(a.titulo)}</div>`).join('')}
            ${sueno.wake ? `<div class="week-sleep">☀️ ${escapeHtml(sueno.wake)}</div>` : ''}
            <ul class="week-blocks">${blocks.map((b) => renderBlock(b, draft)).join('') || '<li class="muted">Sin bloques</li>'}</ul>
            ${sueno.sleep ? `<div class="week-sleep">🌙 ${escapeHtml(sueno.sleep)}</div>` : ''}
          </section>`;
        })
        .join('')}
    </div>
  `;
}

function renderNotices(draft) {
  const e = draft.entregables ?? {};
  const parts = [];
  if (e.carga?.isRelief) {
    parts.push(`<div class="week-notice warn"><strong>Semana de alivio (carga al ${Math.round(e.carga.factor * 100)} %).</strong> ${(e.carga.reasons ?? []).map(escapeHtml).join(' ')}</div>`);
  }
  if (draft.sin_espacio?.length) {
    parts.push(`<div class="week-notice warn"><strong>Sin espacio:</strong><ul>${draft.sin_espacio.map((u) => `<li>${escapeHtml(u.title)}: ${escapeHtml(u.reason)}</li>`).join('')}</ul></div>`);
  }
  if (e.faltantes?.length) {
    parts.push(`<div class="week-notice"><strong>Faltan datos:</strong><ul>${e.faltantes.map((f) => `<li>${escapeHtml(f)}</li>`).join('')}</ul></div>`);
  }
  const sug = e.aprendizaje?.suggestions ?? [];
  if (sug.length) {
    parts.push(`<div class="week-notice"><strong>Sugerencias (tú decides):</strong><ul>${sug.map((s) => `<li>${escapeHtml(s.sugerencia ?? s.texto ?? s.resumen ?? JSON.stringify(s))}</li>`).join('')}</ul></div>`);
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

function renderLayers(layers) {
  if (!layers || layers.sin_plan) return '<p class="muted">Ese día no tiene plan aprobado.</p>';
  const realByItem = new Map(layers.real.filter((r) => r.bloque).map((r) => [r.bloque, r]));
  const fueraDePlan = layers.real.filter((r) => !r.bloque && !r.comida);
  const col = (title, rows) => `<div class="layer-col"><h4>${title}</h4><ul>${rows.join('') || '<li class="muted">Nada</li>'}</ul></div>`;
  return `
    <div class="layers">
      ${col('Plan aprobado', layers.aprobado.filter((b) => b.tipo !== 'sleep').map((b) => `<li><span class="week-block-time">${hhmm(b.inicio)}</span> ${escapeHtml(b.titulo)}</li>`))}
      ${col('Plan del día', layers.del_dia.filter((b) => b.tipo !== 'sleep').map((b) => `<li class="${b.cancelado ? 'is-cancelled' : ''}"><span class="week-block-time">${hhmm(b.inicio)}</span> ${escapeHtml(b.titulo)}${b.agregado ? ' <span class="badge badge-accent">agregado</span>' : ''}${b.ajustes.map((a) => `<br><small>↳ ${escapeHtml(a.motivo)} (${escapeHtml(a.estado === 'CONFIRMED' ? 'confirmado' : a.estado === 'DISCARDED' ? 'descartado' : 'por confirmar')})</small>`).join('')}</li>`))}
      ${col('Lo que pasó', [
        ...layers.del_dia.filter((b) => !['sleep', 'work', 'rest', 'leisure'].includes(b.tipo)).map((b) => {
          const r = realByItem.get(b.id);
          const label = r ? (REALITY_OPTIONS.find(([v]) => v === r.estado)?.[1] ?? r.estado) : 'Sin registrar';
          return `<li><span class="week-block-time">${hhmm(b.inicio)}</span> ${escapeHtml(b.titulo)}: <strong>${escapeHtml(label)}</strong>${r?.motivo ? ` — ${escapeHtml(r.motivo)}` : ''}</li>`;
        }),
        ...fueraDePlan.map((r) => `<li>Fuera de plan: ${escapeHtml(r.titulo ?? r.motivo ?? r.estado)}</li>`),
        ...renderEatenLine(layers.comido),
      ])}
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
  const bloques = ctx.bloques.filter((b) => !['sleep', 'work', 'rest', 'leisure'].includes(b.tipo) && !b.cancelado);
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

export async function renderWeekSubMode() {
  if (!state.weekViewStart) state.weekViewStart = sundayOf(today());
  const weekStart = state.weekViewStart;
  const draft = await loadDraft(weekStart);
  state.weekDraft = draft;

  if (!draft) {
    return `
      ${renderWeekNav(weekStart)}
      <div class="empty-state">
        <h3>Aún no hay borrador para esta semana</h3>
        <p>Nexus lo arma con reglas a partir de tu perfil, hábitos, metas, comida, ejercicio, pagos y lo aprendido. Después lo revisas y lo apruebas.</p>
        <button type="button" class="btn btn-primary" data-week-build>Armar borrador</button>
      </div>
    `;
  }

  if (draft.estado === 'DRAFT') {
    state.weather = await apiFetch('/api/weather').catch(() => null);
    return `
      ${renderWeekNav(weekStart)}
      <div class="card-head"><div><h2>Borrador — versión ${draft.version}</h2><small>Revisa, cambia lo que quieras y aprueba. Lo que muevas queda fijo.</small></div><span class="badge badge-warn">Borrador</span></div>
      <div class="card week-approve" role="region" aria-label="Aprobar la semana">
        <p><strong>Esta semana todavía no está aprobada.</strong> Al aprobar, la versión ${draft.version} queda sellada y ya no cambia; los cambios del día a día van al plan del día. Tus planes se guardan en tu carpeta en ese momento, una sola vez. Si no la apruebas, Nexus la sella sola el sábado a las 23:00.</p>
        <label class="checkbox-inline"><input type="checkbox" id="week-approve-check"> Revisé la semana y la apruebo</label>
        <button type="button" class="btn btn-primary" id="week-approve-btn" disabled>Aprobar y sellar</button>
      </div>
      ${renderChanges(draft)}
      ${renderNotices(draft)}
      ${renderWeatherNotice()}
      ${renderAgenda(draft)}
      ${renderDeliverables(draft)}
      ${renderDraftTools(draft)}
    `;
  }

  // Semana sellada: 3 capas por día y cierre del día
  const seal = await apiFetch(`/api/week/seal?weekStart=${encodeURIComponent(weekStart)}`).catch(() => null);
  const t = today();
  const inWeek = t >= weekStart && t <= addDays(weekStart, 6);
  if (!state.weekLayerDate || state.weekLayerDate < weekStart || state.weekLayerDate > addDays(weekStart, 6)) {
    state.weekLayerDate = inWeek ? t : weekStart;
  }
  const date = state.weekLayerDate;
  state.weather = await apiFetch('/api/weather').catch(() => null);
  const [layers, nightCtx] = await Promise.all([
    apiFetch(`/api/day/layers?date=${encodeURIComponent(date)}`).catch(() => null),
    date <= t ? apiFetch(`/api/night/context?date=${encodeURIComponent(date)}`).catch(() => null) : Promise.resolve(null),
  ]);
  return `
    ${renderWeekNav(weekStart)}
    ${renderWeatherNotice()}
    <div class="card-head">
      <div><h2>Semana aprobada${draft.aprobacion === 'AUTO' ? ' automáticamente' : ''} — versión ${draft.version_aprobada}</h2>
      <small>Sello ${escapeHtml(String(draft.sello ?? '').slice(0, 12))}… ${seal?.ok ? '<span class="badge badge-ok">verificado</span>' : '<span class="badge badge-err">no coincide</span>'}</small></div>
      <span class="badge badge-accent">Sellada</span>
    </div>
    <div class="subtabs" role="tablist" aria-label="Días de la semana">
      ${[0, 1, 2, 3, 4, 5, 6].map((i) => {
        const d = addDays(weekStart, i);
        return `<button type="button" class="subtab ${d === date ? 'active' : ''}" data-week-day="${d}" aria-pressed="${d === date}">${escapeHtml(dayLabel(d))}${d === t ? ' · hoy' : ''}</button>`;
      }).join('')}
    </div>
    ${renderLayers(layers)}
    ${state.weekNightResult?.date === date ? renderNightResult(state.weekNightResult) : ''}
    ${date <= t ? renderNightForm(nightCtx) : '<p class="muted">El cierre del día se hace esa misma noche.</p>'}
    <details class="card"><summary><strong>Agenda completa aprobada</strong></summary>${renderAgenda(draft)}</details>
    ${renderDeliverables(draft)}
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
  const day = e.target.closest('[data-week-day]');
  if (day) {
    state.weekLayerDate = day.dataset.weekDay;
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
