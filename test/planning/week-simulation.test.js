// Paso 13 (T-1 a T-6): armado automático del sábado y simulador de semanas.
// Persona Demo 40 (FICTICIA) en carpetas temporales; reloj ficticio.
import test from 'node:test';
import assert from 'node:assert/strict';
import { autoBuildTarget } from '../../src/domain/planning/auto-build.js';
import { simular } from '../../scripts/simular-semana.js';
import { tomorrowAdjustments } from '../../src/domain/planning/night-rules.js';
import { buildMorningBrief } from '../../src/domain/planning/morning-brief.js';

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
    'La siguiente sesión que carga la rodilla', // H-24
    'El resumen menciona el mal sueño', // H-25
  ]) {
    assert.equal(estado(inicio), 'ok', inicio);
  }
  assert.ok(resumen.total >= 30);
  assert.match(markdown, /# Informe de simulación — semana 1/);
  assert.match(markdown, /falta construir/);
});

test('H-24: si mañana no hay ejercicio, la molestia ajusta la siguiente sesión de la semana', () => {
  const checkin = { pain_notes: JSON.stringify([{ zona: 'rodilla' }]) };
  const upcoming = [
    { id: 'jue', kind: 'exercise', title: 'Torso 2', starts_at: '2026-12-10T18:00:00', ends_at: '2026-12-10T19:00:00' },
    { id: 'vie', kind: 'exercise', title: 'Pierna 2', starts_at: '2026-12-11T18:00:00', ends_at: '2026-12-11T19:00:00' },
  ];
  const rep = (item) => (item.id === 'vie' ? { title: 'Cuerpo completo C sin rodilla', details: {} } : null);
  const out = tomorrowAdjustments({ date: '2026-12-08', checkin, tomorrowItems: [], upcomingItems: upcoming, replacementFor: rep });
  assert.equal(out.length, 1);
  assert.equal(out[0].target_item_id, 'vie');
  assert.match(out[0].reason, /el viernes Cuerpo completo C sin rodilla en lugar de Pierna 2/);
  // Ya ajustada: no se repite
  const again = tomorrowAdjustments({ date: '2026-12-09', checkin, tomorrowItems: [], upcomingItems: upcoming.slice(1), existing: [{ target_item_id: 'vie', change_type: 'REPLACE', status: 'PLANNED' }], replacementFor: rep });
  assert.equal(again.length, 0);
});

test('H-25: el resumen sugiere bajar la intensidad con poco sueño, sin cambiar el plan', () => {
  const items = [{ id: 'e', kind: 'exercise', title: 'Pierna 2', starts_at: '2026-12-11T18:00:00', ends_at: '2026-12-11T19:00:00' }];
  const corto = buildMorningBrief({ date: '2026-12-11', items, sueno: { horas: 5.2, umbral: 6 } });
  assert.match(corto.texto, /Dormiste 5\.2 h \(menos de 6 h\)\. Si te sientes cansado, baja la intensidad/);
  assert.equal(corto.facts.bloques[0].ajustes.length, 0);
  assert.doesNotMatch(buildMorningBrief({ date: '2026-12-11', items, sueno: { horas: 7, umbral: 6 } }).texto, /Dormiste/);
});

test('las dos semanas de prueba corren sin ❌: solo queda lo que falta construir (H-23 a H-26)', async () => {
  const { resultado, resumen } = await simular({ semanas: [1, 2], fecha: '2026-12-10' });
  const fallas = resultado.flatMap((s) => s.eventos.flatMap((e) => e.comprobaciones)).filter((c) => c.estado === 'falla');
  assert.deepEqual(fallas.map((c) => `${c.texto}: ${c.evidencia}`), []);
  assert.equal(resumen.falta, 0, 'F-1 a F-5 ya están construidas');
  assert.equal(resumen.ok, resumen.total);
});
