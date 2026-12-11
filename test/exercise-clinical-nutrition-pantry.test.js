import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  calculateCaloriesBurned,
  validateExercise,
  STANDARD_EXERCISES,
} from '../src/domain/knowledge/exercise-library-contract.js';

import {
  evaluateRecipeClinicalSuitability,
  filterRecipesByClinicalContext,
} from '../src/application/knowledge/clinical-nutrition-filter.js';


test('EXERCISE: Cálculo determinista de gasto calórico según peso y METs', () => {
  const walk = STANDARD_EXERCISES.find((e) => e.id === 'ex-walk-brisk');
  assert.ok(walk);
  assert.doesNotThrow(() => validateExercise(walk));

  // Para 80 kg y 30 min de caminata rápida (METs 3.8):
  // (3.8 * 3.5 * 80 / 200) * 30 = 5.32 * 30 = 159.6 -> 160 kcal
  const kcalWalk = calculateCaloriesBurned(walk.mets, 80, 30);
  assert.equal(kcalWalk, 160);

  // Para 80 kg y 40 min de pesas (METs 5.0):
  // (5.0 * 3.5 * 80 / 200) * 40 = 7.0 * 40 = 280 kcal
  const kcalWeights = calculateCaloriesBurned(5.0, 80, 40);
  assert.equal(kcalWeights, 280);
});

test('CLINICAL NUTRITION: Filtrado determinista de recetas ante triglicéridos elevados', () => {
  const highCarbRecipe = {
    id: 'rec-pasta',
    name: 'Pasta con salsa dulce',
    macros: { proteinGrams: 15, carbsGrams: 75, fatGrams: 8 },
  };
  const lowCarbRecipe = {
    id: 'rec-omelette',
    name: 'Omelette con espinacas y pechuga',
    macros: { proteinGrams: 30, carbsGrams: 10, fatGrams: 12 },
  };

  const evalHighCarb = evaluateRecipeClinicalSuitability(highCarbRecipe, { triglyceridesHigh: true });
  assert.equal(evalHighCarb.suitable, false);
  assert.equal(evalHighCarb.violations.length, 1);
  assert.equal(evalHighCarb.violations[0].biomarker, 'triglycerides');

  const evalLowCarb = evaluateRecipeClinicalSuitability(lowCarbRecipe, { triglyceridesHigh: true });
  assert.equal(evalLowCarb.suitable, true);
  assert.equal(evalLowCarb.violations.length, 0);

  // Filtrado de lista
  const filtered = filterRecipesByClinicalContext([highCarbRecipe, lowCarbRecipe], {
    hasAlerts: true,
    evaluations: [{ marker: 'triglycerides', status: 'high' }],
  });
  assert.equal(filtered[0].suitable, false);
  assert.equal(filtered[1].suitable, true);
});
