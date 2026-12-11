// Reglas puras de la bitácora de acciones (paso 8, F1.9; R-15, R-16, R-18).
// Sin base de datos: orígenes, estados de revisión, catálogo de inferencias,
// validación de una entrada y la regla de "deshacer en orden" (L-3).

export const ACTION_ORIGINS = Object.freeze(['USER_DIRECT', 'USER_REQUEST', 'INFERRED_LLM', 'INFERRED_RULE', 'ENGINE', 'SYSTEM', 'EXTERNAL_AGENT']);
export const INFERRED_ORIGINS = Object.freeze(['INFERRED_LLM', 'INFERRED_RULE']);
export const REVIEW_STATUSES = Object.freeze(['UNREVIEWED', 'KEPT', 'MODIFIED', 'UNDONE']);

// L-4: catálogo cerrado de tipos de inferencia. Se amplía agregando aquí.
export const INFERENCE_TYPES = Object.freeze({
  no_le_gusta: 'No le gusta un alimento o actividad (P7)',
  exceso_comida: 'Se pasó en una comida (P12)',
  molestia_fisica: 'Tiene una molestia física (P8)',
  ajuste_del_dia: 'Ajuste al plan del día',
});

export const ORIGIN_LABELS = Object.freeze({
  USER_DIRECT: 'Lo hiciste tú',
  USER_REQUEST: 'Lo pediste al asistente',
  INFERRED_LLM: 'Lo infirió el asistente',
  INFERRED_RULE: 'Lo infirió una regla',
  ENGINE: 'Lo hizo el motor de la agenda',
  SYSTEM: 'Sistema',
  EXTERNAL_AGENT: 'Llegó de un agente',
});

export function isInferredOrigin(origin) {
  return INFERRED_ORIGINS.includes(origin);
}

// L-5: origen por defecto según quién hace la operación.
export function originFromSource(source = null, explicitOrigin = null) {
  if (explicitOrigin) return explicitOrigin;
  const actor = source?.actor_type ?? null;
  if (actor === 'USER') return 'USER_DIRECT';
  if (actor === 'AI_ASSISTANT' || actor === 'AI' || actor === 'LLM') return 'USER_REQUEST';
  if (actor === 'ENGINE') return 'ENGINE';
  return 'SYSTEM';
}

// Devuelve la lista de problemas (vacía si la entrada es válida).
export function validateActionEntry(entry = {}) {
  const errors = [];
  if (!ACTION_ORIGINS.includes(entry.origin)) errors.push(`Origen desconocido: ${entry.origin}.`);
  if (!entry.operation_type) errors.push('Falta operation_type.');
  if (!entry.entity_type) errors.push('Falta entity_type.');
  if (!entry.summary || !String(entry.summary).trim()) errors.push('Falta el resumen de la acción.');
  if (isInferredOrigin(entry.origin)) {
    if (!Object.hasOwn(INFERENCE_TYPES, entry.inference_type ?? '')) {
      errors.push(`Tipo de inferencia fuera del catálogo: ${entry.inference_type ?? '(vacío)'}.`);
    }
    if (typeof entry.confidence !== 'number' || entry.confidence < 0 || entry.confidence > 1) {
      errors.push('Lo inferido necesita una confianza entre 0 y 1.');
    }
  } else if (entry.inference_type) {
    errors.push('Solo lo inferido lleva tipo de inferencia.');
  }
  if (entry.review_status && !REVIEW_STATUSES.includes(entry.review_status)) {
    errors.push(`Estado de revisión desconocido: ${entry.review_status}.`);
  }
  return errors;
}

// L-3: se puede deshacer una acción solo si no hubo cambios posteriores
// (no deshechos) sobre la misma cosa. `later` son las entradas posteriores.
export function undoBlockers(entry, later = []) {
  return later.filter(
    (e) => e.id !== entry.id && e.review_status !== 'UNDONE' && !e.undo_of && e.entity_type === entry.entity_type && e.entity_id === entry.entity_id
  );
}

export function explainUndoBlocked(blockers) {
  const lista = blockers.map((b) => `"${b.summary}" (${b.occurred_at.slice(0, 16).replace('T', ' ')})`).join(', ');
  return `No se puede deshacer todavía: después hubo ${blockers.length === 1 ? 'otro cambio' : `${blockers.length} cambios`} sobre lo mismo: ${lista}. Deshaz primero ${blockers.length === 1 ? 'ese' : 'esos, del más reciente al más antiguo'}.`;
}
