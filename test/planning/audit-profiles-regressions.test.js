// Regresiones de la auditoría de perfiles (pruebas-perfiles/, 2026-12-11).
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildWeekDraft } from '../../src/application/planning/week-builder.js';

const WEEK = '2026-03-29';
const itemsOf = (d) => d.items ?? d.blocks ?? [];
const minutes = (iso) => Number(iso.slice(11, 13)) * 60 + Number(iso.slice(14, 16));

test('P-001: un sueño de 00:00 a 07:00 aparta solo 7 h por día, no el día entero', () => {
  const draft = buildWeekDraft({ weekStart: WEEK, includeDefaultRest: false, anchors: { sleep: { start: '00:00', end: '07:00' } } });
  const sleep = itemsOf(draft).filter((b) => b.kind === 'sleep');
  assert.equal(sleep.length, 7);
  for (const b of sleep) {
    assert.equal(b.startsAt.slice(11, 16), '00:00');
    assert.equal(b.endsAt.slice(11, 16), '07:00');
  }
});

test('P-001: un sueño de día (08:00 a 15:00, después de un turno) también se aparta bien', () => {
  const draft = buildWeekDraft({ weekStart: WEEK, includeDefaultRest: false, anchors: { sleep: { start: '08:00', end: '15:00' } } });
  const sleep = itemsOf(draft).filter((b) => b.kind === 'sleep');
  assert.equal(sleep.length, 7);
  assert.ok(sleep.every((b) => minutes(b.startsAt) === 480 && minutes(b.endsAt) === 900));
});

test('el sueño de siempre (23:00 a 06:00) sigue partido en dos tramos por día', () => {
  const draft = buildWeekDraft({ weekStart: WEEK, includeDefaultRest: false, anchors: { sleep: { start: '23:00', end: '06:00' } } });
  assert.equal(itemsOf(draft).filter((b) => b.kind === 'sleep').length, 14);
});

import { fixedAnchorsFrom } from '../../src/domain/planning/fixed-anchors.js';
const local = (iso) => ({ date: iso.slice(0, 10), time: iso.slice(11, 16) });

test('P-038: una guardia nocturna se parte en dos días y gana sobre el sueño habitual', () => {
  const { fixed } = fixedAnchorsFrom({
    events: [{ id: 'g1', title: 'Guardia', start_at: '2026-03-30T22:00', end_at: '2026-03-31T06:00' }],
    weekStart: WEEK, toLocal: local,
  });
  assert.equal(fixed.length, 2);
  const draft = buildWeekDraft({ weekStart: WEEK, includeDefaultRest: false, anchors: { sleep: { start: '22:30', end: '06:30' }, fixed } });
  const guardia = itemsOf(draft).filter((b) => b.title === 'Guardia');
  assert.equal(guardia.length, 2, 'las dos partes de la guardia están en la agenda');
  assert.ok(!draft.unplaced.some((u) => u.title === 'Guardia'));
  assert.ok(draft.notices.some((n) => n.includes('horario de sueño')), 'avisa que recortó el sueño');
  // El sueño de esa noche quedó recortado, sin encimarse
  const lunes = itemsOf(draft).filter((b) => b.startsAt.startsWith('2026-03-30') && ['sleep', 'calendar_event'].includes(b.kind)).sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  for (let i = 1; i < lunes.length; i += 1) assert.ok(lunes[i].startsAt >= lunes[i - 1].endsAt, `${lunes[i - 1].title} se encima con ${lunes[i].title}`);
});

test('P-007 y P-089: una reunión en horario de trabajo entra y el trabajo de ese día se parte', () => {
  const fixed = [{ id: 'r1', title: 'Reunión de equipo', kind: 'calendar_event', startsAt: '2026-03-31T12:00:00', endsAt: '2026-03-31T13:00:00', source: {} }];
  const draft = buildWeekDraft({ weekStart: WEEK, includeDefaultRest: false, anchors: { sleep: { start: '23:00', end: '06:00' }, work: { days: [1, 2, 3, 4, 5], start: '09:00', end: '17:00' }, fixed } });
  assert.ok(itemsOf(draft).some((b) => b.title === 'Reunión de equipo'));
  const trabajoMartes = itemsOf(draft).filter((b) => b.kind === 'work' && b.startsAt.startsWith('2026-03-31'));
  assert.equal(trabajoMartes.length, 2, 'el trabajo queda antes y después de la reunión');
});

test('P-025: un evento de todo el día es una nota y no ocupa horas', () => {
  const { fixed } = fixedAnchorsFrom({ events: [{ id: 'd1', title: 'Día sin clases', start_at: '2026-04-01T00:00', end_at: '2026-04-02T00:00' }], weekStart: WEEK, toLocal: local });
  assert.equal(fixed.length, 1);
  assert.equal(fixed[0].kind, 'day_note');
  const draft = buildWeekDraft({ weekStart: WEEK, includeDefaultRest: false, anchors: { sleep: { start: '23:00', end: '06:00' }, fixed } });
  assert.ok(itemsOf(draft).some((b) => b.kind === 'day_note' && b.title === 'Día sin clases'));
  assert.ok(!draft.unplaced.some((u) => u.title === 'Día sin clases'));
});

test('dos eventos reales que chocan entre sí siguen yendo a "sin espacio"', () => {
  const fixed = [
    { id: 'a', title: 'Cita A', kind: 'calendar_event', startsAt: '2026-03-31T10:00:00', endsAt: '2026-03-31T11:00:00', source: {} },
    { id: 'b', title: 'Cita B', kind: 'calendar_event', startsAt: '2026-03-31T10:30:00', endsAt: '2026-03-31T11:30:00', source: {} },
  ];
  const draft = buildWeekDraft({ weekStart: WEEK, includeDefaultRest: false, anchors: { fixed } });
  assert.ok(draft.unplaced.some((u) => u.title === 'Cita B'));
});
