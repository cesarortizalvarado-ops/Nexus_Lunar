// Bloque C: qué toca aprobar y publicar ahora. Pura. La misma regla sirve para
// la hora programada y para ponerse al día al encender: lo que ya venció y no
// está hecho, se hace.

import { addDaysIso, periodBounds, DEFAULT_PAYDAYS } from './periods.js';

export const DEFAULT_PLAN_SCHEDULE = Object.freeze({ semana: '23:00', periodos: '23:00' });
const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;

export function validatePlanSchedule(s) {
  const errs = [];
  for (const k of Object.keys(DEFAULT_PLAN_SCHEDULE)) if (s?.[k] !== undefined && !HORA.test(String(s[k]))) errs.push(`Hora inválida en "${k}": usa HH:MM (24 horas).`);
  return errs;
}

export const weekStartOf = (date) => addDaysIso(date, -new Date(`${date}T12:00:00Z`).getUTCDay());

// local: { date: 'AAAA-MM-DD', time: 'HH:MM', dow: 0..6 }
// Semanas que ya deben estar aprobadas: la que corre y, el sábado a la hora, la siguiente.
export function dueWeeks(local, schedule = DEFAULT_PLAN_SCHEDULE) {
  const r = { ...DEFAULT_PLAN_SCHEDULE, ...(schedule ?? {}) };
  const actual = weekStartOf(local.date);
  const out = [{ weekStart: actual, atrasada: true }];
  if (local.dow === 6 && local.time >= r.semana) out.push({ weekStart: addDaysIso(actual, 7), atrasada: false });
  return out;
}

// Quincenas y meses que ya deben estar publicados: los que corren y, el último
// día a la hora, los siguientes.
export function duePeriods(local, schedule = DEFAULT_PLAN_SCHEDULE, paydays = DEFAULT_PAYDAYS) {
  const r = { ...DEFAULT_PLAN_SCHEDULE, ...(schedule ?? {}) };
  const out = [];
  for (const tipo of ['quincena', 'mes']) {
    const b = periodBounds(tipo, local.date, paydays);
    out.push({ tipo, fecha: local.date });
    if (local.date === b.hasta && local.time >= r.periodos) out.push({ tipo, fecha: addDaysIso(b.hasta, 1) });
  }
  return out;
}
