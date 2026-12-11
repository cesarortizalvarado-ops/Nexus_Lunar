// H-4: los campos del perfil que usa la agenda se validan antes de guardar.
import test from 'node:test';
import assert from 'node:assert/strict';
import { validatePlanningFields } from '../../src/domain/personal/planning-profile-fields.js';

test('H-4 — perfil válido de planeación pasa', () => {
  assert.doesNotThrow(() => validatePlanningFields({
    dislikedFoods: ['alimento.atun'], dislikedRecipes: [], equipment: ['mancuerna'], allergies: [],
    weeklyFoodBudgetMinor: 120000,
    bodyGoalHistory: [{ from: '2026-08-02', profile: 'perfil.bajar_grasa' }, { from: '2026-10-04', profile: 'perfil.ganar_musculo' }],
    savingsRules: [{ name: 'Ahorro ficticio', amount: 500, frequency: 'weekly', weekday: 1 }],
  }));
  assert.doesNotThrow(() => validatePlanningFields({}), 'sin campos: nada que revisar');
});

test('H-4 — formatos equivocados se rechazan con el campo y el motivo', () => {
  const casos = [
    [{ dislikedFoods: 'atun' }, /dislikedFoods debe ser una lista/],
    [{ equipment: ['mancuerna', ''] }, /equipment\[1\]/],
    [{ weeklyFoodBudgetMinor: 1200.5 }, /centavos/],
    [{ bodyGoalHistory: [{ from: '2-8-2026', profile: 'perfil.x' }] }, /AAAA-MM-DD/],
    [{ bodyGoalHistory: [{ from: '2026-08-02', profile: 'a' }, { from: '2026-08-02', profile: 'b' }] }, /dos cambios el mismo día/],
    [{ savingsRules: [{ name: 'Ahorro', amount: 0 }] }, /monto mayor a 0/],
    [{ savingsRules: [{ name: 'Ahorro', amount: 100, frequency: 'monthly' }] }, /frecuencia semanal/],
    [{ savingsRules: [{ name: 'Ahorro', amount: 100, weekday: 9 }] }, /weekday/],
  ];
  for (const [perfil, msg] of casos) assert.throws(() => validatePlanningFields(perfil), msg, JSON.stringify(perfil));
});
