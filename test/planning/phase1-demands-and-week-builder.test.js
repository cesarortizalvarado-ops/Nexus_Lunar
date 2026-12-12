import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { makeDemand } from '../../src/domain/planning/demand-contract.js';
import { buildWeekDraft } from '../../src/application/planning/week-builder.js';

function minutesBetween(startsAt, endsAt) {
  const toMin = (iso) => {
    const [d, t] = iso.split('T');
    const [y, m, day] = d.split('-').map(Number);
    const [hh, mm] = t.split(':').map(Number);
    return Math.floor(Date.UTC(y, m - 1, day) / 60000) + hh * 60 + mm;
  };
  return toMin(endsAt) - toMin(startsAt);
}

test('F1.3 — Proyecto de 4 h/sem + 3 tareas de 60 min suma exactamente 240 min y excedente va a unplaced', () => {
  const draft = buildWeekDraft({
    weekStart: '2026-12-06',
    includeDefaultRest: false,
    anchors: {
      sleep: { start: '23:00', end: '06:00' },
      work: { days: [1, 2, 3, 4, 5], start: '07:00', end: '16:00' },
    },
    projects: [{ id: 'p1', name: 'Canción Luna', hoursPerWeek: 4, area: 'creative', status: 'active' }],
    tasks: [
      { id: 't1', project_id: 'p1', title: 'Letra', estimated_minutes: 60, status: 'pending' },
      { id: 't2', project_id: 'p1', title: 'Maqueta', estimated_minutes: 60, status: 'pending' },
      { id: 't3', project_id: 'p1', title: 'Mezcla', estimated_minutes: 60, status: 'pending' },
    ],
    demands: [
      makeDemand({
        id: 'impossible-1',
        kind: 'learning',
        title: 'Curso imposible 120h',
        source: { area: 'learning', entityType: 'course', entityId: 'c1' },
        minutesPerWeek: 120 * 60,
        priorityTier: 'OPTIONAL',
      }),
    ],
  });

  const projectMinutes = draft.items
    .filter((it) => it.sourceEntityId === 'p1' || ['t1', 't2', 't3'].includes(it.sourceEntityId))
    .reduce((acc, it) => acc + minutesBetween(it.startsAt, it.endsAt), 0);

  assert.equal(projectMinutes, 240, 'Proyecto 4h + 3 tareas debe sumar 240 min exactos');
  assert.ok(draft.unplaced.length >= 1, 'La demanda imposible debe reportar excedente en unplaced');
  assert.ok(draft.unplaced[0].reason.length > 0);
});

test('F1.4 — buildWeekDraft dom-sab sin huecos vacios entre 06:00 y 23:00, respeta minGapHours y es puro', () => {
  const ctx = {
    weekStart: '2026-12-06',
    anchors: {
      sleep: { start: '23:00', end: '06:00' },
      work: { days: [1, 2, 3, 4, 5], start: '07:00', end: '16:00' },
    },
    demands: [
      makeDemand({
        id: 'ex:legs',
        kind: 'exercise',
        title: 'Pierna',
        source: { area: 'health', entityType: 'exercise', entityId: 'legs' },
        minutesPerWeek: 120,
        session: { min: 60, ideal: 60, max: 60 },
        minGapHours: 48,
        tags: ['muscle:legs'],
      }),
    ],
  };

  const draft1 = buildWeekDraft(ctx);
  const draft2 = buildWeekDraft(ctx);
  assert.deepEqual(draft1, draft2, 'buildWeekDraft debe ser 100% puro y determinista');

  assert.equal(draft1.deliverables.scheduleByDay.length, 7);
  for (const day of draft1.deliverables.scheduleByDay) {
    // Verificar cobertura total 00:00..24:00 (1440 min) sin huecos ni solapamientos
    // (los avisos puntuales, como la pausa de 10 min, no ocupan horario: B3/B4)
    const sorted = [...day.items].filter((it) => it.startsAt !== it.endsAt).sort((a, b) => a.startsAt.localeCompare(b.startsAt));
    let covered = 0;
    for (let i = 0; i < sorted.length; i += 1) {
      if (i > 0) {
        assert.ok(sorted[i].startsAt >= sorted[i - 1].endsAt, `No debe haber solapamientos en ${day.date}`);
      }
      covered += minutesBetween(sorted[i].startsAt, sorted[i].endsAt);
    }
    assert.equal(covered, 1440, `El día ${day.date} debe cubrir los 1440 minutos sin huecos`);
  }
  // B4: 9 h seguidas de trabajo → aviso de pausa de 10 min a las 6 h (13:00)
  const lunes = draft1.deliverables.scheduleByDay[1].items;
  const pausa = lunes.find((it) => it.title === 'Pausa de 10 min');
  assert.ok(pausa, 'pausa tras 6 h seguidas');
  assert.equal(pausa.startsAt, '2026-12-07T13:00:00');
  assert.equal(pausa.startsAt, pausa.endsAt);
  assert.ok(!draft1.deliverables.scheduleByDay[0].items.some((it) => it.title === 'Pausa de 10 min'), 'el domingo sin trabajo no hay pausa');

  // Verificar trabajo L-V 07:00-16:00
  const workItems = draft1.items.filter((it) => it.kind === 'work');
  assert.equal(workItems.length, 5);

  // Verificar minGapHours >= 48h entre sesiones de Pierna
  const legSessions = draft1.items.filter((it) => it.id.startsWith('ex:legs#'));
  assert.equal(legSessions.length, 2);
  const gapMin = minutesBetween(legSessions[0].startsAt, legSessions[1].startsAt);
  assert.ok(gapMin >= 48 * 60, `Separación entre sesiones de pierna debe ser >= 48h (fue ${gapMin / 60}h)`);

  // Verificar pureza de week-builder.js (sin sqlite ni infrastructure)
  const wbSource = fs.readFileSync(
    path.resolve(process.cwd(), 'src/application/planning/week-builder.js'),
    'utf8'
  );
  assert.equal(wbSource.includes('node:sqlite'), false);
  assert.equal(wbSource.includes('infrastructure/'), false);
});

test('H-8 — lo que no llena un bloque de 30 min se reporta en "sin espacio", no se pierde', () => {
  const corta = buildWeekDraft({
    weekStart: '2026-12-06',
    includeDefaultRest: false,
    anchors: { sleep: { start: '23:00', end: '06:00' } },
    demands: [
      makeDemand({
        id: 'corta-15',
        kind: 'finance_action',
        title: 'Pago de 15 min',
        source: { area: 'finance', entityType: 'demo', entityId: 'x' },
        minutesPerWeek: 15,
        session: { min: 15, ideal: 15, max: 15 },
      }),
    ],
  });
  assert.equal(corta.items.filter((it) => it.sourceEntityId === 'x').length, 0);
  const falta = corta.unplaced.find((u) => u.demandId === 'corta-15');
  assert.equal(falta.missingMinutes, 15);
  assert.match(falta.reason, /menos que un bloque de 30 min/);

});

test('H-9 — un hábito diario de 20 min queda los 7 días (una sesión por día, bloque de 30)', () => {
  const lectura = buildWeekDraft({
    weekStart: '2026-12-06',
    includeDefaultRest: false,
    anchors: { sleep: { start: '23:00', end: '06:00' } },
    habits: [{ id: 'h1', name: 'Lectura', frequency: { type: 'DAILY' }, reminder_time: '21:30', target_minutes: 20 }],
  });
  const sesiones = lectura.items.filter((it) => it.sourceEntityId === 'h1');
  assert.equal(sesiones.length, 7);
  assert.equal(new Set(sesiones.map((it) => it.startsAt.slice(0, 10))).size, 7, 'una por día');
  assert.ok(sesiones.every((it) => minutesBetween(it.startsAt, it.endsAt) === 30));
  assert.equal(lectura.unplaced.filter((u) => u.demandId === 'habit:h1').length, 0);

  // Sin sessionsPerWeek, el comportamiento por minutos no cambia
  const porMinutos = makeDemand({ id: 'm', kind: 'learning', title: 'M', source: { area: 'a', entityType: 'b', entityId: 'c' }, minutesPerWeek: 60 });
  assert.equal(porMinutos.sessionsPerWeek, null);
});

test('H-10, H-11 y H-12 — hábitos guardados por la app: días fijos, ventana y estado ACTIVE', () => {
  const draft = buildWeekDraft({
    weekStart: '2026-12-06',
    includeDefaultRest: false,
    anchors: { sleep: { start: '23:00', end: '06:00' }, work: { days: [1, 2, 3, 4, 5], start: '07:00', end: '16:00' } },
    habits: [
      { id: 'lec', name: 'Lectura', frequency: { type: 'DAILY' }, preferred_time_window: { start: '21:30', end: '21:50' }, status: 'ACTIVE' },
      { id: 'est', name: 'Estirar', frequency: { type: 'SPECIFIC_DAYS', weekdays: [1, 3, 5] }, preferred_time_window: { start: '06:30', end: '06:45' }, status: 'ACTIVE' },
      { id: 'pau', name: 'Pausado', frequency: { type: 'DAILY' }, status: 'PAUSED' },
      { id: 'sem', name: 'Limpieza', frequency: { type: 'WEEKLY', weekday: 6 }, preferred_time_window: { start: '10:00', end: '11:00' }, status: 'ACTIVE' },
    ],
  });
  const of = (id) => draft.items.filter((it) => it.sourceEntityId === id);
  const dow = (it) => new Date(`${it.startsAt.slice(0, 10)}T12:00:00Z`).getUTCDay();
  // H-11: estado ACTIVE en mayúsculas sí cuenta; PAUSED no
  assert.equal(of('lec').length, 7);
  assert.equal(of('pau').length, 0);
  // H-12: la hora preferida se respeta
  assert.ok(of('lec').every((it) => it.startsAt.slice(11, 16) === '21:30'));
  // H-10: los días fijos se respetan
  assert.deepEqual(of('est').map(dow), [1, 3, 5]);
  assert.ok(of('est').every((it) => it.startsAt.slice(11, 16) === '06:30'));
  assert.deepEqual(of('sem').map(dow), [6]);
  assert.equal(minutesBetween(of('sem')[0].startsAt, of('sem')[0].endsAt), 60, 'la duración sale de la ventana');
  assert.equal(draft.unplaced.length, 0);
});
