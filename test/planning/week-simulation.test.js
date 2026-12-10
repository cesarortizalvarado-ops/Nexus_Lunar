// Paso 13 (T-1 a T-6): armado automático del sábado y simulador de semanas.
// Persona Demo 40 (FICTICIA) en carpetas temporales; reloj ficticio.
import test from 'node:test';
import assert from 'node:assert/strict';
import { autoBuildTarget } from '../../src/domain/planning/auto-build.js';
import { simular } from '../../scripts/simular-semana.js';

test('regla pura del armado automático: sábado desde las 21:00 y rescate el domingo (T-6)', () => {
  assert.equal(autoBuildTarget({ date: '2026-12-05', time: '20:59', dow: 6 }), null);
  assert.equal(autoBuildTarget({ date: '2026-12-05', time: '21:00', dow: 6 }).weekStart, '2026-12-06');
  assert.equal(autoBuildTarget({ date: '2026-12-05', time: '23:30', dow: 6 }).weekStart, '2026-12-06');
  assert.equal(autoBuildTarget({ date: '2026-12-06', time: '10:00', dow: 0 }).weekStart, '2026-12-06', 'rescate del domingo');
  assert.equal(autoBuildTarget({ date: '2026-12-06', time: '10:00', dow: 0 }, { rescate_domingo: false }), null);
  assert.equal(autoBuildTarget({ date: '2026-12-07', time: '22:00', dow: 1 }), null);
});

test('la simulación de la semana 1 corre completa y lo ya construido sale ✅', async () => {
  const { resultado, resumen, markdown } = await simular({ semanas: [1], fecha: '2026-12-10' });
  assert.equal(resultado.length, 1);
  const todas = resultado[0].eventos.flatMap((e) => e.comprobaciones);
  // El simulador en sí no debe fallar: ninguna acción ni comprobación con error
  const rotas = todas.filter((c) => /^La acción falló|^Error al comprobar/.test(c.evidencia ?? ''));
  assert.deepEqual(rotas, []);
  const estado = (inicio) => todas.find((c) => c.texto.startsWith(inicio))?.estado;
  for (const inicio of [
    'El borrador se arma solo',
    'Hay 5 comidas',
    'Rutina de torso y pierna 4 días',
    'Ahorro CETES el lunes',
    'Ninguna receta con brócoli',
    'Se crea una versión nueva',
    'Al aprobar se sella',
    'El plan aprobado ya no cambia',
    'La realidad registra lo cumplido',
    'Nota de salud inferida',
    'Sin Ollama',
    'Gasto registrado',
    'Realidad de 120 min',
  ]) {
    assert.equal(estado(inicio), 'ok', inicio);
  }
  assert.ok(resumen.total >= 30);
  assert.match(markdown, /# Informe de simulación — semana 1/);
  assert.match(markdown, /falta construir/);
});
