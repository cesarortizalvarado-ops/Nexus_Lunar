// H-35 (R-05): eventos del calendario y compromisos con hora como anclajes fijos
// de la semana. Pura: recibe los registros y una función que pasa un instante
// UTC a fecha y hora locales ({ date: 'YYYY-MM-DD', time: 'HH:MM' }).
const addDays = (dateStr, n) => {
  const d = new Date(`${dateStr}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const toMin = (hhmm) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
const fromMin = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

function block({ id, title, kind, entityType, start, end, lugar = null, traslado = null }) {
  return {
    id,
    title,
    kind,
    details: { ...(lugar ? { lugar } : {}), ...(traslado ? { traslado_min: traslado } : {}) },
    startsAt: `${start.date}T${start.time}:00`,
    endsAt: `${end.date}T${end.time}:00`,
    source: { area: 'calendar', entityType },
  };
}

export function fixedAnchorsFrom({ events = [], commitments = [], weekStart, toLocal }) {
  const weekEnd = addDays(weekStart, 6);
  const inWeek = (d) => d >= weekStart && d <= weekEnd;
  const out = [];
  const skipped = [];

  for (const ev of events) {
    if (String(ev.status ?? '').toUpperCase() === 'CANCELLED') continue;
    const sIso = ev.start_at ?? ev.startAt;
    const eIso = ev.end_at ?? ev.endAt;
    if (!sIso || !eIso) continue;
    const start = toLocal(sIso);
    const end = toLocal(eIso);
    const title = ev.title || 'Evento de calendario';
    // Evento de todo el día (de 00:00 a 00:00 del día siguiente o más): es una nota
    // del día, no ocupa horas. Antes ocupaba el día entero o se perdía.
    if (start.time === '00:00' && end.date > start.date && end.time === '00:00') {
      for (let d = start.date; d < end.date; d = addDays(d, 1)) {
        if (inWeek(d)) out.push({ ...block({ id: `cal-${ev.id}-${d}`, title, kind: 'day_note', entityType: 'calendar_event', start: { date: d, time: '00:00' }, end: { date: d, time: '23:59' } }), allDay: true });
      }
      continue;
    }
    // Un evento que cruza la medianoche (una guardia nocturna) se parte en dos días
    const endSame = end.date === start.date ? end : { date: start.date, time: '23:59' };
    if (inWeek(start.date) && toMin(endSame.time) > toMin(start.time)) {
      out.push(block({ id: `cal-${ev.id}`, title, kind: 'calendar_event', entityType: 'calendar_event', start, end: endSame, lugar: ev.location || null, traslado: Number(ev.travel_minutes ?? ev.traslado_min ?? 0) || null }));
    }
    if (end.date === addDays(start.date, 1) && inWeek(end.date) && toMin(end.time) > 0) {
      out.push(block({ id: `cal-${ev.id}-b`, title, kind: 'calendar_event', entityType: 'calendar_event', start: { date: end.date, time: '00:00' }, end }));
    } else if (end.date > addDays(start.date, 1)) {
      skipped.push(`${title}: dura más de un día; se reservó solo el primer día hasta las 23:59.`);
    }
  }

  for (const c of commitments) {
    if (['COMPLETED', 'CANCELLED'].includes(String(c.status ?? '').toUpperCase())) continue;
    const sIso = c.start_at ?? c.due_at;
    if (!sIso) continue;
    const start = toLocal(sIso);
    if (!inWeek(start.date)) continue;
    // Sin hora de fin: se reserva 1 hora (igual que el motor anterior)
    let end = c.end_at ? toLocal(c.end_at) : { date: start.date, time: fromMin(Math.min(toMin(start.time) + 60, 23 * 60 + 59)) };
    if (end.date !== start.date) end = { date: start.date, time: '23:59' };
    if (toMin(end.time) <= toMin(start.time)) continue;
    out.push(block({ id: `com-${c.id}`, title: c.title || c.name || 'Compromiso', kind: 'commitment', entityType: 'commitment', start, end, lugar: c.location || null }));
  }

  out.sort((a, b) => a.startsAt.localeCompare(b.startsAt) || a.id.localeCompare(b.id));
  return { fixed: out, avisos: skipped };
}
