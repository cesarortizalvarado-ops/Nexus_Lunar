// Aprendizaje plan → realidad (R-10, F1.8, paso 7).
//
// Función pura. Recibe los bloques planeados de las semanas cerradas con lo
// que realmente pasó y devuelve:
//   - multiplicadores de duración por tarea concreta y por tipo (K-4);
//   - cumplimiento por tipo y parte del día, para que el armado prefiera los
//     horarios donde sí cumples (P2);
//   - lo que casi nunca se cumple entre semana o en fin de semana (K-5, P11).
// Los umbrales llegan de tabla.reglas_aprendizaje.

export const DEFAULT_LEARNING_RULES = Object.freeze({
  min_muestras: 4,
  multiplicador_min: 0.5,
  multiplicador_max: 2,
  multiplicador_cambio_min: 0.1,
  cronico_max: 0.3,
});

const DONE = new Set(['completed', 'partial', 'off_schedule']);
const MISSED = new Set(['missed', 'missed_with_reason', 'postponed', 'interrupted', 'blocked', 'cancelled']);
export const LEARNING_PARTS = Object.freeze(['morning', 'afternoon', 'evening']);
const PART_NAMES = { morning: 'la mañana', afternoon: 'la tarde', evening: 'la noche' };

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const laplace = (k, n) => (k + 1) / (n + 2);
const pct = (x) => `${Math.round(x * 100)} %`;

function minutesOfDay(iso) {
  const m = String(iso ?? '').match(/T(\d{2}):(\d{2})/);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

// Parte del día de un bloque real (las 05:30 cuentan como mañana)
export function learningPart(iso) {
  const min = minutesOfDay(iso);
  if (min === null) return null;
  if (min < 12 * 60) return 'morning';
  if (min < 18 * 60) return 'afternoon';
  return 'evening';
}

function weekdayOf(iso) {
  const [y, m, d] = String(iso).slice(0, 10).split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

// historial: [{ kind, entity_id, title, starts_at, planned_minutes, status, actual_minutes }]
export function deriveLearning({ historial = [], reglas = {} } = {}) {
  const r = { ...DEFAULT_LEARNING_RULES, ...reglas };
  // H-34: lo que no se hizo por una causa externa no se cuenta como falla.
  const known = historial.filter((h) => (DONE.has(h.status) || MISSED.has(h.status)) && !(h.causa_externa && MISSED.has(h.status)));

  // 1. Duración real / planeada
  const ratiosBy = (keyFn) => {
    const map = new Map();
    for (const h of known) {
      if (h.status !== 'completed' || !(h.actual_minutes > 0) || !(h.planned_minutes > 0)) continue;
      const key = keyFn(h);
      if (!key) continue;
      const entry = map.get(key) ?? { ratios: [], titulo: h.title, kind: h.kind };
      entry.ratios.push(h.actual_minutes / h.planned_minutes);
      map.set(key, entry);
    }
    const out = {};
    for (const [key, e] of map) {
      if (e.ratios.length < r.min_muestras) continue;
      const valor = Number(clamp(median(e.ratios), r.multiplicador_min, r.multiplicador_max).toFixed(2));
      if (Math.abs(valor - 1) < r.multiplicador_cambio_min) continue;
      out[key] = { valor, muestras: e.ratios.length, titulo: e.titulo, kind: e.kind };
    }
    return out;
  };
  const porEntidad = ratiosBy((h) => h.entity_id);
  const porTipo = ratiosBy((h) => h.kind);

  // 2. Cumplimiento por tipo y parte del día
  const cumplimiento = {};
  for (const h of known) {
    const part = learningPart(h.starts_at);
    if (!part) continue;
    const key = `${h.kind}|${part}`;
    const c = cumplimiento[key] ?? { kind: h.kind, parte: part, cumplidas: 0, total: 0 };
    c.total += 1;
    if (DONE.has(h.status)) c.cumplidas += 1;
    cumplimiento[key] = c;
  }
  for (const c of Object.values(cumplimiento)) c.tasa = c.cumplidas / c.total;

  // Puntaje para el armado: de -1 (nunca) a +1 (siempre); 0 sin datos suficientes
  const slotSuccess = (kind, part) => {
    const c = cumplimiento[`${kind}|${part}`];
    if (!c || c.total < r.min_muestras) return 0;
    return Number(((laplace(c.cumplidas, c.total) - 0.5) * 2).toFixed(3));
  };

  // 3. Lo que casi nunca se cumple, entre semana o en fin de semana
  const porDiaTipo = new Map();
  for (const h of known) {
    if (!h.entity_id) continue;
    const dow = weekdayOf(h.starts_at);
    const alcance = dow === 0 || dow === 6 ? 'fin_de_semana' : 'entre_semana';
    const key = `${h.entity_id}|${alcance}`;
    const e = porDiaTipo.get(key) ?? { entity_id: h.entity_id, titulo: h.title, kind: h.kind, alcance, cumplidas: 0, total: 0 };
    e.total += 1;
    if (DONE.has(h.status)) e.cumplidas += 1;
    porDiaTipo.set(key, e);
  }
  const cronicos = [];
  for (const e of porDiaTipo.values()) {
    if (e.total < r.min_muestras) continue;
    e.tasa = e.cumplidas / e.total;
    if (e.tasa >= r.cronico_max) continue;
    const otro = porDiaTipo.get(`${e.entity_id}|${e.alcance === 'entre_semana' ? 'fin_de_semana' : 'entre_semana'}`);
    const otraTasa = otro && otro.total >= r.min_muestras ? otro.cumplidas / otro.total : null;
    const donde = e.alcance === 'entre_semana' ? 'entre semana' : 'en fin de semana';
    const sugerencia = otraTasa !== null && otraTasa >= 0.5
      ? `¿${e.titulo} solo ${e.alcance === 'entre_semana' ? 'en fin de semana' : 'entre semana'}? Ahí cumples ${pct(otraTasa)}.`
      : `¿Bajar la frecuencia o cambiar el horario de ${e.titulo}?`;
    cronicos.push({
      entity_id: e.entity_id,
      titulo: e.titulo,
      kind: e.kind,
      alcance: e.alcance,
      tasa: e.tasa,
      muestras: e.total,
      tasa_otro: otraTasa,
      texto: `${e.titulo} ${donde} se cumple ${pct(e.tasa)} (${e.cumplidas} de ${e.total}).`,
      sugerencia,
    });
  }
  cronicos.sort((a, b) => a.tasa - b.tasa || a.entity_id.localeCompare(b.entity_id));

  // 4. Resumen legible
  const resumen = [];
  for (const m of Object.values(porEntidad)) {
    resumen.push(`${m.titulo}: tardas ${m.valor}× lo planeado (${m.muestras} registros).`);
  }
  const kinds = [...new Set(Object.values(cumplimiento).map((c) => c.kind))].sort();
  for (const kind of kinds) {
    const partes = LEARNING_PARTS.map((p) => cumplimiento[`${kind}|${p}`]).filter((c) => c && c.total >= r.min_muestras);
    if (partes.length === 1) {
      const solo = partes[0];
      if (solo.tasa < r.cronico_max) {
        resumen.push(`${kind}: en ${PART_NAMES[solo.parte]} cumples ${pct(solo.tasa)}; se evita ese horario.`);
      }
      continue;
    }
    if (partes.length < 2) continue;
    const mejor = [...partes].sort((a, b) => b.tasa - a.tasa)[0];
    const peor = [...partes].sort((a, b) => a.tasa - b.tasa)[0];
    if (mejor.tasa - peor.tasa >= 0.3) {
      resumen.push(`${kind}: en ${PART_NAMES[mejor.parte]} cumples ${pct(mejor.tasa)} y en ${PART_NAMES[peor.parte]} ${pct(peor.tasa)}; se prefiere ${PART_NAMES[mejor.parte]}.`);
    }
  }

  return {
    multiplicadores: { porEntidad, porTipo },
    cumplimiento,
    cronicos,
    resumen,
    muestras: known.length,
    slotSuccess,
  };
}

// Multiplicador para una demanda: primero su tarea concreta, luego su tipo (K-4)
export function durationMultiplierFor(learning, { entityId, kind }) {
  const e = learning?.multiplicadores?.porEntidad?.[entityId];
  if (e) return { valor: e.valor, origen: 'tarea', muestras: e.muestras };
  const k = learning?.multiplicadores?.porTipo?.[kind];
  if (k) return { valor: k.valor, origen: 'tipo', muestras: k.muestras };
  return null;
}
