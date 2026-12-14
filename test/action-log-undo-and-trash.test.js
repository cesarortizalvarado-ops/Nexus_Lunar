// Paso 8 (F1.9; R-15, R-16, R-18): bitácora con origen, deshacer y papelera.
// Solo datos ficticios, en carpetas temporales.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createNexusCore } from '../src/core/nexus-core.js';
import { originFromSource, undoBlockers, validateActionEntry } from '../src/domain/actions/action-log-rules.js';
import { seedDemo40Database } from '../scripts/seed-demo-40.js';

const AI = { actor_type: 'AI_ASSISTANT', actor_id: 'asistente-demo' };
const auth = (scope) => ({ approved: true, authorized_by: 'usuario-demo', scope });

function withCore(fn) {
  return async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-bitacora-'));
    const core = createNexusCore({ dataDir: dir, backupDir: path.join(dir, 'backups') });
    try {
      await fn(core);
    } finally {
      core.shutdown();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  };
}

const db = (core) => core.persistenceService.getDatabase();

test('reglas — lo inferido exige tipo del catálogo y confianza; origen por defecto (L-4, L-5)', () => {
  const base = { operation_type: 'x', entity_type: 'task', summary: 'algo' };
  assert.deepEqual(validateActionEntry({ ...base, origin: 'USER_DIRECT' }), []);
  assert.equal(validateActionEntry({ ...base, origin: 'INFERRED_LLM', inference_type: 'adivinanza', confidence: 0.5 }).length, 1);
  assert.equal(validateActionEntry({ ...base, origin: 'INFERRED_LLM', inference_type: 'molestia_fisica' }).length, 1);
  assert.deepEqual(validateActionEntry({ ...base, origin: 'INFERRED_RULE', inference_type: 'ajuste_del_dia', confidence: 0.8 }), []);
  assert.equal(validateActionEntry({ ...base, origin: 'USER_DIRECT', inference_type: 'no_le_gusta' }).length, 1);
  assert.equal(originFromSource({ actor_type: 'USER' }), 'USER_DIRECT');
  assert.equal(originFromSource({ actor_type: 'AI_ASSISTANT' }), 'USER_REQUEST');
  assert.equal(originFromSource({ actor_type: 'AI_ASSISTANT' }, 'INFERRED_LLM'), 'INFERRED_LLM');
  const a = { id: 'a', entity_type: 'habit', entity_id: '1' };
  const later = [
    { id: 'b', entity_type: 'habit', entity_id: '1', review_status: 'UNREVIEWED' },
    { id: 'c', entity_type: 'habit', entity_id: '1', review_status: 'UNDONE' },
    { id: 'd', entity_type: 'habit', entity_id: '2', review_status: 'UNREVIEWED' },
  ];
  assert.deepEqual(undoBlockers(a, later).map((x) => x.id), ['b']);
});

test('hábito — se registra con su origen, se deshace en orden y la creación va a la papelera', withCore(async (core) => {
  const log = core.actionLogService;
  const created = await core.executeOperationAsync({
    operation_type: 'habits.create', source: AI, authorization: auth('habits.create'),
    payload: { name: 'Lectura demo', frequency: { type: 'DAILY' } },
  });
  assert.equal(created.success, true);
  const habitId = created.result.id;
  const original = db(core).prepare('SELECT * FROM nl_habits WHERE id = ?').get(habitId);
  const updated = await core.executeOperationAsync({ operation_type: 'habits.update', payload: { id: habitId, name: 'Lectura nocturna demo' } });
  assert.equal(updated.success, true);

  const entries = log.list({ entityType: 'habit' });
  const createEntry = entries.find((e) => e.operation_type === 'habit.create');
  const updateEntry = entries.find((e) => e.operation_type === 'habit.update');
  assert.equal(createEntry.origin, 'USER_REQUEST', 'pedido al asistente');
  assert.equal(updateEntry.origin, 'USER_DIRECT', 'hecho por el usuario');
  assert.equal(createEntry.undoable, true);
  assert.equal(updateEntry.undoable, true);

  // L-3: no se deshace la creación mientras el cambio posterior siga vigente
  assert.throws(() => log.undo(createEntry.id), /Deshaz primero/);

  log.undo(updateEntry.id);
  const afterUndo = db(core).prepare('SELECT * FROM nl_habits WHERE id = ?').get(habitId);
  assert.deepEqual({ ...afterUndo }, { ...original }, 'vuelve exactamente a como estaba');
  assert.equal(log.get(updateEntry.id).review_status, 'UNDONE');
  assert.throws(() => log.undo(updateEntry.id), /ya estaba deshecha/);

  const undone = log.undo(createEntry.id);
  assert.equal(db(core).prepare('SELECT COUNT(*) AS n FROM nl_habits WHERE id = ?').get(habitId).n, 0);
  const trash = log.listTrash();
  assert.equal(trash.length, 1);
  assert.equal(trash[0].id, undone.trash_item_id);

  log.restoreFromTrash(undone.trash_item_id);
  assert.deepEqual({ ...db(core).prepare('SELECT * FROM nl_habits WHERE id = ?').get(habitId) }, { ...original });
  assert.equal(log.listTrash().length, 0);
  assert.equal(log.list({ entityType: 'habit' }).filter((e) => e.undo_of).length, 2, 'cada deshacer queda anotado');
}));

test('inferido — se aplica marcado y filtrable; un tipo fuera del catálogo no guarda nada (R-16)', withCore(async (core) => {
  const ok = await core.executeOperationAsync({
    operation_type: 'tasks.create',
    context: { origin: 'INFERRED_LLM', inference: { type: 'molestia_fisica', confidence: 0.7, evidence: '"me duele la rodilla"' } },
    payload: { title: 'Revisar rodilla (demo)' },
  });
  assert.equal(ok.success, true);
  const bad = await core.executeOperationAsync({
    operation_type: 'tasks.create',
    context: { origin: 'INFERRED_LLM', inference: { type: 'corazonada', confidence: 0.9 } },
    payload: { title: 'No debe existir (demo)' },
  });
  assert.equal(bad.success, false);
  assert.match(bad.errors[0].description, /fuera del catálogo/);
  assert.equal(db(core).prepare("SELECT COUNT(*) AS n FROM personal_tasks WHERE title = 'No debe existir (demo)'").get().n, 0);

  await core.executeOperationAsync({ operation_type: 'tasks.create', payload: { title: 'Tarea directa (demo)' } });
  const inferred = core.actionLogService.list({ inferredOnly: true });
  assert.equal(inferred.length, 1);
  assert.equal(inferred[0].inference_type, 'molestia_fisica');
  assert.equal(inferred[0].evidence, '"me duele la rodilla"');
  assert.equal(inferred[0].origin_label, 'Lo infirió el asistente');

  const reviewed = core.actionLogService.review(inferred[0].id, 'KEPT');
  assert.equal(reviewed.review_status, 'KEPT');
  assert.equal(core.actionLogService.list({ inferredOnly: true, reviewStatus: 'UNREVIEWED' }).length, 0);

  // Tarea y fecha importante también se deshacen (L-2)
  const date = await core.executeOperationAsync({ operation_type: 'wellbeing.dates.create', payload: { title: 'Cumple ficticio', category: 'birthday', month: 3, day: 4 } });
  const dateEntry = core.actionLogService.list({ entityType: 'important_date' })[0];
  core.actionLogService.undo(dateEntry.id);
  assert.equal(db(core).prepare('SELECT COUNT(*) AS n FROM important_dates WHERE id = ?').get(date.result.id).n, 0);
  core.actionLogService.undo(inferred[0].id);
  assert.equal(db(core).prepare("SELECT COUNT(*) AS n FROM personal_tasks WHERE title = 'Revisar rodilla (demo)'").get().n, 0);
  assert.equal(core.actionLogService.listTrash().length, 2);
}));

test('registro del día, realidad y perfil — foto exacta antes y después; cambios por fuera bloquean', withCore(async (core) => {
  const log = core.actionLogService;
  const d = db(core);
  const at = '2026-12-01T22:00:00';
  log.record({ origin: 'USER_REQUEST', operation_type: 'checkin.upsert', entity_type: 'daily_checkin', entity_id: '2026-12-01', summary: 'Dormí 7 h' }, () => {
    d.prepare("INSERT INTO daily_checkins (date, sleep_hours, mood, origin, updated_at) VALUES ('2026-12-01', 7, 4, 'USER_REQUEST', ?)").run(at);
  });
  const rule = log.record({
    origin: 'INFERRED_RULE', inference_type: 'ajuste_del_dia', confidence: 0.6, evidence: 'regla demo',
    operation_type: 'checkin.upsert', entity_type: 'daily_checkin', entity_id: '2026-12-01', summary: 'Ánimo ajustado',
  }, () => {
    d.prepare("UPDATE daily_checkins SET mood = 2 WHERE date = '2026-12-01'").run();
  });
  log.undo(rule.action_id);
  assert.equal(d.prepare("SELECT mood FROM daily_checkins WHERE date = '2026-12-01'").get().mood, 4);

  // Realidad nueva → deshacer la manda a la papelera
  const reality = log.record({ origin: 'USER_REQUEST', operation_type: 'reality.record', entity_type: 'reality_entry', summary: 'Fui al súper' }, () => {
    d.prepare("INSERT INTO reality_entries (id, occurred_on, status, origin, recorded_at) VALUES ('real-demo-1', '2026-12-01', 'completed', 'USER_REQUEST', ?)").run(at);
    return { entity_id: 'real-demo-1' };
  });
  // Cambiada por fuera de la bitácora → no se deshace encima
  d.prepare("UPDATE reality_entries SET status = 'partial' WHERE id = 'real-demo-1'").run();
  assert.throws(() => log.undo(reality.action_id), /por fuera de la bitácora/);
  d.prepare("UPDATE reality_entries SET status = 'completed' WHERE id = 'real-demo-1'").run();
  log.undo(reality.action_id);
  assert.equal(d.prepare("SELECT COUNT(*) AS n FROM reality_entries WHERE id = 'real-demo-1'").get().n, 0);
  assert.equal(log.listTrash()[0].entity_type, 'reality_entry');

  // Gustos del perfil (P7): inferido, deshecho, vuelve al perfil anterior
  const perfilAntes = d.prepare("SELECT * FROM specialized_spaces_profile WHERE id = 'default'").get() ?? null;
  const gusto = log.record({
    origin: 'INFERRED_LLM', inference_type: 'no_le_gusta', confidence: 0.8, evidence: '"no me gusta el brócoli"',
    operation_type: 'profile.update', entity_type: 'personal_profile', entity_id: 'default', summary: 'No le gusta el brócoli',
  }, () => {
    d.prepare("INSERT OR REPLACE INTO specialized_spaces_profile (id, profile_json, updated_at) VALUES ('default', ?, ?)")
      .run(JSON.stringify({ alimentos_que_no_le_gustan: ['brócoli'] }), at);
  });
  log.undo(gusto.action_id);
  const perfilDespues = d.prepare("SELECT * FROM specialized_spaces_profile WHERE id = 'default'").get() ?? null;
  assert.deepEqual(perfilDespues ? { ...perfilDespues } : null, perfilAntes ? { ...perfilAntes } : null);
}));

test('lo que aún no se puede deshacer queda en la bitácora, a la vista (L-2)', withCore(async (core) => {
  const routine = await core.executeOperationAsync({ operation_type: 'routines.create', payload: { name: 'Rutina demo' } });
  assert.equal(routine.success, true, JSON.stringify(routine.errors));
  const entry = core.actionLogService.list().find((e) => e.operation_type === 'routine.create');
  assert.ok(entry, 'la rutina quedó en la bitácora');
  assert.equal(entry.undoable, false);
  assert.match(entry.undo_note, /aún no disponible/);
  assert.throws(() => core.actionLogService.undo(entry.id), /aún no disponible/);
}));

test('Demo 40 — las inferencias de P12 se leen con su estado y la historia no se deshace', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-demo40-bitacora-'));
  try {
    seedDemo40Database({ dataDir: dir, backupDir: path.join(dir, 'backups') });
    const core = createNexusCore({ dataDir: dir, backupDir: path.join(dir, 'backups') });
    try {
      const p12 = core.actionLogService.list({ inferredOnly: true, inferenceType: 'exceso_comida' });
      assert.equal(p12.length, 5);
      assert.equal(p12.filter((e) => e.review_status === 'UNDONE').length, 4);
      const kept = p12.find((e) => e.review_status === 'KEPT');
      assert.throws(() => core.actionLogService.undo(kept.id), /sin foto/);
    } finally {
      core.shutdown();
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
