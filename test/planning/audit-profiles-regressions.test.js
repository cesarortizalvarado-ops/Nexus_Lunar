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
