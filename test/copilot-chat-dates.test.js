// H-70 a H-72: el chat ya no calcula fechas ni pide lo que el usuario ya dijo. Solo datos ficticios.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createNexusCore } from '../src/core/nexus-core.js';
import { seedDemo40Database } from '../scripts/seed-demo-40.js';
import { chatCalendar, detectMolestia, resolveDayMention, resolveWeekRange } from '../src/domain/actions/chat-dates.js';
import { groundedReplyProblem } from '../src/integration/ai/copilot-chat-service.js';

const sabado = '2026-12-12';

test('H-72 — días con su fecha ya resueltos (reglas, sin IA)', () => {
  const r = (m) => resolveDayMention(m, sabado);
  assert.equal(r('¿Qué tengo el martes en la tarde?').fecha, '2026-12-15');
  assert.equal(r('¿Qué tengo el martes en la tarde?').franja.nombre, 'tarde');
  assert.equal(r('qué tengo mañana').fecha, '2026-12-13');
  assert.equal(r('¿qué hago en la mañana?').fecha, sabado, 'solo la franja: hoy');
  assert.equal(r('¿qué hago en la mañana?').franja.nombre, 'mañana');
  assert.equal(r('pasado mañana').fecha, '2026-12-14');
  assert.equal(r('qué hice el martes pasado').fecha, '2026-12-08');
  assert.equal(r('el sábado').fecha, sabado, 'el mismo día de la semana es hoy');
  assert.equal(r('dime algo'), null);
  const cal = chatCalendar(sabado);
  assert.equal(cal.hoy.dia, 'sábado 12 de diciembre');
  assert.equal(cal.proximos[2].dia, 'martes 15 de diciembre');
  assert.deepEqual(resolveWeekRange('pagos de la próxima semana', sabado), { desde: '2026-12-13', hasta: '2026-12-19', texto: 'la semana del domingo 13 de diciembre' });
  assert.equal(resolveWeekRange('¿Qué pagos tengo esta semana?', sabado).hasta, '2026-12-19', 'un sábado incluye la semana que empieza mañana');
});

test('H-71 — molestia dicha por el usuario: zona, intensidad y día de su frase', () => {
  assert.deepEqual(detectMolestia('Anota que hoy me dolió la rodilla un poco', sabado), { date: sabado, zona: 'rodilla', intensidad: 'baja', nota: 'Anota que hoy me dolió la rodilla un poco' });
  assert.equal(detectMolestia('me duele mucho la espalda baja', sabado).zona, 'espalda baja');
  assert.equal(detectMolestia('me duele mucho la espalda baja', sabado).intensidad, 'alta');
  assert.equal(detectMolestia('ayer me dolió el hombro derecho', sabado).date, '2026-12-11');
  assert.equal(detectMolestia('tengo dolor en el tobillo izquierdo', sabado).zona, 'tobillo izquierdo');
  assert.equal(detectMolestia('¿me duele la rodilla?', sabado), null, 'una pregunta no se registra');
  assert.equal(detectMolestia('ya no me duele la rodilla', sabado), null);
  assert.equal(detectMolestia('el lunes me duele la cabeza', sabado).date, sabado, 'nunca en un día futuro');
});

test('H-70 a H-72 — el chat contesta agenda y pagos con datos de Nexus y registra la molestia', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nl-chat-fechas-'));
  const dataDir = path.join(root, 'data');
  await seedDemo40Database({ dataDir, backupDir: path.join(root, 'b') });
  const core = createNexusCore({ dataDir, backupDir: path.join(root, 'b'), timezone: 'America/Mexico_City', nowFn: () => new Date('2026-12-06T02:00:00Z') });
  const run = (operation_type, payload) => core.executeOperationAsync({ operation_type, payload, source: { actor_type: 'USER', source_id: 'USER_UI' } });
  try {
    // Sin IA: así la prueba revisa lo determinista y no depende de Ollama
    await run('ai.config.update', { enabled: false, endpoint: 'http://127.0.0.1:9' });
    const hoy = '2026-12-05'; // sábado
    const ws = '2026-12-06';
    assert.ok((await run('week.draft.build', { weekStart: ws })).success);
    assert.ok((await run('finance.commitments.create', { description: 'Pago ficticio de prueba', amount: 300, currency: 'MXN', due_date: '2026-12-09' })).success);
    const chat = async (message) => {
      const r = await run('copilot.chat.send', { message, referenceDate: hoy });
      assert.ok(r.success, r.errors?.[0]?.description);
      return r.result;
    };

    // H-70: pagos de "esta semana" un sábado: incluye la semana que empieza mañana
    const pagos = await chat('¿Qué pagos tengo esta semana?');
    assert.match(pagos.assistantMessage.content, /Pagos y ahorro en los próximos 7 días/);
    assert.match(pagos.assistantMessage.content, /miércoles 9 de diciembre: Pagar Pago ficticio de prueba/);
    assert.match(pagos.assistantMessage.content, /Semana que empieza mañana \(2026-12-06\):\*\* borrador listo/);

    // H-72: "el martes en la tarde" es el martes 8, con lo del borrador en esa franja
    const martes = await chat('¿Qué tengo el martes en la tarde?');
    const draft = core.weekDraftService.getDraft(ws);
    const tarde = draft.bloques.filter((b) => b.starts_at.slice(0, 10) === '2026-12-08' && b.kind !== 'sleep' && b.starts_at.slice(11, 16) >= '12:00' && b.starts_at.slice(11, 16) < '19:00');
    assert.match(martes.assistantMessage.content, /Agenda del martes 8 de diciembre \(tarde, 12:00–19:00\)\*\* \(borrador todavía sin aprobar\)/);
    assert.ok(tarde.length > 0, 'hay algo en la tarde del martes en el borrador');
    for (const b of tarde) assert.ok(martes.assistantMessage.content.includes(b.title), `incluye "${b.title}"`);

    // H-71: la molestia se registra directo, pedida por el usuario y con deshacer
    const mol = await chat('Anota que hoy me dolió la rodilla un poco');
    assert.equal(mol.mode, 'deterministic_fast_parser');
    assert.match(mol.assistantMessage.content, /molestia baja en rodilla hoy/);
    const db = core.persistenceService.getDatabase();
    const ck = db.prepare('SELECT pain_notes FROM daily_checkins WHERE date = ?').get(hoy);
    assert.deepEqual(JSON.parse(ck.pain_notes).map((m) => [m.zona, m.intensidad]), [['rodilla', 'baja']]);
    const linea = db.prepare("SELECT origin, undoable, tool_name FROM action_log WHERE operation_type = 'checkin.molestia' ORDER BY rowid DESC LIMIT 1").get();
    assert.deepEqual({ ...linea }, { origin: 'USER_REQUEST', undoable: 1, tool_name: 'nexus_night_add_molestia' });
  } finally {
    core.shutdown();
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('H-72 — si la IA quita horas o fechas, o escribe una llamada a herramienta, se usa la respuesta de Nexus', () => {
  const deterministicReply = '**Agenda del martes 15 de diciembre (tarde)**:\n- 07:00–16:00 Trabajo principal\n- 13:00 (aviso) Pausa de 10 min\n- 18:00–19:00 Dentista';
  const dayAgenda = { fecha: '2026-12-15' };
  assert.match(groundedReplyProblem('El martes tienes dentista de 18:00 a 19:00.', { dayAgenda, deterministicReply }), /07:00, 13:00/);
  assert.equal(groundedReplyProblem('Trabajo 07:00–16:00, pausa 13:00 y dentista 18:00–19:00.', { dayAgenda, deterministicReply }), null);
  const datedActions = { acciones: [{ fecha: '2026-12-14' }, { fecha: '2026-12-17' }] };
  assert.match(groundedReplyProblem('El jueves 17 pagas la inscripción.', { datedActions }), /día 14/);
  assert.equal(groundedReplyProblem('El lunes 14 el ahorro y el jueves 17 la inscripción.', { datedActions }), null);
  assert.match(groundedReplyProblem('intégrate {"name": "nexus_get_unpaid_commitments", "arguments": {}}'), /llamada a herramienta/);
});
