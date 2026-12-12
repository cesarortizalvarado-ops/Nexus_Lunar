// Bloque C: horas de aprobación y publicación, aprobación automática y puesta
// al día al encender. Solo datos ficticios (Demo 40).

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createNexusCore } from '../../src/core/nexus-core.js';
import { dayDocuments } from '../../src/domain/integration/plan-documents.js';
import { applyFactoryDefaults } from '../../src/core/factory-defaults.js';
import { seedDemo40Database } from '../../scripts/seed-demo-40.js';
import { dueWeeks, duePeriods } from '../../src/domain/planning/plan-slots.js';

const local = (date, time) => ({ date, time, dow: new Date(`${date}T12:00:00Z`).getUTCDay() });

test('qué toca: la semana el sábado a las 23:00; quincena y mes el último día a las 23:00', () => {
  assert.deepEqual(dueWeeks(local('2026-12-12', '22:59')).map((w) => w.weekStart), ['2026-12-06']);
  assert.deepEqual(dueWeeks(local('2026-12-12', '23:00')).map((w) => w.weekStart), ['2026-12-06', '2026-12-13']);
  assert.deepEqual(dueWeeks(local('2026-12-12', '21:00'), { semana: '20:00' }).map((w) => w.weekStart), ['2026-12-06', '2026-12-13']);
  const fechas = (d, t) => duePeriods(local(d, t)).map((p) => `${p.tipo}:${p.fecha}`);
  assert.deepEqual(fechas('2026-12-15', '22:59'), ['quincena:2026-12-15', 'mes:2026-12-15']);
  assert.deepEqual(fechas('2026-12-15', '23:00'), ['quincena:2026-12-15', 'quincena:2026-12-16', 'mes:2026-12-15']);
  assert.deepEqual(fechas('2026-12-31', '23:00'), ['quincena:2026-12-31', 'quincena:2027-01-01', 'mes:2026-12-31', 'mes:2027-01-01']);
});

async function entorno(fn) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nl-horarios-'));
  const dataDir = path.join(root, 'data');
  const carpeta = path.join(root, 'Planes');
  fs.mkdirSync(carpeta);
  await seedDemo40Database({ dataDir, backupDir: path.join(root, 'b') });
  const abrir = (iso) => createNexusCore({ dataDir, backupDir: path.join(root, 'b'), timezone: 'America/Mexico_City', nowFn: () => new Date(iso) });
  try {
    await fn({ abrir, carpeta, planes: path.join(carpeta, 'NexusLunar', 'planes') });
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
}

test('sábado: antes de las 23:00 no aprueba; a las 23:00 sella, marca y publica una vez', () => entorno(async ({ abrir, carpeta, planes }) => {
  // Sábado 5 de diciembre, 22:00 en Ciudad de México
  let core = abrir('2026-12-06T04:00:00Z');
  core.bridgeService.setFolder(carpeta);
  const antes = await core.runScheduledTick();
  assert.deepEqual(antes.aprobadas, []);
  assert.equal(core.weekPlanRepository.findByWeekStart('2026-12-06').status, 'DRAFT');
  assert.ok(!fs.existsSync(path.join(planes, 'semanal', 'semana_2026-12-06.md')), 'los borradores no se publican');
  core.shutdown();

  core = abrir('2026-12-06T05:05:00Z');
  const despues = await core.runScheduledTick();
  assert.deepEqual(despues.aprobadas.map((a) => a.semana_inicio), ['2026-12-06']);
  const plan = core.weekPlanRepository.findByWeekStart('2026-12-06');
  assert.equal(plan.status, 'APPROVED');
  assert.equal(plan.approval_origin, 'AUTO');
  assert.equal(core.weekDraftService.verifySeal('2026-12-06').ok, true);
  assert.ok(core.actionLogService.list({}).some((e) => /aprobó automáticamente/.test(e.summary) && e.origin === 'ENGINE'));
  assert.match(fs.readFileSync(path.join(planes, 'semanal', 'semana_2026-12-06.md'), 'utf8'), /aprobado automáticamente/);
  assert.ok(fs.existsSync(path.join(planes, 'diario', '2026-12-12.md')));
  const otra = await core.runScheduledTick();
  assert.deepEqual(otra.aprobadas, []);
  assert.deepEqual(otra.publicado.escritos, [], 'nada se vuelve a publicar');
  const brief = await core.morningBriefService.morningBrief('2026-12-06', { useAi: false });
  assert.match(brief.texto, /se aprobó automáticamente/);
  // No existe una operación que la IA o la API puedan llamar
  const r = await core.executeOperationAsync({ operation_type: 'week.auto.approve', payload: {}, source: { actor_type: 'USER' } });
  assert.equal(r.success, false);
  core.shutdown();
}));

test('al encender tarde: aprueba la semana que corre y publica lo que faltó', () => entorno(async ({ abrir, carpeta, planes }) => {
  // Lunes 14 de diciembre, 10:00: la semana del 6 nunca se armó y la del 13 tampoco
  const core = abrir('2026-12-14T16:00:00Z');
  core.bridgeService.setFolder(carpeta);
  const r = await core.runScheduledTick();
  assert.deepEqual(r.aprobadas.map((a) => a.semana_inicio), ['2026-12-13'], 'solo la que corre, no las que ya pasaron');
  assert.ok(fs.existsSync(path.join(planes, 'diario', '2026-12-14.md')));
  assert.ok(fs.existsSync(path.join(planes, 'mensual', 'mes_2026-12.md')));
  assert.ok(fs.existsSync(path.join(planes, 'quincenal', 'quincena_2026-12-01.md')));
  assert.ok(!fs.existsSync(path.join(planes, 'quincenal', 'quincena_2026-12-16.md')));
  core.shutdown();
}));

test('las horas se cambian en Ajustes y se validan', () => entorno(async ({ abrir }) => {
  const core = abrir('2026-12-06T04:00:00Z');
  assert.deepEqual(core.planScheduleService.get(), { semana: '23:00', periodos: '23:00' });
  assert.equal(core.planScheduleService.set({ semana: '21:30' }).semana, '21:30');
  assert.throws(() => core.planScheduleService.set({ periodos: '25:00' }), /Hora inválida/);
  const r = await core.runScheduledTick();
  assert.deepEqual(r.aprobadas.map((a) => a.semana_inicio), ['2026-12-06'], 'con la hora en 21:30, a las 22:00 ya aprueba');
  core.shutdown();
}));

test('lo que espera respuesta vence sin aplicar nada: menciones a las 48 h, propuestas a los 7 días', () => entorno(async ({ abrir }) => {
  let core = abrir('2026-12-06T18:00:00Z');
  const chat = core.executeOperation({ operation_type: 'ai.router.get', payload: {}, source: { actor_type: 'USER' } });
  assert.equal(chat.success, false, 'el enrutador ya no existe');
  const db = core.persistenceService.getDatabase();
  db.prepare("INSERT INTO ai_operation_proposals (id, request_id, operation_type, target_entity, proposed_changes_json, explanation, authorization_status, created_at, updated_at) VALUES ('p-viejo', NULL, 'update_weight', 'spaces', '{}', 'ficticia', 'PROPOSED', ?, ?)")
    .run('2026-12-06T18:00:00.000Z', '2026-12-06T18:00:00.000Z');
  assert.equal(core.pendingExpiryService.run().propuestas, 0);
  core.shutdown();
  core = abrir('2026-12-14T19:00:00Z');
  assert.equal(core.pendingExpiryService.run().propuestas, 1);
  assert.equal(core.persistenceService.getDatabase().prepare("SELECT authorization_status AS s FROM ai_operation_proposals WHERE id = 'p-viejo'").get().s, 'REJECTED');
  assert.ok(core.actionLogService.list({}).some((e) => /Venció sin respuesta/.test(e.summary)));
  core.shutdown();
}));

test('encendido de fábrica: la IA y el respaldo a Drive, sin volver a encender lo que apagaste', () => entorno(async ({ abrir }) => {
  const core = abrir('2026-12-06T18:00:00Z');
  const config = core.ollamaRuntimeService.getConfig();
  if (config.source !== 'unconfigured') core.ollamaRuntimeService.updateConfig({ enabled: false });
  applyFactoryDefaults(core);
  assert.equal(core.driveBackupService.status().activo, true);
  core.driveBackupService.configure({ activo: false });
  core.ollamaRuntimeService.updateConfig({ enabled: false });
  assert.deepEqual(applyFactoryDefaults(core), []);
  assert.equal(core.driveBackupService.status().activo, false);
  assert.equal(core.ollamaRuntimeService.getConfig().enabled, false);
  core.shutdown();
}));

test('vencen también las menciones a las 48 h y los resultados de la noche a los 7 días', () => entorno(async ({ abrir }) => {
  const core = abrir('2026-12-14T19:00:00Z');
  const db = core.persistenceService.getDatabase();
  const mencion = (summary, occurredAt) => {
    const entry = core.actionLogService.recordToolAction({ toolName: 'prueba.mencion', summary, entityType: 'prueba', entityId: summary });
    const id = entry?.id ?? core.actionLogService.list({}).find((e) => e.summary === summary).id;
    db.prepare("UPDATE action_log SET policy_mode = 'MENTION_ONLY', mention_state = 'PENDING', occurred_at = ? WHERE id = ?").run(occurredAt, id);
    return id;
  };
  const vieja = mencion('mención ficticia vieja', '2026-12-12T18:00:00.000Z');
  const nueva = mencion('mención ficticia nueva', '2026-12-13T18:00:00.000Z');
  const trabajo = core.memoryService.createMemory({
    information_type: 'INTENTION', summary: 'Cola IA: ficticia', content: 'ficticia', sensitivity: 'INTERNAL',
    context: { origin: 'AI_QUEUE_JOB', title: 'ficticia', jobStatus: 'COMPLETED', completedAt: '2026-12-06T09:00:00.000Z' },
  });
  const antes = core.actionLogService.listMentions({ state: 'PENDING' }).length;
  const r = core.pendingExpiryService.run();
  assert.equal(r.trabajos, 1);
  assert.equal(core.memoryService.getMemory(trabajo.id).context.reviewStatus, 'EXPIRED');
  const quedan = core.actionLogService.listMentions({ state: 'PENDING' }).map((m) => m.id);
  assert.ok(!quedan.includes(vieja) && quedan.includes(nueva));
  assert.ok(antes - quedan.length >= 1);
  assert.equal(core.pendingExpiryService.run().trabajos, 0, 'no se repite');
  core.shutdown();
}));

test('cada sesión de ejercicio sale el día en que quedó en la agenda, no el que sugiere la biblioteca', () => {
  const allowed = new Set(['agenda.titulos', 'agenda.horarios', 'ejercicio.sesiones']);
  const items = [{ id: 'a', kind: 'exercise', title: 'Pierna ficticia', source_area: 'exercise', starts_at: '2026-12-14T20:00:00', ends_at: '2026-12-14T21:00:00' }];
  const entregables = { rutina: { sesiones: [{ dia: 'lunes', nombre: 'Torso ficticio', ejercicios: [] }, { dia: 'viernes', nombre: 'Pierna ficticia', ejercicios: [] }] } };
  const d = dayDocuments({ fecha: '2026-12-14', items, entregables, aprobacion: { fecha: '2026-12-12' }, allowed });
  const json = JSON.parse(d['diario/2026-12-14.json']);
  assert.deepEqual(json.ejercicio.map((s) => s.nombre), ['Pierna ficticia']);
});
