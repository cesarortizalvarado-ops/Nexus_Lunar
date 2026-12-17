// Puente versión 2 (R2): contrato con Gemini (Tasks, Neon) y Meta Muse a través
// de la carpeta AsistentePersonal sincronizada con Drive. Puro: sin archivos ni base.
//
// Los agentes escriben en AGemini/ o AMuse/ (capturas/ y real-diario/).
// Nexus escribe en NexusLunar/ (planes/, diferencias/, acuses/, procesados/).
// Especificación para el usuario: docs/integraciones/INSTRUCCIONES_AGENTES.md.

import { validateQuestionnaireAnswers } from '../personal/questionnaires.js';

export const BRIDGE_V2_FORMAT = 'nexus-puente/2';
export const REAL_DAY_FORMAT = 'nexus-real-diario/1';
export const NIGHT_LIST_FORMAT = 'nexus-noche/1';
export const REAL_HABIT_STATES = Object.freeze({ cumplido: 'COMPLETED', a_medias: 'PARTIAL', no_cumplido: 'MISSED', omitido: 'SKIPPED' });
export const PLAN_FORMAT = 'nexus-plan/1';
export const ACK_FORMAT = 'nexus-acuse/1';

export const AGENT_FOLDERS = Object.freeze({ AGemini: 'gemini', AMuse: 'muse' });
export const BRIDGE_V2_LIMITS = Object.freeze({ maxBytes: 1024 * 1024, maxEventos: 200, diasAtras: 14, gastoInusual: 20000 });

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const HOUR = /^([01]\d|2[0-3]):[0-5]\d$/;
const ORIGENES = Object.values(AGENT_FOLDERS);

// Campos: 'texto' | 'fecha' | 'hora' | 'numero' | 'entero' | 'lista:<a|b>' | 'conceptos'; '?' = opcional
const TIPOS_CREACION = {};
const TIPOS_BASE = {
  nota: { texto: 'Nota para tu Bandeja de Entrada', campos: { texto: 'texto', area: 'texto?' } },
  tarea: { texto: 'Tarea nueva', campos: { titulo: 'texto', fecha_limite: 'fecha?', minutos_estimados: 'entero?', proyecto: 'texto?', notas: 'texto?' } },
  idea: { texto: 'Idea (proyecto en planeación)', campos: { titulo: 'texto', descripcion: 'texto?', app_destino: 'lista:music|animacion|motion|escuela?', area: 'texto?' } },
  proyecto: { texto: 'Proyecto activo con horas por semana (entra a la agenda)', campos: { titulo: 'texto', horas_semana: 'numero', fecha_objetivo: 'fecha?', descripcion: 'texto?' } },
  gasto: { texto: 'Gasto o ticket', campos: { fecha: 'fecha', total: 'numero', comercio: 'texto?', categoria: 'texto?', cuenta: 'texto?', conceptos: 'conceptos?', notas: 'texto?', foto: 'texto?' } },
  peso: { texto: 'Peso del día', campos: { fecha: 'fecha', kg: 'numero' } },
  actividad: { texto: 'Actividad del día', campos: { fecha: 'fecha', pasos: 'entero?', minutos_activos: 'entero?', kcal: 'numero?' } },
  cambio_borrador: {
    texto: 'Cambio al borrador de la semana (nunca a una semana aprobada)',
    campos: {
      semana: 'fecha',
      accion: 'lista:mover|duracion|quitar|agregar|restriccion',
      bloque_id: 'texto?',
      fecha: 'fecha?',
      hora: 'hora?',
      minutos: 'entero?',
      titulo: 'texto?',
      despues_de: 'hora?',
      antes_de: 'hora?',
      motivo: 'texto?',
    },
  },
  // C5: análisis o mediciones de salud (se guardan en tu historial clínico; Nexus no diagnostica)
  medicion: {
    texto: 'Medición de salud (presión, glucosa, colesterol, triglicéridos)',
    campos: { fecha: 'fecha', tipo: 'lista:presion|glucosa|trigliceridos|colesterol_total|ldl|hdl', valor: 'numero', valor2: 'numero?', unidad: 'lista:mg/dL|mmHg?', notas: 'texto?' },
  },
  // C5: una app del ecosistema avisa que un proyecto avanzó (etapa) o terminó
  avance_proyecto: {
    texto: 'Avance de un proyecto (etapa nueva, pausa o terminado)',
    campos: { proyecto: 'texto', etapa: 'texto?', estado: 'lista:en_curso|pausado|terminado?', notas: 'texto?' },
  },
};

// Lo que se crea desde el teléfono (2026-12-13): hábitos, metas, eventos,
// ingresos y elementos de los espacios de vida
Object.assign(TIPOS_CREACION, {
  habito: { texto: 'Hábito nuevo', campos: { nombre: 'texto', frecuencia: 'lista:diario|dias|veces_semana', dias: 'texto?', veces: 'entero?', descripcion: 'texto?' } },
  meta: { texto: 'Meta nueva', campos: { titulo: 'texto', descripcion: 'texto?', fecha_objetivo: 'fecha?' } },
  evento: { texto: 'Evento o fecha importante (con hora entra a la agenda)', campos: { titulo: 'texto', fecha: 'fecha', hora: 'hora?', minutos: 'entero?', categoria: 'lista:cumpleanos|aniversario|renovacion|vencimiento|otra?', notas: 'texto?' } },
  ingreso: { texto: 'Ingreso de dinero', campos: { fecha: 'fecha', total: 'numero', concepto: 'texto?', categoria: 'texto?', cuenta: 'texto?' } },
  jornada: { texto: 'Jornada de conductor de app (la gasolina va aparte, como gasto)', campos: { fecha: 'fecha', horas: 'numero', ganancia: 'numero', km: 'numero?', app: 'texto?', cuenta: 'texto?' } },
  clima: { texto: 'Pronóstico del tiempo de un día', campos: { fecha: 'fecha', lluvia_pct: 'entero?', max_c: 'grados?', min_c: 'grados?', ciudad: 'texto?' } },
  espacio: { texto: 'Elemento de un espacio de vida', campos: { area: 'texto', clase: 'texto', titulo: 'texto', estado: 'texto?', prioridad: 'lista:baja|media|alta?', fecha_limite: 'fecha?', monto: 'numero?', notas: 'texto?' } },
});
// Marcar lo que ya pasó (2026-12-16): la tarea que se hizo, el pago que se pagó, algo que ocurrió en un espacio
const TIPOS_MARCA = {
  tarea_hecha: { texto: 'Tarea que ya se hizo (la busca por su título exacto)', campos: { titulo: 'texto', fecha: 'fecha?' } },
  pago_hecho: { texto: 'Pago pendiente que ya se pagó (lo busca por su nombre exacto; sin "monto" usa el previsto)', campos: { nombre: 'texto', monto: 'numero?', fecha: 'fecha?', cuenta: 'texto?' } },
  registro_espacio: {
    texto: 'Algo que pasó en un elemento de un espacio (servicio hecho, contacto, sesión, medida o pago)',
    campos: { area: 'texto', elemento: 'texto', tipo: 'lista:servicio|contacto|sesion|metrica|pago', fecha: 'fecha?', minutos: 'entero?', valor: 'numero?', unidad: 'texto?', tema: 'texto?', notas: 'texto?' },
  },
};
export const BRIDGE_V2_TYPES = Object.freeze({ ...TIPOS_BASE, ...TIPOS_CREACION, ...TIPOS_MARCA });
export const DIAS_SEMANA = Object.freeze(['domingo', 'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado']);
export const diasDeTexto = (texto) => String(texto ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').split(/[,; ]+/).filter((x) => x && x !== 'y').map((x) => DIAS_SEMANA.indexOf(x));

// Reservados: se documentan pero aún no se aceptan
export const BRIDGE_V2_RESERVED = Object.freeze({});

// Rango posible (no de salud): fuera de esto es un error de captura
const MEDICION_POSIBLE = { presion: [50, 260], glucosa: [20, 600], trigliceridos: [10, 2000], colesterol_total: [50, 600], ldl: [10, 400], hdl: [5, 200] };
const MEDICION_UNIDAD = { presion: 'mmHg', glucosa: 'mg/dL', trigliceridos: 'mg/dL', colesterol_total: 'mg/dL', ldl: 'mg/dL', hdl: 'mg/dL' };

function addDays(date, n) {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

const isDate = (v) => DATE.test(String(v)) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`));

// Lo inequívoco se normaliza (las IAs lo escriben así sin querer); lo ambiguo se rechaza.
const sinAcentos = (t) => String(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const NUM_TEXTO = /^\s*-?\d+(\.\d+)?\s*$/;
const comoNumero = (v) => (typeof v === 'string' && NUM_TEXTO.test(v) ? Number(v) : v);
const comoHora = (v) => (typeof v === 'string' && /^\s*\d:[0-5]\d\s*$/.test(v) ? `0${v.trim()}` : typeof v === 'string' ? v.trim() : v);

// Texto de un archivo JSON escrito por una IA: sin BOM y sin cerca de código (```json … ```).
export function parseJsonFromAgent(texto) {
  let t = String(texto ?? '').replace(/^\uFEFF/, '').trim();
  const cerca = t.match(/^```[a-zA-Z]*\s*\n([\s\S]*?)\n?```$/);
  if (cerca) t = cerca[1].trim();
  return JSON.parse(t);
}

function checkField(tipoEv, campo, regla, v) {
  const tipo = regla.replace(/\?$/, '');
  if (tipo === 'texto') {
    if (typeof v !== 'string' || !v.trim() || v.trim().length > 2000) return { error: `${tipoEv}: "${campo}" debe ser texto de 1 a 2000 caracteres.` };
    return { value: v.trim() };
  }
  if (tipo === 'fecha') return isDate(v) ? { value: v } : { error: `${tipoEv}: "${campo}" debe ser una fecha AAAA-MM-DD.` };
  if (tipo === 'hora') return HOUR.test(String(comoHora(v))) ? { value: comoHora(v) } : { error: `${tipoEv}: "${campo}" debe ser una hora HH:MM de 24 horas.` };
  v = tipo === 'texto' || tipo === 'fecha' || tipo === 'hora' || tipo.startsWith('lista:') || tipo === 'conceptos' ? v : comoNumero(v);
  if (tipo === 'numero') return typeof v === 'number' && Number.isFinite(v) && v >= 0 ? { value: v } : { error: `${tipoEv}: "${campo}" debe ser un número mayor o igual a 0.` };
  if (tipo === 'grados') return typeof v === 'number' && v >= -60 && v <= 60 ? { value: v } : { error: `${tipoEv}: "${campo}" debe ser una temperatura en °C (-60 a 60).` };
  if (tipo === 'entero') return Number.isInteger(v) && v >= 0 && v <= 200000 ? { value: v } : { error: `${tipoEv}: "${campo}" debe ser un número entero mayor o igual a 0.` };
  if (tipo.startsWith('lista:')) {
    const ok = tipo.slice(6).split('|');
    const canon = typeof v === 'string' ? ok.find((o) => sinAcentos(o).toLowerCase() === sinAcentos(v).trim().toLowerCase()) : undefined;
    return canon !== undefined ? { value: canon } : { error: `${tipoEv}: "${campo}" debe ser uno de: ${ok.join(', ')}.` };
  }
  if (tipo === 'conceptos') {
    if (!Array.isArray(v) || v.length > 200) return { error: `${tipoEv}: "conceptos" debe ser una lista (máximo 200).` };
    const out = [];
    for (const [i, c] of v.entries()) {
      if (!c || typeof c !== 'object' || Array.isArray(c)) return { error: `${tipoEv}: el concepto ${i + 1} no es un objeto.` };
      const extra = Object.keys(c).filter((k) => !['descripcion', 'cantidad', 'unidad', 'precio'].includes(k));
      if (extra.length) return { error: `${tipoEv}: el concepto ${i + 1} trae campos que no se aceptan: ${extra.join(', ')}.` };
      if (typeof c.descripcion !== 'string' || !c.descripcion.trim()) return { error: `${tipoEv}: al concepto ${i + 1} le falta "descripcion".` };
      for (const k of ['cantidad', 'precio']) {
        c[k] = comoNumero(c[k]);
        if (c[k] !== undefined && c[k] !== null && !(typeof c[k] === 'number' && Number.isFinite(c[k]) && c[k] >= 0)) return { error: `${tipoEv}: en el concepto ${i + 1}, "${k}" debe ser un número.` };
      }
      if (c.unidad !== undefined && c.unidad !== null && typeof c.unidad !== 'string') return { error: `${tipoEv}: en el concepto ${i + 1}, "unidad" debe ser texto.` };
      out.push({ descripcion: c.descripcion.trim(), cantidad: c.cantidad ?? null, unidad: c.unidad ?? null, precio: c.precio ?? null });
    }
    return { value: out };
  }
  return { error: `${tipoEv}: regla desconocida para "${campo}".` };
}

// Sobre de un archivo de capturas. El origen debe coincidir con la carpeta.
export function validateEnvelopeV2(doc, { origenCarpeta = null } = {}) {
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) return { ok: false, motivo: 'El archivo no es un objeto JSON.' };
  if (doc.formato !== BRIDGE_V2_FORMAT) return { ok: false, motivo: `Formato desconocido: "${doc.formato ?? '(falta)'}". En capturas/ se espera "${BRIDGE_V2_FORMAT}".` };
  if (!ORIGENES.includes(doc.origen)) return { ok: false, motivo: `"origen" debe ser ${ORIGENES.map((o) => `"${o}"`).join(' o ')}.` };
  if (origenCarpeta && doc.origen !== origenCarpeta) return { ok: false, motivo: `El archivo dice origen "${doc.origen}" pero está en la carpeta de "${origenCarpeta}".` };
  if (!Array.isArray(doc.eventos) || doc.eventos.length === 0) return { ok: false, motivo: 'Falta la lista "eventos" o está vacía.' };
  if (doc.eventos.length > BRIDGE_V2_LIMITS.maxEventos) return { ok: false, motivo: `Demasiados eventos (${doc.eventos.length}); el máximo es ${BRIDGE_V2_LIMITS.maxEventos}.` };
  const extra = Object.keys(doc).filter((k) => !['formato', 'origen', 'enviado_en', 'eventos'].includes(k));
  if (extra.length) return { ok: false, motivo: `Campos que el formato no conoce: ${extra.join(', ')}.` };
  return { ok: true, origen: doc.origen, eventos: doc.eventos };
}

// Un evento → { estado: 'valido'|'rechazado'|'cuarentena', motivo, tipo, datos }
export function classifyEventV2(ev, { hoy }) {
  if (!ev || typeof ev !== 'object' || Array.isArray(ev)) return { estado: 'rechazado', motivo: 'El evento no es un objeto.' };
  if (BRIDGE_V2_RESERVED[ev.tipo]) return { estado: 'rechazado', motivo: `El tipo "${ev.tipo}" todavía no está activo (${BRIDGE_V2_RESERVED[ev.tipo]}).` };
  const def = BRIDGE_V2_TYPES[ev.tipo];
  if (!def) return { estado: 'rechazado', motivo: `Tipo desconocido: "${ev.tipo}". Permitidos: ${Object.keys(BRIDGE_V2_TYPES).join(', ')}.` };
  if (typeof ev.event_id !== 'string' || !/^[A-Za-z0-9_.:-]{3,120}$/.test(ev.event_id)) return { estado: 'rechazado', motivo: 'Falta "event_id" (3 a 120 letras, números, guion, punto o dos puntos) y no debe cambiar si se reenvía.' };
  const extraEv = Object.keys(ev).filter((k) => !['event_id', 'tipo', 'ocurrio_en', 'datos'].includes(k));
  if (extraEv.length) return { estado: 'rechazado', motivo: `Campos que el formato no conoce: ${extraEv.join(', ')}.` };
  const d = ev.datos ?? {};
  if (typeof d !== 'object' || Array.isArray(d)) return { estado: 'rechazado', motivo: '"datos" debe ser un objeto.' };
  const extra = Object.keys(d).filter((k) => !(k in def.campos));
  if (extra.length) return { estado: 'rechazado', motivo: `${ev.tipo}: campos que no se aceptan: ${extra.join(', ')}.` };
  const datos = {};
  for (const [campo, regla] of Object.entries(def.campos)) {
    const v = d[campo];
    if (v === undefined || v === null || v === '') {
      if (!regla.endsWith('?')) return { estado: 'rechazado', motivo: `${ev.tipo}: falta "${campo}".` };
      continue;
    }
    const r = checkField(ev.tipo, campo, regla, v);
    if (r.error) return { estado: 'rechazado', motivo: r.error };
    datos[campo] = r.value;
  }

  // Reglas por tipo (lo imposible se rechaza; lo dudoso va a cuarentena)
  if (ev.tipo === 'peso' && (datos.kg < 20 || datos.kg > 350)) return { estado: 'rechazado', motivo: `peso: ${datos.kg} kg no es un peso posible (20 a 350).` };
  if (ev.tipo === 'actividad' && datos.pasos === undefined && datos.minutos_activos === undefined && datos.kcal === undefined) {
    return { estado: 'rechazado', motivo: 'actividad: trae al menos pasos, minutos_activos o kcal.' };
  }
  if (ev.tipo === 'gasto' && datos.total <= 0) return { estado: 'rechazado', motivo: 'gasto: el total debe ser mayor a 0.' };
  if (ev.tipo === 'medicion') {
    const [min, max] = MEDICION_POSIBLE[datos.tipo];
    if (datos.valor < min || datos.valor > max) return { estado: 'rechazado', motivo: `medicion: ${datos.valor} no es un valor posible de ${datos.tipo} (${min} a ${max}).` };
    if (datos.unidad && datos.unidad !== MEDICION_UNIDAD[datos.tipo]) return { estado: 'rechazado', motivo: `medicion: ${datos.tipo} se mide en ${MEDICION_UNIDAD[datos.tipo]}, no en ${datos.unidad}.` };
    if (datos.tipo === 'presion' && (datos.valor2 === undefined || datos.valor2 < 30 || datos.valor2 >= datos.valor)) return { estado: 'rechazado', motivo: 'medicion: la presión necesita "valor" (sistólica) y "valor2" (diastólica, menor que la sistólica).' };
    if (datos.tipo !== 'presion' && datos.valor2 !== undefined) return { estado: 'rechazado', motivo: 'medicion: "valor2" solo se usa en la presión.' };
  }
  if (ev.tipo === 'avance_proyecto' && datos.etapa === undefined && datos.estado === undefined) return { estado: 'rechazado', motivo: 'avance_proyecto: di la "etapa" nueva o el "estado".' };
  if (ev.tipo === 'cambio_borrador') {
    const faltan = { mover: ['bloque_id', 'hora'], duracion: ['bloque_id', 'minutos'], quitar: ['bloque_id'], agregar: ['titulo', 'fecha', 'hora', 'minutos'], restriccion: ['fecha'] }[datos.accion]
      .filter((k) => datos[k] === undefined);
    if (faltan.length) return { estado: 'rechazado', motivo: `cambio_borrador (${datos.accion}): falta ${faltan.map((k) => `"${k}"`).join(', ')}.` };
    if (datos.accion === 'restriccion' && !datos.despues_de && !datos.antes_de) return { estado: 'rechazado', motivo: 'cambio_borrador (restriccion): di "despues_de" o "antes_de".' };
    if (new Date(`${datos.semana}T12:00:00Z`).getUTCDay() !== 0) return { estado: 'rechazado', motivo: `cambio_borrador: "semana" debe ser el domingo de inicio (${datos.semana} no es domingo).` };
  }

  if (ev.tipo === 'habito') {
    if (datos.frecuencia === 'dias' && (!datos.dias || diasDeTexto(datos.dias).some((d) => d < 0))) return { estado: 'rechazado', motivo: 'habito: con "dias" escribe los días en "dias", por ejemplo "lunes, miércoles".' };
    if (datos.frecuencia === 'veces_semana' && !(datos.veces >= 1 && datos.veces <= 7)) return { estado: 'rechazado', motivo: 'habito: con "veces_semana" di en "veces" un número de 1 a 7.' };
  }
  if (ev.tipo === 'jornada') {
    if (!(datos.horas > 0 && datos.horas <= 24)) return { estado: 'rechazado', motivo: 'jornada: "horas" va de 0 a 24.' };
    if (datos.fecha > hoy) return { estado: 'cuarentena', motivo: `Dice que pasó el ${datos.fecha}, que todavía no llega.`, tipo: ev.tipo, datos };
    if (datos.fecha < addDays(hoy, -BRIDGE_V2_LIMITS.diasAtras)) return { estado: 'cuarentena', motivo: `Es de hace más de ${BRIDGE_V2_LIMITS.diasAtras} días (${datos.fecha}).`, tipo: ev.tipo, datos };
  }
  if (ev.tipo === 'clima') {
    if (datos.lluvia_pct === undefined && datos.max_c === undefined && datos.min_c === undefined) return { estado: 'rechazado', motivo: 'clima: trae al menos lluvia_pct, max_c o min_c.' };
    if (datos.lluvia_pct > 100) return { estado: 'rechazado', motivo: 'clima: lluvia_pct va de 0 a 100.' };
  }
  if (ev.tipo === 'ingreso') {
    if (datos.total <= 0) return { estado: 'rechazado', motivo: 'ingreso: el total debe ser mayor a 0.' };
    if (datos.fecha > hoy) return { estado: 'cuarentena', motivo: `Dice que pasó el ${datos.fecha}, que todavía no llega.`, tipo: ev.tipo, datos };
    if (datos.fecha < addDays(hoy, -BRIDGE_V2_LIMITS.diasAtras)) return { estado: 'cuarentena', motivo: `Es de hace más de ${BRIDGE_V2_LIMITS.diasAtras} días (${datos.fecha}).`, tipo: ev.tipo, datos };
  }

  const fecha = datos.fecha;
  if (ev.tipo === 'pago_hecho' && datos.monto !== undefined && datos.monto <= 0) return { estado: 'rechazado', motivo: 'pago_hecho: el monto debe ser mayor a 0.' };
  if (ev.tipo === 'registro_espacio' && datos.tipo === 'metrica' && datos.valor === undefined) return { estado: 'rechazado', motivo: 'registro_espacio (metrica): falta "valor".' };
  if (['gasto', 'peso', 'actividad', 'medicion', 'tarea_hecha', 'pago_hecho', 'registro_espacio'].includes(ev.tipo)) {
    if (fecha && fecha > hoy) return { estado: 'cuarentena', motivo: `Dice que pasó el ${fecha}, que todavía no llega.`, tipo: ev.tipo, datos };
    if (fecha && fecha < addDays(hoy, -BRIDGE_V2_LIMITS.diasAtras)) return { estado: 'cuarentena', motivo: `Es de hace más de ${BRIDGE_V2_LIMITS.diasAtras} días (${fecha}).`, tipo: ev.tipo, datos };
  }
  if (ev.tipo === 'gasto') {
    if (datos.total > BRIDGE_V2_LIMITS.gastoInusual) return { estado: 'cuarentena', motivo: `Monto fuera de lo común: $${datos.total}.`, tipo: ev.tipo, datos };
    // "precio" es el importe del renglón (lo que se pagó por ese concepto)
    const suma = (datos.conceptos ?? []).reduce((s, c) => s + (c.precio ?? 0), 0);
    if (datos.conceptos?.length && datos.conceptos.every((c) => c.precio !== null) && suma > 0 && Math.abs(suma - datos.total) > Math.max(1, datos.total * 0.05)) {
      return { estado: 'cuarentena', motivo: `Los conceptos suman $${suma.toFixed(2)} y el total dice $${datos.total.toFixed(2)}.`, tipo: ev.tipo, datos };
    }
  }
  if (ev.tipo === 'tarea' && datos.fecha_limite && datos.fecha_limite < hoy) return { estado: 'cuarentena', motivo: `La fecha límite (${datos.fecha_limite}) ya pasó.`, tipo: ev.tipo, datos };
  return { estado: 'valido', tipo: ev.tipo, datos };
}

// ── Lo real del día ─────────────────────────────────────────────────────────
export const REAL_BLOCK_STATES = Object.freeze({ hecho: 'completed', parcial: 'partial', no_hecho: 'missed_with_reason', movido: 'postponed', cancelado: 'cancelled' });
export const REAL_MEAL_MOMENTS = Object.freeze(['desayuno', 'colacion_manana', 'comida', 'colacion_tarde', 'cena']);
export const REAL_MEAL_STATES = Object.freeze(['comi_todo', 'parcial', 'otra_cosa', 'no_comi']);
const NEED_REASON = ['parcial', 'no_hecho', 'movido'];

// Devuelve { ok, motivo } o { ok: true, cuarentena: motivo|null, dia }
export function validateRealDay(doc, { origenCarpeta = null, hoy, nombreArchivo = null } = {}) {
  const bad = (motivo) => ({ ok: false, motivo });
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) return bad('El archivo no es un objeto JSON.');
  if (doc.formato !== REAL_DAY_FORMAT) return bad(`Formato desconocido: "${doc.formato ?? '(falta)'}". En real-diario/ se espera "${REAL_DAY_FORMAT}".`);
  if (!ORIGENES.includes(doc.origen)) return bad(`"origen" debe ser ${ORIGENES.map((o) => `"${o}"`).join(' o ')}.`);
  if (origenCarpeta && doc.origen !== origenCarpeta) return bad(`El archivo dice origen "${doc.origen}" pero está en la carpeta de "${origenCarpeta}".`);
  if (!isDate(doc.fecha)) return bad('Falta "fecha" (AAAA-MM-DD).');
  if (nombreArchivo && nombreArchivo !== `${doc.fecha}.json`) return bad(`El archivo se llama "${nombreArchivo}" pero la fecha es ${doc.fecha}; debe llamarse "${doc.fecha}.json".`);
  const permitidos = ['formato', 'origen', 'fecha', 'bloques', 'fuera_del_plan', 'comidas', 'sueno_horas', 'animo', 'energia', 'molestias', 'causa_externa', 'notas', 'habitos', 'checks', 'cuestionarios'];
  const extra = Object.keys(doc).filter((k) => !permitidos.includes(k));
  if (extra.length) return bad(`Campos que el formato no conoce: ${extra.join(', ')}.`);

  const dia = { fecha: doc.fecha, origen: doc.origen, bloques: [], fuera_del_plan: [], comidas: [], registro: {}, molestias: [], causa_externa: null, notas: null, habitos: [], checks: [], cuestionarios: [] };
  for (const [i, b] of (doc.bloques ?? []).entries()) {
    if (!b || typeof b !== 'object') return bad(`bloques[${i}] no es un objeto.`);
    const x = Object.keys(b).filter((k) => !['bloque_id', 'estado', 'motivo', 'minutos_reales', 'nueva_hora'].includes(k));
    if (x.length) return bad(`bloques[${i}]: campos que no se aceptan: ${x.join(', ')}.`);
    if (typeof b.bloque_id !== 'string' || !b.bloque_id) return bad(`bloques[${i}]: falta "bloque_id" (tómalo de NexusLunar/planes/diario/${doc.fecha}.json).`);
    if (!(b.estado in REAL_BLOCK_STATES)) return bad(`bloques[${i}]: estado "${b.estado}" desconocido. Usa: ${Object.keys(REAL_BLOCK_STATES).join(', ')}.`);
    if (NEED_REASON.includes(b.estado) && (typeof b.motivo !== 'string' || !b.motivo.trim())) return bad(`bloques[${i}]: con estado "${b.estado}" el "motivo" es obligatorio.`);
    if (b.minutos_reales !== undefined && !(Number.isInteger(b.minutos_reales) && b.minutos_reales >= 0 && b.minutos_reales <= 1440)) return bad(`bloques[${i}]: "minutos_reales" debe ser entero de 0 a 1440.`);
    if (b.nueva_hora !== undefined && !HOUR.test(String(b.nueva_hora))) return bad(`bloques[${i}]: "nueva_hora" debe ser HH:MM.`);
    dia.bloques.push({ bloque_id: b.bloque_id, estado: b.estado, status: REAL_BLOCK_STATES[b.estado], motivo: b.motivo?.trim() ?? null, minutos: b.minutos_reales ?? null, nueva_hora: b.nueva_hora ?? null });
  }
  for (const [i, f] of (doc.fuera_del_plan ?? []).entries()) {
    if (!f || typeof f !== 'object' || typeof f.titulo !== 'string' || !f.titulo.trim()) return bad(`fuera_del_plan[${i}]: falta "titulo".`);
    const x = Object.keys(f).filter((k) => !['titulo', 'minutos', 'area'].includes(k));
    if (x.length) return bad(`fuera_del_plan[${i}]: campos que no se aceptan: ${x.join(', ')}.`);
    if (f.minutos !== undefined && !(Number.isInteger(f.minutos) && f.minutos >= 0 && f.minutos <= 1440)) return bad(`fuera_del_plan[${i}]: "minutos" debe ser entero de 0 a 1440.`);
    dia.fuera_del_plan.push({ titulo: f.titulo.trim(), minutos: f.minutos ?? null, area: f.area ?? null });
  }
  for (const [i, c] of (doc.comidas ?? []).entries()) {
    if (!c || typeof c !== 'object') return bad(`comidas[${i}] no es un objeto.`);
    const x = Object.keys(c).filter((k) => !['comida', 'estado', 'que_comi'].includes(k));
    if (x.length) return bad(`comidas[${i}]: campos que no se aceptan: ${x.join(', ')}.`);
    if (!REAL_MEAL_MOMENTS.includes(c.comida)) return bad(`comidas[${i}]: "comida" debe ser uno de: ${REAL_MEAL_MOMENTS.join(', ')}.`);
    if (!REAL_MEAL_STATES.includes(c.estado)) return bad(`comidas[${i}]: "estado" debe ser uno de: ${REAL_MEAL_STATES.join(', ')}.`);
    if (c.estado === 'otra_cosa' && (typeof c.que_comi !== 'string' || !c.que_comi.trim())) return bad(`comidas[${i}]: con "otra_cosa" di "que_comi".`);
    dia.comidas.push({ comida: c.comida, estado: c.estado, que_comi: c.que_comi?.trim() ?? null });
  }
  const scale = (k, v) => v === undefined || (Number.isInteger(v) && v >= 1 && v <= 5) ? null : `"${k}" debe ser un entero de 1 a 5.`;
  for (const k of ['animo', 'energia']) { const e = scale(k, doc[k]); if (e) return bad(e); }
  if (doc.sueno_horas !== undefined && !(typeof doc.sueno_horas === 'number' && doc.sueno_horas >= 0 && doc.sueno_horas <= 24)) return bad('"sueno_horas" debe ser un número de 0 a 24.');
  if (doc.sueno_horas !== undefined) dia.registro.sleep_hours = doc.sueno_horas;
  if (doc.animo !== undefined) dia.registro.mood = doc.animo;
  if (doc.energia !== undefined) dia.registro.energy = doc.energia;
  for (const [i, m] of (doc.molestias ?? []).entries()) {
    if (!m || typeof m !== 'object' || typeof m.zona !== 'string' || !m.zona.trim()) return bad(`molestias[${i}]: falta "zona".`);
    const x = Object.keys(m).filter((k) => !['zona', 'intensidad', 'sigue'].includes(k));
    if (x.length) return bad(`molestias[${i}]: campos que no se aceptan: ${x.join(', ')}.`);
    const e = scale(`molestias[${i}].intensidad`, m.intensidad); if (e) return bad(e);
    if (m.sigue !== undefined && typeof m.sigue !== 'boolean') return bad(`molestias[${i}]: "sigue" debe ser true o false.`);
    dia.molestias.push({ zona: m.zona.trim().toLowerCase(), intensidad: m.intensidad ?? null, sigue: m.sigue ?? true });
  }
  const only = (o, keys) => Object.keys(o ?? {}).filter((k) => !keys.includes(k));
  for (const [i, h] of (doc.habitos ?? []).entries()) {
    if (!h || typeof h.habito_id !== 'string' || !h.habito_id) return bad(`habitos[${i}]: falta "habito_id" (tómalo de NexusLunar/noche.json).`);
    if (only(h, ['habito_id', 'estado']).length) return bad(`habitos[${i}]: campos que no se aceptan: ${only(h, ['habito_id', 'estado']).join(', ')}.`);
    if (!(h.estado in REAL_HABIT_STATES)) return bad(`habitos[${i}]: "estado" debe ser uno de: ${Object.keys(REAL_HABIT_STATES).join(', ')}.`);
    dia.habitos.push({ habit_id: h.habito_id, status: REAL_HABIT_STATES[h.estado] });
  }
  for (const [i, c] of (doc.checks ?? []).entries()) {
    if (!c || typeof c.check_id !== 'string' || !c.check_id || typeof c.respuesta !== 'string' || !c.respuesta.trim()) return bad(`checks[${i}]: faltan "check_id" y "respuesta".`);
    if (only(c, ['check_id', 'respuesta', 'nueva_opcion']).length) return bad(`checks[${i}]: campos que no se aceptan: ${only(c, ['check_id', 'respuesta', 'nueva_opcion']).join(', ')}.`);
    dia.checks.push({ check_id: c.check_id, valor: c.respuesta.trim(), nueva_opcion: c.nueva_opcion === true });
  }
  for (const [i, q] of (doc.cuestionarios ?? []).entries()) {
    if (!q || typeof q !== 'object') return bad(`cuestionarios[${i}] no es un objeto.`);
    if (only(q, ['cuestionario', 'respuestas', 'dificultad']).length) return bad(`cuestionarios[${i}]: campos que no se aceptan: ${only(q, ['cuestionario', 'respuestas', 'dificultad']).join(', ')}.`);
    const errores = validateQuestionnaireAnswers(q.cuestionario, q.respuestas, q.dificultad ?? null);
    if (errores.length) return bad(`cuestionarios[${i}]: ${errores.join(' ')}`);
    dia.cuestionarios.push({ cuestionario: q.cuestionario, respuestas: q.respuestas, dificultad: q.dificultad ?? null });
  }
  for (const k of ['causa_externa', 'notas']) {
    if (doc[k] !== undefined && doc[k] !== null && (typeof doc[k] !== 'string' || doc[k].length > 2000)) return bad(`"${k}" debe ser texto de hasta 2000 caracteres.`);
    if (typeof doc[k] === 'string' && doc[k].trim()) dia[k] = doc[k].trim();
  }
  if (dia.notas) dia.registro.night_summary = dia.notas;

  let cuarentena = null;
  if (hoy && doc.fecha > hoy) cuarentena = `Dice que es del ${doc.fecha}, que todavía no llega.`;
  else if (hoy && doc.fecha < addDays(hoy, -BRIDGE_V2_LIMITS.diasAtras)) cuarentena = `Es de hace más de ${BRIDGE_V2_LIMITS.diasAtras} días (${doc.fecha}).`;
  return { ok: true, cuarentena, dia };
}

// Intensidad 1–5 → la escala de molestias de la noche
export function painLevel(n) {
  if (n === null || n === undefined) return 'media';
  return n <= 2 ? 'baja' : n === 3 ? 'media' : 'alta';
}

// Comida del agente → entrada de recordMeals (F-1)
export function mealInput(c) {
  if (c.estado === 'comi_todo') return { momento: c.comida, estado: 'comi' };
  if (c.estado === 'parcial') return { momento: c.comida, estado: 'comi', parcial: true, nota: 'Comí una parte' };
  if (c.estado === 'no_comi') return { momento: c.comida, estado: 'no_comi' };
  return { momento: c.comida, estado: 'cambie', descripcion: c.que_comi };
}

// Motivos que hablan de salud (molestias, dolor) no salen si la política no lo permite
const HEALTH_WORDS = /molest|dolor|lesi[oó]n|rodilla|espalda|hombro|tobillo|cadera|cuello|mu[nñ]eca|codo|enferm|s[ií]ntoma|medic/i;
export function redactHealth(texto, allowed, zonas = []) {
  if (!texto || allowed?.has?.('salud.molestias')) return texto;
  const z = zonas.filter(Boolean).map((x) => x.toLowerCase());
  if (HEALTH_WORDS.test(texto) || z.some((x) => texto.toLowerCase().includes(x))) return 'Ajuste por salud (el detalle queda en Nexus)';
  return texto;
}

// Diferencias plan contra realidad (texto para NexusLunar/diferencias/AAAA-MM-DD.md)
const STATUS_TEXT = { completed: 'hecho', partial: 'a medias', off_schedule: 'fuera de plan', missed: 'no hecho', missed_with_reason: 'no hecho', postponed: 'movido', cancelled: 'cancelado', interrupted: 'interrumpido', blocked: 'bloqueado' };
const hhmm = (iso) => (iso ? String(iso).slice(11, 16) : '');

export function differencesMarkdown({ fecha, capas, dia, cierre, privados = new Set(), allowed = new Set(), registro = null, molestias = [], gastos = [], habitos = [], checks = [], cuestionarios = [] }) {
  const lines = [`# Diferencias del ${fecha}`, '', `Origen: ${dia?.origen ?? 'pantalla'}${dia?.causa_externa ? ` · Causa externa: ${dia.causa_externa}` : ''}`, ''];
  const real = new Map((capas?.real ?? []).filter((r) => r.bloque).map((r) => [r.bloque, r]));
  // Lo planeado es el plan aprobado (la base que no cambia)
  const planned = capas?.aprobado?.length ? capas.aprobado : capas?.del_dia ?? [];
  const cancelados = new Set((capas?.del_dia ?? []).filter((b) => b.cancelado).map((b) => b.id));
  let hechos = 0;
  let conDato = 0;
  lines.push('| Hora | Planeado | Pasó | Motivo |', '|---|---|---|---|');
  for (const b of planned.filter((x) => x.tipo !== 'sleep' && x.tipo !== 'meal')) {
    const r = real.get(b.id);
    const titulo = privados.has(b.id) ? 'Privado' : b.titulo;
    if (r) {
      conDato += 1;
      if (['completed', 'partial', 'off_schedule'].includes(r.estado)) hechos += 1;
    }
    lines.push(`| ${b.inicio === b.fin ? `${hhmm(b.inicio)} (aviso)` : `${hhmm(b.inicio)}–${hhmm(b.fin)}`} | ${titulo}${cancelados.has(b.id) ? ' (se sugirió cancelarlo)' : ''} | ${r ? STATUS_TEXT[r.estado] ?? r.estado : 'sin dato'} | ${r?.motivo && !privados.has(b.id) ? redactHealth(r.motivo, allowed, (dia?.molestias ?? []).map((m) => m.zona)) : ''} |`);
  }
  const comidas = (capas?.real ?? []).filter((r) => r.comida);
  if (comidas.length && allowed.has('menu.comidas')) {
    lines.push('', '## Comidas', '');
    for (const r of comidas) lines.push(`- ${r.titulo ?? r.comida?.momento ?? 'Comida'}: ${r.comida?.estado ?? r.estado}`);
  }
  const fuera = (capas?.real ?? []).filter((r) => !r.bloque && !r.comida);
  if (fuera.length) {
    lines.push('', '## Fuera del plan', '');
    for (const f of fuera) lines.push(`- ${f.titulo ?? 'Algo fuera de plan'}${f.minutos ? ` (${f.minutos} min)` : ''}`);
  }
  lines.push('', `**Cumplimiento:** ${conDato ? `${hechos} de ${conDato} bloques con dato` : 'sin dato'}.`);
  const estado = [];
  if (registro && allowed.has('bienestar.animo')) {
    if (registro.sleep_hours != null) estado.push(`- Sueño: ${registro.sleep_hours} h${registro.sleep_quality != null ? ` (calidad ${registro.sleep_quality}/5)` : ''}`);
    if (registro.mood != null) estado.push(`- Ánimo: ${registro.mood}/5`);
    if (registro.energy != null) estado.push(`- Energía: ${registro.energy}/5`);
    if (registro.stress != null) estado.push(`- Estrés: ${registro.stress}/5`);
  }
  if (registro?.body_weight_kg != null && allowed.has('cuerpo.peso')) estado.push(`- Peso: ${registro.body_weight_kg} kg`);
  if (allowed.has('salud.molestias')) for (const m of molestias) estado.push(`- Molestia: ${m.zona}${m.intensidad != null ? ` (${m.intensidad})` : ''}${m.estado === 'resuelta' ? ', ya no' : ''}`);
  if (registro?.night_summary && allowed.has('notas.personales')) estado.push(`- Nota: ${registro.night_summary}`);
  if (estado.length) lines.push('', '## Cómo estuvo el día', '', ...estado);
  if (gastos.length && allowed.has('finanzas.montos')) {
    lines.push('', '## Gastos del día', '');
    for (const g of gastos) lines.push(`- ${g.descripcion}: $${g.monto}`);
  }
  const marcas = { COMPLETED: 'cumplido', PARTIAL: 'a medias', MISSED: 'no cumplido', SKIPPED: 'se omitió' };
  if (habitos.length && allowed.has('agenda.titulos')) lines.push('', '## Hábitos', '', ...habitos.map((h) => `- ${h.nombre}: ${marcas[h.estado] ?? h.estado}`));
  if (allowed.has('bienestar.cuestionarios')) {
    if (checks.length) lines.push('', '## Checks', '', ...checks.map((c) => `- ${c.nombre}: ${c.respuesta}`));
    if (cuestionarios.length) lines.push('', '## Cuestionarios', '', ...cuestionarios.map((c) => `- ${c.nombre}: ${c.puntos} de ${c.de} (${c.nivel})`));
    for (const c of cuestionarios.filter((x) => x.ayuda)) lines.push('', `**${c.ayuda}**`);
  }
  const manana = cierre?.ajustes_para_manana ?? [];
  if (manana.length) {
    lines.push('', '## Sugerencias para mañana (el plan base no cambia)', '');
    for (const a of manana) lines.push(`- ${redactHealth(a.motivo, allowed, (dia?.molestias ?? []).map((m) => m.zona))}`);
  }
  return `${lines.join('\n')}\n`;
}
