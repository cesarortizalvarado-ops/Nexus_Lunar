import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  FORMULA_REGISTRY,
  FORMULA_ERROR_REASONS,
  calibracionGasto,
  repeticionMaximaEstimada,
  tendenciaPeso,
  getFormula,
  kcalSesionMet,
  runFormula,
  seriesPorGrupo,
  sumaComposicion,
  tmbMifflinStJeor,
} from '../src/domain/knowledge/formulas.js';
import { calculateBmr } from '../src/domain/personal/personal-profile-contract.js';
import { calculateCaloriesBurned } from '../src/domain/knowledge/exercise-library-contract.js';

// Todas las piezas vienen de las plantillas FICTICIAS del protocolo.
const templatesDir = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
  'docs',
  'conocimiento',
  'plantillas'
);
const readTemplate = (name) => JSON.parse(fs.readFileSync(path.join(templatesDir, name), 'utf8'));
const formulasLib = readTemplate('formulas.ejemplo.json');
const nutricion = readTemplate('nutricion.ejemplo.json');
const ejercicio = readTemplate('ejercicio.ejemplo.json');

const byId = (list) => Object.fromEntries(list.map((item) => [item.id, item]));
const alimentos = byId(nutricion.alimentos);
const recetas = byId(nutricion.recetas);
const ejercicios = byId(ejercicio.ejercicios);
const rutinas = byId(ejercicio.rutinas);

// Un caso es "numérico" si sus entradas son valores sueltos y no referencias a piezas (p. ej. "receta.x").
const PIECE_REFERENCE = /^(alimento|receta|ejercicio|rutina|tabla|semana)\./;
const isPrimitive = (value) =>
  typeof value === 'number' || typeof value === 'boolean' || (typeof value === 'string' && !PIECE_REFERENCE.test(value));

function assertReason(fn, reason, field) {
  assert.throws(fn, (err) => {
    assert.equal(err.code, 'VALIDATION_ERROR');
    assert.equal(err.details?.reason, reason);
    if (field) assert.equal(err.field, field);
    return true;
  });
}

test('formulas — cada fórmula de la plantilla existe en el registro con el nombre de su implementación', () => {
  for (const formula of formulasLib.formulas) {
    const fn = getFormula(formula.id);
    const declaredName = formula.implementacion.split('#')[1];
    assert.equal(fn.name, declaredName, `${formula.id} declara ${declaredName}`);
  }
  // Las plantillas muestran solo algunas; conocimiento-demo/ documenta todas (ver knowledge-demo-libraries.test.js).
  assert.ok(Object.keys(FORMULA_REGISTRY).length >= formulasLib.formulas.length);
});

test('formulas — los casos de prueba numéricos de la plantilla se ejecutan solos', () => {
  let executed = 0;
  for (const formula of formulasLib.formulas) {
    for (const caso of formula.casos_prueba ?? []) {
      if (!Object.values(caso.entradas).every(isPrimitive)) continue; // los que usan piezas se prueban abajo
      const result = runFormula(formula.id, caso.entradas);
      const tolerance = caso.tolerancia ?? 1e-9;
      assert.ok(
        Math.abs(result - caso.esperado) <= tolerance,
        `${formula.id}: esperado ${caso.esperado}, obtenido ${result}`
      );
      executed += 1;
    }
  }
  assert.ok(executed >= 6, `se esperaban al menos 6 casos numéricos, se ejecutaron ${executed}`);
});

test('formulas — los totales de una receta se calculan desde sus ingredientes', () => {
  const caso = formulasLib.formulas.find((f) => f.id === 'formula.suma_composicion_v1').casos_prueba[0];
  const receta = recetas[caso.entradas.receta];
  const totales = sumaComposicion({ ingredientes: receta.ingredientes, alimentos });

  for (const [magnitud, esperado] of Object.entries(caso.esperado)) {
    assert.ok(Math.abs(totales[magnitud] - esperado) <= caso.tolerancia, `${magnitud}: ${totales[magnitud]}`);
  }
  assert.deepEqual(totales.sin_datos, []);

  // Día tipo A completo del recetario de ejemplo (sección 8.2 del protocolo).
  const dia = Object.values(nutricion.semanas[0].dias_tipo.A)
    .map((id) => sumaComposicion({ ingredientes: recetas[id].ingredientes, alimentos }))
    .reduce((acc, t) => ({
      energia_kcal: acc.energia_kcal + t.energia_kcal,
      proteina_g: acc.proteina_g + t.proteina_g,
      dinero_centavos: acc.dinero_centavos + t.dinero_centavos,
    }));
  assert.equal(Math.round(dia.energia_kcal), 1766);
  assert.equal(Math.round(dia.proteina_g * 10) / 10, 112.3);
  assert.equal(Math.round(dia.dinero_centavos), 7062);
});

test('formulas — sin dato no se supone: la magnitud queda en null y se reporta', () => {
  const alimentosIncompletos = {
    ...alimentos,
    'alimento.sin_fibra': { id: 'alimento.sin_fibra', por: '100_g', aporta: { energia_kcal: 100, proteina_g: 5, carbohidratos_g: 10, grasa_g: 2 } },
  };
  const totales = sumaComposicion({
    ingredientes: [
      { alimento: 'alimento.avena_hojuelas', g: 40 },
      { alimento: 'alimento.sin_fibra', g: 100 },
    ],
    alimentos: alimentosIncompletos,
  });
  assert.equal(totales.fibra_g, null);
  assert.equal(totales.dinero_centavos, null);
  assert.ok(totales.energia_kcal > 0);
  assert.deepEqual(
    totales.sin_datos.map((s) => s.magnitud).sort(),
    ['dinero_centavos', 'fibra_g']
  );

  assertReason(
    () => sumaComposicion({ ingredientes: [{ alimento: 'alimento.inventado', g: 10 }], alimentos }),
    FORMULA_ERROR_REASONS.REFERENCIA_INEXISTENTE,
    'ingredientes[0].alimento'
  );
  assertReason(
    () => tmbMifflinStJeor({ estatura_cm: 175, edad_anios: 40, sexo: 'hombre' }),
    FORMULA_ERROR_REASONS.SIN_DATOS,
    'peso_kg'
  );
  assertReason(() => runFormula('formula.no_existe_v1', {}), FORMULA_ERROR_REASONS.FORMULA_DESCONOCIDA);
});

test('formulas — series por grupo cuentan 1 al músculo principal y 0.5 al complementario', () => {
  const semana = rutinas['rutina.semana_cuerpo_completo_aba'];
  const sesiones = semana.sesiones.map((s) => rutinas[s.rutina]);
  const series = seriesPorGrupo({ sesiones, ejercicios });

  assert.equal(series['musculo.pecho'], 6);
  assert.equal(series['musculo.gluteos'], 18);
  assert.equal(series['musculo.cuadriceps'], 9);
  assert.equal(series['musculo.triceps'], 4.5);
});

test('formulas — kcal por sesión usan neto por defecto (decisión D-1)', () => {
  assert.equal(kcalSesionMet({ met: 5, peso_kg: 80, minutos: 50 }), 280);
  assert.equal(kcalSesionMet({ met: 5, peso_kg: 80, minutos: 50, modo: 'bruto' }), 350);
  assertReason(
    () => kcalSesionMet({ met: 5, peso_kg: 80, minutos: 50, modo: 'otro' }),
    FORMULA_ERROR_REASONS.VALOR_INVALIDO,
    'modo'
  );
});

test('formulas — la fórmula se escribe una vez y se recalcula con los datos de cada semana', () => {
  // Persona ficticia: el mismo cálculo da otro resultado cuando cambian peso y edad.
  const semana1 = calculateBmr(
    { birthDate: '1986-12-15', heightCm: 175, currentWeightKg: 80, sex: 'male' },
    '2026-12-06'
  );
  const semana2 = calculateBmr(
    { birthDate: '1986-12-15', heightCm: 175, currentWeightKg: 79, sex: 'male' },
    '2026-12-20'
  );
  assert.equal(semana1, 1703.75); // 80 kg, 39 años
  assert.equal(semana2, 1688.75); // 79 kg, 40 años: −10 kcal por el kg menos y −5 por el año más
});

test('formulas — las funciones existentes conservan su resultado al usar el registro', () => {
  assert.equal(calculateCaloriesBurned(5.0, 80, 50), 350); // sigue en bruto hasta conectar el motor nuevo
  assert.equal(calculateCaloriesBurned(3.8, 70, 30), Math.round((3.8 * 3.5 * 70 / 200) * 30));
  assert.equal(
    calculateBmr({ birthDate: '1996-05-15', heightCm: 178, currentWeightKg: 80, sex: 'male' }, '2026-05-15'),
    1767.5
  );
});

test('formulas — peso máximo estimado (Epley) solo con 1 a 12 repeticiones', () => {
  assert.ok(Math.abs(repeticionMaximaEstimada({ carga_kg: 40, repeticiones: 10 }) - 53.333) < 0.001);
  assert.equal(repeticionMaximaEstimada({ carga_kg: 60, repeticiones: 1 }), 60);
  assert.throws(
    () => repeticionMaximaEstimada({ carga_kg: 40, repeticiones: 15 }),
    (err) => err.details?.reason === FORMULA_ERROR_REASONS.VALOR_INVALIDO
  );
});

test('formulas — tendencia de peso usa solo la ventana y dice "sin datos" si está vacía', () => {
  const registros = [
    { fecha: '2026-10-17', peso_kg: 90 }, // fuera de la ventana (8 días antes)
    { fecha: '2026-10-18', peso_kg: 79.6 },
    { fecha: '2026-10-21', peso_kg: null }, // día sin pesarse
    { fecha: '2026-10-24', peso_kg: 79.4 },
    { fecha: '2026-10-25', peso_kg: 70 }, // después de la fecha de referencia
  ];
  assert.deepEqual(tendenciaPeso({ registros, fecha_referencia: '2026-10-24' }), {
    tendencia_kg: 79.5,
    registros_usados: 2,
    ventana_dias: 7,
  });
  assert.equal(tendenciaPeso({ registros, fecha_referencia: '2026-12-01' }).tendencia_kg, null);
  assert.throws(
    () => tendenciaPeso({ registros: [{ fecha: '24/10/2026', peso_kg: 79 }], fecha_referencia: '2026-10-24' }),
    (err) => err.details?.reason === FORMULA_ERROR_REASONS.VALOR_INVALIDO
  );
});

test('formulas — calibración del gasto: peso estable significa gasto igual a lo comido', () => {
  assert.equal(calibracionGasto({ consumo_promedio_kcal_dia: 1800, cambio_tendencia_kg: 0, dias: 21, kcal_por_kg: 7700 }), 1800);
  assert.equal(calibracionGasto({ consumo_promedio_kcal_dia: 2000, cambio_tendencia_kg: -0.6, dias: 14, kcal_por_kg: 7700 }), 2330);
  assert.throws(
    () => calibracionGasto({ consumo_promedio_kcal_dia: 2000, cambio_tendencia_kg: -0.6, dias: 14 }),
    (err) => err.details?.reason === FORMULA_ERROR_REASONS.SIN_DATOS
  );
});
