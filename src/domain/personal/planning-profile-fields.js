// H-4: los campos del perfil que usa la agenda viven dentro del JSON del
// perfil. Para que no se pierdan en silencio (el patrón de H-7 y H-21), se
// validan aquí antes de guardar. Decisión del plan: reglas, sin tabla nueva.
//
//   dislikedFoods, dislikedRecipes, allergies, equipment → lista de textos
//   weeklyFoodBudgetMinor → entero en centavos, ≥ 0
//   bodyGoalHistory       → [{ from: 'AAAA-MM-DD', profile: 'perfil.x' }], fechas únicas
//   savingsRules          → [{ name, amount > 0, frequency: 'weekly', weekday? 0–6, goalId? }]
//   sleep, sleepWeekend   → { start: 'HH:MM', end: 'HH:MM' } (sleepWeekend: sábado y domingo)
//   protectedLeisure      → [{ days: [0–6], start: 'HH:MM', end: 'HH:MM' }] (B4: ocio protegido)

import { validatePreferences } from './piece-preferences.js';
import { NexusError, ERROR_CODES } from '../../shared/errors.js';

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const fail = (field, msg) => { throw new NexusError(ERROR_CODES.VALIDATION_ERROR, msg, { field }); };

function textList(profile, field, max = 300) {
  const v = profile[field];
  if (v === undefined || v === null) return;
  if (!Array.isArray(v)) fail(field, `${field} debe ser una lista de textos.`);
  if (v.length > max) fail(field, `${field} admite como máximo ${max} elementos.`);
  v.forEach((x, i) => {
    if (typeof x !== 'string' || !x.trim()) fail(field, `${field}[${i}] debe ser un texto no vacío.`);
  });
}

export function validatePlanningFields(profile = {}) {
  if (!profile || typeof profile !== 'object') return;
  for (const f of ['dislikedFoods', 'dislikedRecipes', 'allergies', 'equipment']) textList(profile, f);
  // R4: preferencias por pieza (favorita, neutral, evitar, nunca)
  const prefErrors = validatePreferences(profile.piecePreferences);
  if (prefErrors.length) fail('piecePreferences', prefErrors.join(' '));

  const budget = profile.weeklyFoodBudgetMinor;
  if (budget !== undefined && budget !== null && !(Number.isInteger(budget) && budget >= 0)) {
    fail('weeklyFoodBudgetMinor', 'weeklyFoodBudgetMinor debe ser un entero en centavos, mayor o igual a 0.');
  }

  const hist = profile.bodyGoalHistory;
  if (hist !== undefined && hist !== null) {
    if (!Array.isArray(hist)) fail('bodyGoalHistory', 'bodyGoalHistory debe ser una lista.');
    const seen = new Set();
    hist.forEach((h, i) => {
      if (!h || !ISO_DATE.test(String(h.from ?? ''))) fail('bodyGoalHistory', `bodyGoalHistory[${i}].from debe ser una fecha AAAA-MM-DD.`);
      if (typeof h.profile !== 'string' || !h.profile.trim()) fail('bodyGoalHistory', `bodyGoalHistory[${i}].profile debe nombrar un perfil de meta.`);
      if (seen.has(h.from)) fail('bodyGoalHistory', `bodyGoalHistory tiene dos cambios el mismo día (${h.from}).`);
      seen.add(h.from);
    });
  }

  for (const f of ['sleep', 'sleepWeekend']) {
    const s = profile[f];
    if (s === undefined || s === null) continue;
    const HM = /^([01]?\d|2[0-3]):[0-5]\d$/;
    if (!HM.test(String(s.start ?? '')) || !HM.test(String(s.end ?? ''))) fail(f, `${f} necesita hora de dormir y de despertar (HH:MM).`);
  }

  const charla = profile.charla;
  if (charla !== undefined && charla !== null) {
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(String(charla.start ?? '')) || !Number.isInteger(charla.minutes) || charla.minutes < 5 || charla.minutes > 120) {
      fail('charla', 'La charla necesita hora (HH:MM) y duración de 5 a 120 minutos.');
    }
  }

  // B4 (expertos de Vida y ocio): franjas de ocio que el motor no llena
  const ocio = profile.protectedLeisure;
  if (ocio !== undefined && ocio !== null) {
    if (!Array.isArray(ocio)) fail('protectedLeisure', 'protectedLeisure debe ser una lista de franjas.');
    const HM = /^([01]\d|2[0-3]):[0-5]\d$/;
    ocio.forEach((o, i) => {
      if (!o || !Array.isArray(o.days) || o.days.length === 0 || !o.days.every((d) => Number.isInteger(d) && d >= 0 && d <= 6)) fail('protectedLeisure', `protectedLeisure[${i}].days debe listar días 0 (domingo) a 6 (sábado).`);
      if (!HM.test(String(o.start ?? '')) || !HM.test(String(o.end ?? ''))) fail('protectedLeisure', `protectedLeisure[${i}] necesita inicio y fin HH:MM.`);
      if (o.end <= o.start) fail('protectedLeisure', `protectedLeisure[${i}]: el fin debe ser después del inicio (mismo día).`);
    });
  }

  const rules = profile.savingsRules;
  if (rules !== undefined && rules !== null) {
    if (!Array.isArray(rules)) fail('savingsRules', 'savingsRules debe ser una lista.');
    rules.forEach((r, i) => {
      if (!r || typeof r.name !== 'string' || !r.name.trim()) fail('savingsRules', `savingsRules[${i}] necesita un nombre.`);
      if (!(Number(r.amount) > 0)) fail('savingsRules', `savingsRules[${i}] ("${r.name}") necesita un monto mayor a 0.`);
      if ((r.frequency ?? 'weekly') !== 'weekly') fail('savingsRules', `savingsRules[${i}] ("${r.name}"): por ahora solo se entiende la frecuencia semanal.`);
      if (r.weekday !== undefined && r.weekday !== null && !(Number.isInteger(r.weekday) && r.weekday >= 0 && r.weekday <= 6)) {
        fail('savingsRules', `savingsRules[${i}].weekday debe ser 0 (domingo) a 6 (sábado).`);
      }
    });
  }
}
