import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { clampedDate, commitmentDueDates, datedActionsForWeek } from '../../src/domain/planning/dated-actions.js';
import { datedActionPoints } from '../../src/application/planning/demand-sources/dated-actions.js';
import { buildWeekDraft } from '../../src/application/planning/week-builder.js';
import { seedDemo40Database } from '../../scripts/seed-demo-40.js';
import { createNexusCore } from '../../src/core/nexus-core.js';

// Datos FICTICIOS: persona Demo 40 (renta día 5, internet día 20, CETES $500 semanal).
const pagosFijos = [
  { name: 'Renta', amount: 6000, frequency: 'monthly', dueDayOfMonth: 5 },
  { name: 'Internet', amount: 450, frequency: 'monthly', dueDayOfMonth: 20 },
];
const ahorro = [{ id: 'ahorro-cetes', name: 'Ahorro CETES', amount: 500, frequency: 'weekly', on: 'first_workday' }];
const anchors = { sleep: { start: '23:00', end: '06:00' }, work: { days: [1, 2, 3, 4, 5], start: '07:00', end: '16:00' } };
const plan = (semana, extra = {}) => datedActionsForWeek({
  semana_inicio: semana,
  pagos_fijos: pagosFijos,
  reglas_ahorro: ahorro,
  dias_habiles: [1, 2, 3, 4, 5],
  ...extra,
});
const draftOf = (datedActions) => buildWeekDraft({ weekStart: datedActions.semana_inicio, includeDefaultRest: false, anchors, datedActions });
const finance = (draft) => draft.items.filter((it) => it.kind === 'finance_action');

test('F1.7 — la renta del día 5 aparece en su fecha y el pago se coloca antes de vencer', () => {
  const p = plan('2027-01-03');
  const renta = p.acciones.find((a) => a.tipo === 'pago' && a.origen.nombre === 'Renta');
  assert.equal(renta.fecha, '2027-01-05');
  assert.equal(renta.monto_centavos, 600000);
  assert.match(renta.explicacion, /vence el martes 5 de enero/);
  const bloque = finance(draftOf(p)).find((it) => it.title === 'Pagar Renta');
  assert.ok(bloque.startsAt.slice(0, 10) >= '2027-01-03' && bloque.startsAt.slice(0, 10) <= '2027-01-05', bloque.startsAt);
  assert.equal(bloque.priorityTier, 'ESSENTIAL');
  assert.match(bloque.explanation, /Nexus solo lo recuerda/);
});

test('F1.7 — el ahorro CETES $500 aparece el primer día hábil, exactamente ese día', () => {
  const p = plan('2026-12-20');
  const cetes = p.acciones.find((a) => a.tipo === 'ahorro');
  assert.equal(cetes.fecha, '2026-12-21', 'lunes');
  assert.equal(cetes.monto_centavos, 50000);
  assert.equal(finance(draftOf(p)).find((it) => /CETES/.test(it.title)).startsAt.slice(0, 10), '2026-12-21');
  // Si el primer día hábil es martes (trabajo de martes a sábado), el ahorro se mueve
  assert.equal(plan('2026-12-20', { dias_habiles: [2, 3, 4, 5, 6] }).acciones.find((a) => a.tipo === 'ahorro').fecha, '2026-12-22');
});

test('F1.7 — internet del día 20 cae el domingo 20 de diciembre y su aviso sale la semana anterior', () => {
  const semana3 = plan('2026-12-20');
  assert.ok(semana3.acciones.some((a) => a.tipo === 'pago' && a.origen.nombre === 'Internet' && a.fecha === '2026-12-20'));
  assert.equal(finance(draftOf(semana3)).find((it) => it.title === 'Pagar Internet').startsAt.slice(0, 10), '2026-12-20');
  const semana2 = plan('2026-12-13');
  const aviso = semana2.acciones.find((a) => a.tipo === 'aviso_pago');
  assert.equal(aviso.fecha, '2026-12-18', '2 días antes (G-3)');
});

test('P9 — la renta se pagó 3 días tarde en octubre: el aviso de enero sale 3 días antes', () => {
  const registrados = [{ commitmentName: 'Renta', periodKey: '2026-10', paidAt: '2026-10-08T21:10:00.000Z' }];
  const p = plan('2026-12-27', { pagos_registrados: registrados });
  const aviso = p.acciones.find((a) => a.tipo === 'aviso_pago' && a.origen.nombre === 'Renta');
  assert.equal(aviso.fecha, '2027-01-02');
  assert.match(aviso.explicacion, /3 días tarde/);
  // Sin historial de retraso, el aviso es de 2 días y cae en la semana siguiente
  assert.ok(!plan('2026-12-27').acciones.some((a) => a.tipo === 'aviso_pago' && a.origen.nombre === 'Renta'));
});

test('F1.7 — lo ya pagado no aparece; lo vencido sin pago aparece al inicio de la semana', () => {
  const pagado = [{ commitmentName: 'renta', periodKey: '2027-01', paidAt: '2027-01-02T10:00:00.000Z' }];
  assert.ok(!plan('2027-01-03', { pagos_registrados: pagado }).acciones.some((a) => a.origen?.nombre === 'Renta'));

  const historial = [{ commitmentName: 'Internet', periodKey: '2026-11', paidAt: '2026-11-20T21:10:00.000Z' }];
  const vencido = plan('2026-12-27', { pagos_registrados: historial }).acciones.find((a) => a.tipo === 'pago_vencido');
  assert.equal(vencido.vence, '2026-12-20');
  assert.equal(vencido.fecha, '2026-12-27');
  const bloque = finance(draftOf(plan('2026-12-27', { pagos_registrados: historial }))).find((it) => /vencido/.test(it.title));
  assert.equal(bloque.startsAt.slice(0, 10), '2026-12-27');
  // Sin ningún pago registrado de ese compromiso no se inventan vencidos
  assert.ok(!plan('2026-12-27').acciones.some((a) => a.tipo === 'pago_vencido'));
});

test('G-4 — el 31 de febrero pasa al último día del mes; el fin de semana se respeta', () => {
  assert.equal(clampedDate(2027, 2, 31), '2027-02-28');
  assert.equal(clampedDate(2028, 2, 31), '2028-02-29');
  const tarjeta = { name: 'Tarjeta', amount: 1200, frequency: 'monthly', dueDayOfMonth: 31 };
  assert.deepEqual(commitmentDueDates(tarjeta, '2027-02-01', '2027-03-31').map((d) => d.fecha), ['2027-02-28', '2027-03-31']);
  const p = datedActionsForWeek({ semana_inicio: '2027-02-28', pagos_fijos: [tarjeta] });
  assert.equal(p.acciones.find((a) => a.tipo === 'pago').fecha, '2027-02-28', 'domingo: se queda en su día');
});

test('G-5 — cumpleaños en su día sin ocupar horario, con aviso 7 días antes y edad', () => {
  const fechas = [{ id: 'f1', title: 'Cumpleaños de Sofía', category: 'birthday', month: 1, day: 12, year: 1990, recurrence: 'ANNUAL', related_person: 'amiga ficticia', status: 'ACTIVE' }];
  const aviso = plan('2027-01-03', { fechas_importantes: fechas }).acciones.find((a) => a.tipo === 'aviso_fecha');
  assert.equal(aviso.fecha, '2027-01-05');
  assert.match(aviso.explicacion, /cumple 37 años/);
  const semana = plan('2027-01-10', { fechas_importantes: fechas });
  const dia = semana.acciones.find((a) => a.tipo === 'fecha');
  assert.equal(dia.fecha, '2027-01-12');
  assert.equal(dia.dia_completo, true);
  const draft = draftOf(semana);
  assert.ok(!draft.items.some((it) => /Sofía/.test(it.title)), 'no ocupa horario');
  assert.ok(draft.deliverables.scheduleByDay[2].actions.some((a) => a.tipo === 'fecha'));
  // Archivada no aparece
  assert.ok(!plan('2027-01-10', { fechas_importantes: [{ ...fechas[0], status: 'ARCHIVED' }] }).acciones.some((a) => a.tipo === 'fecha'));
});

test('F1.7 + B3 — pago único con fecha; pagos y ahorro son avisos puntuales que no ocupan horario', () => {
  const unico = [{ id: 'c1', description: 'Tenencia', amount_minor: 85000, due_date: '2027-01-07' }];
  const p = plan('2027-01-03', { pagos_unicos: unico });
  assert.ok(p.acciones.some((a) => a.tipo === 'pago' && a.titulo === 'Pagar Tenencia' && a.fecha === '2027-01-07'));
  const puntos = datedActionPoints({ datedActions: p, weekStart: '2027-01-03', weekEnd: '2027-01-09' });
  assert.deepEqual(puntos.map((d) => d.details.tipo).sort(), ['ahorro', 'pago', 'pago']);
  for (const d of puntos) {
    assert.equal(d.kind, 'finance_action');
    assert.equal(d.startsAt, d.endsAt, 'duración cero');
    assert.equal(d.startsAt.slice(11, 16), '10:00', 'a la hora de los avisos');
    assert.equal(d.details.puntual, true);
    if (d.details.vence) assert.ok(d.startsAt.slice(0, 10) <= d.details.vence, 'antes de vencer');
  }
  const draft = draftOf(p);
  assert.equal(draft.unplaced.length, 0);
  const cetes = finance(draft).find((it) => /CETES/.test(it.title));
  assert.equal(cetes.startsAt, cetes.endsAt, 'CETES no ocupa media hora');
  // No quitan tiempo: la carga de la semana no cuenta minutos por ellos
  const sinFinanzas = buildWeekDraft({ weekStart: '2027-01-03', includeDefaultRest: false, anchors });
  assert.equal(typeof draft.capacity.planeadas_min, 'number');
  assert.equal(draft.capacity.planeadas_min, sinFinanzas.capacity.planeadas_min);
});

test('F1.7 con Demo 40 — se lee de la base: pagos registrados, ahorro del perfil y cumpleaños', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-demo40-f17-'));
  const backupDir = path.join(dir, 'backups');
  try {
    const seeded = seedDemo40Database({ dataDir: dir, backupDir });
    assert.equal(seeded.commitmentPaymentsRecorded, 8, '4 rentas y 4 internet');
    const core = createNexusCore({ dataDir: dir, backupDir });
    try {
      const svc = core.datedActionsService;
      // Renta del 5 de diciembre ya pagada: no aparece
      assert.ok(!svc.planWeek('2026-11-29').acciones.some((a) => a.origen?.nombre === 'Renta'));
      // Internet del 20 de diciembre en su día, CETES el lunes
      const semana3 = svc.planWeek('2026-12-20');
      assert.ok(semana3.acciones.some((a) => a.tipo === 'pago' && a.origen.nombre === 'Internet' && a.fecha === '2026-12-20'));
      assert.ok(semana3.acciones.some((a) => a.tipo === 'ahorro' && a.fecha === '2026-12-21' && a.origen.meta === seeded.ids.goalSavings));
      // P9 desde los pagos sembrados: aviso de la renta de enero 3 días antes
      const aviso = svc.planWeek('2026-12-27').acciones.find((a) => a.tipo === 'aviso_pago' && a.origen.nombre === 'Renta');
      assert.equal(aviso.fecha, '2027-01-02');
      // Cumpleaños ficticio con aviso
      assert.ok(svc.planWeek('2027-01-03').acciones.some((a) => a.tipo === 'aviso_fecha' && a.origen.id === seeded.ids.birthday));
      assert.deepEqual(svc.planWeek('2026-12-20').avisos, []);
    } finally {
      core.shutdown();
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('F1.7 — mismo dato, mismas acciones (determinista)', () => {
  assert.deepEqual(plan('2027-01-03'), plan('2027-01-03'));
});

test('B3 — un aviso puntual se mueve sin chocar, no se alarga y se puede agregar con 0 minutos', async () => {
  const { moveItem, resizeItem, addItem } = await import('../../src/domain/planning/draft-edits.js');
  const items = [
    { id: 'gym', kind: 'exercise', title: 'Gym', starts_at: '2027-01-04T09:30:00', ends_at: '2027-01-04T10:30:00' },
    { id: 'cetes', kind: 'finance_action', title: 'Ahorro CETES', starts_at: '2027-01-04T10:00:00', ends_at: '2027-01-04T10:00:00', details: { puntual: true } },
  ];
  const movido = moveItem(items, 'cetes', { start: '09:45' });
  assert.equal(movido.ok, true, movido.motivo);
  const c = movido.items.find((x) => x.id === 'cetes');
  assert.equal(c.starts_at, c.ends_at);
  assert.equal(resizeItem(items, 'cetes', 30).ok, false, 'un aviso no tiene duración');
  // Un bloque nuevo puede pasar encima de un aviso
  assert.equal(addItem(items, { id: 'n', title: 'Llamada', date: '2027-01-04', start: '11:00', minutes: 30 }).ok, true);
  assert.equal(moveItem(items, 'gym', { start: '09:45' }).ok, true, 'el aviso de las 10:00 no estorba');
  const aviso = addItem(items, { id: 'a', title: 'Tomar pastilla', date: '2027-01-04', start: '10:00', minutes: 0 });
  assert.equal(aviso.ok, true, aviso.motivo);
  assert.equal(aviso.items.find((x) => x.id === 'a').details.puntual, true);
});
