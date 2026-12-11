import { ERROR_CODES, NexusError } from '../../shared/errors.js';

export const DEMAND_KINDS = Object.freeze([
  'task',
  'project_work',
  'habit',
  'exercise',
  'meal',
  'meal_prep',
  'learning',
  'reading',
  'creative',
  'rest',
  'leisure',
  'social',
  'admin',
  'finance_action',
  'health',
]);

export const ANCHOR_KINDS = Object.freeze([
  'sleep',
  'work',
  'commitment',
  'calendar_event',
]);

export const PRIORITY_TIERS = Object.freeze([
  'ESSENTIAL',
  'IMPORTANT',
  'COMPLEMENTARY',
  'OPTIONAL',
]);

export const ENERGY_LEVELS = Object.freeze(['low', 'medium', 'high']);
export const DAY_PARTS = Object.freeze(['morning', 'afternoon', 'evening']);

export function makeDemand({
  id,
  kind,
  title,
  source,
  minutesPerWeek = null,
  sessionsPerWeek = null,
  session = { min: 30, ideal: 60, max: 90 },
  fixedAt = null,
  dueDate = null,
  notBefore = null,
  preferredParts = [],
  preferredDays = [],
  onlyDays = [],
  after = [],
  preferredStart = null,
  energy = 'medium',
  priorityTier = 'IMPORTANT',
  flexibility = 'FLEXIBLE',
  minGapHours = 0,
  tags = [],
  tagGapHours = {},
  explanation = '',
  details = {},
} = {}) {
  if (!id || typeof id !== 'string') {
    throw new NexusError(ERROR_CODES.VALIDATION_ERROR, 'id es obligatorio en makeDemand.', { field: 'id' });
  }
  if (!title || typeof title !== 'string') {
    throw new NexusError(ERROR_CODES.VALIDATION_ERROR, 'title es obligatorio en makeDemand.', { field: 'title' });
  }
  if (!DEMAND_KINDS.includes(kind)) {
    throw new NexusError(ERROR_CODES.VALIDATION_ERROR, `kind inválido en makeDemand: ${kind}`, { field: 'kind' });
  }
  if (!PRIORITY_TIERS.includes(priorityTier)) {
    throw new NexusError(ERROR_CODES.VALIDATION_ERROR, `priorityTier inválido: ${priorityTier}`, { field: 'priorityTier' });
  }
  if (!ENERGY_LEVELS.includes(energy)) {
    throw new NexusError(ERROR_CODES.VALIDATION_ERROR, `energy inválido: ${energy}`, { field: 'energy' });
  }
  if (!source || typeof source !== 'object' || !source.area || !source.entityType || !source.entityId) {
    throw new NexusError(ERROR_CODES.VALIDATION_ERROR, 'source { area, entityType, entityId } es obligatorio en makeDemand.', { field: 'source' });
  }

  const minS = Math.max(15, Number(session?.min ?? 30));
  const idealS = Math.max(minS, Number(session?.ideal ?? 60));
  const maxS = Math.max(idealS, Number(session?.max ?? 90));

  let normalizedMinutes = null;
  if (fixedAt === null) {
    normalizedMinutes = Number(minutesPerWeek);
    if (!Number.isFinite(normalizedMinutes) || normalizedMinutes <= 0) {
      throw new NexusError(ERROR_CODES.VALIDATION_ERROR, 'minutesPerWeek debe ser > 0 cuando no hay fixedAt.', { field: 'minutesPerWeek' });
    }
  }

  return Object.freeze({
    id,
    kind,
    title: title.trim(),
    source: Object.freeze({
      area: String(source.area),
      entityType: String(source.entityType),
      entityId: String(source.entityId),
      app: String(source.app || 'nexus_lunar'),
    }),
    minutesPerWeek: normalizedMinutes,
    // H-9: si se da, el armado coloca exactamente esta cantidad de sesiones,
    // cada una redondeada hacia arriba al bloque de la cuadrícula.
    sessionsPerWeek: Number.isInteger(sessionsPerWeek) && sessionsPerWeek > 0 ? sessionsPerWeek : null,
    session: Object.freeze({ min: minS, ideal: idealS, max: maxS }),
    fixedAt,
    dueDate: dueDate || null,
    // Primer día en que se puede colocar (YYYY-MM-DD); opcional
    notBefore: notBefore || null,
    preferredParts: Object.freeze(Array.isArray(preferredParts) ? preferredParts.filter((p) => DAY_PARTS.includes(p)) : []),
    energy,
    priorityTier,
    flexibility: flexibility === 'FIXED' ? 'FIXED' : 'FLEXIBLE',
    // Días de la semana preferidos (0 = domingo … 6 = sábado)
    preferredDays: Object.freeze(Array.isArray(preferredDays) ? preferredDays.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6) : []),
    // Días permitidos (estricto): fuera de ellos la demanda no se coloca (hábitos con días fijos)
    onlyDays: Object.freeze(Array.isArray(onlyDays) ? onlyDays.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6) : []),
    // C2: demandas que deben terminar antes (tareas que dependen de otras)
    after: Object.freeze(Array.isArray(after) ? after.map(String) : []),
    // Hora preferida de inicio (HH:MM); el armado prefiere los bloques cercanos
    preferredStart: typeof preferredStart === 'string' && /^\d{1,2}:\d{2}$/.test(preferredStart) ? preferredStart : null,
    minGapHours: Math.max(0, Number(minGapHours || 0)),
    tags: Object.freeze(Array.isArray(tags) ? tags.map(String) : []),
    // Separación propia de una etiqueta; si no está, usa minGapHours
    tagGapHours: Object.freeze(Object.fromEntries(
      Object.entries(tagGapHours && typeof tagGapHours === 'object' ? tagGapHours : {})
        .map(([tag, h]) => [String(tag), Math.max(0, Number(h) || 0)])
    )),
    explanation: String(explanation || ''),
    details: Object.freeze({ ...(details || {}) }),
  });
}

export function makeAnchor({
  id,
  kind,
  title,
  startsAt,
  endsAt,
  source,
  explanation = '',
  details = {},
} = {}) {
  if (!id || typeof id !== 'string') {
    throw new NexusError(ERROR_CODES.VALIDATION_ERROR, 'id es obligatorio en makeAnchor.', { field: 'id' });
  }
  if (!title || typeof title !== 'string') {
    throw new NexusError(ERROR_CODES.VALIDATION_ERROR, 'title es obligatorio en makeAnchor.', { field: 'title' });
  }
  if (!ANCHOR_KINDS.includes(kind)) {
    throw new NexusError(ERROR_CODES.VALIDATION_ERROR, `kind inválido en makeAnchor: ${kind}`, { field: 'kind' });
  }
  if (!startsAt || !endsAt || String(startsAt) >= String(endsAt)) {
    throw new NexusError(ERROR_CODES.VALIDATION_ERROR, 'startsAt debe ser menor que endsAt en makeAnchor.', { field: 'startsAt' });
  }

  return Object.freeze({
    id,
    kind,
    title: title.trim(),
    startsAt: String(startsAt),
    endsAt: String(endsAt),
    source: Object.freeze({
      area: String(source?.area || 'system'),
      entityType: String(source?.entityType || kind),
      entityId: String(source?.entityId || id),
      app: String(source?.app || 'nexus_lunar'),
    }),
    priorityTier: 'ESSENTIAL',
    flexibility: 'FIXED',
    explanation: String(explanation || ''),
    details: Object.freeze({ ...(details || {}) }),
  });
}
