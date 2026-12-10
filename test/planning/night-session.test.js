// Paso 9 (F1.10; R-12, R-14): sesión nocturna y ajustes del día siguiente.
// Persona Demo 40 (FICTICIA) en una carpeta temporal, con una semana aprobada
// de prueba (2026-12-06 a 2026-12-12): el sellado de planes es el paso 11.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createNexusCore } from '../../src/core/nexus-core.js';
import { createNexusMcpServer } from '../../src/integration/mcp/nexus-mcp-server.js';
import { seedDemo40Database } from '../../scripts/seed-demo-40.js';
import { applyDayAdjustments, rejectedRecipes, resolveTodayAdjustments, tomorrowAdjustments } from '../../src/domain/planning/night-rules.js';

const WEEK = '2026-12-06';
const MON = '2026-12-07';
const TUE = '2026-12-08';

function insertApprovedWeek(core) {
  const db = core.persistenceService.getDatabase();
  const at = '2026-12-05T21:00:00';
  db.prepare(`INSERT INTO week_plans (id, week_start, timezone, status, current_version, approved_version, approved_at, created_at, updated_at)
    VALUES ('plan-prueba', ?, 'America/Mexico_City', 'APPROVED', 1, 1, ?, ?, ?)`).run(WEEK, at, at, at);
  const items = [
    ['it-torso', 'exercise', 'Torso 1', `${MON}T18:00:00`, `${MON}T19:00:00`, 'IMPORTANT', { rutina: 'rutina.torso_1', rutina_semanal: 'rutina.semana_torso_pierna' }],
    ['it-renta', 'finance_action', 'Pagar renta', `${MON}T20:00:00`, `${MON}T20:30:00`, 'ESSENTIAL', {}],
    ['it-comida', 'meal', 'Pollo con brócoli cocido', `${MON}T14:00:00`, `${MON}T14:30:00`, 'IMPORTANT', { receta: 'receta.pollo_brocoli_cocido' }],
    ['it-pierna', 'exercise', 'Pierna 1', `${TUE}T18:00:00`, `${TUE}T19:00:00`, 'IMPORTANT', { rutina: 'rutina.pierna_1', rutina_semanal: 'rutina.semana_torso_pierna' }],
    ['it-lectura', 'habit', 'Lectura', `${TUE}T21:30:00`, `${TUE}T22:00:00`, 'COMPLEMENTARY', {}],
  ];
  const ins = db.prepare(`INSERT INTO week_items (id, week_plan_id, version, kind, title, starts_at, ends_at, priority_tier, flexibility, details_json)
    VALUES (?, 'plan-prueba', 1, ?, ?, ?, ?, ?, 'FLEXIBLE', ?)`);
  for (const [id, kind, title, s, e, tier, details] of items) ins.run(id, kind, title, s, e, tier, JSON.stringify(details));
  return () => db.prepare("SELECT id, title, starts_at, ends_at, details_json FROM week_items WHERE week_plan_id = 'plan-prueba' ORDER BY id").all().map((r) => ({ ...r }));
}

async function withDemo(fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-noche-'));
  const backupDir = path.join(dir, 'backups');
  try {
    seedDemo40Database({ dataDir: dir, backupDir });
    const core = createNexusCore({ dataDir: dir, backupDir });
    try {
      const snapshot = insertApprovedWeek(core);
      await fn(core, snapshot);
    } finally {
      core.shutdown();
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test('reglas — plan del día con ajustes, confirmación automática y rechazos (N-1, N-4, N-5)', () => {
  const items = [
    { id: 'a', kind: 'exercise', title: 'Pierna', starts_at: '2026-12-08T18:00:00', ends_at: '2026-12-08T19:00:00' },
    { id: 'b', kind: 'habit', title: 'Lectura', starts_at: '2026-12-08T21:30:00', ends_at: '2026-12-08T22:00:00' },
  ];
  const adjs = [
    { id: 'x', target_item_id: 'a', change_type: 'REPLACE', new_values: { title: 'Torso sin rodilla' }, status: 'PLANNED' },
    { id: 'y', target_item_id: 'a', change_type: 'SHORTEN', new_values: { ends_at: '2026-12-08T18:30:00' }, status: 'PLANNED' },
    { id: 'z', target_item_id: 'b', change_type: 'CANCEL', status: 'DISCARDED' },
  ];
  const plan = applyDayAdjustments(items, adjs);
  assert.equal(plan[0].title, 'Torso sin rodilla');
  assert.equal(plan[0].ends_at, '2026-12-08T18:30:00');
  assert.equal(plan[1].cancelado, false, 'lo descartado no cuenta');
  const res = resolveTodayAdjustments(adjs, { answers: { y: false }, realities: [{ item_id: 'a', status: 'completed' }] });
  assert.deepEqual(res.map((r) => [r.id, r.status, r.por]), [['x', 'CONFIRMED', 'automatico'], ['y', 'DISCARDED', 'respuesta']]);
  const rech = (fecha) => ({ occurred_on: fecha, details: { rechazo: { receta: 'receta.x', motivo: 'no_le_gusta' } } });
  assert.equal(rejectedRecipes([rech('2026-01-01'), rech('2026-01-08')]).length, 0);
  assert.equal(rejectedRecipes([rech('2026-01-01'), rech('2026-01-08'), rech('2026-01-15')])[0].veces, 3);
  assert.equal(rejectedRecipes([rech('a'), rech('b'), rech('c')], { alreadyDisliked: ['receta.x'] }).length, 0);
  // Dormir 4.5 h acorta el ejercicio de mañana a la mitad (N-3c)
  const corto = tomorrowAdjustments({ date: '2026-12-07', checkin: { sleep_hours: 4.5 }, tomorrowItems: [items[0]] });
  assert.equal(corto[0].change_type, 'SHORTEN');
  assert.equal(corto[0].new_values.minutos, 30);
});

test('"no fui al gym, me dolía la rodilla" — realidad pedida, molestia inferida y ajuste para mañana (F1.10)', async () => {
  await withDemo(async (core, snapshot) => {
    const antes = snapshot();
    const mcp = createNexusMcpServer({ core });
    // Lo que el asistente pediría al escuchar la frase (sin depender de Ollama)
    const ctx = await mcp.callTool('nexus_night_context', { date: MON });
    assert.ok(ctx.sin_registrar.includes('it-torso'));
    await mcp.callTool('nexus_night_record_reality', { date: MON, item_id: 'it-torso', status: 'missed_with_reason', reason: 'Me dolía la rodilla' });
    await mcp.callTool('nexus_infer', {
      date: MON, inference_type: 'molestia_fisica', evidence: 'no fui al gym, me dolía la rodilla', confidence: 0.8,
      operation: { kind: 'molestia', zona: 'rodilla', intensidad: 'media' },
    });
    const close = (await mcp.callTool('nexus_night_close', { date: MON })).result;

    const log = core.actionLogService.list({ from: `${MON}T00:00:00` });
    const reality = log.find((e) => e.operation_type === 'reality.record');
    assert.equal(reality.origin, 'USER_REQUEST');
    const molestia = log.find((e) => e.operation_type === 'checkin.molestia');
    assert.equal(molestia.origin, 'INFERRED_LLM');
    assert.equal(molestia.inference_type, 'molestia_fisica');
    assert.equal(molestia.evidence, 'no fui al gym, me dolía la rodilla');
    const db = core.persistenceService.getDatabase();
    assert.equal(db.prepare("SELECT status FROM reality_entries WHERE item_id = 'it-torso'").get().status, 'missed_with_reason');
    assert.deepEqual(JSON.parse(db.prepare('SELECT pain_notes FROM daily_checkins WHERE date = ?').get(MON).pain_notes)[0].zona, 'rodilla');

    // Ajuste planeado para mañana: la pierna cambia por algo que no carga la rodilla
    const knee = close.ajustes_para_manana.find((a) => a.tipo === 'REPLACE');
    assert.ok(knee, JSON.stringify(close));
    assert.match(knee.motivo, /rodilla/);
    const adj = db.prepare('SELECT * FROM day_adjustments WHERE id = ?').get(knee.id);
    assert.equal(adj.status, 'PLANNED');
    assert.equal(adj.origin, 'INFERRED_RULE');
    assert.equal(adj.target_item_id, 'it-pierna');
    const nuevo = JSON.parse(adj.new_values_json);
    assert.notEqual(nuevo.details.rutina, 'rutina.pierna_1');
    // El pago esencial que no se registró como hecho no pasa solo: no hay realidad "missed"
    assert.ok(close.sin_registrar.some((i) => i.id === 'it-renta'));
    assert.ok(close.para_decir.some((t) => /rodilla/.test(t)));

    // El plan del martes ya lo muestra aplicado; el plan aprobado queda intacto
    const martes = core.nightSessionService.nightContext(TUE);
    assert.equal(martes.bloques.find((b) => b.id === 'it-pierna').ajustes[0].estado, 'PLANNED');
    assert.deepEqual(snapshot(), antes, 'el plan aprobado nunca cambia');
  });
});

test('formulario sin IA — pago esencial a mañana, sueño corto, P7 y confirmación de ajustes (N-3, N-4, N-5)', async () => {
  await withDemo(async (core, snapshot) => {
    const antes = snapshot();
    const night = core.nightSessionService;
    const lunes = night.closeNightForm(MON, {
      bloques: [
        { item_id: 'it-torso', status: 'completed', actual_minutes: 60 },
        { item_id: 'it-renta', status: 'missed_with_reason', reason: 'Se me olvidó' },
        { item_id: 'it-comida', status: 'missed_with_reason', reason: 'No me gusta el brócoli', details: { rechazo: { receta: 'receta.pollo_brocoli_cocido', motivo: 'no_le_gusta' } } },
      ],
      registro: { sleep_hours: 4.5, mood: 3 },
    });
    const tipos = lunes.ajustes_para_manana.map((a) => a.tipo).sort();
    assert.deepEqual(tipos, ['ADD', 'SHORTEN']);
    const add = core.persistenceService.getDatabase().prepare("SELECT new_values_json FROM day_adjustments WHERE change_type = 'ADD'").get();
    assert.equal(JSON.parse(add.new_values_json).starts_at, `${TUE}T20:00:00`);
    // P7: la historia ya tenía 3 rechazos del brócoli → "no me gusta", inferido por regla
    assert.equal(lunes.gustos_aprendidos[0].receta, 'receta.pollo_brocoli_cocido');
    const perfil = JSON.parse(core.persistenceService.getDatabase().prepare("SELECT profile_json FROM specialized_spaces_profile WHERE id = 'default'").get().profile_json);
    assert.ok(perfil.dislikedRecipes.includes('receta.pollo_brocoli_cocido'));
    const gusto = core.actionLogService.list({ inferredOnly: true, inferenceType: 'no_le_gusta' })[0];
    assert.equal(gusto.origin, 'INFERRED_RULE');
    // El formulario registra como "directo"
    assert.ok(core.actionLogService.list({ origin: 'USER_DIRECT', entityType: 'reality_entry' }).length >= 3);

    // Martes: el plan del día trae el pago agregado y la sesión acortada
    const ctx = night.nightContext(TUE);
    assert.ok(ctx.bloques.some((b) => b.titulo === 'Pagar renta'));
    assert.equal(ctx.ajustes_por_confirmar.length, 2);
    const shorten = ctx.ajustes_por_confirmar.find((a) => a.tipo === 'SHORTEN');
    const addAdj = ctx.ajustes_por_confirmar.find((a) => a.tipo === 'ADD');
    // Pasó el pago (respuesta), la sesión no se registró → se descarta sola
    const martes = night.closeNightForm(TUE, { ajustes: { [addAdj.id]: true } });
    const estados = Object.fromEntries(martes.ajustes_resueltos.map((r) => [r.id, [r.status, r.por]]));
    assert.deepEqual(estados[addAdj.id], ['CONFIRMED', 'respuesta']);
    assert.deepEqual(estados[shorten.id], ['DISCARDED', 'automatico']);
    assert.deepEqual(snapshot(), antes, 'el plan aprobado nunca cambia');
  });
});

test('deshacer — un ajuste inferido y el "no me gusta" se pueden deshacer', async () => {
  await withDemo(async (core) => {
    const night = core.nightSessionService;
    night.closeNightForm(MON, { registro: { sleep_hours: 4 } });
    const log = core.actionLogService;
    const plan = log.list({ entityType: 'day_adjustment' }).find((e) => e.operation_type === 'adjustment.plan');
    log.undo(plan.action_id ?? plan.id);
    const db = core.persistenceService.getDatabase();
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM day_adjustments WHERE id = ?').get(plan.entity_id).n, 0);
    assert.equal(log.listTrash()[0].entity_type, 'day_adjustment');
    const gusto = log.list({ inferredOnly: true, inferenceType: 'no_le_gusta' })[0];
    log.undo(gusto.id);
    const perfil = JSON.parse(db.prepare("SELECT profile_json FROM specialized_spaces_profile WHERE id = 'default'").get().profile_json);
    assert.ok(!(perfil.dislikedRecipes ?? []).includes('receta.pollo_brocoli_cocido'));
  });
});

test('sin plan aprobado — el contexto lo dice y cerrar la noche lo explica', async () => {
  await withDemo(async (core) => {
    const ctx = core.nightSessionService.nightContext('2027-01-20');
    assert.equal(ctx.sin_plan, true);
    assert.throws(() => core.nightSessionService.closeNight('2027-01-20'), /No hay un plan aprobado/);
  });
});
