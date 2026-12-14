import { inventoryCheck } from '../../domain/planning/inventory.js';
import { AGENDA_RULES, CAPPED_TIERS, loadSummary, placeMarginNotices, sleepNotices, sleepFor } from '../../domain/planning/agenda-rules.js';
import { scaleDemands } from '../../domain/planning/demand-scaling.js';
import { makeDemand } from '../../domain/planning/demand-contract.js';
import { collectAllDemands } from './demand-sources/index.js';
import { datedActionPoints } from './demand-sources/dated-actions.js';
import {
  addDaysIso,
  buildWeekGrid,
  getDayPart,
  hhmmToMinutes,
  minutesToIso,
  parseIsoLocal,
} from './week-grid.js';

export const DEFAULT_WEEK_RULES = Object.freeze({
  slotMinutes: 30,
  wakeStartMin: 360,   // 06:00
  sleepStartMin: 1380, // 23:00
  scoring: {
    dailyCapMinutes: 660,
  },
  fill: {
    minGapMinutes: 30,
    cognitiveBreakAfterMinutes: 180,
    breakMinutes: 30,
  },
});

const TIER_ORDER = Object.freeze({
  ESSENTIAL: 1,
  IMPORTANT: 2,
  COMPLEMENTARY: 3,
  OPTIONAL: 4,
});

const COGNITIVE_KINDS = new Set(['work', 'project_work', 'task', 'learning']);

function reserveSlots(grid, dayIndex, startSlot, slotCount, item) {
  const day = grid.days[dayIndex];
  for (let i = startSlot; i < startSlot + slotCount; i += 1) {
    day.slots[i].occupiedBy = item.id;
    day.slots[i].kind = item.kind;
  }
  grid.items.push(item);
}

function isRangeFree(day, startSlot, slotCount) {
  if (startSlot < 0 || startSlot + slotCount > day.slots.length) return false;
  for (let i = startSlot; i < startSlot + slotCount; i += 1) {
    if (day.slots[i].occupiedBy !== null) return false;
  }
  return true;
}

// Libera las horas de sueño o trabajo habituales que ocupa un evento real.
// Solo cede lo que es un anclaje de perfil; otro evento fijo no se toca.
function yieldAnchorsTo(grid, day, startSlot, count) {
  const ids = new Set();
  for (let i = startSlot; i < Math.min(startSlot + count, day.slots.length); i += 1) if (day.slots[i].occupiedBy) ids.add(day.slots[i].occupiedBy);
  const anchorItems = grid.items.filter((it) => ids.has(it.id) && it.sourceEntityType === 'anchor');
  if (anchorItems.length !== ids.size) return [];
  const trimmed = [];
  for (const it of anchorItems) {
    const owned = day.slots.map((sl, i) => (sl.occupiedBy === it.id ? i : -1)).filter((i) => i >= 0);
    grid.items.splice(grid.items.indexOf(it), 1);
    for (const i of owned) { day.slots[i].occupiedBy = null; day.slots[i].kind = null; }
    const keep = owned.filter((i) => i < startSlot || i >= startSlot + count);
    const runs = [];
    for (const i of keep) {
      const last = runs[runs.length - 1];
      if (last && last[1] === i) last[1] = i + 1;
      else runs.push([i, i + 1]);
    }
    runs.forEach(([a, b], k) => {
      reserveSlots(grid, day.dayIndex, a, b - a, {
        ...it,
        id: runs.length > 1 ? `${it.id}-${k + 1}` : it.id,
        startsAt: minutesToIso(day.date, a * grid.slotMinutes),
        endsAt: minutesToIso(day.date, b * grid.slotMinutes),
        explanation: `${it.explanation} (recortado por un evento)`,
      });
    });
    trimmed.push(it.kind === 'sleep' ? 'horario de sueño' : 'horario de trabajo');
  }
  return [...new Set(trimmed)];
}

export function expandProfileAnchors(grid, anchors = {}) {
  const slotMin = grid.slotMinutes;
  const base = anchors.sleep || { start: '23:00', end: '06:00' };

  for (const day of grid.days) {
    const sleep = sleepFor(day.date, base, anchors.sleepWeekend ?? null);
    const wakeMin = hhmmToMinutes(sleep.end || '06:00');
    const sleepMin = hhmmToMinutes(sleep.start || '23:00');
    // Sueño que no cruza la medianoche (00:00–07:00, o de día tras un turno):
    // se aparta solo ese tramo. Antes se apartaban 24 h y la semana quedaba llena.
    const crossesMidnight = sleepMin >= wakeMin;
    if (!crossesMidnight) {
      const startSlot = Math.floor(sleepMin / slotMin);
      const count = Math.max(1, Math.ceil(wakeMin / slotMin) - startSlot);
      reserveSlots(grid, day.dayIndex, startSlot, count, {
        id: `anchor-sleep-${day.date}`,
        kind: 'sleep',
        title: 'Descanso nocturno',
        startsAt: minutesToIso(day.date, startSlot * slotMin),
        endsAt: minutesToIso(day.date, (startSlot + count) * slotMin),
        priorityTier: 'ESSENTIAL',
        flexibility: 'FIXED',
        sourceArea: 'health',
        sourceEntityType: 'anchor',
        sourceEntityId: 'sleep',
        explanation: 'Anclaje fijo de sueño',
        details: {},
      });
      continue;
    }
    if (wakeMin > 0) {
      const count = Math.ceil(wakeMin / slotMin);
      reserveSlots(grid, day.dayIndex, 0, count, {
        id: `anchor-sleep-am-${day.date}`,
        kind: 'sleep',
        title: 'Descanso nocturno',
        startsAt: minutesToIso(day.date, 0),
        endsAt: minutesToIso(day.date, count * slotMin),
        priorityTier: 'ESSENTIAL',
        flexibility: 'FIXED',
        sourceArea: 'health',
        sourceEntityType: 'anchor',
        sourceEntityId: 'sleep',
        explanation: 'Anclaje fijo de sueño',
        details: {},
      });
    }
    if (sleepMin < 1440) {
      const startSlot = Math.floor(sleepMin / slotMin);
      const count = grid.slotsPerDay - startSlot;
      reserveSlots(grid, day.dayIndex, startSlot, count, {
        id: `anchor-sleep-pm-${day.date}`,
        kind: 'sleep',
        title: 'Descanso nocturno',
        startsAt: minutesToIso(day.date, startSlot * slotMin),
        endsAt: minutesToIso(day.date, 1440),
        priorityTier: 'ESSENTIAL',
        flexibility: 'FIXED',
        sourceArea: 'health',
        sourceEntityType: 'anchor',
        sourceEntityId: 'sleep',
        explanation: 'Anclaje fijo de sueño',
        details: {},
      });
    }
  }

  const works = Array.isArray(anchors.work)
    ? anchors.work
    : anchors.work
      ? [anchors.work]
      : [];

  for (let wIdx = 0; wIdx < works.length; wIdx += 1) {
    const w = works[wIdx];
    const days = Array.isArray(w.days) ? w.days : [1, 2, 3, 4, 5];
    const startM = hhmmToMinutes(w.start || '07:00');
    const endM = hhmmToMinutes(w.end || '16:00');
    const startSlot = Math.floor(startM / slotMin);
    const count = Math.max(1, Math.ceil((endM - startM) / slotMin));

    for (const dow of days) {
      const day = grid.days[dow];
      if (!day || !isRangeFree(day, startSlot, count)) continue;
      reserveSlots(grid, day.dayIndex, startSlot, count, {
        id: `anchor-work-${wIdx}-${day.date}`,
        kind: 'work',
        title: w.title || w.name || 'Trabajo',
        startsAt: minutesToIso(day.date, startSlot * slotMin),
        endsAt: minutesToIso(day.date, (startSlot + count) * slotMin),
        priorityTier: 'ESSENTIAL',
        flexibility: 'FIXED',
        sourceArea: 'career',
        sourceEntityType: 'anchor',
        sourceEntityId: `work-${wIdx}`,
        explanation: 'Anclaje fijo laboral',
        details: {},
      });
    }
  }

  const fixed = Array.isArray(anchors.fixed) ? anchors.fixed : [];
  const conflicts = [];
  for (const fx of fixed) {
    const s = parseIsoLocal(fx.startsAt);
    const e = parseIsoLocal(fx.endsAt);
    if (!s || !e) continue;
    const day = grid.days.find((d) => d.date === s.date);
    if (!day) continue;
    // Nota de todo el día: se muestra, no ocupa horas
    if (fx.allDay || fx.kind === 'day_note') {
      grid.items.push({
        id: fx.id, kind: 'day_note', title: fx.title, startsAt: fx.startsAt, endsAt: fx.endsAt, allDay: true,
        priorityTier: 'ESSENTIAL', flexibility: 'FIXED', sourceArea: fx.source?.area || 'calendar',
        sourceEntityType: fx.source?.entityType || 'calendar_event', sourceEntityId: fx.source?.entityId || fx.id,
        explanation: 'Todo el día', details: fx.details || {},
      });
      continue;
    }
    const startSlot = Math.floor(s.minutes / slotMin);
    const count = Math.max(1, Math.ceil((e.minutes - s.minutes) / slotMin));
    // Un evento real (cita, guardia, clase, reunión) gana sobre el sueño y el trabajo
    // de siempre: ese día el horario habitual se recorta y se avisa.
    const trimmed = yieldAnchorsTo(grid, day, startSlot, count);
    for (const t of trimmed) conflicts.push({ demandId: fx.id, title: fx.title, kind: 'anchor_trim', missingMinutes: 0, notice: true, reason: `${fx.title} ocupa parte de tu ${t} del ${s.date}; ese día se recortó.` });
    // H-35: un evento fijo que choca con otro evento fijo no se pierde en silencio
    if (!isRangeFree(day, startSlot, count)) {
      conflicts.push({
        demandId: fx.id,
        title: fx.title,
        kind: fx.kind || 'calendar_event',
        missingMinutes: e.minutes - s.minutes,
        reason: `Choca con otro horario fijo (trabajo, sueño u otro evento) el ${s.date}`,
      });
      continue;
    }
    reserveSlots(grid, day.dayIndex, startSlot, count, {
      id: fx.id,
      kind: fx.kind || 'calendar_event',
      title: fx.title,
      startsAt: fx.startsAt,
      endsAt: fx.endsAt,
      priorityTier: 'ESSENTIAL',
      flexibility: 'FIXED',
      sourceArea: fx.source?.area || 'calendar',
      sourceEntityType: fx.source?.entityType || 'calendar_event',
      sourceEntityId: fx.source?.entityId || fx.id,
      explanation: fx.explanation || 'Evento fijo',
      details: fx.details || {},
    });
  }

  // B4 (expertos de Vida y ocio): ocio protegido. Se aparta después de los
  // eventos fijos; si algo fijo ya ocupa parte, se aparta lo que queda libre.
  for (const franja of Array.isArray(anchors.leisure) ? anchors.leisure : []) {
    const from = Math.floor(hhmmToMinutes(franja.start) / slotMin);
    const to = Math.ceil(hhmmToMinutes(franja.end) / slotMin);
    for (const day of grid.days.filter((d) => (franja.days ?? []).includes(new Date(`${d.date}T12:00:00Z`).getUTCDay()))) {
      let i = from;
      while (i < to) {
        if (day.slots[i]?.occupiedBy !== null) { i += 1; continue; }
        let j = i;
        while (j < to && day.slots[j]?.occupiedBy === null) j += 1;
        reserveSlots(grid, day.dayIndex, i, j - i, {
          id: `anchor-leisure-${day.date}-${i}`,
          kind: 'leisure',
          title: 'Ocio protegido',
          startsAt: minutesToIso(day.date, i * slotMin),
          endsAt: minutesToIso(day.date, j * slotMin),
          priorityTier: 'IMPORTANT',
          flexibility: 'FIXED',
          sourceArea: 'social',
          sourceEntityType: 'anchor',
          sourceEntityId: 'protected_leisure',
          explanation: 'Tu tiempo libre protegido: Nexus no agenda nada aquí',
          details: { ocio_protegido: true },
        });
        i = j;
      }
    }
  }
  return conflicts;
}

// B4 (expertos de Salud mental): pausa de 10 min tras 6 h seguidas de trabajo o
// estudio. Es un aviso puntual (no ocupa la cuadrícula).
const PAUSE_KINDS = new Set(['work', 'project_work', 'task', 'learning', 'admin']);
export function continuousWorkPauses(items = [], { horas = 6 } = {}) {
  const out = [];
  const limite = horas * 60;
  const byDay = new Map();
  for (const it of items) {
    if (!PAUSE_KINDS.has(it.kind) || it.startsAt === it.endsAt) continue;
    const d = it.startsAt.slice(0, 10);
    if (!byDay.has(d)) byDay.set(d, []);
    byDay.get(d).push(it);
  }
  const toMin = (iso) => Number(iso.slice(11, 13)) * 60 + Number(iso.slice(14, 16));
  for (const [date, list] of byDay) {
    list.sort((a, b) => a.startsAt.localeCompare(b.startsAt));
    let runStart = null;
    let runEnd = null;
    let marcado = false;
    for (const it of list) {
      const s = toMin(it.startsAt);
      const e = toMin(it.endsAt) || 1440;
      if (runEnd === null || s > runEnd) {
        runStart = s;
        runEnd = e;
        marcado = false;
      } else {
        runEnd = Math.max(runEnd, e);
      }
      while (runEnd - runStart > limite && !marcado) {
        const at = runStart + limite;
        out.push({
          id: `pause-${date}-${at}#0`,
          kind: 'rest',
          title: 'Pausa de 10 min',
          startsAt: minutesToIso(date, at),
          endsAt: minutesToIso(date, at),
          priorityTier: 'IMPORTANT',
          flexibility: 'FLEXIBLE',
          sourceArea: 'mental',
          sourceEntityType: 'regla',
          sourceEntityId: 'pausa_6h',
          explanation: `Llevas ${horas} h seguidas de trabajo o estudio: levántate, estírate y toma agua 10 minutos.`,
          details: { puntual: true, pausa: true },
        });
        marcado = true;
      }
    }
  }
  return out;
}

function dayAllocatedMinutes(day) {
  return day.slots.filter((s) => s.occupiedBy !== null && s.kind !== 'sleep').length * 30;
}

function violatesMinGap(grid, demand, candidateDayIndex, candidateStartMin, placedByKey) {
  const tagGaps = demand.tagGapHours || {};
  if ((!demand.minGapHours || demand.minGapHours <= 0) && Object.keys(tagGaps).length === 0) return false;
  const candidateAbsMin = candidateDayIndex * 1440 + candidateStartMin;
  const keys = [
    { k: demand.id, hours: demand.minGapHours || 0 },
    ...(demand.tags || []).map((t) => ({ k: `tag:${t}`, hours: tagGaps[t] ?? demand.minGapHours ?? 0 })),
  ];

  for (const { k, hours } of keys) {
    if (!hours || hours <= 0) continue;
    const gapMin = hours * 60;
    const list = placedByKey.get(k) || [];
    for (const prevAbsMin of list) {
      if (Math.abs(candidateAbsMin - prevAbsMin) < gapMin) return true;
    }
  }
  return false;
}

function scoreSlot(day, startMin, demand, rules, learned) {
  let score = 0;
  const part = getDayPart(startMin);
  if (demand.preferredParts?.includes(part)) score += 3;
  // Los días fijos pesan más que la parte del día y la hora (H-10)
  if (demand.preferredDays?.includes(day.dayIndex)) score += 4;
  if (demand.preferredStart) {
    // H-12: cerca de la hora preferida (a la hora exacta +3, a 1 h +2, a 2 h +1)
    const [h, m] = demand.preferredStart.split(':').map(Number);
    const diff = Math.abs(startMin - (h * 60 + m));
    score += diff === 0 ? 3 : diff <= 60 ? 2 : diff <= 120 ? 1 : 0;
  }
  // H-14: lo aprendido manda sobre la regla general. La preferencia "mucha
  // energía → mañana" solo aplica si no hay historial de ese tipo de actividad.
  const learnedScores = learned && typeof learned.slotSuccess === 'function'
    ? ['morning', 'afternoon', 'evening'].map((p) => Number(learned.slotSuccess(demand.kind, p, day.dayIndex) || 0))
    : [];
  const hasLearned = learnedScores.some((v) => v !== 0);
  if (demand.energy === 'high' && part === 'morning' && !hasLearned) score += 2;
  if (learned && typeof learned.slotSuccess === 'function') {
    score += Number(learned.slotSuccess(demand.kind, part, day.dayIndex) || 0) * 4;
  }
  const dailyCap = rules?.scoring?.dailyCapMinutes ?? 660;
  if (dayAllocatedMinutes(day) > dailyCap) score -= 5;
  return score;
}

export function placeDemands(grid, demands = [], rules = DEFAULT_WEEK_RULES, learned = null) {
  const slotMin = grid.slotMinutes;
  const wakeMin = rules.wakeStartMin ?? 360;
  const sleepMin = rules.sleepStartMin ?? 1380;
  const unplaced = [];
  const placedByKey = new Map();
  // C1: tope de carga. Horas libres de la semana antes de colocar nada; lo
  // complementario y opcional no pasa del 75 % (lo demás es holgura).
  const wakeSlot0 = Math.floor(wakeMin / slotMin);
  const sleepSlot0 = Math.floor(sleepMin / slotMin);
  const capacityMin = grid.days.reduce((s, d) => s + d.slots.slice(wakeSlot0, sleepSlot0).filter((x) => x.occupiedBy === null).length * slotMin, 0);
  grid.capacityMin = capacityMin;
  const cargaMax = rules.agenda?.cargaMax ?? AGENDA_RULES.cargaMax;
  let plannedMin = 0;

  const sorted = [...demands].sort((a, b) => {
    const ta = TIER_ORDER[a.priorityTier] ?? 9;
    const tb = TIER_ORDER[b.priorityTier] ?? 9;
    if (ta !== tb) return ta - tb;
    if (a.dueDate && !b.dueDate) return -1;
    if (!a.dueDate && b.dueDate) return 1;
    if (a.dueDate && b.dueDate && a.dueDate !== b.dueDate) return a.dueDate.localeCompare(b.dueDate);
    return a.id.localeCompare(b.id);
  });
  // C2: lo que depende de otra demanda va después de ella (orden estable)
  const byId = new Map(sorted.map((d) => [d.id, d]));
  const ordered = [];
  const seenIds = new Set();
  const visit = (d) => {
    if (seenIds.has(d.id)) return;
    seenIds.add(d.id);
    for (const a of d.after ?? []) if (byId.has(a)) visit(byId.get(a));
    ordered.push(d);
  };
  for (const d of sorted) visit(d);
  const endById = new Map(); // demanda → fin absoluto (min) de su última sesión
  const doneIds = new Set(); // demandas colocadas por completo

  for (const demand of ordered) {
    // C2: si un prerrequisito no quedó completo en la semana, esta espera
    const waits = (demand.after ?? []).filter((a) => !doneIds.has(a));
    if (waits.length) {
      const names = waits.map((a) => byId.get(a)?.title ?? demand.details?.espera_a?.join(', ') ?? a);
      unplaced.push({
        demandId: demand.id,
        title: demand.title,
        kind: demand.kind,
        missingMinutes: Math.round(Number(demand.minutesPerWeek || 0)),
        reason: `Espera a que termines antes: ${[...new Set(names)].join(', ')}`,
      });
      continue;
    }
    const minAbsStart = Math.max(0, ...(demand.after ?? []).map((a) => endById.get(a) ?? 0));
    let remaining = Math.round(Number(demand.minutesPerWeek || 0));
    let ideal = Math.max(slotMin, Math.round((demand.session?.ideal ?? 60) / slotMin) * slotMin);
    let minSession = Math.max(slotMin, Math.round((demand.session?.min ?? 30) / slotMin) * slotMin);
    if (demand.sessionsPerWeek) {
      // H-9: N sesiones completas; una de 20 min ocupa un bloque de 30
      ideal = Math.max(slotMin, Math.ceil((demand.session?.ideal ?? slotMin) / slotMin) * slotMin);
      minSession = ideal;
      remaining = demand.sessionsPerWeek * ideal;
    }
    let sessionIdx = 0;
    let noSpace = false;

    while (remaining >= slotMin) {
      const targetMin = remaining >= ideal ? ideal : Math.max(minSession, Math.floor(remaining / slotMin) * slotMin);
      const slotCount = Math.max(1, Math.round(targetMin / slotMin));
      if (CAPPED_TIERS.has(demand.priorityTier) && plannedMin + slotCount * slotMin > cargaMax * capacityMin) {
        unplaced.push({
          demandId: demand.id,
          title: demand.title,
          kind: demand.kind,
          missingMinutes: remaining,
          reason: `Para dejar holgura: la semana ya llegó al ${Math.round(cargaMax * 100)} % de tus horas libres con lo más importante`,
        });
        noSpace = true;
        break;
      }

      let best = null;
      for (const day of grid.days) {
        if (demand.dueDate && day.date > demand.dueDate) continue;
        if (demand.notBefore && day.date < demand.notBefore) continue;
        if (demand.onlyDays?.length && !demand.onlyDays.includes(day.dayIndex)) continue;
        for (let s = 0; s <= grid.slotsPerDay - slotCount; s += 1) {
          const startMin = s * slotMin;
          const endMin = startMin + slotCount * slotMin;
          if (startMin < wakeMin || endMin > sleepMin) continue;
          if (!isRangeFree(day, s, slotCount)) continue;
          if (violatesMinGap(grid, demand, day.dayIndex, startMin, placedByKey)) continue;
          if (day.dayIndex * 1440 + startMin < minAbsStart) continue;

          const sc = scoreSlot(day, startMin, demand, rules, learned);
          if (!best || sc > best.score) {
            best = { dayIndex: day.dayIndex, startSlot: s, startMin, score: sc };
          }
        }
      }

      if (!best) {
        unplaced.push({
          demandId: demand.id,
          title: demand.title,
          kind: demand.kind,
          missingMinutes: remaining,
          reason: demand.dueDate
            ? `Sin espacio disponible${demand.notBefore ? ` entre ${demand.notBefore} y` : ' antes de'} ${demand.dueDate}`
            : 'Sin espacio disponible respetando anclajes y separación mínima',
        });
        noSpace = true;
        break;
      }

      sessionIdx += 1;
      // Paso 11a: no repetir el id de una sesión que el usuario ya fijó
      while (grid.items.some((x) => x.id === `${demand.id}#${sessionIdx}`)) sessionIdx += 1;
      const day = grid.days[best.dayIndex];
      reserveSlots(grid, best.dayIndex, best.startSlot, slotCount, {
        id: `${demand.id}#${sessionIdx}`,
        demandId: demand.id,
        kind: demand.kind,
        title: demand.title,
        startsAt: minutesToIso(day.date, best.startMin),
        endsAt: minutesToIso(day.date, best.startMin + slotCount * slotMin),
        priorityTier: demand.priorityTier,
        flexibility: demand.flexibility,
        sourceArea: demand.source.area,
        sourceEntityType: demand.source.entityType,
        sourceEntityId: demand.source.entityId,
        sourceApp: demand.source.app,
        explanation: demand.explanation,
        details: demand.details,
      });

      const absMin = best.dayIndex * 1440 + best.startMin;
      for (const k of [demand.id, ...(demand.tags || []).map((t) => `tag:${t}`)]) {
        if (!placedByKey.has(k)) placedByKey.set(k, []);
        placedByKey.get(k).push(absMin);
      }

      remaining -= slotCount * slotMin;
      plannedMin += slotCount * slotMin;
      endById.set(demand.id, Math.max(endById.get(demand.id) ?? 0, absMin + slotCount * slotMin));
    }
    if (!noSpace && remaining < slotMin) doneIds.add(demand.id);

    // H-8: los minutos que no llenan un bloque no se pierden en silencio
    if (!noSpace && remaining > 0) {
      unplaced.push({
        demandId: demand.id,
        title: demand.title,
        kind: demand.kind,
        missingMinutes: remaining,
        reason: `Quedan ${remaining} min, menos que un bloque de ${slotMin} min`,
      });
    }
  }

  return unplaced;
}

export function fillRemaining(grid, rules = DEFAULT_WEEK_RULES) {
  const slotMin = grid.slotMinutes;
  const wakeSlot = Math.floor((rules.wakeStartMin ?? 360) / slotMin);
  const sleepSlot = Math.floor((rules.sleepStartMin ?? 1380) / slotMin);
  const cogThreshold = rules.fill?.cognitiveBreakAfterMinutes ?? 180;

  for (const day of grid.days) {
    let cogStreakMin = 0;
    let s = wakeSlot;
    while (s < sleepSlot) {
      const slot = day.slots[s];
      if (slot.occupiedBy !== null) {
        if (COGNITIVE_KINDS.has(slot.kind)) cogStreakMin += slotMin;
        else cogStreakMin = 0;
        s += 1;
        continue;
      }

      let endS = s;
      while (endS < sleepSlot && day.slots[endS].occupiedBy === null) {
        endS += 1;
      }

      if (cogStreakMin >= cogThreshold) {
        reserveSlots(grid, day.dayIndex, s, 1, {
          id: `fill-break-${day.date}-${s}`,
          kind: 'rest',
          title: 'Pausa de recuperación',
          startsAt: minutesToIso(day.date, s * slotMin),
          endsAt: minutesToIso(day.date, (s + 1) * slotMin),
          priorityTier: 'OPTIONAL',
          flexibility: 'FLEXIBLE',
          sourceArea: 'wellbeing',
          sourceEntityType: 'fill_rule',
          sourceEntityId: 'cognitive_break',
          explanation: 'Pausa tras bloque prolongado de carga cognitiva',
          details: {},
        });
        cogStreakMin = 0;
        s += 1;
        continue;
      }

      const count = endS - s;
      const part = day.slots[s].part;
      const isSundayAfternoon = day.dayIndex === 0 && part === 'afternoon';
      const kind = part === 'evening' ? 'rest' : 'leisure';
      const title = isSundayAfternoon
        ? 'Descanso y ocio de domingo'
        : kind === 'rest'
          ? 'Desconexión y relajación'
          : 'Tiempo libre con intención';

      reserveSlots(grid, day.dayIndex, s, count, {
        id: `fill-${kind}-${day.date}-${s}`,
        kind,
        title,
        startsAt: minutesToIso(day.date, s * slotMin),
        endsAt: minutesToIso(day.date, endS * slotMin),
        priorityTier: 'OPTIONAL',
        flexibility: 'FLEXIBLE',
        sourceArea: 'wellbeing',
        sourceEntityType: 'fill_rule',
        sourceEntityId: kind,
        explanation: 'Bloque intencional para cubrir tiempo disponible (R-06)',
        details: {},
      });
      cogStreakMin = 0;
      s = endS;
    }
  }
}

// Bloques fijados por el usuario y rangos bloqueados por una restricción
function reserveLockedAndBlocked(grid, lockedItems, blocked) {
  const slotMin = grid.slotMinutes;
  const warnings = [];
  for (const it of lockedItems) {
    const s = parseIsoLocal(it.startsAt);
    const e = parseIsoLocal(it.endsAt);
    const day = s ? grid.days.find((d) => d.date === s.date) : null;
    if (!day || !e) continue;
    // B3: un aviso puntual fijado no ocupa la cuadrícula
    if (e.minutes === s.minutes) {
      grid.items.push({ ...it, flexibility: 'FIXED' });
      continue;
    }
    const startSlot = Math.floor(s.minutes / slotMin);
    const count = Math.max(1, Math.ceil((e.minutes - s.minutes) / slotMin));
    if (!isRangeFree(day, startSlot, count)) {
      warnings.push({ demandId: it.demandId ?? it.id, title: it.title, kind: it.kind, missingMinutes: e.minutes - s.minutes, reason: 'El bloque fijado choca con sueño, trabajo u otro bloque fijo' });
      continue;
    }
    reserveSlots(grid, day.dayIndex, startSlot, count, { ...it, flexibility: 'FIXED' });
  }
  for (const b of blocked) {
    const day = grid.days.find((d) => d.date === b.date);
    if (!day) continue;
    const from = Math.floor(hhmmToMinutes(b.start ?? '00:00') / slotMin);
    const to = Math.ceil(hhmmToMinutes(b.end ?? '24:00') / slotMin);
    for (let i = from; i < Math.min(to, day.slots.length); i += 1) {
      if (day.slots[i].occupiedBy !== null) continue;
      reserveSlots(grid, day.dayIndex, i, 1, {
        id: `blocked-${b.date}-${i}`,
        kind: 'blocked',
        title: b.reason ?? 'Restricción del usuario',
        startsAt: minutesToIso(day.date, i * slotMin),
        endsAt: minutesToIso(day.date, (i + 1) * slotMin),
        priorityTier: 'ESSENTIAL',
        flexibility: 'FIXED',
        details: {},
      });
    }
  }
  return warnings;
}

// Lo ya fijado por el usuario cuenta como colocado: se descuenta de su demanda
function discountLocked(demands, lockedItems) {
  if (lockedItems.length === 0) return demands;
  const byDemand = new Map();
  for (const it of lockedItems) {
    const id = it.demandId ?? String(it.id).split('#')[0];
    const s = parseIsoLocal(it.startsAt);
    const e = parseIsoLocal(it.endsAt);
    const minutes = s && e ? e.minutes - s.minutes : 0;
    const acc = byDemand.get(id) ?? { minutes: 0, sessions: 0 };
    acc.minutes += minutes;
    acc.sessions += 1;
    byDemand.set(id, acc);
  }
  const out = [];
  for (const d of demands) {
    const used = byDemand.get(d.id);
    if (!used) {
      out.push(d);
      continue;
    }
    const minutesPerWeek = d.minutesPerWeek - used.minutes;
    const sessionsPerWeek = d.sessionsPerWeek ? d.sessionsPerWeek - used.sessions : d.sessionsPerWeek;
    if (minutesPerWeek <= 0 || sessionsPerWeek === 0) continue;
    out.push(makeDemand({ ...d, minutesPerWeek, sessionsPerWeek }));
  }
  return out;
}

export function buildWeekDraft(ctx = {}, rules = DEFAULT_WEEK_RULES) {
  const mergedRules = {
    ...DEFAULT_WEEK_RULES,
    ...(rules || {}),
    scoring: { ...DEFAULT_WEEK_RULES.scoring, ...(rules?.scoring || {}) },
    fill: { ...DEFAULT_WEEK_RULES.fill, ...(rules?.fill || {}) },
    agenda: { ...AGENDA_RULES, ...(rules?.agenda || {}), ...(ctx.agendaRules || {}) },
  };
  const grid = buildWeekGrid(ctx.weekStart, ctx.timezone || 'America/Mexico_City', mergedRules.slotMinutes);
  const anchorConflicts = expandProfileAnchors(grid, ctx.anchors || {}) ?? [];
  // Paso 11a (S-3): lo que el usuario fijó y sus restricciones se respetan al reacomodar
  const lockWarnings = reserveLockedAndBlocked(grid, ctx.lockedItems || [], ctx.blocked || []);

  const collected = discountLocked(collectAllDemands(ctx, mergedRules), ctx.lockedItems || []);
  // Etapa 3 (paso 7): duración aprendida y semana de alivio (R-09, R-10)
  const load = ctx.load || { factor: 1, isRelief: false, reasons: [] };
  const learning = ctx.learning || null;
  const scaled = scaleDemands(collected, { load, learning, slotMinutes: mergedRules.slotMinutes });
  const learned = ctx.learned || (learning ? { slotSuccess: (kind, part) => learning.slotSuccess(kind, part) } : null);
  const notices = anchorConflicts.filter((c) => c.notice);
  const unplaced = [...anchorConflicts.filter((c) => !c.notice), ...placeDemands(grid, scaled.demands, mergedRules, learned)];
  fillRemaining(grid, mergedRules);
  // Revisión de inventario: nada se pierde en silencio
  const inventory = inventoryCheck({ demands: scaled.demands, items: grid.items, unplaced, projects: ctx.projects || [], tasks: ctx.tasks || [] });
  unplaced.push(...inventory.extraUnplaced);
  notices.push(...inventory.notices.map((reason) => ({ reason })));

  // B3: pagos y ahorro como avisos puntuales (duración cero, no ocupan horario)
  // Si el usuario ya fijó un aviso (lo movió de hora), se queda el suyo
  const fijados = new Set((ctx.lockedItems || []).map((it) => it.demandId ?? String(it.id).split('#')[0]));
  const puntuales = datedActionPoints({ datedActions: ctx.datedActions, weekStart: grid.weekStart, weekEnd: addDaysIso(grid.weekStart, 6), horaAvisos: mergedRules.agenda.horaAvisos })
    .filter((p) => !fijados.has(p.demandId));
  const conHorario = grid.items.filter((it) => it.kind !== 'blocked');
  const pausas = continuousWorkPauses(conHorario, { horas: mergedRules.agenda.pausaTrasHoras ?? 6 });
  const items = [...conHorario, ...puntuales, ...pausas].sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  // C1: sueño, carga y margen entre lugares (avisan; no cambian nada)
  const capacity = loadSummary({ disponibles: grid.capacityMin ?? 0, items, rules: mergedRules.agenda });
  notices.push(...sleepNotices({ sleep: ctx.anchors?.sleep ?? null, weekend: ctx.anchors?.sleepWeekend ?? null, items, dates: grid.days.map((d) => d.date), rules: mergedRules.agenda }).map((reason) => ({ reason })));
  if (capacity.aviso) notices.push({ reason: capacity.aviso });
  notices.push(...placeMarginNotices({ items, rules: mergedRules.agenda }).map((reason) => ({ reason })));
  const datedActions = Array.isArray(ctx.datedActions?.acciones) ? ctx.datedActions.acciones : [];
  const scheduleByDay = grid.days.map((d) => ({
    dayIndex: d.dayIndex,
    date: d.date,
    items: items.filter((it) => it.startsAt.startsWith(d.date)),
    actions: datedActions.filter((a) => a.fecha === d.date),
  }));

  return {
    weekStart: grid.weekStart,
    weekEnd: addDaysIso(grid.weekStart, 6),
    timezone: grid.timezone,
    load,
    capacity,
    // Lo que cambió por alivio o por lo aprendido, y lo que se sugiere al usuario (K-5)
    adjustments: scaled.cambios,
    learning: learning
      ? { summary: learning.resumen, suggestions: learning.cronicos.map((c) => ({ ...c })), samples: learning.muestras }
      : null,
    items,
    unplaced: [...lockWarnings, ...unplaced],
    // Lo que un evento real recortó de tu sueño o trabajo habitual
    notices: notices.map((n) => n.reason),
    // R-08: pagos, ahorro y fechas importantes del día (las fechas no ocupan horario)
    actions: datedActions,
    deliverables: {
      scheduleByDay,
    },
    summary: {
      totalItems: items.length,
      unplacedCount: unplaced.length,
    },
  };
}
