// Fase C: contrato del puente por carpetas entre Nexus y agentes externos
// (Gemini Tasks, Meta Muse, un script, una persona). Puro: sin archivos ni base.
//
// Entrada (lo que deja un agente en la carpeta entrada/):
//   { "formato": "nexus-puente/1", "origen": "gemini_tasks",
//     "eventos": [ { "event_id": "abc-1", "tipo": "captura|tarea|realidad",
//                    "ocurrio_en": "2026-12-08T19:30:00Z", "datos": { ... } } ] }
//
// Salida (lo que Nexus deja en salida/): "nexus-puente-salida/1", solo con los
// datos que permite la política de salida (fase B).

export const BRIDGE_IN_FORMAT = 'nexus-puente/1';
export const BRIDGE_OUT_FORMAT = 'nexus-puente-salida/1';
export const BRIDGE_LIMITS = Object.freeze({ maxBytes: 1024 * 1024, maxEventos: 200, diasAtrasRealidad: 14 });

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const ORIGEN = /^[a-z0-9_]{2,40}$/;
const ESTADOS_REALIDAD = ['completed', 'partial', 'missed', 'missed_with_reason', 'postponed', 'cancelled'];

// tipo → campos permitidos (cualquier otro campo se rechaza: un archivo "parecido" no pasa)
export const BRIDGE_EVENT_TYPES = Object.freeze({
  captura: { texto: 'Una nota para tu Bandeja de Entrada', campos: { texto: 'texto', area: 'texto?' } },
  tarea: { texto: 'Una tarea nueva', campos: { titulo: 'texto', fecha_limite: 'fecha?', notas: 'texto?' } },
  realidad: { texto: 'Algo que pasó en un día (lo hiciste o no)', campos: { fecha: 'fecha', titulo: 'texto', estado: 'estado', minutos: 'entero?', notas: 'texto?' } },
});

function addDays(date, n) {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

// Revisa el sobre del archivo. Devuelve { ok, motivo, origen, eventos }.
export function validateEnvelope(doc) {
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) return { ok: false, motivo: 'El archivo no es un objeto JSON.' };
  if (doc.formato !== BRIDGE_IN_FORMAT) return { ok: false, motivo: `Formato desconocido: "${doc.formato ?? '(falta)'}". Se espera "${BRIDGE_IN_FORMAT}".` };
  if (!ORIGEN.test(String(doc.origen ?? ''))) return { ok: false, motivo: 'Falta "origen" (minúsculas, números y guion bajo; 2 a 40 caracteres).' };
  if (!Array.isArray(doc.eventos)) return { ok: false, motivo: 'Falta la lista "eventos".' };
  if (doc.eventos.length > BRIDGE_LIMITS.maxEventos) return { ok: false, motivo: `Demasiados eventos (${doc.eventos.length}); el máximo es ${BRIDGE_LIMITS.maxEventos}.` };
  const extra = Object.keys(doc).filter((k) => !['formato', 'origen', 'enviado_en', 'eventos'].includes(k));
  if (extra.length) return { ok: false, motivo: `Campos que el formato no conoce: ${extra.join(', ')}.` };
  return { ok: true, origen: doc.origen, eventos: doc.eventos };
}

// Revisa un evento. Devuelve { estado: 'valido'|'rechazado'|'cuarentena', motivo, tipo, datos }.
export function classifyEvent(ev, { hoy }) {
  if (!ev || typeof ev !== 'object') return { estado: 'rechazado', motivo: 'El evento no es un objeto.' };
  const def = BRIDGE_EVENT_TYPES[ev.tipo];
  if (!def) return { estado: 'rechazado', motivo: `Tipo desconocido: "${ev.tipo}". Permitidos: ${Object.keys(BRIDGE_EVENT_TYPES).join(', ')}.` };
  const extraEv = Object.keys(ev).filter((k) => !['event_id', 'tipo', 'ocurrio_en', 'datos'].includes(k));
  if (extraEv.length) return { estado: 'rechazado', motivo: `Campos que el formato no conoce: ${extraEv.join(', ')}.` };
  const d = ev.datos ?? {};
  if (typeof d !== 'object' || Array.isArray(d)) return { estado: 'rechazado', motivo: '"datos" debe ser un objeto.' };
  const extra = Object.keys(d).filter((k) => !(k in def.campos));
  if (extra.length) return { estado: 'rechazado', motivo: `${ev.tipo}: campos que no se aceptan: ${extra.join(', ')}.` };
  const datos = {};
  for (const [campo, regla] of Object.entries(def.campos)) {
    const opcional = regla.endsWith('?');
    const tipo = regla.replace('?', '');
    const v = d[campo];
    if (v === undefined || v === null || v === '') {
      if (!opcional) return { estado: 'rechazado', motivo: `${ev.tipo}: falta "${campo}".` };
      continue;
    }
    if (tipo === 'texto') {
      if (typeof v !== 'string' || v.trim().length > 2000) return { estado: 'rechazado', motivo: `${ev.tipo}: "${campo}" debe ser texto de hasta 2000 caracteres.` };
      datos[campo] = v.trim();
    } else if (tipo === 'fecha') {
      if (!DATE.test(String(v)) || Number.isNaN(Date.parse(`${v}T00:00:00Z`))) return { estado: 'rechazado', motivo: `${ev.tipo}: "${campo}" debe ser una fecha AAAA-MM-DD.` };
      datos[campo] = v;
    } else if (tipo === 'entero') {
      if (!Number.isInteger(v) || v < 0 || v > 24 * 60) return { estado: 'rechazado', motivo: `${ev.tipo}: "${campo}" debe ser minutos enteros (0 a 1440).` };
      datos[campo] = v;
    } else if (tipo === 'estado') {
      if (!ESTADOS_REALIDAD.includes(v)) return { estado: 'rechazado', motivo: `${ev.tipo}: estado "${v}" desconocido. Usa: ${ESTADOS_REALIDAD.join(', ')}.` };
      datos[campo] = v;
    }
  }
  // Dudoso → cuarentena (el usuario decide)
  if (ev.tipo === 'realidad') {
    if (datos.fecha > hoy) return { estado: 'cuarentena', motivo: `Dice que pasó el ${datos.fecha}, que todavía no llega.`, tipo: ev.tipo, datos };
    if (datos.fecha < addDays(hoy, -BRIDGE_LIMITS.diasAtrasRealidad)) return { estado: 'cuarentena', motivo: `Es de hace más de ${BRIDGE_LIMITS.diasAtrasRealidad} días (${datos.fecha}).`, tipo: ev.tipo, datos };
  }
  if (ev.tipo === 'tarea' && datos.fecha_limite && datos.fecha_limite < hoy) {
    return { estado: 'cuarentena', motivo: `La fecha límite (${datos.fecha_limite}) ya pasó.`, tipo: ev.tipo, datos };
  }
  return { estado: 'valido', tipo: ev.tipo, datos };
}

// Quita cantidades de dinero de un texto ("Ahorro CETES: $500" → "Ahorro CETES"). Los montos nunca salen.
export function withoutMoney(text) {
  return String(text ?? '').replace(/\s*[:·—-]?\s*\$\s?[\d.,]+(\s*(MXN|pesos))?/gi, '').replace(/\s*\(\s*\)/g, '').trim() || null;
}

// Bloque del plan → lo que puede salir, según los campos permitidos.
// H-74 (decisión del 2026-12-12): descanso, ocio y avisos de pago o ahorro salen con su nombre, sin montos.
// Salud, Fiscal y Familia siguen sin título (espacios sensibles); el ánimo y lo clínico nunca salen.
const PRIVATE_AREAS = ['finance', 'wellbeing', 'health_medical', 'fiscal', 'family_care'];
const NAMED_WELLBEING_KINDS = ['rest', 'leisure', 'break'];
export function blockForExport(item, allowed) {
  if (!allowed.has('agenda.horarios')) return null;
  const out = { inicio: item.starts_at, fin: item.ends_at, tipo: item.kind };
  const area = item.source_area;
  let campoTitulo = 'agenda.titulos';
  if (item.kind === 'meal' || item.kind === 'meal_prep') campoTitulo = 'menu.comidas';
  else if (item.kind === 'exercise') campoTitulo = 'ejercicio.sesiones';
  else if (['task', 'project_work'].includes(item.kind)) campoTitulo = 'pendientes.titulos';
  const nombrado = item.kind === 'finance_action' || (area === 'wellbeing' && NAMED_WELLBEING_KINDS.includes(item.kind));
  if (nombrado) {
    if (allowed.has('agenda.titulos')) out.titulo = withoutMoney(item.title) ?? undefined;
    if (!out.titulo) delete out.titulo;
    return out;
  }
  if (PRIVATE_AREAS.includes(area)) {
    out.tipo = 'privado';
    return out; // nunca título de salud, fiscal, familia ni otro bienestar
  }
  if (allowed.has(campoTitulo)) out.titulo = item.title;
  return out;
}
