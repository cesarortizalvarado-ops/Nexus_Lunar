// C3: reglas de los expertos por espacio (síntesis §6). Datos ficticios.
import test from 'node:test';
import assert from 'node:assert/strict';
import { routineDemands, spaceRuleDemands, wellbeingNotices } from '../../src/domain/planning/space-rules.js';
import { paydaysBetween } from '../../src/domain/planning/periods.js';
import { tomorrowAdjustments } from '../../src/domain/planning/night-rules.js';

const WEEK = '2026-03-15'; // domingo

test('C3 aprendizaje: repasos a 1, 3, 7, 14 y 30 días y aviso de examen', () => {
  const items = [
    { id: 'u1', area: 'learning', kind: 'unit', status: 'completed', title: 'Tema ficticio', attrs: { completadoEl: '2026-03-12' } },
    { id: 'c1', area: 'learning', kind: 'course', status: 'active', title: 'Curso ficticio', attrs: { examen: '2026-03-24' } },
  ];
  const r = spaceRuleDemands({ items, weekStart: WEEK });
  const repasos = r.demands.filter((d) => d.title === 'Repaso: Tema ficticio').map((d) => d.notBefore);
  assert.deepEqual(repasos, ['2026-03-15', '2026-03-19']); // +3 y +7
  assert.ok(r.avisos.some((a) => /examen de "Curso ficticio".*solo de repaso/.test(a)));
});

test('C3 creativo: más de 3 proyectos avisa; una pieza sin avance 14 días pide destrabar', () => {
  const items = [1, 2, 3, 4].map((n) => ({ id: `p${n}`, area: 'creative', kind: 'piece', status: 'in_production', title: `Pieza ${n}`, updated_at: n === 1 ? '2026-02-20' : '2026-03-14' }));
  const r = spaceRuleDemands({ items, weekStart: WEEK });
  assert.ok(r.avisos.some((a) => /4 proyectos activos/.test(a)));
  assert.deepEqual(r.demands.map((d) => d.title), ['Destrabar: Pieza 1']);
});

test('C3 hogar, relaciones y salud: trámite, cumpleaños, viaje y cita', () => {
  const items = [
    { id: 'o1', area: 'home_logistics', kind: 'obligation', status: 'active', title: 'Pasaporte ficticio', due_date: '2026-04-10', attrs: { diasTramite: 30 } },
    { id: 'o2', area: 'home_logistics', kind: 'obligation', status: 'active', title: 'Seguro ficticio', due_date: '2026-06-12', attrs: {} },
    { id: 's1', area: 'social', kind: 'person', status: 'active', title: 'Amiga ficticia', attrs: { cumpleanos: '03-18' } },
    { id: 's2', area: 'social', kind: 'person', status: 'active', title: 'Primo ficticio', attrs: { cumpleanos: '1990-03-25' } },
    { id: 'v1', area: 'social', kind: 'plan', status: 'confirmed', title: 'Playa', due_date: '2026-03-29', attrs: { tipo: 'viaje' } },
    { id: 'm1', area: 'health_medical', kind: 'medical_appointment', status: 'scheduled', title: 'Dentista', is_sensitive: 1, due_date: '2026-03-17' },
  ];
  const r = spaceRuleDemands({ items, weekStart: WEEK });
  assert.ok(r.avisos.some((a) => /Pasaporte ficticio.*tarda unos 30 días: empieza ya/.test(a)));
  assert.ok(r.avisos.some((a) => /Seguro ficticio.*en 89 días/.test(a)));
  assert.ok(r.demands.some((d) => d.title === 'Felicitar a Amiga ficticia' && d.notBefore === '2026-03-18'));
  assert.ok(r.avisos.some((a) => /cumpleaños de Primo ficticio es el 2026-03-25/.test(a)));
  assert.ok(r.demands.some((d) => d.title === 'Preparar viaje: Playa (faltan 14 días)'));
  assert.ok(r.avisos.some((a) => /Cita médica el 2026-03-17/.test(a)), 'la cita sensible no muestra su nombre');
});

test('C3 rutinas: revisión del domingo, plan de quincena en día de pago, compras y lote con menú', () => {
  const paydays = paydaysBetween('2026-03-08', '2026-03-21', [15, 'ultimo']);
  assert.deepEqual(paydays, ['2026-03-15']);
  const d = routineDemands({ weekStart: '2026-03-08', paydays: paydaysBetween('2026-03-08', '2026-03-14', [15, 'ultimo']), hasMenu: false });
  assert.deepEqual(d.map((x) => x.title), ['Revisión de la semana: metas y dinero']);
  const d2 = routineDemands({ weekStart: WEEK, paydays, hasMenu: true }).map((x) => x.title);
  assert.deepEqual(d2, ['Revisión de la semana: metas y dinero', 'Plan de la quincena', 'Compras de la semana', 'Preparar comidas por lote']);
});

test('C3 bienestar: ánimo bajo 3 días, hábitos nuevos, actividad OMS, jornada y aguinaldo', () => {
  const avisos = wellbeingNotices({
    weekStart: '2026-12-13',
    checkins: [{ date: '2026-12-10', mood: 2 }, { date: '2026-12-11', mood: 1 }, { date: '2026-12-12', mood: 2 }],
    habits: [1, 2, 3, 4].map((n) => ({ id: n, created_at: '2026-12-01' })),
    training: { sesiones: [{ minutos: 45 }, { minutos: 45 }] },
    workHoursWeek: 50,
    hasWork: true,
  });
  assert.ok(avisos.some((a) => /ánimo.*3 días seguidos.*no cambié nada.*Línea de la Vida/.test(a)));
  assert.ok(avisos.some((a) => /4 hábitos/.test(a)));
  assert.ok(avisos.some((a) => /suma 90 min.*150/.test(a)));
  assert.ok(avisos.some((a) => /50 h por semana.*48 h/.test(a)));
  assert.ok(avisos.some((a) => /aguinaldo/.test(a)));
  assert.equal(wellbeingNotices({ weekStart: '2026-03-15', checkins: [{ date: '2026-03-13', mood: 2 }, { date: '2026-03-14', mood: 4 }] }).length, 0);
});

test('C3 hábitos: 2 días sin hacerse → mañana la versión mínima', () => {
  const today = [{ id: 'h1', kind: 'habit', title: 'Leer', starts_at: '2026-03-16T21:00', ends_at: '2026-03-16T21:30' }];
  const tomorrow = [{ id: 'h2', kind: 'habit', title: 'Leer', starts_at: '2026-03-17T21:00', ends_at: '2026-03-17T21:30' }];
  const realities = [{ item_id: 'h1', status: 'missed' }];
  const out = tomorrowAdjustments({ date: '2026-03-16', todayItems: today, realities, tomorrowItems: tomorrow, missedYesterdayTitles: ['Leer'] });
  assert.ok(out.some((a) => a.change_type === 'REPLACE' && /Versión mínima: Leer/.test(a.new_values.title)));
  const solo1 = tomorrowAdjustments({ date: '2026-03-16', todayItems: today, realities, tomorrowItems: tomorrow, missedYesterdayTitles: [] });
  assert.equal(solo1.length, 0);
});
