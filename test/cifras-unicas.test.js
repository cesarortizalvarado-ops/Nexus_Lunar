import test from 'node:test';
import assert from 'node:assert/strict';
import { upcomingPayments } from '../src/domain/finance/upcoming-payments.js';
import { createSpecializedSpacesService } from '../src/application/planning/specialized-spaces-service.js';

test('comprometido: solo lo que vence antes del próximo ingreso y lo vencido sin pagar', () => {
  const pagos = upcomingPayments({
    hoy: '2026-12-16', hasta: '2026-12-31',
    pagos_fijos: [
      { name: 'Renta', amount: 6000, frequency: 'monthly', dueDayOfMonth: 5 },
      { name: 'Internet', amount: 450, frequency: 'monthly', dueDayOfMonth: 20 },
    ],
    pagos_registrados: [{ commitmentName: 'Renta', periodKey: '2026-12', paidAt: '2026-12-05' }],
    pagos_unicos: [
      { description: 'Vencido', amount_minor: 100, due_date: '2026-12-01' },
      { description: 'Lejano', amount_minor: 900, due_date: '2027-03-01' },
    ],
  });
  assert.deepEqual(pagos.map((p) => [p.nombre, p.vencido]), [['Vencido', true], ['Internet', false]]);
});

test('peso: gana el dato más reciente entre el registro del día y el escrito a mano', () => {
  let state = { profile: { biometrics: { sex: 'male', birthDate: '1986-06-20', heightCm: 175, currentWeightKg: 82 } } };
  let weighIn = { date: '2026-12-10', kg: 79 };
  const service = createSpecializedSpacesService({
    repository: { loadState: () => structuredClone(state), saveState: (next) => { state = structuredClone(next); } },
    latestWeighIn: () => weighIn,
    today: () => '2026-12-16',
  });
  assert.deepEqual(service.getSnapshot().latestWeight, { kg: 79, date: '2026-12-10' });
  service.updateBiometricsSpace({ currentWeightKg: 78 });
  assert.deepEqual(service.getSnapshot().latestWeight, { kg: 78, date: '2026-12-16' });
  weighIn = { date: '2026-12-17', kg: 77.5 };
  assert.equal(service.getSnapshot().latestWeight.kg, 77.5);
});

test('deshacer un cambio de peso devuelve la fecha anterior, no la de hoy', () => {
  let state = { profile: { biometrics: { sex: 'male', birthDate: '1986-06-20', heightCm: 175, currentWeightKg: 82 } } };
  const service = createSpecializedSpacesService({
    repository: { loadState: () => structuredClone(state), saveState: (next) => { state = structuredClone(next); } },
    latestWeighIn: () => ({ date: '2026-12-05', kg: 79 }),
    today: () => '2026-12-16',
  });
  service.updateBiometricsSpace({ currentWeightKg: 78 });
  service.updateBiometricsSpace({ currentWeightKg: 82, weightRecordedOn: null });
  assert.deepEqual(service.getSnapshot().latestWeight, { kg: 79, date: '2026-12-05' });
});
