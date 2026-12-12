import { makeDemand } from '../../../domain/planning/demand-contract.js';

// Convierte hábitos en demandas para el armado de la semana.
//
// Lee el formato que guarda la app (H-11):
//   frequency { type: DAILY | SPECIFIC_DAYS (weekdays) | WEEKLY (weekday) |
//               TIMES_PER_WEEK (times_per_week) | INTERVAL (interval_days) | … },
//   preferred_time_window { start, end }, status 'ACTIVE'.
// También acepta el formato antiguo (weekdays, reminder_time, target_minutes,
// status 'active') para no romper datos previos.
//
// H-9: una sesión por día. H-10: los hábitos con días fijos prefieren esos días.

const DEFAULT_SESSION_MINUTES = 30;
const ACTIVE = new Set(['ACTIVE', 'active']);

function hhmmToMinutes(hhmm) {
  if (typeof hhmm !== 'string' || !/^\d{1,2}:\d{2}$/.test(hhmm)) return null;
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

function partOf(startMinutes) {
  if (startMinutes === null) return ['evening'];
  if (startMinutes < 12 * 60) return ['morning'];
  if (startMinutes < 18 * 60) return ['afternoon'];
  return ['evening'];
}

const validDays = (days) => (Array.isArray(days) ? [...new Set(days.map(Number))].filter((d) => Number.isInteger(d) && d >= 0 && d <= 6).sort() : []);

// Cuántas sesiones por semana y en qué días (si los tiene fijos)
export function habitWeeklySessions(h) {
  const freq = typeof h.frequency === 'object' && h.frequency !== null ? h.frequency : { type: h.frequency };
  const type = String(freq.type || 'DAILY').toUpperCase();
  if (type === 'DAILY') return { sesiones: 7, dias: [] };
  if (type === 'SPECIFIC_DAYS') {
    const dias = validDays(freq.weekdays);
    if (dias.length > 0) return { sesiones: dias.length, dias };
  }
  if (type === 'WEEKLY' && freq.weekday === undefined && validDays(h.weekdays).length > 0) {
    const dias = validDays(h.weekdays); // formato antiguo: WEEKLY con weekdays en la raíz
    return { sesiones: dias.length, dias };
  }
  if (type === 'WEEKLY') {
    const dia = Number.isInteger(Number(freq.weekday)) && freq.weekday !== undefined ? Number(freq.weekday) : 1;
    return { sesiones: 1, dias: [dia] };
  }
  if (type === 'TIMES_PER_WEEK') {
    const n = Number(freq.times_per_week);
    if (Number.isInteger(n) && n >= 1 && n <= 7) return { sesiones: n, dias: [] };
  }
  if (type === 'INTERVAL') {
    const n = Number(freq.interval_days);
    if (Number.isInteger(n) && n >= 1) return { sesiones: Math.min(7, Math.ceil(7 / n)), dias: [] };
  }
  // Formato antiguo: weekdays en la raíz
  const legacy = validDays(h.weekdays);
  if (legacy.length > 0) return { sesiones: legacy.length, dias: legacy };
  return { sesiones: 3, dias: [], supuesto: true };
}

export function habitSessionMinutes(h) {
  if (Number.isFinite(Number(h.target_minutes)) && Number(h.target_minutes) > 0) return Number(h.target_minutes);
  const start = hhmmToMinutes(h.preferred_time_window?.start);
  const end = hhmmToMinutes(h.preferred_time_window?.end);
  if (start !== null && end !== null && end > start) return end - start;
  return DEFAULT_SESSION_MINUTES;
}

export function collectHabitDemands({ habits = [] } = {}) {
  const demands = [];
  // Bloque D: los de un momento (agua, vitamina) no ocupan hueco; se marcan en la noche
  const active = habits.filter((h) => !h.momentary && (!h.status || ACTIVE.has(h.status)));

  for (const h of active) {
    const { sesiones, dias, supuesto } = habitWeeklySessions(h);
    const sessionMin = Math.max(15, habitSessionMinutes(h));
    const start = hhmmToMinutes(h.preferred_time_window?.start ?? h.reminder_time);
    const diasTexto = dias.length > 0 && dias.length < 7 ? ` los días ${dias.join(', ')}` : '';
    demands.push(
      makeDemand({
        id: `habit:${h.id}`,
        kind: 'habit',
        title: h.name || h.title || 'Hábito',
        source: { area: 'habits', entityType: 'nl_habit', entityId: String(h.id) },
        minutesPerWeek: sesiones * sessionMin,
        sessionsPerWeek: sesiones, // H-9: una sesión por día
        session: { min: sessionMin, ideal: sessionMin, max: Math.max(sessionMin, 60) },
        preferredParts: partOf(start),
        preferredDays: dias, // H-10
        onlyDays: dias, // auditoría P-140: un hábito de lunes a viernes nunca sale en domingo
        preferredStart: h.preferred_time_window?.start ?? h.reminder_time ?? null, // H-12
        energy: 'low',
        priorityTier: 'IMPORTANT',
        minGapHours: 18,
        explanation: `Hábito: ${sesiones} ${sesiones === 1 ? 'sesión' : 'sesiones'} por semana${diasTexto} (${sessionMin} min)${supuesto ? '; frecuencia no reconocida, se suponen 3' : ''}.`,
      })
    );
  }

  return demands;
}
