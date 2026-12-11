import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readKnowledgeFolder } from '../src/infrastructure/knowledge/library-files.js';
import { validateKnowledgeLibraries } from '../src/domain/knowledge/library-validator.js';
import { FORMULA_REGISTRY, seriesPorGrupo, sumaComposicion } from '../src/domain/knowledge/formulas.js';

// Bibliotecas FICTICIAS de la prueba de punta a punta (docs/pruebas/DEMO40.md §4).
const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const demo = readKnowledgeFolder(path.join(repoRoot, 'conocimiento-demo'));
// R3: la demo vive en carpetas por área (general/, salud-fisica/, nutricion/, agenda/)
const content = (name) => demo.archivos.find((f) => f.archivo === name || f.archivo.endsWith(`/${name}`)).contenido;
const all = (name, key) => demo.archivos.filter((f) => f.archivo.endsWith(name)).flatMap((f) => f.contenido[key] ?? []);
const nutricion = content('nutricion.json');
const ejercicio = content('ejercicio.json');
const tablas = all('tablas.json', 'tablas');
const alimentos = new Map(nutricion.alimentos.map((a) => [a.id, a]));
const ejercicios = new Map(ejercicio.ejercicios.map((e) => [e.id, e]));
const rutinas = new Map(ejercicio.rutinas.map((r) => [r.id, r]));
const totals = (receta) => sumaComposicion({ ingredientes: receta.ingredientes, alimentos });

test('demo — la carpeta conocimiento-demo pasa el validador sin errores', () => {
  assert.deepEqual(demo.erroresLectura, []);
  const result = validateKnowledgeLibraries(demo.archivos);
  assert.deepEqual(result.errores, []);
  assert.ok(result.avisos.some((a) => a.regla === 'ficticio'));
  assert.ok(result.resumen.por_tipo.alimento >= 40);
  assert.ok(result.resumen.por_tipo.receta >= 21);
  assert.ok(result.resumen.por_tipo.ejercicio >= 16);
  assert.equal(result.resumen.por_tipo.musculo, 12);
  assert.equal(result.resumen.por_tipo.perfil_meta, 3);
});

test('demo — todas las fórmulas del registro están documentadas con casos de prueba', () => {
  const ids = all('formulas.json', 'formulas').map((f) => f.id).sort();
  assert.deepEqual(ids, Object.keys(FORMULA_REGISTRY).sort());
});

test('demo — tablas: las 11 de la lista de investigación más la de energía por kg', () => {
  const ids = new Set(tablas.map((t) => t.id));
  for (const id of [
    'tabla.proteina_g_por_kg', 'tabla.reparto_proteina_por_toma', 'tabla.fibra_por_energia', 'tabla.agua_base',
    'tabla.factor_vida_diaria', 'tabla.series_semanales_por_grupo', 'tabla.intensidad_por_objetivo',
    'tabla.frecuencia_y_recuperacion', 'tabla.ritmo_cambio_peso', 'tabla.balance_energia_por_objetivo',
    'tabla.piso_energia', 'tabla.energia_por_kg_cambio',
  ]) {
    assert.ok(ids.has(id), `falta ${id}`);
  }
});

test('demo — recetas: 5 momentos con 3 opciones o más, y la mezcla que piden los patrones', () => {
  const momentos = ['desayuno', 'colacion_manana', 'comida', 'colacion_tarde', 'cena'];
  for (const momento of momentos) {
    assert.ok(nutricion.recetas.filter((r) => r.momento.includes(momento)).length >= 3, momento);
  }
  const conTotales = nutricion.recetas.map((r) => ({ receta: r, t: totals(r) }));
  const altaProteina = conTotales.filter(({ t }) => (t.proteina_g / t.energia_kcal) * 100 >= 8);
  const baratas = conTotales.filter(({ t }) => t.dinero_centavos !== null && t.dinero_centavos < 2000);
  assert.ok(altaProteina.length >= 3, 'P5 necesita 3 recetas con mucha proteína por kcal');
  assert.ok(baratas.length >= 3, 'P6 necesita 3 recetas de menos de $20');
  assert.ok(nutricion.recetas.filter((r) => r.apta_preparar_domingo).length >= 6);
  assert.ok(nutricion.recetas.every((r) => r.porcion_escalable));
  assert.ok(nutricion.recetas.some((r) => r.id === 'receta.pollo_brocoli_cocido'), 'P7');
  assert.ok(nutricion.recetas.some((r) => r.ingredientes.some((i) => i.alimento === 'alimento.atun_agua_lata')));
});

test('demo — semana tipo: ninguna receta más de 3 veces por semana', () => {
  const semana = nutricion.semanas[0];
  const usos = {};
  for (const tipoDia of Object.values(semana.asignacion)) {
    for (const receta of Object.values(semana.dias_tipo[tipoDia])) usos[receta] = (usos[receta] ?? 0) + 1;
  }
  assert.equal(Object.keys(semana.asignacion).length, 7);
  assert.ok(Math.max(...Object.values(usos)) <= 3, JSON.stringify(usos));
});

test('demo — trampas a propósito: sin fibra, sin precio y conversión de crudo a cocido', () => {
  const receta = (id) => nutricion.recetas.find((r) => r.id === id);
  const quesadillas = totals(receta('receta.quesadillas_champinon_frijol'));
  assert.equal(quesadillas.fibra_g, null);
  assert.deepEqual(quesadillas.sin_datos, [{ alimento: 'alimento.champinon', magnitud: 'fibra_g' }]);
  const licuado = totals(receta('receta.licuado_proteina_platano'));
  assert.equal(licuado.dinero_centavos, null);
  assert.equal(typeof licuado.proteina_g, 'number');
  assert.ok(alimentos.get('alimento.arroz_blanco_crudo').factor_crudo_a_cocido > 1);
  assert.ok(alimentos.get('alimento.pechuga_pollo_cruda').factor_crudo_a_cocido < 1);
});

test('demo — la rutina sin rodilla no usa ejercicios con carga media o alta de rodilla', () => {
  const semana = rutinas.get('rutina.semana_sin_rodilla');
  for (const sesion of semana.sesiones) {
    for (const bloque of rutinas.get(sesion.rutina).bloques) {
      const carga = ejercicios.get(bloque.ejercicio).zonas_carga?.rodilla;
      assert.ok(carga === undefined || carga === 'baja', `${bloque.ejercicio} carga la rodilla (${carga})`);
    }
  }
  const conRodilla = [...ejercicios.values()].filter((e) => ['media', 'alta'].includes(e.zonas_carga?.rodilla));
  assert.ok(conRodilla.length >= 2, 'P8 necesita ejercicios que sí carguen la rodilla para excluirlos');
});

test('demo — las semanas A-B-A, torso-pierna y sin rodilla quedan dentro de la tabla de series', () => {
  const tabla = tablas.find((t) => t.id === 'tabla.series_semanales_por_grupo');
  const musculos = ejercicio.musculos;
  // H-6: la rutina alterna por dolor también se revisa. Solo se perdona el
  // músculo que ningún ejercicio de la biblioteca trabaja sin cargar la rodilla.
  const cargaRodilla = (e) => ['media', 'alta'].includes(e.zonas_carga?.rodilla);
  const sinRodillaPosible = (musculoId) =>
    [...ejercicios.values()].some((e) => e.musculos_principales.includes(musculoId) && !cargaRodilla(e));
  for (const id of ['rutina.semana_cuerpo_completo_aba', 'rutina.semana_torso_pierna', 'rutina.semana_sin_rodilla']) {
    const semana = rutinas.get(id);
    const series = seriesPorGrupo({ sesiones: semana.sesiones.map((s) => rutinas.get(s.rutina)), ejercicios });
    for (const musculo of musculos) {
      if (id === 'rutina.semana_sin_rodilla' && !sinRodillaPosible(musculo.id)) continue;
      const fila = tabla.filas.find((f) => f.tamano_musculo === musculo.tamano && f.nivel === 'principiante');
      const valor = series[musculo.id] ?? 0;
      assert.ok(valor >= fila.min && valor <= fila.max, `${id}: ${musculo.id} = ${valor}, rango ${fila.min}-${fila.max}`);
    }
  }
  const semanaSinRodilla = rutinas.get('rutina.semana_sin_rodilla');
  for (const s of semanaSinRodilla.sesiones) {
    for (const b of rutinas.get(s.rutina).bloques) assert.ok(!cargaRodilla(ejercicios.get(b.ejercicio)), b.ejercicio);
  }
});
