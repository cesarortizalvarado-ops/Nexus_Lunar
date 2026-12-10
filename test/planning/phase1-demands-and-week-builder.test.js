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
    const sorted = [...day.items].sort((a, b) => a.startsAt.localeCompare(b.startsAt));
    let covered = 0;
    for (let i = 0; i < sorted.length; i += 1) {
      if (i > 0) {
        assert.ok(sorted[i].startsAt >= sorted[i - 1].endsAt, `No debe haber solapamientos en ${day.date}`);
      }
      covered += minutesBetween(sorted[i].startsAt, sorted[i].endsAt);
    }
    assert.equal(covered, 1440, `El día ${day.date} debe cubrir los 1440 minutos sin huecos`);
  }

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
