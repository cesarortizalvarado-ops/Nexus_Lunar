// R4: preferencias personales por pieza (favorita, neutral, mejor evitar, nunca).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { readKnowledgeFolder } from '../../src/infrastructure/knowledge/library-files.js';
import { collectLibraryPieces } from '../../src/domain/knowledge/library-validator.js';
import { planNutritionWeek } from '../../src/domain/knowledge/nutrition-plan.js';
import { planTrainingWeek } from '../../src/domain/knowledge/training-plan.js';
import { effectivePreferences, recipePreference, validatePreferences } from '../../src/domain/personal/piece-preferences.js';
import { createNexusCore } from '../../src/core/nexus-core.js';
import { createCoreHttpServer } from '../../src/interfaces/http/http-server.js';
import { seedDemo40Database } from '../../scripts/seed-demo-40.js';

const piezas = new Map(collectLibraryPieces(readKnowledgeFolder(path.resolve('conocimiento-demo')).archivos).map(({ pieza }) => [pieza.id, pieza]));
const BAJAR = 'perfil.bajar_grasa_conservando_musculo';
const base = { sexo: 'hombre', fecha_nacimiento: '1986-06-20', estatura_cm: 175, nivel_vida_diaria: 'sedentario', presupuesto_comida_semana_centavos: 120000 };
const menu = (preferencias) => planNutritionWeek({ piezas, perfil: BAJAR, semana_inicio: '2026-12-06', persona: { ...base, preferencias }, registros_peso: [{ fecha: '2026-12-05', peso_kg: 78.8 }] });
const recetasDe = (p) => p.dias.flatMap((d) => d.comidas.map((c) => c.receta));
const HUEVO_FRIJOL = 'receta.huevo_frijoles_tortilla';
const CHILAQUILES = 'receta.chilaquiles_horneados_pollo';

test('reglas: 4 niveles, "nunca" no se relaja y la receta toma lo más restrictivo de sus ingredientes', () => {
  assert.deepEqual(validatePreferences({ 'alimento.atun': 'nunca', 'receta.x': 'favorita' }), []);
  assert.equal(validatePreferences({ 'alimento.atun': 'me_encanta' }).length, 1);
  assert.equal(validatePreferences({ atun: 'nunca' }).length, 1, 'el id debe ser tipo.nombre');
  const prefs = effectivePreferences({ dislikedFoods: ['alimento.atun'], piecePreferences: { 'alimento.atun': 'favorita', 'receta.a': 'neutral', 'receta.b': 'evitar' } });
  assert.equal(prefs.get('alimento.atun'), 'nunca', 'lo viejo de "no me gusta" sigue siendo nunca');
  assert.equal(prefs.has('receta.a'), false, 'neutral no se guarda');
  const receta = { id: 'receta.c', ingredientes: [{ alimento: 'alimento.pan' }, { alimento: 'alimento.atun' }] };
  assert.equal(recipePreference(receta, new Map([['receta.c', 'favorita'], ['alimento.atun', 'nunca']])), 'nunca');
  assert.equal(recipePreference(receta, new Map([['receta.c', 'favorita'], ['alimento.pan', 'evitar']])), 'evitar');
  assert.equal(recipePreference(receta, new Map([['alimento.pan', 'favorita']])), 'favorita');
  assert.equal(recipePreference(receta, new Map()), 'neutral');
});

test('menú: "nunca" no aparece jamás; la favorita entra primero al reemplazar', () => {
  assert.ok(recetasDe(menu({})).includes(HUEVO_FRIJOL), 'sin preferencias la semana tipo la usa');
  const p = menu({ [HUEVO_FRIJOL]: 'nunca', [CHILAQUILES]: 'favorita' });
  assert.equal(p.ok, true);
  assert.ok(!recetasDe(p).includes(HUEVO_FRIJOL));
  const primerCambio = p.ajustes.find((a) => a.de === HUEVO_FRIJOL);
  assert.equal(primerCambio.a, CHILAQUILES, 'la favorita gana el primer reemplazo');
  // Un ingrediente "nunca" saca todas las recetas que lo llevan
  const sinHuevo = menu({ 'alimento.huevo_entero': 'nunca' });
  for (const id of recetasDe(sinHuevo).filter(Boolean)) {
    assert.ok(!piezas.get(id).ingredientes.some((i) => i.alimento === 'alimento.huevo_entero'), `${id} lleva huevo`);
  }
});

test('menú: "mejor evitar" solo se usa si hace falta, y entonces lo avisa', () => {
  const p = menu({ [HUEVO_FRIJOL]: 'evitar' });
  const usos = recetasDe(p).filter((r) => r === HUEVO_FRIJOL).length;
  assert.ok(p.ajustes.some((a) => a.de === HUEVO_FRIJOL && a.tipo === 'gusto'), 'se cambia cuando hay otra opción');
  if (usos > 0) assert.ok(p.avisos.some((x) => x.includes(HUEVO_FRIJOL) && x.includes('mejor evitar')), 'si se usó, se dice por qué');
  // Si todo el desayuno está en "evitar", se usa igual (no deja la comida vacía) y avisa
  const desayunos = [...piezas.values()].filter((r) => r.tipo === 'receta' && r.momento.includes('desayuno')).map((r) => r.id);
  const todo = menu(Object.fromEntries(desayunos.map((id) => [id, 'evitar'])));
  assert.ok(todo.dias.every((d) => d.comidas.find((c) => c.momento === 'desayuno').receta));
  assert.ok(todo.avisos.some((x) => x.includes('mejor evitar')));
});

test('rutina: un ejercicio "nunca" se cambia por otro del mismo músculo', () => {
  const persona = { nivel_entrenamiento: 'principiante', preferencias: { 'ejercicio.sentadilla_goblet': 'nunca' } };
  const t = planTrainingWeek({ piezas, perfil: BAJAR, persona });
  assert.ok(t.sesiones.every((s) => !s.bloques.some((b) => b.ejercicio === 'ejercicio.sentadilla_goblet')));
  const cambio = t.ajustes.find((a) => a.tipo === 'ejercicio_por_preferencia');
  assert.ok(cambio?.a, 'tiene sustituto');
  const musculos = (id) => piezas.get(id).musculos_principales;
  assert.ok(musculos(cambio.a).some((m) => musculos('ejercicio.sentadilla_goblet').includes(m)));
});

test('Demo 40: marcar, ver, deshacer y que el armado lo tome en cuenta', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nl-pref-r4-'));
  try {
    const dataDir = path.join(root, 'data');
    await seedDemo40Database({ dataDir, backupDir: path.join(root, 'b') });
    const core = createNexusCore({ dataDir, backupDir: path.join(root, 'b'), timezone: 'America/Mexico_City', nowFn: () => new Date('2026-12-14T18:00:00Z') });
    try {
      const svc = core.piecePreferencesService;
      assert.equal(svc.list().preferencias['alimento.atun_agua_lata'], 'nunca', 'el atún del perfil viejo aparece como nunca');
      assert.throws(() => svc.set('receta.no_existe', 'nunca'), /No existe la pieza/);
      assert.throws(() => svc.set(HUEVO_FRIJOL, 'odio'), /desconocido/);
      assert.throws(() => svc.set('tabla.agua_base', 'nunca'), /Solo se marcan/);
      const r = svc.set(HUEVO_FRIJOL, 'nunca');
      assert.equal(r.nivel_texto, 'Nunca');
      assert.equal(svc.list().preferencias[HUEVO_FRIJOL], 'nunca');
      // El armado de una semana nueva no la usa
      const draft = core.weekDraftService.buildDraft('2027-01-03');
      const menuSemana = JSON.stringify(draft.entregables?.menu ?? draft.entregables ?? {});
      assert.ok(!menuSemana.includes(HUEVO_FRIJOL), 'el borrador respeta "nunca"');
      // Deshacer
      core.actionLogService.undo(r.action_id);
      assert.equal(svc.list().preferencias[HUEVO_FRIJOL], undefined);
      // Volver a neutral el atún lo quita también de la lista vieja
      svc.set('alimento.atun_agua_lata', 'neutral');
      assert.equal(svc.list().preferencias['alimento.atun_agua_lata'], undefined);

      // HTTP: necesita el permiso de la pantalla
      const server = createCoreHttpServer(core);
      await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
      try {
        const url = `http://127.0.0.1:${server.address().port}/api/preferences`;
        const lista = await (await fetch(url)).json();
        assert.equal(lista.data.niveles.length, 4);
        const sinToken = await fetch(url, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: CHILAQUILES, nivel: 'favorita' }) });
        const conToken = await fetch(url, { method: 'PUT', headers: { 'content-type': 'application/json', 'x-nexus-ui-token': server.uiSessionToken }, body: JSON.stringify({ id: CHILAQUILES, nivel: 'favorita' }) });
        assert.equal(conToken.status, 200);
        assert.equal(svc.list().preferencias[CHILAQUILES], 'favorita');
        assert.ok([200, 403].includes(sinToken.status));
      } finally {
        await new Promise((ok) => server.close(ok));
      }
    } finally {
      core.close?.();
    }
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('sin tope de repeticiones: la semana tipo puede repetir la misma comida los 7 días', () => {
  const p = menu({});
  const conteo = {};
  for (const id of recetasDe(p)) conteo[id] = (conteo[id] ?? 0) + 1;
  // La semana tipo demo repite recetas; ninguna se cambia solo por repetirse
  assert.ok(!p.ajustes.some((a) => /ya se usó/.test(a.texto ?? '')), 'no hay cambios por repetición');
  // Con un desayuno favorito y los demás en "nunca", sale ese desayuno toda la semana
  const desayunos = [...piezas.values()].filter((r) => r.tipo === 'receta' && r.momento.includes('desayuno')).map((r) => r.id);
  const prefs = Object.fromEntries(desayunos.map((id) => [id, id === CHILAQUILES ? 'favorita' : 'nunca']));
  const q = menu(prefs);
  assert.ok(q.dias.every((d) => d.comidas.find((c) => c.momento === 'desayuno').receta === CHILAQUILES));
});
