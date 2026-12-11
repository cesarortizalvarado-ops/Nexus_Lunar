// C2 (síntesis de expertos §6, Creativo): proyectos por etapas. Pura.
// El avance se mide por etapas terminadas (no por horas). Una etapa atorada
// más de 14 días pide un bloque de 25 min para destrabarla.

export const STAGE_RULES = Object.freeze({ maxEtapas: 12, maxNombre: 60, diasAtorada: 14, minutosDestrabar: 25 });

/** Lista de etapas desde la pantalla (texto, una por línea), el puente o JSON. */
export function parseStages(value) {
  if (value === undefined) return undefined;
  if (value === null || value === '') return [];
  const list = Array.isArray(value) ? value : String(value).split(/\r?\n|,/);
  return list.map((s) => String(s).trim()).filter(Boolean);
}

export function validateStages(stages, current) {
  const errors = [];
  if (stages.length > STAGE_RULES.maxEtapas) errors.push(`Máximo ${STAGE_RULES.maxEtapas} etapas.`);
  if (stages.some((s) => s.length > STAGE_RULES.maxNombre)) errors.push(`Cada etapa con máximo ${STAGE_RULES.maxNombre} letras.`);
  if (current !== null && current !== undefined && !(Number.isInteger(current) && current >= 0 && current < Math.max(1, stages.length))) {
    errors.push('La etapa actual no está en la lista.');
  }
  return errors;
}

const daysBetween = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);

/** Estado de etapas de un proyecto a una fecha. */
export function stageStatus(project = {}, today = null) {
  let etapas = [];
  try { etapas = Array.isArray(project.stages) ? project.stages : JSON.parse(project.stages_json ?? '[]'); } catch { etapas = []; }
  if (!etapas.length) return null;
  const actual = Number.isInteger(project.current_stage) ? Math.min(project.current_stage, etapas.length - 1) : 0;
  const dias = project.stage_since && today ? daysBetween(project.stage_since, today) : null;
  return {
    etapas,
    actual,
    nombre: etapas[actual],
    avance_pct: Math.round((actual / etapas.length) * 100),
    dias_en_etapa: dias,
    atorada: dias !== null && dias > STAGE_RULES.diasAtorada,
  };
}
