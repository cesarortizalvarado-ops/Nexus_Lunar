// Bloque C: los documentos de la semana y de cada día (texto para leer y JSON
// para los agentes). Pura: recibe el plan aprobado ya leído y los campos
// permitidos; no toca la base ni los archivos.

import { blockForExport } from './bridge-contract.js';
import { PLAN_FORMAT } from './bridge-contract-v2.js';
import { addDaysIso } from '../planning/periods.js';

const DAY_NAMES = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
const MEAL_NAMES = { desayuno: 'Desayuno', colacion_manana: 'Colación de la mañana', comida: 'Comida', colacion_tarde: 'Colación de la tarde', cena: 'Cena' };
const KIND_TEXT = { work: 'Trabajo', exercise: 'Ejercicio', meal: 'Comida', meal_prep: 'Preparar comida', task: 'Pendiente', project_work: 'Proyecto', habit: 'Hábito', finance_action: 'Finanzas', privado: 'Privado' };

// Área → nombre de su archivo
export const AREA_FILES = Object.freeze({
  alimentacion: 'Alimentación',
  ejercicio: 'Ejercicio',
  proyectos_y_tareas: 'Proyectos y tareas',
  habitos_y_rutinas: 'Hábitos y rutinas',
  aprendizaje: 'Aprendizaje',
  creativo: 'Creativo',
  hogar: 'Hogar',
  trabajo: 'Trabajo',
  vida_y_ocio: 'Vida y ocio',
  salud: 'Salud',
  familia: 'Familia',
  fiscal: 'Fiscal',
  pagos_y_ahorro: 'Pagos y ahorro',
  otros: 'Otros compromisos',
});

const AREA_BY_KIND = { meal: 'alimentacion', meal_prep: 'alimentacion', exercise: 'ejercicio', finance_action: 'pagos_y_ahorro', work: 'trabajo', habit: 'habitos_y_rutinas', learning: 'aprendizaje', creative: 'creativo', leisure: 'vida_y_ocio', rest: 'vida_y_ocio', social: 'vida_y_ocio' };
const AREA_BY_SOURCE = { nutrition: 'alimentacion', exercise: 'ejercicio', projects: 'proyectos_y_tareas', goals: 'proyectos_y_tareas', tasks: 'proyectos_y_tareas', habits: 'habitos_y_rutinas', learning: 'aprendizaje', creative: 'creativo', home_logistics: 'hogar', career: 'trabajo', work: 'trabajo', social: 'vida_y_ocio', wellbeing: 'vida_y_ocio', health_medical: 'salud', family_care: 'familia', fiscal: 'fiscal', finance: 'pagos_y_ahorro' };

export function areaOf(item) {
  if (item.kind === 'task' || item.kind === 'project_work') return AREA_BY_SOURCE[item.source_area] ?? 'proyectos_y_tareas';
  return AREA_BY_KIND[item.kind] ?? AREA_BY_SOURCE[item.source_area] ?? 'otros';
}

const hhmm = (iso) => (iso ? String(iso).slice(11, 16) : '');
export const dayName = (date) => DAY_NAMES[new Date(`${date}T12:00:00Z`).getUTCDay()];
const pesos = (centavos) => `$${(centavos / 100).toLocaleString('es-MX', { maximumFractionDigits: 2 })}`;
const horas = (b) => (b.inicio === b.fin ? `${hhmm(b.inicio)} (aviso)` : `${hhmm(b.inicio)}–${hhmm(b.fin)}`);
const nombreBloque = (b) => b.titulo ?? KIND_TEXT[b.tipo] ?? b.tipo;
const doc = (lines) => `${lines.join('\n').replace(/\n{3,}/g, '\n\n')}\n`;
const json = (o) => `${JSON.stringify(o, null, 2)}\n`;

const notaBase = (aprobacion) => `Plan base ${aprobacion.automatica ? 'aprobado automáticamente' : 'aprobado por el usuario'} el ${aprobacion.fecha}. Se publica una sola vez y no cambia; es una guía. Lo que pasa de verdad está en NexusLunar/diferencias/.`;

function blocks(items, allowed) {
  return items
    .filter((i) => i.kind !== 'sleep')
    .map((i) => {
      const b = blockForExport(i, allowed);
      return b ? { bloque_id: i.id, ...b, area: b.tipo === 'privado' ? null : areaOf(i) } : null;
    })
    .filter(Boolean);
}

const table = (bs) => ['| Hora | Qué |', '|---|---|', ...bs.map((b) => `| ${horas(b)} | ${nombreBloque(b)} |`)];

// ── Menú, ejercicio y pagos ──────────────────────────────────────────────────
const porcion = (c) => (c.porcion && c.porcion !== 1 ? ` (porción ×${c.porcion})` : '');
const ingredientes = (c) => (c.ingredientes?.length ? `: ${c.ingredientes.map((x) => `${x.nombre} ${x.gramos} g`).join(', ')}` : '');

function menuLines(comidas) {
  return (comidas ?? []).map((c) => `- **${MEAL_NAMES[c.momento] ?? c.momento}:** ${c.nombre ?? c.receta}${porcion(c)}${ingredientes(c)}`);
}

const serie = (e) => [
  e.series ? `${e.series} series` : null,
  e.repeticiones ? `${e.repeticiones} repeticiones` : null,
  e.reserva ? `dejando ${e.reserva} en reserva` : null,
  e.descanso_s ? `descanso ${e.descanso_s} s` : null,
].filter(Boolean).join(', ');

function sessionLines(s) {
  const out = [`**${s.nombre}**${s.minutos ? ` · ${s.minutos} min` : ''}`];
  for (const e of s.ejercicios ?? []) out.push(`- ${e.nombre}: ${serie(e)}`);
  return out;
}

// Cada sesión va el día en que quedó en tu agenda (el día que sugiere la
// biblioteca puede ser otro). Las que no alcanzaron hueco quedan sin fecha.
function placeSessions(items, sesiones) {
  const libres = [...(sesiones ?? [])];
  const puestas = [];
  for (const i of items.filter((x) => x.kind === 'exercise' && x.starts_at).sort((x, y) => x.starts_at.localeCompare(y.starts_at))) {
    const n = libres.findIndex((s) => String(i.title).includes(s.nombre));
    if (n < 0) continue;
    const [sesion] = libres.splice(n, 1);
    const fecha = i.starts_at.slice(0, 10);
    puestas.push({ ...sesion, dia: dayName(fecha).toLowerCase(), fecha });
  }
  return [...puestas, ...libres.map((s) => ({ ...s, dia: null, fecha: null }))];
}

function paymentLine(a, allowed) {
  const monto = allowed.has('finanzas.montos') && typeof a.monto_centavos === 'number' && !(allowed.has('agenda.titulos') && String(a.titulo).includes('$')) ? ` · ${pesos(a.monto_centavos)}` : '';
  const titulo = allowed.has('agenda.titulos') ? a.titulo : 'Pago o fecha';
  return `- ${a.fecha} · ${allowed.has('finanzas.montos') ? titulo : String(titulo).replace(/\s*:?\s*\$\s?[\d,.]+/g, '')}${monto}`;
}

const paymentData = (a, allowed) => ({
  fecha: a.fecha ?? null,
  tipo: a.tipo ?? null,
  titulo: allowed.has('agenda.titulos') ? (allowed.has('finanzas.montos') ? a.titulo : String(a.titulo).replace(/\s*:?\s*\$\s?[\d,.]+/g, '')) : 'Pago o fecha',
  ...(allowed.has('finanzas.montos') && typeof a.monto_centavos === 'number' ? { monto: a.monto_centavos / 100 } : {}),
});

// ── Plan de un día ───────────────────────────────────────────────────────────
export function dayDocuments({ fecha, items, entregables, aprobacion, allowed }) {
  const bloques = blocks(items, allowed);
  const comidas = allowed.has('menu.comidas') ? (entregables.menu?.find((d) => d.fecha === fecha)?.comidas ?? []) : [];
  const sesiones = allowed.has('ejercicio.sesiones') ? placeSessions(items, entregables.rutina?.sesiones).filter((s) => s.fecha === fecha) : [];
  const pagos = (entregables.pagos_y_fechas ?? []).filter((a) => a.fecha === fecha);
  const j = {
    formato: PLAN_FORMAT, tipo: 'diario', fecha, semana_aprobada: true, nota: notaBase(aprobacion),
    campos: [...allowed].sort(), bloques,
    menu: allowed.has('menu.comidas') ? comidas.map((c) => ({ comida: c.momento, nombre: c.nombre ?? c.receta, porcion: c.porcion ?? 1, ingredientes: c.ingredientes ?? [] })) : null,
    ejercicio: allowed.has('ejercicio.sesiones') ? sesiones.map((s) => ({ nombre: s.nombre, minutos: s.minutos, ejercicios: s.ejercicios ?? [] })) : null,
    pagos_y_fechas: pagos.map((a) => paymentData(a, allowed)),
  };
  const L = [`# Plan del ${dayName(fecha).toLowerCase()} ${fecha}`, '', `> ${j.nota}`, ''];
  if (bloques.length) L.push(...table(bloques), '');
  if (comidas.length) L.push('## Menú', '', ...menuLines(comidas), '');
  if (sesiones.length) { L.push('## Ejercicio', ''); for (const s of sesiones) L.push(...sessionLines(s), ''); }
  if (pagos.length) L.push('## Pagos y fechas de hoy', '', ...pagos.map((a) => paymentLine(a, allowed)), '');
  return { [`diario/${fecha}.json`]: json(j), [`diario/${fecha}.md`]: doc(L) };
}

// ── Semana: resumen general + un archivo por área ────────────────────────────
function blocksByDay(bloques) {
  const byDay = new Map();
  for (const b of bloques) {
    const f = String(b.inicio).slice(0, 10);
    if (!byDay.has(f)) byDay.set(f, []);
    byDay.get(f).push(b);
  }
  return [...byDay.entries()].sort();
}

function agendaLines(bloques, nivel = '##') {
  const L = [];
  for (const [f, bs] of blocksByDay(bloques)) {
    L.push(`${nivel} ${dayName(f)} ${f}`, '');
    for (const b of bs) L.push(`- ${horas(b)} ${nombreBloque(b)}`);
    L.push('');
  }
  return L;
}

function shoppingLines(lista, allowed) {
  return lista.map((x) => {
    const cant = x.gramos ? ` · ${x.gramos} g${x.piezas ? ` (${x.piezas} piezas)` : ''}` : '';
    const precio = allowed.has('finanzas.montos') && typeof x.dinero_centavos === 'number' ? ` · aprox. ${pesos(x.dinero_centavos)}` : '';
    return `- ${x.nombre ?? x.alimento}${cant}${precio}`;
  });
}

function foodSection(entregables, allowed, guias) {
  if (!allowed.has('menu.comidas')) return [];
  const L = [];
  if (entregables.menu?.length) {
    L.push('## Menú de la semana', '');
    for (const d of entregables.menu) L.push(`### ${dayName(d.fecha)} ${d.fecha}`, '', ...menuLines(d.comidas), '');
  }
  const lista = entregables.lista_compras ?? [];
  if (lista.length) {
    L.push('## Lista de compras', '', ...shoppingLines(lista, allowed), '');
    const total = lista.reduce((s, x) => s + (x.dinero_centavos ?? 0), 0);
    if (allowed.has('finanzas.montos') && total) L.push(`**Total aproximado:** ${pesos(total)}`, '');
  }
  if (entregables.de_tu_despensa?.length) {
    L.push('## De tu despensa', '', ...entregables.de_tu_despensa.map((x) => `- ${typeof x === 'string' ? x : `${x.nombre ?? x.alimento}${x.gramos ? ` · ${x.gramos} g` : ''}`}`), '');
  }
  const m = entregables.nutricion_metas;
  if (m && allowed.has('cuerpo.peso')) {
    L.push('## Metas de la semana', '');
    if (m.energia_kcal_dia) L.push(`- Energía: ${m.energia_kcal_dia} kcal al día`);
    if (m.proteina_g_dia) L.push(`- Proteína: ${m.proteina_g_dia} g al día`);
    if (m.fibra_g_dia) L.push(`- Fibra: ${m.fibra_g_dia} g al día`);
    if (m.imc) L.push(`- IMC: ${m.imc.valor} (${m.imc.clase})`);
    L.push('', ...(entregables.nutricion_avisos ?? []).map((a) => `- ${a}`), '');
  }
  if (guias.recetas.length) {
    L.push('## Cómo se prepara', '');
    for (const g of guias.recetas) L.push(`### ${g.nombre}`, '', g.texto, '');
  }
  return L;
}

function exerciseSection(entregables, allowed, guias, items) {
  if (!allowed.has('ejercicio.sesiones')) return [];
  const L = [];
  const sesiones = placeSessions(items, entregables.rutina?.sesiones);
  if (sesiones.length) {
    L.push('## Sesiones', '');
    for (const s of sesiones) L.push(`### ${s.fecha ? `${dayName(s.fecha)} ${s.fecha}` : 'Sin hueco en tu agenda'}`, '', ...sessionLines(s), '');
  }
  if (allowed.has('salud.molestias') && entregables.rutina?.avisos?.length) L.push('## Lo que cuida esta semana', '', ...entregables.rutina.avisos.map((a) => `- ${a}`), '');
  if (guias.ejercicios.length) {
    L.push('## Técnica', '');
    for (const g of guias.ejercicios) L.push(`### ${g.nombre}`, '', g.texto, '');
  }
  return L;
}

export function weekDocuments({ weekStart, items, entregables, aprobacion, allowed, guias = { recetas: [], ejercicios: [] } }) {
  const fin = addDaysIso(weekStart, 6);
  const bloques = blocks(items, allowed);
  const pagos = entregables.pagos_y_fechas ?? [];
  const periodo = `semana del ${weekStart} al ${fin}`;
  const files = {};

  const porArea = new Map();
  for (const b of bloques) {
    if (!b.area) continue;
    if (!porArea.has(b.area)) porArea.set(b.area, []);
    porArea.get(b.area).push(b);
  }
  const extra = {
    alimentacion: foodSection(entregables, allowed, guias),
    ejercicio: exerciseSection(entregables, allowed, guias, items),
    pagos_y_ahorro: pagos.length ? ['## Fechas, pagos y ahorro', '', ...pagos.map((a) => paymentLine(a, allowed)), ''] : [],
  };
  const areas = Object.keys(AREA_FILES).filter((a) => porArea.has(a) || extra[a]?.length);
  for (const a of areas) {
    const L = [`# ${AREA_FILES[a]} · ${periodo}`, '', `> ${notaBase(aprobacion)}`, ''];
    L.push(...(extra[a] ?? []));
    if (porArea.has(a)) L.push('## En tu agenda', '', ...agendaLines(porArea.get(a), '###'));
    files[`semanal/semana_${weekStart}_${a}.md`] = doc(L);
  }

  const j = {
    formato: PLAN_FORMAT, tipo: 'semanal', semana_inicio: weekStart, semana_fin: fin, estado: 'aprobada',
    aprobada_por: aprobacion.automatica ? 'automatica' : 'usuario', aprobada_en: aprobacion.fecha,
    version: aprobacion.version, nota: notaBase(aprobacion), campos: [...allowed].sort(), bloques,
    menu: allowed.has('menu.comidas') ? (entregables.menu ?? null) : null,
    lista_compras: allowed.has('menu.comidas')
      ? (entregables.lista_compras ?? []).map((x) => ({ alimento: x.nombre ?? x.alimento, cantidad: x.gramos ?? null, unidad: x.gramos ? 'g' : null, ...(allowed.has('finanzas.montos') && typeof x.dinero_centavos === 'number' ? { precio_aprox: x.dinero_centavos / 100 } : {}) }))
      : null,
    rutina: allowed.has('ejercicio.sesiones') ? (entregables.rutina?.sesiones ? placeSessions(items, entregables.rutina.sesiones) : null) : null,
    pagos_y_fechas: pagos.map((a) => paymentData(a, allowed)),
    archivos_por_area: areas.map((a) => `semana_${weekStart}_${a}.md`),
  };
  const L = [`# Semana del ${weekStart} al ${fin}`, '', `> ${j.nota}`, ''];
  const carga = entregables.carga;
  if (carga?.isRelief && allowed.has('bienestar.animo')) L.push(`**Semana de alivio** (carga al ${Math.round(carga.factor * 100)} %): ${(carga.reasons ?? []).join(' ')}`, '');
  if (areas.length) L.push('## Detalle por área', '', ...areas.map((a) => `- ${AREA_FILES[a]}: \`semana_${weekStart}_${a}.md\``), '');
  if (pagos.length) L.push('## Pagos y fechas', '', ...pagos.map((a) => paymentLine(a, allowed)), '');
  L.push(...agendaLines(bloques));
  files[`semanal/semana_${weekStart}.json`] = json(j);
  files[`semanal/semana_${weekStart}.md`] = doc(L);
  return files;
}
