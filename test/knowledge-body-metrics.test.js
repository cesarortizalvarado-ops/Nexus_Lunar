// C2: IMC (OMS) y ritmo de cambio de peso con fecha meta. Datos ficticios.
import test from 'node:test';
import assert from 'node:assert/strict';
import { imc, paceBalance } from '../src/domain/knowledge/body-metrics.js';

test('IMC con su clase OMS', () => {
  assert.deepEqual(imc(70, 175), { valor: 22.9, clase: 'normal', fuente: 'OMS' });
  assert.equal(imc(90, 175).clase, 'sobrepeso');
  assert.equal(imc(50, 175).clase, 'bajo peso');
  assert.equal(imc(130, 175).clase, 'obesidad grado III');
  assert.equal(imc(null, 175), null);
});

test('ritmo: el déficit no pasa de 1 % del peso por semana', () => {
  const r = paceBalance({ balance: -1500, pesoKg: 70, hoy: '2026-03-29' });
  assert.equal(Math.round(r.balance), -770); // 0.7 kg × 7700 / 7
  assert.match(r.avisos[0], /se limitó a 770 kcal/);
  assert.equal(paceBalance({ balance: -500, pesoKg: 70, hoy: '2026-03-29' }).balance, -500, 'un déficit dentro del ritmo no cambia');
});

test('ritmo: con peso y fecha meta usa lo necesario, y si es muy rápido avisa cuándo llegarías', () => {
  const lento = paceBalance({ balance: -500, pesoKg: 90, metaKg: 85, fechaMeta: '2026-09-27', hoy: '2026-03-29' });
  assert.ok(lento.balance > -500 && lento.balance < 0, `${lento.balance}`);
  const rapido = paceBalance({ balance: -500, pesoKg: 90, metaKg: 85, fechaMeta: '2026-04-12', hoy: '2026-03-29' });
  assert.equal(Math.round(rapido.balance), -990);
  assert.match(rapido.avisos[0], /Para llegar a 85 kg el 2026-04-12 tendrías que bajar 2.5 kg por semana; lo recomendado es hasta 0.9 kg.*llegarías cerca del 2026-05-07/);
  const llegado = paceBalance({ balance: -500, pesoKg: 84.5, metaKg: 85, hoy: '2026-03-29' });
  assert.equal(llegado.balance, 0);
  assert.match(llegado.avisos[0], /Ya llegaste a tu peso meta/);
});
