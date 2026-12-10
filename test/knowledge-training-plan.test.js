import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { readKnowledgeFolder } from '../src/infrastructure/knowledge/library-files.js';
import { collectLibraryPieces } from '../src/domain/knowledge/library-validator.js';
import { MIN_SESSIONS_FOR_PREFERENCE, planTrainingWeek } from '../src/domain/knowledge/training-plan.js';
import { planNutritionWeek } from '../src/domain/knowledge/nutrition-plan.js';
import { collectMealPrepDemands, collectTrainingDemands, mealPrepSummary } from '../src/application/planning/demand-sources/knowledge-plans.js';
import { buildWeekDraft } from '../src/application/planning/week-builder.js';
import { makeDemand } from '../src/domain/planning/demand-contract.js';

// Bibliotecas FICTICIAS (conocimiento-demo) y persona ficticia Demo 40.
const piezas = new Map(
  collectLibraryPieces(readKnowledgeFolder(path.resolve('conocimiento-demo')).archivos).map(({ pieza }) => [pieza.id, pieza])
);
const getPiece = (id) => piezas.get(id) ?? null;
const BAJAR = 'perfil.bajar_grasa_conservando_musculo';
const GANAR = 'perfil.ganar_musculo';
const WEEK = '2026-12-06';
// P2 de Demo 40: en la mañana faltó 75 % de las veces; en la tarde cumplió 85 %.
const historialP2 = [
  ...Array.from({ length: 24 }, (_, i) => ({ parte: 'morning', cumplido: i % 4 === 0 })),
  ...Array.from({ length: 20 }, (_, i) => ({ parte: 'evening', cumplido: i % 7 !== 3 })),
];
const persona = {
  sexo: 'hombre',
  fecha_nacimiento: '1986-06-20',
  estatura_cm: 175,
  nivel_vida_diaria: 'sedentario',
  nivel_entrenamiento: 'principiante',
  presupuesto_comida_semana_centavos: 120000,
  alimentos_no_gustan: ['alimento.atun_agua_lata'],
  recetas_no_gustan: ['receta.pollo_brocoli_cocido'],
};
const pesos = ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05'].map((fecha) => ({ fecha, peso_kg: 78.8 }));
const anchors = { sleep: { start: '23:00', end: '06:00' }, work: { days: [1, 2, 3, 4, 5], start: '07:00', end: '16:00' } };
const train = (extra = {}) => planTrainingWeek({ piezas, perfil: BAJAR, persona, historial_ejercicio: historialP2, ...extra });
const week = (training, nutrition = null) => buildWeekDraft({
  weekStart: WEEK,
  includeDefaultRest: false,
  anchors,
  trainingPlan: training,
  nutritionPlan: nutrition,
  getKnowledgePiece: getPiece,
});
const sessionsOf = (draft) => draft.items.filter((it) => it.kind === 'exercise');
const dayOf = (it) => new Date(`${it.startsAt.slice(0, 10)}T12:00:00Z`).getUTCDay();

test('entrenamiento — rutina del perfil, series en rango, descanso 48 h e intensidad', () => {
  const t = train();
  assert.equal(t.ok, true);
  assert.equal(t.rutina_semanal, 'rutina.semana_cuerpo_completo_aba');
  assert.deepEqual(t.sesiones.map((s) => s.dia_sugerido), ['lunes', 'miercoles', 'viernes']);
  for (const [musculo, v] of Object.entries(t.series)) assert.equal(v.estado, 'ok', `${musculo}: ${v.valor}`);
  assert.equal(t.descanso_minimo_h, 48);
  assert.deepEqual(t.descanso_insuficiente, []);
  assert.equal(t.intensidad.objetivo_entrenamiento, 'hipertrofia');
  assert.ok(t.sesiones.every((s) => s.met > 0 && s.minutos > 0));
});

test('entrenamiento — P2: prefiere la tarde porque ahí sí cumple; sin historial no inventa', () => {
  const t = train();
  assert.equal(t.preferencia_horario.parte, 'evening');
  assert.match(t.preferencia_horario.motivo, /85 %.*25 %/);
  const poco = train({ historial_ejercicio: historialP2.slice(0, MIN_SESSIONS_FOR_PREFERENCE - 1) });
  assert.equal(poco.preferencia_horario.parte, null);

  const draft = week(t);
  const sesiones = sessionsOf(draft);
  assert.equal(sesiones.length, 3);
  assert.ok(sesiones.every((it) => Number(it.startsAt.slice(11, 13)) >= 18), sesiones.map((s) => s.startsAt).join(' '));
  assert.ok(sesiones.every((it) => /85 %/.test(it.explanation)));
});

test('entrenamiento — P8: con dolor de rodilla usa la rutina sin rodilla y pausa cuádriceps', () => {
  const t = train({ molestias: [{ zona: 'rodilla', fecha: '2026-12-05' }] });
  assert.equal(t.rutina_semanal, 'rutina.semana_sin_rodilla');
  assert.ok(t.ajustes.some((a) => a.tipo === 'rutina_por_dolor'));
  for (const s of t.sesiones) {
    for (const b of s.bloques) {
      const nivel = piezas.get(b.ejercicio).zonas_carga?.rodilla;
      assert.ok(!['media', 'alta'].includes(nivel), `${b.ejercicio} carga rodilla`);
    }
  }
  assert.equal(t.series['musculo.cuadriceps'].estado, 'pausado_por_dolor');
  // H-6 corregido: todo lo demás queda dentro de la tabla; solo se avisa la pausa
  for (const [musculo, v] of Object.entries(t.series)) {
    if (musculo !== 'musculo.cuadriceps') assert.equal(v.estado, 'ok', `${musculo}: ${v.valor}`);
  }
  assert.ok(!t.avisos.some((a) => /se queda corta/.test(a)));
  assert.ok(t.avisos.some((a) => /En pausa .*rodilla: musculo\.cuadriceps/.test(a)), JSON.stringify(t.avisos));
});

test('entrenamiento — dolor que la rutina alterna también carga: cambia ejercicio por ejercicio', () => {
  const t = planTrainingWeek({ piezas, perfil: GANAR, persona, molestias: [{ zona: 'hombro' }] });
  assert.equal(t.rutina_semanal, 'rutina.semana_torso_pierna');
  const cambios = t.ajustes.filter((a) => a.tipo === 'ejercicio_por_dolor');
  assert.ok(cambios.some((a) => a.a === 'ejercicio.remo_mancuerna'));
  assert.ok(cambios.some((a) => a.a === null), 'sin sustituto se quita y se dice');
  assert.equal(t.series['musculo.pectorales'].estado, 'pausado_por_dolor');
  assert.ok(t.avisos.some((a) => /En pausa .*hombro: .*musculo\.pectorales/.test(a)), JSON.stringify(t.avisos));
  for (const s of t.sesiones) {
    for (const b of s.bloques) assert.ok(!['media', 'alta'].includes(piezas.get(b.ejercicio).zonas_carga?.hombro));
  }
});

test('entrenamiento — P13: ganar músculo pasa a torso-pierna, 4 días, una sesión por día y 48 h por músculo', () => {
  const t = planTrainingWeek({ piezas, perfil: GANAR, persona, historial_ejercicio: historialP2 });
  assert.equal(t.sesiones.length, 4);
  const sesiones = sessionsOf(week(t));
  assert.equal(sesiones.length, 4);
  const dias = sesiones.map(dayOf);
  assert.equal(new Set(dias).size, 4, 'nunca dos sesiones el mismo día');
  assert.deepEqual(dias, [1, 2, 4, 5], 'respeta los días sugeridos lun-mar-jue-vie');
  const byRutina = Object.fromEntries(sesiones.map((s) => [s.sourceEntityId, new Date(s.startsAt).getTime()]));
  const horas = (a, b) => Math.abs(byRutina[a] - byRutina[b]) / 3600000;
  assert.ok(horas('rutina.torso_1', 'rutina.torso_2') >= 48);
  assert.ok(horas('rutina.pierna_1', 'rutina.pierna_2') >= 48);
});

test('demandas — cada sesión lleva etiquetas de músculo y la separación del descanso', () => {
  const demands = collectTrainingDemands({ training: train(), weekStart: WEEK });
  assert.equal(demands.length, 3);
  for (const d of demands) {
    assert.equal(d.kind, 'exercise');
    assert.equal(d.minGapHours, 48);
    assert.ok(d.tags.includes('entrenamiento'));
    assert.ok(d.tags.some((t) => t.startsWith('musculo.')));
    assert.deepEqual(d.preferredParts, ['evening']);
  }
  assert.deepEqual(demands.map((d) => d.preferredDays[0]), [1, 3, 5]);
  assert.deepEqual(collectTrainingDemands({ training: { ok: false } }), []);
});

test('demandas — cocina del domingo: solo recetas preparables y solo lo que aguanta en el refrigerador', () => {
  const nutrition = planNutritionWeek({ piezas, perfil: BAJAR, semana_inicio: WEEK, persona, registros_peso: pesos });
  const resumen = mealPrepSummary({ nutrition, getPiece });
  assert.ok(resumen.recetas.length > 0);
  for (const r of resumen.recetas) assert.equal(piezas.get(r.receta).apta_preparar_domingo, true);
  for (const c of resumen.cocinar_el_dia) {
    const offset = nutrition.dias.findIndex((d) => d.dia === c.dia);
    assert.ok(offset > piezas.get(c.receta).dias_refrigerador, `${c.receta} el ${c.dia}`);
  }
  assert.equal(resumen.minutos_activo, resumen.recetas.reduce((s, r) => s + piezas.get(r.receta).consume.tiempo_min.activo, 0));

  const [demand] = collectMealPrepDemands({ nutrition, getPiece, weekStart: WEEK });
  assert.equal(demand.kind, 'meal_prep');
  assert.equal(demand.dueDate, WEEK);
  assert.equal(demand.minutesPerWeek % 30, 0);
  const draft = week(train(), nutrition);
  const cocina = draft.items.filter((it) => it.kind === 'meal_prep');
  assert.equal(cocina.length, 1);
  assert.equal(cocina[0].startsAt.slice(0, 10), WEEK, 'el domingo');
  assert.equal(draft.unplaced.length, 0);
});

test('contrato — días preferidos y separación por etiqueta son opcionales y compatibles', () => {
  const base = { id: 'x', kind: 'habit', title: 'X', source: { area: 'a', entityType: 'b', entityId: 'c' }, minutesPerWeek: 30 };
  const d = makeDemand(base);
  assert.deepEqual(d.preferredDays, []);
  assert.deepEqual(d.tagGapHours, {});
  const e = makeDemand({ ...base, preferredDays: [1, 9, -1, 'x'], tagGapHours: { t: '20' } });
  assert.deepEqual(e.preferredDays, [1]);
  assert.deepEqual(e.tagGapHours, { t: 20 });
});

test('entrenamiento — mismo dato, mismo plan (determinista)', () => {
  assert.deepEqual(train(), train());
  assert.deepEqual(sessionsOf(week(train())), sessionsOf(week(train())));
});
