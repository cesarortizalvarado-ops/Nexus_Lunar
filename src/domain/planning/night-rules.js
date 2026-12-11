// Reglas puras de la sesión nocturna y los ajustes del día siguiente
// (paso 9, F1.10; R-12, R-14; decisiones N-1 a N-5). Sin base de datos.

export const DEFAULT_NIGHT_RULES = Object.freeze({
  sueno_corto_h: 5, // N-3c: dormir menos de esto acorta el ejercicio de mañana
  sueno_sugerir_h: 6, // H-25: dormir menos de esto → el resumen sugiere bajar la intensidad (sin cambiar el plan)
  factor_acortar: 0.5,
  rechazos_para_inferir: 3, // N-5
});

export const DONE_STATUSES = Object.freeze(['completed', 'partial', 'off_schedule']);
export const MISSED_STATUSES = Object.freeze(['missed', 'missed_with_reason', 'postponed', 'interrupted', 'blocked', 'cancelled']);
export const REALITY_STATUSES = Object.freeze([...DONE_STATUSES, ...MISSED_STATUSES]);

const pad = (n) => String(n).padStart(2, '0');

export function addDaysIso(iso, days) {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

function toMinutes(isoDateTime) {
  const [h, m] = isoDateTime.slice(11, 16).split(':').map(Number);
  return h * 60 + m;
}

function fromMinutes(date, minutes) {
  const total = Math.max(0, Math.min(minutes, 24 * 60 - 1));
  return `${date}T${pad(Math.floor(total / 60))}:${pad(total % 60)}:00`;
}

// Molestias del registro del día (N-2). Acepta texto viejo sin estructura.
export function parseMolestias(painNotes) {
  if (!painNotes) return [];
  try {
    const parsed = JSON.parse(painNotes);
    return Array.isArray(parsed) ? parsed.filter((m) => m && typeof m === 'object') : [];
  } catch {
    return [{ zona: null, intensidad: null, nota: String(painNotes) }];
  }
}

// O-45: una molestia sigue activa hasta que la noche diga "ya no".
// Recibe registros del día en cualquier orden; gana lo más reciente por zona.
export function activeMolestias(checkins = []) {
  const zonas = new Map();
  for (const c of [...checkins].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))) {
    for (const m of parseMolestias(c.pain_notes)) {
      if (!m.zona) continue;
      if (m.estado === 'resuelta') zonas.delete(m.zona);
      else zonas.set(m.zona, { ...m, desde: zonas.get(m.zona)?.desde ?? c.date, ultima: c.date });
    }
  }
  return [...zonas.values()];
}

// N-1: plan del día = bloques aprobados con los ajustes aplicados
// (los descartados no cuentan). Cada bloque dice qué ajustes lleva.
export function applyDayAdjustments(items = [], adjustments = []) {
  const active = adjustments.filter((a) => a.status !== 'DISCARDED');
  const out = items.map((item) => ({ ...item, details: { ...(item.details ?? {}) }, ajustes: [], cancelado: false }));
  const byId = new Map(out.map((i) => [i.id, i]));
  for (const adj of active) {
    const v = adj.new_values ?? {};
    if (adj.change_type === 'ADD') {
      out.push({
        id: `ajuste:${adj.id}`,
        kind: v.kind ?? 'other',
        title: v.title ?? 'Bloque agregado',
        starts_at: v.starts_at,
        ends_at: v.ends_at,
        priority_tier: v.priority_tier ?? 'IMPORTANT',
        details: v.details ?? {},
        agregado_por_ajuste: true,
        ajustes: [adj],
        cancelado: false,
      });
      continue;
    }
    const item = byId.get(adj.target_item_id);
    if (!item) continue;
    item.ajustes.push(adj);
    if (adj.change_type === 'MOVE') {
      item.starts_at = v.starts_at ?? item.starts_at;
      item.ends_at = v.ends_at ?? item.ends_at;
    } else if (adj.change_type === 'REPLACE') {
      item.title = v.title ?? item.title;
      item.details = { ...item.details, ...(v.details ?? {}) };
    } else if (adj.change_type === 'SHORTEN') {
      item.ends_at = v.ends_at ?? item.ends_at;
    } else if (adj.change_type === 'CANCEL') {
      item.cancelado = true;
    }
  }
  return out.sort((a, b) => String(a.starts_at).localeCompare(String(b.starts_at)));
}

// N-4: confirmar los ajustes de hoy. Respuesta explícita manda; si no hay
// respuesta, se confirma solo si el bloque quedó registrado como hecho.
export function resolveTodayAdjustments(adjustments = [], { answers = {}, realities = [] } = {}) {
  const done = new Set(realities.filter((r) => DONE_STATUSES.includes(r.status)).map((r) => r.item_id));
  return adjustments
    .filter((a) => a.status === 'PLANNED')
    .map((a) => {
      if (Object.hasOwn(answers, a.id)) {
        return { id: a.id, status: answers[a.id] ? 'CONFIRMED' : 'DISCARDED', por: 'respuesta' };
      }
      const targetDone = a.target_item_id ? done.has(a.target_item_id) : false;
      return { id: a.id, status: targetDone ? 'CONFIRMED' : 'DISCARDED', por: 'automatico' };
    });
}

const DAY_NAMES = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];

// N-3: ajustes para mañana (origen INFERRED_RULE).
// - replacementFor(item, zonas) → { title, details, explicacion } | null (lo da el servicio)
export function tomorrowAdjustments({
  date,
  todayItems = [],
  realities = [],
  checkin = null,
  tomorrowItems = [],
  // H-24: sesiones de los días siguientes de la semana (si mañana no hay ejercicio)
  upcomingItems = [],
  existing = [],
  replacementFor = () => null,
  // C3: títulos de hábitos que no se hicieron ayer (para la versión mínima)
  missedYesterdayTitles = [],
  rules = {},
} = {}) {
  const r = { ...DEFAULT_NIGHT_RULES, ...rules };
  const tomorrow = addDaysIso(date, 1);
  const out = [];
  const already = (itemId, type) => existing.some((e) => e.target_item_id === itemId && e.change_type === type && e.status !== 'DISCARDED');

  // a) molestia → sesión sin cargar esa zona
  const molestias = parseMolestias(checkin?.pain_notes).filter((m) => m.zona && m.estado !== 'resuelta');
  const zonas = [...new Set(molestias.map((m) => m.zona))];
  if (zonas.length > 0) {
    const replace = (item, cuando) => {
      const rep = replacementFor(item, zonas);
      if (!rep) return false;
      out.push({
        target_item_id: item.id,
        change_type: 'REPLACE',
        new_values: { title: rep.title, details: rep.details },
        reason: `Te molesta la ${zonas.join(' y la ')}: ${cuando} ${rep.title} en lugar de ${item.title}.${rep.explicacion ? ` ${rep.explicacion}` : ''}`,
        inference_type: 'molestia_fisica',
        confidence: 0.8,
      });
      return true;
    };
    const manana = tomorrowItems.filter((i) => i.kind === 'exercise');
    for (const item of manana) {
      if (!already(item.id, 'REPLACE')) replace(item, 'mañana');
    }
    // H-24: si mañana no hay ejercicio, se ajusta la siguiente sesión de la semana que cargue esa zona
    if (manana.length === 0) {
      for (const item of upcomingItems.filter((i) => i.kind === 'exercise').sort((a, b) => a.starts_at.localeCompare(b.starts_at))) {
        if (already(item.id, 'REPLACE')) break;
        if (replace(item, `el ${DAY_NAMES[new Date(`${item.starts_at.slice(0, 10)}T12:00:00Z`).getUTCDay()]}`)) break;
      }
    }
  }

  // b) lo esencial que no se hizo pasa a mañana, a la misma hora
  const byItem = new Map(realities.filter((x) => x.item_id).map((x) => [x.item_id, x]));
  for (const item of todayItems.filter((i) => i.priority_tier === 'ESSENTIAL' && !i.cancelado)) {
    const real = byItem.get(item.id);
    if (!real || !MISSED_STATUSES.includes(real.status)) continue;
    if (existing.some((e) => e.change_type === 'ADD' && e.new_values?.from_item_id === item.id)) continue;
    const start = toMinutes(item.starts_at);
    const length = toMinutes(item.ends_at) - start;
    out.push({
      target_item_id: null,
      change_type: 'ADD',
      new_values: {
        kind: item.kind,
        title: item.title,
        starts_at: fromMinutes(tomorrow, start),
        ends_at: fromMinutes(tomorrow, start + length),
        priority_tier: 'ESSENTIAL',
        details: item.details ?? {},
        from_item_id: item.id,
      },
      reason: `"${item.title}" no se hizo hoy y es esencial: pasa a mañana a la misma hora.`,
      inference_type: 'ajuste_del_dia',
      confidence: 0.9,
    });
  }

  // d) C3: un hábito que no se hizo 2 días seguidos → mañana, su versión mínima (2 min)
  const missedToday = new Set(todayItems.filter((i) => i.kind === 'habit' && MISSED_STATUSES.includes(byItem.get(i.id)?.status)).map((i) => i.title));
  for (const item of tomorrowItems.filter((i) => i.kind === 'habit' && missedToday.has(i.title) && missedYesterdayTitles.includes(i.title))) {
    if (already(item.id, 'REPLACE')) continue;
    out.push({
      target_item_id: item.id,
      change_type: 'REPLACE',
      new_values: { title: `Versión mínima: ${item.title} (2 min)`, details: { ...(item.details ?? {}), version_minima: true } },
      reason: `"${item.title}" no salió 2 días seguidos: mañana basta con la versión mínima de 2 minutos para no perder la racha.`,
      inference_type: 'ajuste_del_dia',
      confidence: 0.7,
    });
  }

  // c) dormir poco → ejercicio de mañana a la mitad
  if (typeof checkin?.sleep_hours === 'number' && checkin.sleep_hours < r.sueno_corto_h) {
    for (const item of tomorrowItems.filter((i) => i.kind === 'exercise')) {
      if (already(item.id, 'SHORTEN')) continue;
      const start = toMinutes(item.starts_at);
      const length = toMinutes(item.ends_at) - start;
      const nuevo = Math.max(15, Math.round((length * r.factor_acortar) / 5) * 5);
      if (nuevo >= length) continue;
      out.push({
        target_item_id: item.id,
        change_type: 'SHORTEN',
        new_values: { ends_at: fromMinutes(tomorrow, start + nuevo), minutos: nuevo, minutos_antes: length },
        reason: `Dormiste ${checkin.sleep_hours} h (menos de ${r.sueno_corto_h} h): mañana ${item.title} dura ${nuevo} min en lugar de ${length}.`,
        inference_type: 'ajuste_del_dia',
        confidence: 0.7,
      });
    }
  }
  return out;
}

// N-5: recetas rechazadas por gusto N veces → "no me gusta" (si aún no lo está)
export function rejectedRecipes(realities = [], { alreadyDisliked = [], rules = {} } = {}) {
  const r = { ...DEFAULT_NIGHT_RULES, ...rules };
  const counts = new Map();
  for (const real of realities) {
    const rechazo = real.details?.rechazo;
    if (!rechazo?.receta || rechazo.motivo !== 'no_le_gusta') continue;
    const list = counts.get(rechazo.receta) ?? [];
    list.push(real.occurred_on);
    counts.set(rechazo.receta, list);
  }
  return [...counts.entries()]
    .filter(([receta, fechas]) => fechas.length >= r.rechazos_para_inferir && !alreadyDisliked.includes(receta))
    .map(([receta, fechas]) => ({ receta, veces: fechas.length, fechas: fechas.sort() }));
}
