import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { readKnowledgeFolder } from '../src/infrastructure/knowledge/library-files.js';
import { collectLibraryPieces } from '../src/domain/knowledge/library-validator.js';
import { ageOn, planNutritionWeek } from '../src/domain/knowledge/nutrition-plan.js';
import { lookupTableRow } from '../src/domain/knowledge/table-lookup.js';

// Bibliotecas FICTICIAS (conocimiento-demo) y persona ficticia Demo 40.
const piezas = new Map(
  collectLibraryPieces(readKnowledgeFolder(path.resolve('conocimiento-demo')).archivos).map(({ pieza }) => [pieza.id, pieza])
);
const BAJAR = 'perfil.bajar_grasa_conservando_musculo';
const GANAR = 'perfil.ganar_musculo';
const persona = {
  sexo: 'hombre',
  fecha_nacimiento: '1986-06-20',
  estatura_cm: 175,
  nivel_vida_diaria: 'sedentario',
  presupuesto_comida_semana_centavos: 120000,
  alimentos_no_gustan: ['alimento.atun_agua_lata'],
  recetas_no_gustan: ['receta.pollo_brocoli_cocido'], // aprendido de P7
};
const pesos = ['2026-11-29', '2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05'].map((fecha) => ({ fecha, peso_kg: 78.8 }));
const plan = (extra = {}) =>
  planNutritionWeek({ piezas, perfil: BAJAR, semana_inicio: '2026-12-06', persona, registros_peso: pesos, ...extra });
const meals = (p) => p.dias.flatMap((d) => d.comidas);

test('plan — buscar filas de tabla y edad a una fecha', () => {
  const proteina = piezas.get('tabla.proteina_g_por_kg');
  assert.equal(lookupTableRow(proteina, { edad_anios: 40, objetivo: 'ganar_musculo' }).min, 1.6);
  assert.equal(lookupTableRow(proteina, { edad_anios: 70, objetivo: 'ganar_musculo' }).min, 1.8);
  assert.equal(lookupTableRow(proteina, { edad_anios: 15, objetivo: 'ganar_musculo' }), null);
  assert.equal(ageOn('1986-06-20', '2026-06-19'), 39);
  assert.equal(ageOn('1986-06-20', '2026-06-20'), 40);
});

test('plan — metas de la semana con su origen rastreable', () => {
  const p = plan();
  assert.equal(p.ok, true);
  assert.equal(p.metas.peso_kg.valor, 78.8);
  assert.equal(p.metas.tmb_kcal.valor, 1686.75);
  assert.equal(p.metas.gasto_base_kcal.origen.fila.nivel_vida_diaria, 'sedentario');
  assert.ok(Math.abs(p.metas.proteina_g_dia.valor - 1.6 * 78.8) < 1e-9);
  assert.equal(p.metas.proteina_g_dia.origen.tabla, 'tabla.proteina_g_por_kg');
  assert.equal(p.metas.energia_kcal_dia.origen.balance_diario, -400);
  assert.equal(p.sesiones.length, 3, 'rutina A-B-A del perfil');
  for (const [nombre, meta] of Object.entries(p.metas)) assert.ok(meta.origen, `${nombre} sin origen`);
});

test('plan — P7: nada que no le guste', () => {
  const p = plan();
  const usadas = meals(p).map((c) => c.receta);
  assert.ok(!usadas.includes('receta.pollo_brocoli_cocido'));
  assert.ok(usadas.every((id) => !piezas.get(id).ingredientes.some((i) => i.alimento === 'alimento.atun_agua_lata')));
  assert.ok(p.ajustes.some((a) => a.tipo === 'gusto' && a.de === 'receta.pollo_brocoli_cocido'));
  assert.equal(meals(p).length, 35);
});

test('plan — P5 y D-2: cada día llega a la proteína cambiando recetas, y la energía queda en ±5 % (D-3)', () => {
  for (const perfil of [BAJAR, GANAR]) {
    const p = plan({ perfil });
    for (const dia of p.dias) {
      assert.equal(dia.libro.proteina_g.estado, 'ok', `${perfil} ${dia.dia} proteína`);
      assert.equal(dia.libro.energia_kcal.estado, 'ok', `${perfil} ${dia.dia} energía`);
    }
    assert.equal(p.semana.energia_kcal.estado, 'ok');
  }
  const cambios = plan().ajustes.filter((a) => a.tipo === 'cambio_receta_proteina');
  assert.ok(cambios.length > 0);
  assert.ok(cambios.every((a) => a.decision === 'D-2'));
});

test('plan — P13: ganar músculo sube la energía y usa torso y pierna 4 días', () => {
  const bajar = plan();
  const ganar = plan({ perfil: GANAR });
  assert.equal(ganar.sesiones.length, 4);
  assert.equal(ganar.metas.energia_kcal_dia.origen.balance_diario, 250);
  assert.ok(ganar.metas.energia_kcal_dia.valor - bajar.metas.energia_kcal_dia.valor > 600);
  assert.ok(meals(ganar).some((c) => c.porcion > 1), 'las porciones crecen para el superávit');
});

test('plan — P6: con poco presupuesto cambia a recetas más baratas sin romper proteína ni energía', () => {
  const holgado = plan();
  const presupuesto = 61000;
  const justo = plan({ persona: { ...persona, presupuesto_comida_semana_centavos: presupuesto } });
  assert.ok(holgado.semana.dinero_centavos.valor_conocido > presupuesto);
  assert.ok(justo.semana.dinero_centavos.valor_conocido <= presupuesto, String(justo.semana.dinero_centavos.valor_conocido));
  assert.ok(justo.ajustes.some((a) => a.tipo === 'cambio_receta_presupuesto'));
  for (const dia of justo.dias) {
    assert.equal(dia.libro.proteina_g.estado, 'ok');
    assert.equal(dia.libro.energia_kcal.estado, 'ok');
  }
  // Si el presupuesto es imposible, lo avisa en vez de quitar proteína
  const imposible = plan({ persona: { ...persona, presupuesto_comida_semana_centavos: 30000 } });
  assert.ok(imposible.avisos.some((a) => /se pasa del presupuesto/.test(a)));
  assert.ok(imposible.dias.every((d) => d.libro.proteina_g.estado === 'ok'));
});

test('plan — trampas: sin fibra y sin precio se reportan con su culpable', () => {
  const p = plan();
  const conQuesadillas = p.dias.filter((d) => d.comidas.some((c) => c.receta === 'receta.quesadillas_champinon_frijol'));
  for (const dia of conQuesadillas) {
    assert.equal(dia.libro.fibra_g.estado, 'sin_datos');
    assert.ok(p.sin_datos.some((s) => s.dato === `${dia.dia}.fibra_g` && /quesadillas/.test(s.motivo)));
  }
  if (meals(p).some((c) => c.receta === 'receta.licuado_proteina_platano')) {
    assert.equal(p.semana.dinero_centavos.estado, 'sin_datos');
    assert.ok(p.sin_datos.some((s) => s.dato === 'costo_semana' && /proteina_suero_polvo/.test(s.motivo)));
  }
});

test('plan — P14: sin pesos recientes usa el último real y lo marca; sin ningún peso no planea', () => {
  const viejos = [{ fecha: '2026-11-20', peso_kg: 79.1 }];
  const p = plan({ registros_peso: viejos });
  assert.equal(p.ok, true);
  assert.equal(p.metas.peso_kg.valor, 79.1);
  assert.equal(p.metas.peso_kg.origen.fecha, '2026-11-20');
  assert.ok(p.sin_datos.some((s) => s.dato === 'tendencia_peso'));
  const nada = plan({ registros_peso: [] });
  assert.equal(nada.ok, false);
  assert.equal(nada.sin_datos[0].dato, 'peso_kg');
});

test('plan — P4: la calibración reemplaza el gasto estimado solo con días suficientes', () => {
  const calibracion = { consumo_promedio_kcal_dia: 1840, cambio_tendencia_kg: 0, dias: 21, kcal_ejercicio_promedio_dia: 100 };
  const p = plan({ calibracion });
  assert.equal(p.metas.gasto_base_kcal.valor, 1740);
  assert.equal(p.metas.gasto_base_kcal.origen.formula, 'formula.calibracion_gasto_v1');
  assert.ok(p.ajustes.some((a) => a.tipo === 'calibracion_gasto'));
  assert.ok(p.metas.energia_kcal_dia.valor < plan().metas.energia_kcal_dia.valor);

  const pocos = plan({ calibracion: { ...calibracion, dias: 7 } });
  assert.equal(pocos.metas.gasto_base_kcal.origen.formula, 'formula.gasto_base_diario_v1');
  assert.ok(pocos.avisos.some((a) => /Calibración no aplicada/.test(a)));
});

test('plan — lista de compras: gramos crudos que suman el menú, piezas y rendimiento cocido', () => {
  const p = plan();
  const esperado = {};
  for (const c of meals(p)) {
    for (const ing of piezas.get(c.receta).ingredientes) esperado[ing.alimento] = (esperado[ing.alimento] ?? 0) + ing.g * c.porcion;
  }
  for (const item of p.lista_compras) assert.equal(item.gramos, Math.round(esperado[item.alimento]));
  const arroz = p.lista_compras.find((i) => i.alimento === 'alimento.arroz_blanco_crudo');
  if (arroz) assert.equal(arroz.rinde_cocido_g, Math.round(esperado['alimento.arroz_blanco_crudo'] * 2.8));
  const tortilla = p.lista_compras.find((i) => i.alimento === 'alimento.tortilla_maiz');
  assert.equal(tortilla.piezas, Math.ceil(esperado['alimento.tortilla_maiz'] / 30));
});

test('plan — mismo dato, mismo plan (determinista)', () => {
  assert.deepEqual(plan(), plan());
});

test('plan — H-62: si las porciones al máximo no alcanzan la energía, cambia a recetas con más energía sin perder proteína', () => {
  const pesos90 = pesos.map((p) => ({ ...p, peso_kg: 90 }));
  const p = plan({ perfil: GANAR, persona: { sexo: 'hombre', fecha_nacimiento: '1990-01-01', estatura_cm: 185, nivel_vida_diaria: 'moderado' }, registros_peso: pesos90 });
  const cambios = p.ajustes.filter((a) => a.tipo === 'cambio_receta_energia');
  assert.ok(cambios.length > 0, 'hubo cambios por energía');
  assert.ok(cambios.every((a) => /energía aun ajustando porciones/.test(a.texto) && !/receta\./.test(a.texto)));
  for (const d of p.dias) {
    assert.equal(d.libro.energia_kcal.estado, 'ok', `${d.dia} llega a la energía`);
    assert.equal(d.libro.proteina_g.estado, 'ok', `${d.dia} conserva la proteína`);
  }
});
