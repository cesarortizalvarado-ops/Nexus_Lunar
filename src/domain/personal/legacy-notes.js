// Pasar las notas viejas de sueño, comida y ánimo al lugar que lee la agenda.
// Antes de H-47 las pantallas guardaban el sueño y las comidas como notas de
// memoria (memory_records) y el ánimo en mood_entries; la agenda no las veía.
// Pura: recibe filas y devuelve el plan de cambios. Nunca reemplaza un dato
// que ya existe en el registro del día.

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const QUALITY = { excelente: 5, buena: 4, regular: 3, mala: 2, interrumpida: 2, 'mala / interrumpida': 2, 'muy mala': 1 };

function parseJson(text) {
  try {
    return JSON.parse(text || '{}');
  } catch {
    return {};
  }
}

export function sleepFromMemory(row) {
  const ctx = parseJson(row.context_json);
  if (ctx.origin !== 'MORNING_SLEEP') return null;
  const date = ctx.date ?? String(row.summary ?? '').match(/(\d{4}-\d{2}-\d{2})/)?.[1];
  const hours = Number(ctx.sleepHours);
  if (!DATE.test(String(date ?? '')) || !(hours > 0 && hours <= 24)) return null;
  const q = QUALITY[String(ctx.sleepQuality ?? '').trim().toLowerCase()] ?? null;
  const nota = String(row.content ?? '').match(/Nota: (.+)$/)?.[1]?.trim() ?? null;
  return { memory_id: row.id, date, sleep_hours: hours, sleep_quality: q, nota };
}

export function mealFromMemory(row) {
  const m = String(row.summary ?? '').match(/^Comida (\d{4}-\d{2}-\d{2}) \(([^)]+)\): (.+)$/);
  if (!m) return null;
  const kcal = String(row.content ?? '').match(/\((\d+(?:\.\d+)?)\s*kcal/i)?.[1];
  const nota = String(row.content ?? '').match(/Nota: (.+)$/)?.[1]?.trim() ?? null;
  return { memory_id: row.id, date: m[1], momento: m[2].trim(), titulo: m[3].trim(), energia_kcal_estimada: kcal ? Number(kcal) : null, nota };
}

// memorias + ánimos viejos + registros del día actuales + comidas ya migradas
//   → { checkins: [{ date, fields, origen }], comidas: [...], omitidos: [...] }
export function planLegacyMigration({ memories = [], moods = [], checkins = [], migratedMemoryIds = new Set() }) {
  const byDate = new Map(checkins.map((c) => [c.date, c]));
  const pending = new Map(); // date → { fields, origen }
  const omitidos = [];
  const fill = (date, field, value, origen) => {
    if (value === null || value === undefined) return;
    const current = byDate.get(date)?.[field];
    const already = pending.get(date)?.fields?.[field];
    if (current !== null && current !== undefined) {
      omitidos.push({ date, field, motivo: 'ya hay un dato en el registro del día; no se reemplaza' });
      return;
    }
    if (already !== undefined) return;
    const entry = pending.get(date) ?? { date, fields: {}, origen: [] };
    entry.fields[field] = value;
    if (!entry.origen.includes(origen)) entry.origen.push(origen);
    pending.set(date, entry);
  };
  for (const row of memories) {
    const s = sleepFromMemory(row);
    if (s) {
      fill(s.date, 'sleep_hours', s.sleep_hours, `nota de sueño ${s.memory_id}`);
      fill(s.date, 'sleep_quality', s.sleep_quality, `nota de sueño ${s.memory_id}`);
    }
  }
  for (const m of moods) {
    fill(m.entry_date, 'mood', m.mood_score, `ánimo ${m.id}`);
    fill(m.entry_date, 'energy', m.energy_level, `ánimo ${m.id}`);
    fill(m.entry_date, 'stress', m.stress_level, `ánimo ${m.id}`);
  }
  const comidas = memories.map(mealFromMemory).filter(Boolean).filter((c) => {
    if (migratedMemoryIds.has(c.memory_id)) {
      omitidos.push({ date: c.date, field: 'comida', motivo: `ya migrada (${c.memory_id})` });
      return false;
    }
    return true;
  });
  return { checkins: [...pending.values()].sort((a, b) => a.date.localeCompare(b.date)), comidas, omitidos };
}
