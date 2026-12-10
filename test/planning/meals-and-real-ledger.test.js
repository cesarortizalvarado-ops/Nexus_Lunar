// F-1 (C-1, C-2): comidas del día desde el menú sellado. Persona Demo 40 (FICTICIA).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createNexusCore } from '../../src/core/nexus-core.js';
import { createNexusMcpServer } from '../../src/integration/mcp/nexus-mcp-server.js';
import { localDateTimeToUtcIso } from '../../src/shared/clock.js';
import { seedDemo40Database } from '../../scripts/seed-demo-40.js';
import { mealRealityFields } from '../../src/domain/planning/meals.js';

const TZ = 'America/Mexico_City';
const W = '2026-12-06';
const MON = '2026-12-07';

async function withSealedWeek(fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-comidas-'));
  try {
    seedDemo40Database({ dataDir: dir, backupDir: path.join(dir, 'b') });
    let now = new Date(localDateTimeToUtcIso('2026-12-05', '21:00', TZ));
    const core = createNexusCore({ dataDir: dir, backupDir: path.join(dir, 'b'), timezone: TZ, nowFn: () => now });
    try {
      const run = async (operation_type, payload = {}) => {
        const r = await core.executeOperationAsync({ operation_type, payload, source: { actor_type: 'USER' } });
        assert.equal(r.success, true, `${operation_type}: ${JSON.stringify(r.errors)}`);
        return r.result;
      };
      await run('week.draft.build', { weekStart: W });
      await run('week.draft.approve', { weekStart: W });
      now = new Date(localDateTimeToUtcIso(MON, '21:00', TZ));
      await fn(core, run);
    } finally {
      core.shutdown();
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test('regla pura: cambiar por otra guarda la receta real y "no me gusta" cuenta como rechazo (C-2)', () => {
  const meal = { momento: 'cena', receta: 'receta.x', nombre: 'X', porcion: 1.2 };
  const comi = mealRealityFields(meal, { estado: 'comi' });
  assert.equal(comi.status, 'completed');
  assert.equal(comi.details.comida.receta_real, 'receta.x');
  assert.equal(comi.details.comida.porcion_real, 1.2);
  const cambie = mealRealityFields(meal, { estado: 'cambie', receta_real: 'receta.y', motivo: 'no_le_gusta' });
  assert.equal(cambie.details.receta_real, 'receta.y');
  assert.deepEqual(cambie.details.rechazo, { receta: 'receta.x', motivo: 'no_le_gusta' });
  assert.equal(mealRealityFields(meal, { estado: 'no_comi' }).details.comida.porcion_real, 0);
  assert.match(mealRealityFields(meal, { estado: 'cambie' }).error, /qué comiste/);
  assert.match(mealRealityFields(meal, { estado: 'tal_vez' }).error, /desconocido/);
});

test('F-1: "comí todo" registra las 5 comidas del menú sellado; luego se corrige una (C-1)', async () => {
  await withSealedWeek(async (core, run) => {
    const antes = await run('night.meals', { date: MON });
    assert.equal(antes.length, 5);
    assert.ok(antes.every((c) => c.real === null));
    const mcp = createNexusMcpServer({ core });
    const r = (await mcp.callTool('nexus_night_record_meals', { date: MON, todas: 'comi' }, { userMessage: 'Entrené completo y comí todo' })).result;
    assert.equal(r.registradas.length, 5);
    const despues = core.nightSessionService.mealsOfDay(MON);
    assert.ok(despues.every((c) => c.real?.estado === 'comi'));
    const log = core.actionLogService.list({ from: '2000-01-01', limit: 50 }).filter((e) => e.operation_type === 'meal.record');
    assert.equal(log.length, 5);
    assert.ok(log.every((e) => e.origin === 'USER_REQUEST'));

    // Corregir la cena: la cambió por otra receta (actualiza, no duplica)
    const otra = core.knowledgeLibraryService.listPieces().find((p) => p.tipo === 'receta' && p.id !== despues[4].receta).id;
    await run('night.recordMeals', { date: MON, comidas: [{ momento: 'cena', estado: 'cambie', receta_real: otra }] });
    const cena = core.nightSessionService.mealsOfDay(MON).find((c) => c.momento === 'cena');
    assert.equal(cena.real.estado, 'cambie');
    assert.equal(cena.real.receta_real, otra);
    const n = core.persistenceService.getDatabase().prepare("SELECT COUNT(*) AS n FROM reality_entries WHERE occurred_on = ? AND json_extract(details_json, '$.comida.momento') IS NOT NULL").get(MON).n;
    assert.equal(n, 5);
    // El contexto de la noche las trae para el formulario
    const ctx = core.nightSessionService.nightContext(MON);
    assert.equal(ctx.comidas.length, 5);
    assert.ok(ctx.recetas.length > 10);
  });
});

test('F-2, F-3: lo comido de verdad, el festejo fuera de tolerancia y el total de la semana sin recortar (C-3 a C-5)', async () => {
  await withSealedWeek(async (core, run) => {
    // Lunes: comió todo el menú → dentro de la meta
    await run('night.recordMeals', { date: MON, todas: 'comi' });
    const lunes = await run('night.realDay', { date: MON });
    assert.equal(lunes.comidas_registradas, 5);
    assert.ok(lunes.metas.energia_kcal_dia > 1000, 'el plan sellado guarda sus metas');
    assert.equal(lunes.libro.energia_kcal.estado, 'ok');
    assert.equal(lunes.estimada, false);

    // Martes: comió todo y además un festejo de +1,000 kcal (estimadas, fuera del menú)
    const TUE = '2026-12-08';
    await run('night.recordMeals', { date: TUE, todas: 'comi' });
    const mcp = createNexusMcpServer({ core });
    await mcp.callTool('nexus_night_record_reality', { date: TUE, status: 'off_schedule', reason: 'Festejo', details: { titulo: 'Festejo', comida_fuera: true, energia_kcal_estimada: 1000 } }, { userMessage: 'fui a un festejo, como 1000 kcal extra' });
    const martes = await run('night.realDay', { date: TUE });
    assert.equal(martes.libro.energia_kcal.estado, 'sobra');
    assert.equal(martes.estimada, true);

    const semana = await run('night.realWeek', { date: TUE });
    assert.deepEqual(semana.dias_fuera_de_tolerancia, [TUE]);
    assert.equal(semana.dias_con_registro, 2);
    assert.match(semana.texto, /te pasaste/);
    assert.match(semana.texto, /No se recortan los días siguientes/);

    // Comida fuera del menú sin cifra → "sin datos", nunca inventada (C-3)
    const WED = '2026-12-09';
    await run('night.recordMeals', { date: WED, comidas: [{ momento: 'cena', estado: 'cambie', descripcion: 'tacos' }] });
    const mier = await run('night.realDay', { date: WED });
    assert.equal(mier.energia_kcal, null);
    assert.equal(mier.libro.energia_kcal.estado, 'sin_datos');

    // El plan aprobado no cambió (R-04) y la columna "Lo que pasó" trae lo comido
    const capas = await run('day.layers', { date: TUE });
    assert.equal(capas.comido.libro.energia_kcal.estado, 'sobra');
  });
});

test('H-28 (P4): la calibración del gasto usa la comida y los pesos reales de la base', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-calib-'));
  try {
    seedDemo40Database({ dataDir: dir, backupDir: path.join(dir, 'b') });
    const core = createNexusCore({ dataDir: dir, backupDir: path.join(dir, 'b'), timezone: TZ, nowFn: () => new Date('2026-12-06T03:00:00Z') });
    try {
      // Semana después del estancamiento de las semanas 9 a 11
      const n = core.weekInputsService.readInputs('2026-10-25').ctx.nutritionPlan;
      const cal = n.ajustes.find((a) => a.tipo === 'calibracion_gasto');
      assert.ok(cal, 'aplica la calibración');
      assert.equal(n.metas.gasto_base_kcal.origen.formula, 'formula.calibracion_gasto_v1');
      assert.ok(n.metas.gasto_base_kcal.valor < n.metas.gasto_base_kcal.estimado_sin_calibrar, 'baja el gasto estimado');
    } finally {
      core.shutdown();
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('F-5 (C-7): bitácora desde la app — filtrar, deshacer a la papelera, recuperar y "lo dejo"', async () => {
  await withSealedWeek(async (core, run) => {
    await run('night.recordMeals', { date: MON, comidas: [{ momento: 'desayuno', estado: 'comi' }] });
    const todo = await run('actionlog.list', {});
    const meal = todo.find((e) => e.operation_type === 'meal.record');
    assert.ok(meal?.undoable, 'la comida registrada se puede deshacer');
    assert.equal(meal.origin_label.length > 0, true);

    // Deshacer: un registro nuevo va a la papelera
    await run('actionlog.undo', { id: meal.id });
    assert.equal(core.nightSessionService.mealsOfDay(MON)[0].real, null);
    const trash = await run('trash.list', {});
    assert.equal(trash.length, 1);
    assert.equal(trash[0].row, undefined, 'la lista de la papelera no expone la fila completa');

    // Recuperar
    await run('trash.restore', { id: trash[0].id });
    assert.equal(core.nightSessionService.mealsOfDay(MON)[0].real.estado, 'comi');
    assert.equal((await run('trash.list', {})).length, 0);

    // Lo inferido se filtra y se marca "lo dejo"
    const mcp = createNexusMcpServer({ core });
    await mcp.callTool('nexus_infer', { date: MON, inference_type: 'exceso_comida', evidence: 'dijo "cené de más"', confidence: 0.6, operation: { kind: 'realidad', title: 'Cena de más', status: 'off_schedule' } }, { userMessage: 'cené de más' });
    const inferidas = await run('actionlog.list', { inferredOnly: true });
    assert.ok(inferidas.length >= 1);
    assert.ok(inferidas.every((e) => e.origin === 'INFERRED_LLM' || e.origin === 'INFERRED_RULE'));
    await run('actionlog.review', { id: inferidas[0].id, status: 'KEPT' });
    assert.equal((await run('actionlog.list', { inferredOnly: true }))[0].review_status, 'KEPT');
  });
});

test('H-29: deshacer, revisar y recuperar desde la app no dejan una entrada genérica extra', async () => {
  await withSealedWeek(async (core, run) => {
    await run('night.recordMeals', { date: MON, comidas: [{ momento: 'desayuno', estado: 'comi' }] });
    const meal = (await run('actionlog.list', {})).find((e) => e.operation_type === 'meal.record');
    await run('actionlog.undo', { id: meal.id });
    const [t] = await run('trash.list', {});
    await run('trash.restore', { id: t.id });
    const log = await run('actionlog.list', { limit: 300 });
    // La entrada genérica del despachador tiene como resumen el nombre de la operación
    const genericas = log.filter((e) => ['actionlog.undo', 'actionlog.review', 'trash.restore'].includes(e.summary));
    assert.deepEqual(genericas.map((e) => e.summary), []);
    assert.ok(log.some((e) => e.operation_type === 'action.undo'), 'queda la entrada propia del deshacer');
    assert.ok(log.some((e) => /^Recuperado de la papelera/.test(e.summary)), 'queda la entrada propia de recuperar');
  });
});
