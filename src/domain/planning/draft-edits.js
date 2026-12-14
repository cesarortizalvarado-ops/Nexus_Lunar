// Ediciones del borrador semanal y sello (paso 11a, F1.12; S-3, S-5, S-6).
// Puras: reciben la lista de bloques de una versión y devuelven la siguiente.
// Lo que el usuario mueve, alarga o agrega queda FIJO. El relleno (descanso
// y tiempo libre, id "fill-…") cede su lugar; nada más se pisa.

import { createHash } from 'node:crypto';

const pad = (n) => String(n).padStart(2, '0');
const toMin = (iso) => Number(iso.slice(11, 13)) * 60 + Number(iso.slice(14, 16));
const at = (date, minutes) => `${date}T${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}:00`;
const isFill = (it) => String(it.id).startsWith('fill-');

export function hhmm(minutes) {
  return `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
}

function fail(motivo) {
  return { ok: false, motivo };
}

// Coloca [date, start, end) quitando el relleno que estorbe; si choca con
// algo que no es relleno, explica con qué.
// B3: un aviso puntual (inicio = fin) no ocupa horario: no choca con nada y
// nada choca con él.
const isPoint = (it) => it.starts_at === it.ends_at;
function placeRange(items, { date, start, end, ignoreId }) {
  if (start < 0 || end > 24 * 60) return fail('El bloque debe quedar dentro del mismo día.');
  if (end === start) return { ok: true, items: [...items] };
  if (end < start) return fail('La duración no puede ser negativa.');
  const sameDay = items.filter((it) => it.id !== ignoreId && it.starts_at.slice(0, 10) === date);
  const choques = sameDay.filter((it) => !isFill(it) && !isPoint(it) && toMin(it.starts_at) < end && toMin(it.ends_at) > start);
  if (choques.length > 0) {
    return fail(`Ese horario ya lo ocupa: ${choques.map((c) => `${c.title} (${c.starts_at.slice(11, 16)}–${c.ends_at.slice(11, 16)})`).join(', ')}.`);
  }
  const out = [];
  for (const it of items) {
    if (it.id === ignoreId || !isFill(it) || it.starts_at.slice(0, 10) !== date) {
      out.push(it);
      continue;
    }
    const s = toMin(it.starts_at);
    const e = toMin(it.ends_at);
    if (e <= start || s >= end) {
      out.push(it);
      continue;
    }
    if (s < start) out.push({ ...it, id: `${it.id}-a`, ends_at: at(date, start) });
    if (e > end) out.push({ ...it, id: `${it.id}-b`, starts_at: at(date, end) });
  }
  return { ok: true, items: out };
}

const sortItems = (items) => [...items].sort((a, b) => a.starts_at.localeCompare(b.starts_at) || String(a.id).localeCompare(String(b.id)));

function findEditable(items, itemId) {
  const it = items.find((x) => x.id === itemId);
  if (!it) return { error: fail(`No existe el bloque ${itemId} en el borrador.`) };
  if (String(it.id).startsWith('anchor-')) return { error: fail(`"${it.title}" es un horario fijo (sueño, trabajo o charla); cámbialo en Ajustes o en tu perfil.`) };
  return { it };
}

export function moveItem(items, itemId, { date = null, start }) {
  const { it, error } = findEditable(items, itemId);
  if (error) return error;
  const d = date ?? it.starts_at.slice(0, 10);
  const length = toMin(it.ends_at) - toMin(it.starts_at);
  const s = toMin(`0000-00-00T${start}`);
  const placed = placeRange(items, { date: d, start: s, end: s + length, ignoreId: it.id });
  if (!placed.ok) return placed;
  const moved = { ...it, starts_at: at(d, s), ends_at: at(d, s + length), flexibility: 'FIXED', details: { ...(it.details ?? {}), fijado_por_usuario: true } };
  return {
    ok: true,
    items: sortItems([...placed.items.filter((x) => x.id !== it.id), moved]),
    resumen: `${it.title}: ${it.starts_at.slice(0, 10)} ${it.starts_at.slice(11, 16)} → ${d} ${hhmm(s)}`,
  };
}

export function resizeItem(items, itemId, minutes) {
  const { it, error } = findEditable(items, itemId);
  if (error) return error;
  const d = it.starts_at.slice(0, 10);
  const s = toMin(it.starts_at);
  if (isPoint(it)) return fail(`"${it.title}" es un aviso a una hora: no tiene duración. Puedes moverlo de hora.`);
  if (!(Number(minutes) > 0)) return fail('La duración debe ser mayor a cero.');
  const placed = placeRange(items, { date: d, start: s, end: s + Number(minutes), ignoreId: it.id });
  if (!placed.ok) return placed;
  const antes = toMin(it.ends_at) - s;
  const resized = { ...it, ends_at: at(d, s + Number(minutes)), flexibility: 'FIXED', details: { ...(it.details ?? {}), fijado_por_usuario: true } };
  return { ok: true, items: sortItems([...placed.items.filter((x) => x.id !== it.id), resized]), resumen: `${it.title}: ${antes} → ${minutes} min` };
}

export function removeItem(items, itemId) {
  const { it, error } = findEditable(items, itemId);
  if (error) return error;
  return { ok: true, items: items.filter((x) => x.id !== itemId), resumen: `Se quita ${it.title} (${it.starts_at.slice(0, 10)} ${it.starts_at.slice(11, 16)})` };
}

export function addItem(items, { id, title, kind = 'other', date, start, minutes, priority_tier = 'IMPORTANT', link = null }) {
  // B3: minutos = 0 agrega un aviso a esa hora (recordatorio que no ocupa tiempo)
  if (!title || !date || !start || minutes === undefined || minutes === null || minutes === '' || Number(minutes) < 0) return fail('Para agregar hace falta título, día, hora y duración (0 = aviso a esa hora).');
  const s = toMin(`0000-00-00T${start}`);
  const placed = placeRange(items, { date, start: s, end: s + Number(minutes) });
  if (!placed.ok) return placed;
  const nuevo = {
    id, kind, title, starts_at: at(date, s), ends_at: at(date, s + Number(minutes)), priority_tier, flexibility: 'FIXED',
    source_area: 'user', source_entity_type: 'user_request', source_entity_id: null, details: { fijado_por_usuario: true }, explanation: 'Agregado por ti',
  };
  if (Number(minutes) === 0) nuevo.details.puntual = true;
  // Lo que venía de "sin espacio" sigue siendo la misma tarea, hábito o rutina
  if (link) {
    nuevo.source_area = link.area ?? nuevo.source_area;
    nuevo.source_entity_type = link.entity_type;
    nuevo.source_entity_id = link.entity_id;
    nuevo.details = { ...nuevo.details, demand_id: link.demand_id, ...(link.rutina ? { rutina: link.rutina } : {}) };
  }
  return { ok: true, items: sortItems([...placed.items, nuevo]), resumen: Number(minutes) === 0 ? `Se agrega el aviso ${title} (${date} ${start})` : `Se agrega ${title} (${date} ${start}, ${minutes} min)` };
}

// Diferencia entre dos versiones (para ver qué cambió)
export function diffVersions(prev = [], next = []) {
  const key = (it) => `${it.starts_at}|${it.ends_at}|${it.title}`;
  const prevReal = prev.filter((it) => !isFill(it));
  const nextReal = next.filter((it) => !isFill(it));
  const byIdPrev = new Map(prevReal.map((it) => [it.id, it]));
  const byIdNext = new Map(nextReal.map((it) => [it.id, it]));
  return {
    agregados: nextReal.filter((it) => !byIdPrev.has(it.id)).map((it) => ({ id: it.id, titulo: it.title, inicio: it.starts_at })),
    quitados: prevReal.filter((it) => !byIdNext.has(it.id)).map((it) => ({ id: it.id, titulo: it.title, inicio: it.starts_at })),
    cambiados: nextReal
      .filter((it) => byIdPrev.has(it.id) && key(byIdPrev.get(it.id)) !== key(it))
      .map((it) => ({ id: it.id, titulo: it.title, de: `${byIdPrev.get(it.id).starts_at}–${byIdPrev.get(it.id).ends_at.slice(11, 16)}`, a: `${it.starts_at}–${it.ends_at.slice(11, 16)}` })),
  };
}

// S-5/S-6: instantánea canónica (bloques + entregables) y su huella SHA-256
function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).sort().map((k) => [k, canonical(value[k])]));
  }
  return value;
}

export function sealSnapshot({ weekStart, version, items, deliverables }) {
  const bloques = sortItems(items).map((it) => ({
    id: it.id, kind: it.kind, title: it.title, starts_at: it.starts_at, ends_at: it.ends_at,
    priority_tier: it.priority_tier, flexibility: it.flexibility, details: it.details ?? {},
  }));
  const snapshot = canonical({ semana_inicio: weekStart, version, bloques, entregables: deliverables ?? {} });
  const json = JSON.stringify(snapshot);
  return { json, hash: createHash('sha256').update(json).digest('hex') };
}
