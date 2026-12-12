// H-70 a H-72 (2026-12-12): lo que el chat NO debe calcular por su cuenta.
// Un modelo pequeño confunde días ("martes 18" cuando el martes es 15) y pide
// datos que ya venían en la frase. Aquí se resuelven con reglas: el calendario
// de los próximos días, qué día menciona el usuario, la franja del día y las
// molestias dichas en primera persona.

import { addDays, dayOfWeekUtc } from '../../shared/clock.js';

export const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

const sinAcentos = (s) => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

export function dayLabel(fecha) {
  const [, m, d] = fecha.split('-').map(Number);
  return `${DIAS[dayOfWeekUtc(fecha)]} ${d} de ${MESES[m - 1]}`;
}

// Calendario ya resuelto: hoy, los 7 días que siguen y los 7 anteriores
export function chatCalendar(refDate) {
  const fila = (n) => ({ fecha: addDays(refDate, n), dia: dayLabel(addDays(refDate, n)) });
  return {
    hoy: fila(0),
    proximos: [1, 2, 3, 4, 5, 6, 7].map(fila),
    anteriores: [-1, -2, -3, -4, -5, -6, -7].map(fila),
  };
}

const FRANJAS = {
  manana: { nombre: 'mañana', desde: '05:00', hasta: '12:00' },
  tarde: { nombre: 'tarde', desde: '12:00', hasta: '19:00' },
  noche: { nombre: 'noche', desde: '19:00', hasta: '24:00' },
};

// Qué día y qué franja menciona el mensaje. null si no menciona ninguno.
export function resolveDayMention(message, refDate) {
  const t = ` ${sinAcentos(message).replace(/[¿?¡!.,;:]/g, ' ')} `;
  let franja = null;
  if (/\b(en|por|de|a) la manana\b/.test(t)) franja = FRANJAS.manana;
  else if (/\b(en|por|de|a) la tarde\b|\btarde\b/.test(t)) franja = FRANJAS.tarde;
  else if (/\b(en|por|de|a) la noche\b|\bnoche\b/.test(t)) franja = FRANJAS.noche;

  let fecha = null;
  if (/\bpasado manana\b/.test(t)) fecha = addDays(refDate, 2);
  else if (/\bantier\b|\banteayer\b/.test(t)) fecha = addDays(refDate, -2);
  else if (/\bayer\b|\banoche\b/.test(t)) fecha = addDays(refDate, -1);
  else if (/\bhoy\b/.test(t)) fecha = refDate;
  else {
    // "mañana" como día, no "en la mañana"
    const sinFranja = t.replace(/\b(en|por|de|a) la manana\b/g, ' ');
    if (/\bmanana\b/.test(sinFranja)) fecha = addDays(refDate, 1);
  }
  if (!fecha) {
    const nombres = ['domingo', 'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado'];
    const i = nombres.findIndex((n) => new RegExp(`\\b${n}\\b`).test(t));
    if (i >= 0) {
      const hoy = dayOfWeekUtc(refDate);
      const pasado = new RegExp(`\\b${nombres[i]} pasado\\b|\\bpasado ${nombres[i]}\\b`).test(t);
      if (pasado) fecha = addDays(refDate, -(((hoy - i + 7) % 7) || 7));
      else fecha = addDays(refDate, (i - hoy + 7) % 7); // el próximo, o hoy si es el mismo día
    }
  }
  if (!fecha && franja && /\b(que|tengo|hago|toca|hay|agenda|plan)\b/.test(t)) fecha = refDate; // solo la franja: hoy
  if (!fecha) return null;
  return { fecha, dia: dayLabel(fecha), franja };
}

// Rango de "esta semana" o "la próxima semana" para pagos y avisos.
// Un sábado, "esta semana" incluye la que empieza mañana (el borrador ya está listo).
export function resolveWeekRange(message, refDate) {
  const t = sinAcentos(message);
  const dow = dayOfWeekUtc(refDate);
  if (/\b(proxima|siguiente) semana\b|\bsemana (que viene|proxima|siguiente)\b/.test(t)) {
    const desde = addDays(refDate, 7 - dow);
    return { desde, hasta: addDays(desde, 6), texto: `la semana del ${dayLabel(desde)}` };
  }
  return { desde: refDate, hasta: addDays(refDate, 7), texto: 'los próximos 7 días' };
}

// Molestia dicha en primera persona: "me duele la rodilla", "anota que hoy me dolió un poco la espalda".
// Devuelve null si no es una molestia clara (por ejemplo, una pregunta).
const ZONA_RE = /\b(?:me\s+(?:duele[n]?|dolio|dolieron|molesta[n]?|molesto)|tengo\s+(?:dolor|una\s+molestia)\s+(?:en|de)|siento\s+(?:dolor|molestia)\s+en)\s+(?:un\s+poco\s+|mucho\s+|bastante\s+|poquito\s+)?(?:el|la|los|las|mi|mis)?\s*([a-zñ]+(?:\s+(?:izquierd[ao]s?|derech[ao]s?|baja|alta|superior|inferior))?)/;

export function detectMolestia(message, refDate) {
  const original = String(message ?? '').trim();
  if (!original || original.length > 160 || /[¿?]/.test(original)) return null;
  const t = sinAcentos(original);
  if (/\bya no me (duele|molesta)\b|\bno me (duele|molesta)\b/.test(t)) return null;
  const m = t.match(ZONA_RE);
  if (!m) return null;
  const zona = m[1].trim();
  if (!zona || ['un', 'poco', 'mucho', 'que', 'todo'].includes(zona)) return null;
  let intensidad = 'media';
  if (/\b(un poco|poquito|leve|ligera(mente)?|tantito)\b/.test(t)) intensidad = 'baja';
  else if (/\b(mucho|bastante|fuerte|horrible|demasiado|muy)\b/.test(t)) intensidad = 'alta';
  const dia = resolveDayMention(original, refDate);
  const fecha = dia && dia.fecha <= refDate ? dia.fecha : refDate;
  return { date: fecha, zona, intensidad, nota: original.slice(0, 140) };
}
