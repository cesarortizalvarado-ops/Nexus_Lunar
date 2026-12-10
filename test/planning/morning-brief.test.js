// Paso 10 (F1.11; R-13): resumen matutino. Lo calcula Nexus con reglas; la IA
// solo redacta y se revisa que no cambie cifras ni horas. Datos FICTICIOS.
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildMorningBrief, checkRedaction, numericTokens } from '../../src/domain/planning/morning-brief.js';
import { MON, TUE, withDemo } from './helpers/approved-week.js';

// Ollama simulado: devuelve lo que diga `reply(prompt)` como {texto}
function fakeOllama(reply) {
  const calls = [];
  const fetchFn = async (url, init = {}) => {
    const u = String(url);
    if (u.endsWith('/api/tags')) return new Response(JSON.stringify({ models: [{ name: 'demo:1b' }] }), { status: 200 });
    if (u.endsWith('/api/generate')) {
      const body = JSON.parse(init.body || '{}');
      calls.push(body.prompt);
      return new Response(JSON.stringify({ response: JSON.stringify({ texto: reply(body.prompt) }) }), { status: 200 });
    }
    return new Response('{}', { status: 404 });
  };
  return { calls, options: { ollamaEndpoint: 'http://127.0.0.1:11434', ollamaModel: 'demo:1b', fetchFn } };
}

const baseFromPrompt = (prompt) => prompt.split('Resumen base:\n')[1].split('\n\nDatos:')[0];

test('reglas — contenido, plantilla y revisión de cifras (M-1, M-2)', () => {
  const { facts, texto } = buildMorningBrief({
    date: '2026-12-08',
    items: [{ id: 'a', kind: 'exercise', title: 'Cuerpo completo C', starts_at: '2026-12-08T18:00:00', ends_at: '2026-12-08T19:00:00', ajustes: [{ change_type: 'REPLACE', reason: 'Te molesta la rodilla', status: 'PLANNED' }] }],
    acciones: [{ fecha: '2026-12-08', tipo: 'pago', titulo: 'Pagar Renta', monto_centavos: 600000 }, { fecha: '2026-12-09', tipo: 'pago', titulo: 'Otro día' }],
    carga: { isRelief: true, factor: 0.7, reasons: ['Dormiste 5.4 h en promedio.'] },
  });
  assert.equal(facts.dia, 'martes 8 de diciembre');
  assert.equal(facts.acciones.length, 1, 'solo lo de hoy');
  assert.match(texto, /18:00 a 19:00: Cuerpo completo C \(cambiado: Te molesta la rodilla\)/);
  assert.match(texto, /\$6,000/);
  assert.match(texto, /alivio \(carga al 70 %\)/);
  assert.deepEqual([...numericTokens('A las 18:00 pagas $6,000 y 7:30')].sort(), ['07:30', '18:00', '6000']);
  assert.equal(checkRedaction(texto, texto.replace('Buenos días.', '¡Hola!')).ok, true);
  const falta = checkRedaction(texto, texto.replace('18:00', 'la tarde'));
  assert.deepEqual(falta.faltan, ['18:00']);
  const sobra = checkRedaction(texto, `${texto}\nY a las 07:00 medita.`);
  assert.deepEqual(sobra.sobran, ['07:00']);
});

test('después de la noche de la rodilla, el martes ya sale con el cambio y su motivo (R-13, VISION §ajustes)', async () => {
  await withDemo(async (core) => {
    const night = core.nightSessionService;
    night.recordReality(MON, { item_id: 'it-torso', status: 'missed_with_reason', reason: 'Me dolía la rodilla' });
    night.addMolestia(MON, { zona: 'rodilla', intensidad: 'media' }, { origin: 'INFERRED_LLM', inference_type: 'molestia_fisica', confidence: 0.8, evidence: 'me dolía la rodilla' });
    night.closeNight(MON);

    const brief = await core.morningBriefService.morningBrief(TUE, { useAi: false });
    assert.equal(brief.modo, 'plantilla');
    const pierna = brief.datos.bloques.find((b) => b.id === 'it-pierna');
    assert.notEqual(pierna.titulo, 'Pierna 1');
    assert.equal(pierna.ajustes[0].etiqueta, 'cambiado');
    assert.match(pierna.ajustes[0].motivo, /rodilla/);
    assert.deepEqual(brief.datos.molestias.map((m) => m.zona), ['rodilla']);
    // De anoche quedaron sin registrar la renta y la comida
    assert.ok(brief.datos.pendientes_de_anoche.sin_registrar.includes('Pagar renta'));
    assert.match(brief.texto, /Ojo con: rodilla/);
  });
});

test('pago que pasó de ayer y ahorro del lunes aparecen en su día', async () => {
  await withDemo(async (core) => {
    const lunes = await core.morningBriefService.morningBrief(MON, { useAi: false });
    assert.ok(lunes.datos.acciones.some((a) => a.tipo === 'ahorro'), JSON.stringify(lunes.datos.acciones));
    core.nightSessionService.closeNightForm(MON, { bloques: [{ item_id: 'it-renta', status: 'missed_with_reason', reason: 'Se me olvidó' }] });
    const martes = await core.morningBriefService.morningBrief(TUE, { useAi: false });
    const renta = martes.datos.bloques.find((b) => b.titulo === 'Pagar renta');
    assert.equal(renta.inicio, '20:00');
    assert.equal(renta.ajustes[0].etiqueta, 'agregado');
  });
});

test('con IA simulada: mismas cifras que la plantilla; si inventa una hora, se usa la plantilla (F1.11)', async () => {
  const good = fakeOllama((prompt) => `¡Hola! ${baseFromPrompt(prompt).replace('Buenos días. ', '')}`);
  await withDemo(async (core) => {
    const brief = await core.morningBriefService.morningBrief(TUE, { useAi: true });
    assert.equal(good.calls.length, 1);
    assert.equal(brief.modo, 'ia');
    assert.notEqual(brief.texto, brief.plantilla);
    assert.deepEqual([...numericTokens(brief.texto)].sort(), [...numericTokens(brief.plantilla)].sort());
  }, good.options);

  const liar = fakeOllama((prompt) => `${baseFromPrompt(prompt)}\nY a las 07:15 sal a correr.`);
  await withDemo(async (core) => {
    const brief = await core.morningBriefService.morningBrief(TUE, { useAi: true });
    assert.equal(brief.modo, 'plantilla');
    assert.equal(brief.texto, brief.plantilla);
    assert.match(brief.motivo_plantilla, /sobran 07:15/);
  }, liar.options);
});

test('se guarda en el registro del día y solo se recalcula si algo cambió (M-3)', async () => {
  await withDemo(async (core) => {
    const first = await core.executeOperationAsync({ operation_type: 'morning.brief', payload: { date: TUE, useAi: false } });
    assert.equal(first.success, true, JSON.stringify(first.errors));
    assert.equal(first.result.desde_guardado, false);
    const db = core.persistenceService.getDatabase();
    assert.equal(JSON.parse(db.prepare('SELECT morning_brief_json FROM daily_checkins WHERE date = ?').get(TUE).morning_brief_json).hash, first.result.hash);
    const again = await core.executeOperationAsync({ operation_type: 'morning.brief', payload: { date: TUE, useAi: false } });
    assert.equal(again.result.desde_guardado, true);
    // Cambia algo de anoche → se recalcula
    core.nightSessionService.closeNightForm(MON, { registro: { sleep_hours: 4 } });
    const changed = await core.executeOperationAsync({ operation_type: 'morning.brief', payload: { date: TUE, useAi: false } });
    assert.equal(changed.result.desde_guardado, false);
    assert.notEqual(changed.result.hash, first.result.hash);
    const entry = core.actionLogService.list({ entityType: 'daily_checkin' }).find((e) => e.operation_type === 'morning.brief');
    assert.equal(entry.origin, 'ENGINE');
  });
});

test('semana de alivio de Demo 40 (P1) — el resumen lo dice con sus razones', async () => {
  await withDemo(async (core) => {
    const brief = await core.morningBriefService.morningBrief('2026-09-21', { useAi: false });
    assert.equal(brief.datos.alivio.carga_pct, 70);
    assert.match(brief.texto, /semana es de alivio/);
    assert.match(brief.texto, /5\.4 h/);
    assert.ok(brief.datos.bloques.length > 0, 'la semana sembrada tiene plan aprobado');
  });
});
