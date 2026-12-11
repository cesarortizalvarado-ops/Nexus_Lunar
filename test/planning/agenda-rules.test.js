// C1 (síntesis de expertos §3 y §5): sueño, carga, margen entre lugares y la noche por excepción.
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildWeekDraft } from '../../src/application/planning/week-builder.js';
import { makeDemand } from '../../src/domain/planning/demand-contract.js';
import { loadSummary, nightQuestions, placeMarginNotices, sleepNotices } from '../../src/domain/planning/agenda-rules.js';
import { MON, withDemo } from './helpers/approved-week.js';

const WEEK = '2026-03-29';
const dem = (id, tier, minutes) => makeDemand({ id, kind: 'project_work', title: `Pendiente ${id}`, source: { area: 'career', entityType: 'test', entityId: id }, minutesPerWeek: minutes, priorityTier: tier, session: { min: 60, ideal: 60, max: 60 } });

test('C1 sueño: un horario de menos de 7 h se avisa y no se cambia', () => {
  const d = buildWeekDraft({ weekStart: WEEK, anchors: { sleep: { start: '00:00', end: '06:00' } } });
  assert.ok(d.notices.some((n) => /6 h.*al menos 7 h/.test(n)), d.notices.join('\n'));
  assert.ok(d.items.some((i) => i.kind === 'sleep' && i.startsAt.endsWith('00:00:00') && i.endsAt.endsWith('06:00:00')), 'el horario del perfil se respeta');
  const ok = buildWeekDraft({ weekStart: WEEK, anchors: { sleep: { start: '23:00', end: '07:00' } } });
  assert.ok(!ok.notices.some((n) => /al menos 7 h/.test(n)));
  // Un evento que recorta el sueño de un día por debajo de 7 h también se avisa
  const items = [{ kind: 'sleep', startsAt: `${WEEK}T00:00:00`, endsAt: `${WEEK}T04:00:00` }];
  assert.match(sleepNotices({ sleep: { start: '23:00', end: '07:00' }, items, dates: [WEEK] })[0], /solo quedan 4 h/);
});

test('C1 carga: lo complementario se detiene en 75 % de las horas libres; lo importante no; arriba de 90 % se avisa y propone sin quitar', () => {
  const anchors = { sleep: { start: '23:00', end: '07:00' }, work: { start: '08:00', end: '18:00', days: [1, 2, 3, 4, 5] } };
  const d = buildWeekDraft({ weekStart: WEEK, anchors, demands: [dem('c1', 'COMPLEMENTARY', 60 * 55)] });
  const h = d.capacity;
  assert.ok(h.disponibles_min > 0);
  assert.ok(h.porcentaje <= 75, `carga ${h.porcentaje} %`);
  assert.ok(d.unplaced.some((u) => u.demandId === 'c1' && /holgura/.test(u.reason)), 'lo que no entra queda en sin espacio con su motivo');
  const lleno = buildWeekDraft({ weekStart: WEEK, anchors, demands: [dem('i1', 'IMPORTANT', 60 * 60), dem('o1', 'OPTIONAL', 60 * 2)] });
  assert.ok(lleno.capacity.porcentaje > 90, `carga ${lleno.capacity.porcentaje} %`);
  const aviso = lleno.notices.find((n) => /holgura para imprevistos/.test(n));
  assert.ok(aviso && /No quité nada/.test(aviso), lleno.notices.join('\n'));
  assert.ok(lleno.items.some((i) => i.demandId === 'i1'), 'lo importante sí se coloca');
  // La propuesta empieza por lo de menor prioridad
  const s = loadSummary({ disponibles: 100, items: [
    { demandId: 'a', title: 'Importante', priorityTier: 'IMPORTANT', startsAt: '2026-01-01T08:00:00', endsAt: '2026-01-01T09:00:00' },
    { demandId: 'b', title: 'Opcional', priorityTier: 'OPTIONAL', startsAt: '2026-01-01T09:00:00', endsAt: '2026-01-01T09:40:00' },
  ] });
  assert.match(s.aviso, /quitar o mover: Opcional/);
});

test('C1 margen: dos eventos en lugares distintos con menos de 15 min entre ellos se avisan', () => {
  const items = [
    { kind: 'calendar_event', title: 'Dentista', startsAt: '2026-03-30T10:00:00', endsAt: '2026-03-30T11:00:00', details: { lugar: 'Clínica' } },
    { kind: 'calendar_event', title: 'Junta', startsAt: '2026-03-30T11:00:00', endsAt: '2026-03-30T12:00:00', details: { lugar: 'Oficina' } },
    { kind: 'calendar_event', title: 'Comida', startsAt: '2026-03-30T13:00:00', endsAt: '2026-03-30T14:00:00', details: { lugar: 'Oficina' } },
  ];
  const n = placeMarginNotices({ items });
  assert.equal(n.length, 1);
  assert.match(n[0], /Dentista.*Junta.*0 min.*15 min/);
  assert.equal(placeMarginNotices({ items: [items[0], { ...items[1], startsAt: '2026-03-30T11:30:00' }] }).length, 0);
  assert.equal(placeMarginNotices({ items: [items[0], { ...items[1], startsAt: '2026-03-30T11:30:00', details: { lugar: 'Oficina', traslado_min: 40 } }] }).length, 1, 'el traslado declarado se suma');
});

test('C1 noche: máximo 8 preguntas por excepción, y "lo demás se hizo" no marca los pagos', async () => {
  const many = { menciones: Array.from({ length: 10 }, (_, i) => ({ id: `m${i}`, resumen: `mención ${i}` })) };
  const q = nightQuestions(many);
  assert.equal(q.preguntas.length, 8);
  assert.equal(q.omitidas, 4); // 10 menciones + sueño + ánimo
  await withDemo(async (core) => {
    const night = core.nightSessionService;
    const ctx = night.nightContext(MON);
    assert.ok(ctx.preguntas.length <= 8 && ctx.causas.includes('cansancio'));
    night.closeNightForm(MON, { bloques: [{ item_id: 'it-torso', status: 'missed_with_reason', reason: 'cansancio' }], resto_hecho: true });
    const db = core.persistenceService.getDatabase();
    const estado = (id) => db.prepare('SELECT status, details_json FROM reality_entries WHERE item_id = ?').get(id);
    assert.equal(estado('it-torso').status, 'missed_with_reason', 'lo que marqué distinto se respeta');
    assert.equal(estado('it-renta'), undefined, 'un pago no se marca como hecho por excepción');
    const otros = night.nightContext(MON).sin_registrar.filter((id) => id !== 'it-renta');
    assert.deepEqual(otros, [], 'lo demás quedó como hecho');
  });
});
