// Política de inferencias (paso 12, F1.13; R-16, R-17; decisiones I-1 a I-6).
// Pura: con lo que el usuario conservó, cambió o deshizo de cada tipo de
// inferencia decide si el siguiente caso se aplica, se aplica y se destaca, o
// solo se menciona. Las menciones no cuentan como caso (I-6), salvo cuando el
// usuario dice "sí, anótalo": eso cuenta como conservada.

export const POLICY_MODES = Object.freeze(['APPLY', 'APPLY_AND_HIGHLIGHT', 'MENTION_ONLY']);
export const POLICY_LABELS = Object.freeze({
  APPLY: 'Se aplica',
  APPLY_AND_HIGHLIGHT: 'Se aplica y se destaca en la noche',
  MENTION_ONLY: 'Solo se menciona',
});
export const DEFAULT_POLICY_RULES = Object.freeze({ min_casos: 6, aplicar_desde: 0.7, destacar_desde: 0.4 });

// stats: { kept, modified, undone } de un tipo
export function policyForStats(stats = {}, rules = DEFAULT_POLICY_RULES, override = null) {
  const r = { ...DEFAULT_POLICY_RULES, ...(rules ?? {}) };
  const kept = stats.kept ?? 0;
  const modified = stats.modified ?? 0;
  const undone = stats.undone ?? 0;
  const casos = kept + modified + undone;
  // Laplace: no reacciona a un solo caso
  const tasa = (kept + 1) / (casos + 2);
  let calculado;
  let motivo;
  if (casos < r.min_casos) {
    calculado = 'APPLY';
    motivo = `Pocos casos (${casos} de ${r.min_casos}): se aplica mientras aprende.`;
  } else if (tasa >= r.aplicar_desde) {
    calculado = 'APPLY';
    motivo = `Conservaste la mayoría (${kept} de ${casos}).`;
  } else if (tasa >= r.destacar_desde) {
    calculado = 'APPLY_AND_HIGHLIGHT';
    motivo = `Conservaste ${kept} de ${casos}: se aplica, pero se destaca para que lo revises.`;
  } else {
    calculado = 'MENTION_ONLY';
    motivo = `Deshiciste ${undone} de ${casos}: ya no se anota solo, se te menciona.`;
  }
  const forzado = override && POLICY_MODES.includes(override) ? override : null;
  return {
    modo: forzado ?? calculado,
    calculado,
    forzado,
    casos,
    conservadas: kept,
    cambiadas: modified,
    deshechas: undone,
    tasa: Number(tasa.toFixed(2)),
    motivo: forzado ? `Forzado por ti en Ajustes (${POLICY_LABELS[forzado]}). Lo calculado sería: ${POLICY_LABELS[calculado]}.` : motivo,
  };
}

// entries: filas de la bitácora con origen inferido
export function statsByType(entries = []) {
  const out = {};
  for (const e of entries) {
    if (!e.inference_type) continue;
    const s = (out[e.inference_type] ??= { kept: 0, modified: 0, undone: 0 });
    if (e.policy_mode === 'MENTION_ONLY') {
      if (e.mention_state === 'CONFIRMED') s.kept += 1; // I-6
      continue;
    }
    if (e.review_status === 'KEPT') s.kept += 1;
    else if (e.review_status === 'MODIFIED') s.modified += 1;
    else if (e.review_status === 'UNDONE') s.undone += 1;
  }
  return out;
}
