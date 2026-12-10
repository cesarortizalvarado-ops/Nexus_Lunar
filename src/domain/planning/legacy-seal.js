// H-33 (O-28): verificación de semanas selladas por el motor anterior.
// La migración v22 copió esas semanas a week_plans con su sello original
// (formato "baseline"). El motor anterior ya no existe, pero su sello se sigue
// pudiendo verificar para que el diagnóstico no las marque como alteradas.
// Pura: sin base de datos.
import { createHash } from 'node:crypto';

function canonical(value) {
  if (value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map(canonical);
  const out = {};
  for (const key of Object.keys(value).sort()) {
    if (value[key] !== undefined) out[key] = canonical(value[key]);
  }
  return out;
}

function parse(json) {
  try {
    return JSON.parse(json);
  } catch {
    return null;
  }
}

// ¿El snapshot guardado tiene el formato del motor anterior?
export function isLegacySnapshot(snapshotJson) {
  const s = typeof snapshotJson === 'string' ? parse(snapshotJson) : snapshotJson;
  return Boolean(s && typeof s === 'object' && s.baselineId && s.integrityHash && s.plan);
}

// Recalcula el sello con la regla del motor anterior y lo compara con el guardado
export function verifyLegacySeal(snapshotJson, sealedHash) {
  const s = typeof snapshotJson === 'string' ? parse(snapshotJson) : snapshotJson;
  if (!isLegacySnapshot(s)) return { ok: false, hash: null, motivo: 'El sello no tiene el formato del motor anterior.' };
  const hash = createHash('sha256')
    .update(JSON.stringify(canonical({ baselineId: s.baselineId, approvedAt: s.approvedAt, approvedBy: s.approvedBy, plan: s.plan })))
    .digest('hex');
  return { ok: hash === s.integrityHash && hash === sealedHash, hash, motivo: null };
}
