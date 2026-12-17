// Regresiones de la auditoría de 8 perfiles ficticios (2026-12-11; la carpeta test/perfiles se retiró, queda en el historial de Git).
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

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createNexusCore } from '../../src/core/nexus-core.js';

test('P-013: un proyecto con horas por semana se guarda y llega al borrador', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nl-proj-hours-'));
  const core = createNexusCore({ dataDir: path.join(root, 'd'), backupDir: path.join(root, 'b'), timezone: 'America/Mexico_City', nowFn: () => new Date('2026-03-27T18:00:00Z') });
  try {
    const run = async (operation_type, payload) => {
      const r = await core.executeOperationAsync({ operation_type, payload, source: { actor_type: 'USER', actor_id: 'prueba' } });
      assert.ok(r.success, JSON.stringify(r.errors));
      return r.result;
    };
    await run('spaces.profile.save', { profile: { biometrics: { sex: 'female', birthDate: '2005-09-20', heightCm: 160, currentWeightKg: 58 }, employments: [{ type: 'fixed', title: 'Medio tiempo', workingHoursWindows: [], income: { amount: 1800, frequency: 'biweekly' } }], sleep: { start: '23:00', end: '06:00' } }, recordedAt: '2026-03-27T12:00:00-06:00' });
    const p = await run('projects.create', { name: 'Proyecto final ficticio', status: 'ACTIVE', hoursPerWeek: 3 });
    assert.equal(p.hours_per_week, 3);
    const r = await core.executeOperationAsync({ operation_type: 'projects.create', payload: { name: 'X', hours_per_week: 200 }, source: { actor_type: 'USER', actor_id: 'prueba' } });
    assert.equal(r.success, false, 'más de 80 h no se acepta');
    const draft = await run('week.draft.build', { weekStart: WEEK });
    const minutos = draft.bloques.filter((b) => b.source_entity_id === p.id || String(b.title).includes('Proyecto final ficticio')).reduce((acc, b) => acc + (Date.parse(b.ends_at) - Date.parse(b.starts_at)) / 60000, 0);
    const sinEspacio = draft.sin_espacio.some((u) => String(u.title).includes('Proyecto final ficticio'));
    assert.ok(minutos === 180 || sinEspacio, `el proyecto aparece (${minutos} min) o se explica en sin espacio`);
    const upd = await run('projects.update', { id: p.id, hours_per_week: 1 });
    assert.equal(upd.hours_per_week, 1);
  } finally {
    core.close?.();
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('inventario: una tarea que no cabe en las horas de su proyecto sale en "sin espacio" con su motivo', () => {
  const draft = buildWeekDraft({
    weekStart: WEEK, includeDefaultRest: false,
    anchors: { sleep: { start: '23:00', end: '06:00' } },
    projects: [{ id: 'p1', name: 'Canción', hoursPerWeek: 1, status: 'ACTIVE' }, { id: 'p2', name: 'Huerto', status: 'ACTIVE' }],
    tasks: [
      { id: 't1', project_id: 'p1', title: 'Letra', estimated_minutes: 60, status: 'PENDING' },
      { id: 't2', project_id: 'p1', title: 'Maqueta', estimated_minutes: 60, status: 'PENDING' },
    ],
  });
  const maqueta = draft.unplaced.find((u) => u.title === 'Maqueta');
  assert.ok(maqueta, 'la tarea que no cabe no desaparece');
  assert.match(maqueta.reason, /horas por semana del proyecto "Canción"/);
  assert.ok(draft.notices.some((n) => n.includes('"Huerto" no tiene horas por semana')));
});

test('P-140: un hábito de lunes a viernes nunca sale en sábado ni domingo, aunque esos días estén libres', () => {
  const draft = buildWeekDraft({
    weekStart: WEEK, includeDefaultRest: false,
    anchors: { sleep: { start: '23:00', end: '06:00' }, work: { days: [1, 2, 3, 4, 5], start: '07:00', end: '22:00' } },
    habits: [{ id: 'h1', name: 'Leer certificación', status: 'ACTIVE', target_minutes: 30, frequency: { type: 'SPECIFIC_DAYS', weekdays: [1, 2, 3, 4, 5] } }],
  });
  const dias = itemsOf(draft).filter((b) => b.title === 'Leer certificación').map((b) => new Date(`${b.startsAt.slice(0, 10)}T12:00:00Z`).getUTCDay());
  assert.ok(dias.every((d) => d >= 1 && d <= 5), `días: ${dias}`);
});

import { planNutritionWeek } from '../../src/domain/knowledge/nutrition-plan.js';
import { readKnowledgeFolder } from '../../src/infrastructure/knowledge/library-files.js';
import { collectLibraryPieces } from '../../src/domain/knowledge/library-validator.js';

test('I-12: los avisos del menú muestran nombres, no códigos internos', () => {
  const piezas = new Map(collectLibraryPieces(readKnowledgeFolder(path.resolve('conocimiento-demo')).archivos).map(({ pieza }) => [pieza.id, pieza]));
  const p = planNutritionWeek({ piezas, perfil: 'perfil.bajar_grasa_conservando_musculo', semana_inicio: '2026-12-06', persona: { sexo: 'hombre', fecha_nacimiento: '1986-06-20', estatura_cm: 175, nivel_vida_diaria: 'sedentario', presupuesto_comida_semana_centavos: 40000, preferencias: { 'receta.huevo_frijoles_tortilla': 'nunca' } }, registros_peso: [{ fecha: '2026-12-05', peso_kg: 78.8 }] });
  const textos = [...p.avisos, ...p.ajustes.map((a) => a.texto ?? '')];
  assert.ok(textos.length > 0);
  for (const t of textos) assert.doesNotMatch(t, /receta\.|alimento\.|colacion_|centavos/, t);
});

import { scaleDemands } from '../../src/domain/planning/demand-scaling.js';
import { makeDemand } from '../../src/domain/planning/demand-contract.js';
import { effectivePreferences } from '../../src/domain/personal/piece-preferences.js';

test('semana de alivio: un pendiente de 30 min no se reduce a 0', () => {
  const d = makeDemand({ id: 'x', kind: 'admin', title: 'Renovar credencial', source: { area: 'home_logistics', entityType: 'space_item', entityId: 'x' }, minutesPerWeek: 30, priorityTier: 'COMPLEMENTARY' });
  const r = scaleDemands([d], { load: { isRelief: true, factor: 0.85 }, slotMinutes: 30 });
  assert.equal(r.demands[0].minutesPerWeek, 30);
});

test('P-5: las alergias del perfil cuentan como "nunca"', () => {
  const prefs = effectivePreferences({ allergies: ['alimento.leche_descremada'], piecePreferences: { 'alimento.leche_descremada': 'favorita' } });
  assert.equal(prefs.get('alimento.leche_descremada'), 'nunca');
});

test('C2 dependencias: B que depende de A va después de A; si A no cabe, B espera con su motivo', () => {
  const tasks = [
    { id: 'b', title: 'Producir la canción', status: 'PENDING', estimated_duration_minutes: 60, priority_id: 'prio_high' },
    { id: 'a', title: 'Escribir la letra', status: 'PENDING', estimated_duration_minutes: 60, priority_id: 'prio_low' },
  ];
  const dependencies = [{ origin_entity_type: 'task', origin_entity_id: 'b', target_entity_type: 'task', target_entity_id: 'a' }];
  const d = buildWeekDraft({ weekStart: WEEK, tasks, dependencies });
  const a = itemsOf(d).find((i) => i.demandId === 'task:a');
  const b = itemsOf(d).find((i) => i.demandId === 'task:b');
  assert.ok(a && b, JSON.stringify(d.unplaced));
  assert.ok(b.startsAt >= a.endsAt, `${a.startsAt} → ${b.startsAt}`);
  // Si A ya terminó, B no espera
  const sinA = buildWeekDraft({ weekStart: WEEK, tasks: [tasks[0], { ...tasks[1], status: 'DONE' }], dependencies });
  assert.ok(itemsOf(sinA).some((i) => i.demandId === 'task:b'));
  // Si A no cabe en la semana, B espera con su motivo
  const llena = buildWeekDraft({ weekStart: WEEK, tasks: [tasks[0], { ...tasks[1], due_date: '2026-03-28' }], dependencies });
  const espera = llena.unplaced.find((u) => u.demandId === 'task:b');
  assert.match(espera?.reason ?? '', /Espera a que termines antes: Escribir la letra/);
});

test('C2 etapas: el proyecto guarda sus etapas, el bloque dice la etapa y una etapa atorada más de 14 días pide destrabar', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nl-proj-stages-'));
  let now = new Date('2026-03-01T18:00:00Z');
  const core = createNexusCore({ dataDir: path.join(root, 'd'), backupDir: path.join(root, 'b'), timezone: 'America/Mexico_City', nowFn: () => now });
  try {
    const run = async (operation_type, payload) => {
      const r = await core.executeOperationAsync({ operation_type, payload, source: { actor_type: 'USER', actor_id: 'prueba' } });
      assert.ok(r.success, JSON.stringify(r.errors));
      return r.result;
    };
    await run('spaces.profile.save', { profile: { biometrics: { sex: 'female', birthDate: '2005-09-20', heightCm: 160, currentWeightKg: 58 }, employments: [{ type: 'fixed', title: 'Medio tiempo', workingHoursWindows: [], income: { amount: 1800, frequency: 'biweekly' } }], sleep: { start: '23:00', end: '06:00' } }, recordedAt: '2026-03-01T12:00:00-06:00' });
    const p = await run('projects.create', { name: 'Canción ficticia', status: 'ACTIVE', hours_per_week: 2, stages: 'Letra\nBorrador\nProducción\nFinal' });
    assert.deepEqual(JSON.parse(p.stages_json), ['Letra', 'Borrador', 'Producción', 'Final']);
    assert.equal(p.current_stage, 0);
    assert.equal(p.stage_since, '2026-03-01');
    now = new Date('2026-03-27T18:00:00Z');
    const draft = await run('week.draft.build', { weekStart: WEEK });
    assert.ok(draft.bloques.some((b) => /Canción ficticia — etapa: Letra \(1 de 4\)/.test(b.title)), 'el bloque dice la etapa');
    assert.ok(draft.bloques.some((b) => /Destrabar: Canción ficticia \(Letra\)/.test(b.title)), 'la etapa atorada pide un bloque corto');
    const entradas = draft.entregables.entradas;
    assert.equal(entradas.proyectos, 1, 'el manifiesto cuenta lo que leyó');
    assert.equal(entradas.proyectos_con_horas, 1);
    assert.ok(entradas.bloques_colocados > 0);
    const avanzado = await run('projects.stage', { id: p.id, etapa: 1 });
    assert.equal(avanzado.current_stage, 1);
    assert.equal(avanzado.stage_since, '2026-03-27');
    const r = await core.executeOperationAsync({ operation_type: 'projects.stage', payload: { id: p.id, etapa: 9 }, source: { actor_type: 'USER', actor_id: 'prueba' } });
    assert.equal(r.success, false, 'una etapa que no existe se rechaza');
  } finally {
    core.close?.();
    fs.rmSync(root, { recursive: true, force: true });
  }
});
