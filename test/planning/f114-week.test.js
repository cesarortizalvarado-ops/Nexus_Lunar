// F1.14: semana de prueba completa por la pantalla y el chat, con R-01 a R-19.
import test from 'node:test';
import assert from 'node:assert/strict';
import { semanaPrueba } from '../../scripts/semana-prueba-f114.js';

test('F1.14: la semana de prueba cumple R-01 a R-19 sin ninguna falla', async () => {
  const { res, resumen, bitacora } = await semanaPrueba({ fechaInforme: '2026-12-10' });
  const fallas = Object.entries(res).flatMap(([r, l]) => l.filter((c) => c.estado !== 'ok').map((c) => `${r}: ${c.texto} — ${c.evidencia}`));
  assert.deepEqual(fallas, []);
  assert.equal(resumen.requisitosOk.length, 19);
  assert.deepEqual(bitacora.filter((b) => b.startsWith('✖')), []);
  // H-46: aprobar por HTTP sin el token de la pantalla se rechaza
  assert.ok(res['R-03'].some((c) => /token/.test(c.texto) && c.estado === 'ok'));
});
