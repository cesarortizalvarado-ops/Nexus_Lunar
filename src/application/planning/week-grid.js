import { ERROR_CODES, NexusError } from '../../shared/errors.js';

export function addDaysIso(dateStr, days) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateStr || '').trim());
  if (!m) {
    throw new NexusError(ERROR_CODES.VALIDATION_ERROR, `Fecha ISO inválida: ${dateStr}`, { field: 'weekStart' });
  }
  const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  dt.setUTCDate(dt.getUTCDate() + Number(days || 0));
  return dt.toISOString().slice(0, 10);
}

export function minutesToIso(dateStr, minutesFromMidnight) {
  const total = Math.round(Number(minutesFromMidnight || 0));
  const extraDays = Math.floor(total / 1440);
  const mins = ((total % 1440) + 1440) % 1440;
  const hh = String(Math.floor(mins / 60)).padStart(2, '0');
  const mm = String(mins % 60).padStart(2, '0');
  const targetDate = extraDays === 0 ? dateStr : addDaysIso(dateStr, extraDays);
  return `${targetDate}T${hh}:${mm}:00`;
}

export function hhmmToMinutes(hhmm) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm || '').trim());
  if (!m) return 0;
  return Number(m[1]) * 60 + Number(m[2]);
}

export function parseIsoLocal(isoStr) {
  const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})/.exec(String(isoStr || '').trim());
  if (!m) return null;
  return {
    date: m[1],
    minutes: Number(m[2]) * 60 + Number(m[3]),
  };
}

export function getDayPart(startMin) {
  const m = Number(startMin);
  if (m >= 360 && m < 720) return 'morning';
  if (m >= 720 && m < 1080) return 'afternoon';
  if (m >= 1080 && m < 1380) return 'evening';
  return 'night';
}

export function buildWeekGrid(weekStart, timezone = 'America/Mexico_City', slotMinutes = 30) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(weekStart || '').trim());
  if (!m) {
    throw new NexusError(ERROR_CODES.VALIDATION_ERROR, `weekStart debe ser YYYY-MM-DD: ${weekStart}`, { field: 'weekStart' });
  }
  const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  if (dt.getUTCDay() !== 0) {
    throw new NexusError(ERROR_CODES.VALIDATION_ERROR, `weekStart (${weekStart}) debe ser domingo (R-01).`, { field: 'weekStart' });
  }
  if (!Number.isFinite(slotMinutes) || 1440 % slotMinutes !== 0) {
    throw new NexusError(ERROR_CODES.VALIDATION_ERROR, `slotMinutes inválido: ${slotMinutes}`, { field: 'slotMinutes' });
  }

  const slotsPerDay = 1440 / slotMinutes;
  const days = [];
  for (let d = 0; d < 7; d += 1) {
    const date = addDaysIso(weekStart, d);
    const slots = [];
    for (let s = 0; s < slotsPerDay; s += 1) {
      const startMin = s * slotMinutes;
      slots.push({
        index: s,
        startMin,
        endMin: startMin + slotMinutes,
        part: getDayPart(startMin),
        occupiedBy: null,
        kind: null,
      });
    }
    days.push({
      dayIndex: d,
      date,
      slots,
    });
  }

  return {
    weekStart,
    timezone,
    slotMinutes,
    slotsPerDay,
    days,
    items: [],
  };
}
