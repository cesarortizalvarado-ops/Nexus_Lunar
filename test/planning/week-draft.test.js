// Paso 11a (F1.12; R-01 a R-04, R-11): borrador semanal desde la base,
// ediciones por versiones, restricciones, aprobación con frase y sello.
// Datos FICTICIOS: Demo 40, semana del domingo 6 de diciembre de 2026.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import { seedDemo40Database } from '../../scripts/seed-demo-40.js';
import { createNexusCore } from '../../src/core/nexus-core.js';
import { createNexusMcpServer } from '../../src/integration/mcp/nexus-mcp-server.js';
import { addItem, isApprovalPhrase, moveItem, sealSnapshot } from '../../src/domain/planning/draft-edits.js';

const WEEK = '2026-12-06';
const TUE = '2026-12-08';
const WED = '2026-12-09';

async function withDemoDraft(fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-borrador-'));
  const backupDir = path.join(dir, 'backups');
  try {
    seedDemo40Database({ dataDir: dir, backupDir });
    const core = createNexusCore({ dataDir: dir, backupDir });
    try {
      await fn(core);
    } finally {
      core.shutdown();
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

async function op(core, operation_type, payload = {}, extra = {}) {
  const r = await core.executeOperationAsync({ operation_type, payload: { weekStart: WEEK, ...payload }, ...extra });
  return r;
}

async function ok(core, operation_type, payload = {}) {
  const r = await op(core, operation_type, payload);
  assert.equal(r.success, true, `${operation_type}: ${JSON.stringify(r.errors)}`);
  return r.result;
}

const real = (d) => d.bloques.filter((b) => !b.id.startsWith('fill-') && !b.id.startsWith('anchor-'));
const lecturaMartes = (d) => d.bloques.find((b) => b.kind === 'habit' && b.title === 'Lectura' && b.starts_at.startsWith(TUE));

test('reglas puras: mover pisa solo el relleno, frase de aprobación y sello estable', () => {
  const items = [
    { id: 'a', kind: 'habit', title: 'Lectura', starts_at: `${TUE}T21:30:00`, ends_at: `${TUE}T22:00:00` },
    { id: 'fill-leisure-x', kind: 'leisure', title: 'Libre', starts_at: `${TUE}T20:00:00`, ends_at: `${TUE}T21:30:00` },
    { id: 'b', kind: 'exercise', title: 'Pierna 1', starts_at: `${TUE}T18:00:00`, ends_at: `${TUE}T19:00:00` },
  ];
  const moved = moveItem(items, 'a', { start: '21:00' });
  assert.equal(moved.ok, true);
  assert.equal(moved.items.find((i) => i.id === 'a').starts_at, `${TUE}T21:00:00`);
  assert.equal(moved.items.find((i) => i.id === 'a').flexibility, 'FIXED');
  // el relleno se recorta, no desaparece entero
  assert.equal(moved.items.find((i) => i.id === 'fill-leisure-x-a').ends_at, `${TUE}T21:00:00`);
  const choque = moveItem(items, 'a', { start: '18:30' });
  assert.equal(choque.ok, false);
  assert.match(choque.motivo, /Pierna 1/);
  assert.equal(addItem(items, { id: 'n', title: 'Cine', date: TUE, start: '18:00', minutes: 60 }).ok, false);

  assert.equal(isApprovalPhrase('Sí, apruebo la semana'), true);
  assert.equal(isApprovalPhrase('séllalo'), true);
  assert.equal(isApprovalPhrase('todavía no apruebo, mueve la lectura'), false);
  assert.equal(isApprovalPhrase('mueve la lectura del martes a las 21:00'), false);

  const s1 = sealSnapshot({ weekStart: WEEK, version: 2, items, deliverables: { b: 1, a: 2 } });
  const s2 = sealSnapshot({ weekStart: WEEK, version: 2, items: [...items].reverse(), deliverables: { a: 2, b: 1 } });
  assert.equal(s1.hash, s2.hash);
  assert.match(s1.hash, /^[0-9a-f]{64}$/);
});

test('el borrador sale de la base con todas las áreas y sus entregables (S-1, S-6)', async () => {
  await withDemoDraft(async (core) => {
    // P7: la noche del sábado aprende que no le gusta el pollo con brócoli (3 rechazos en la historia)
    const noche = await ok(core, 'night.close', { date: '2026-12-05' });
    assert.ok(noche.gustos_aprendidos.some((g) => g.receta === 'receta.pollo_brocoli_cocido'));
    const d = await ok(core, 'week.draft.build');
    assert.equal(d.estado, 'DRAFT');
    assert.equal(d.version, 1);
    const kinds = new Set(real(d).map((b) => b.kind));
    for (const k of ['exercise', 'habit', 'task', 'meal_prep', 'finance_action']) assert.ok(kinds.has(k), `falta ${k}`);
    // H-18: la tarea Mezcla de la base llega al borrador
    assert.ok(real(d).some((b) => b.title.startsWith('Mezcla')));
    // Lectura diaria los 7 días (H-9/H-11) y entrenamiento con molestias leídas de la base
    assert.equal(real(d).filter((b) => b.title === 'Lectura').length, 7);
    assert.equal(real(d).filter((b) => b.kind === 'exercise').length, 4);
    // Entregables (R-11)
    assert.equal(d.entregables.menu.length, 7);
    assert.ok(d.entregables.lista_compras.length > 10);
    assert.equal(d.entregables.rutina.sesiones.length, 4);
    assert.ok(d.entregables.pagos_y_fechas.some((a) => a.fecha === '2026-12-07' && /CETES/.test(a.titulo)));
    assert.deepEqual(d.entregables.faltantes, []);
    // P7: el menú ya no trae la receta que no le gusta (leída del perfil)
    assert.ok(d.entregables.menu.every((dia) => dia.comidas.every((c) => c.receta !== 'receta.pollo_brocoli_cocido')));
  });
});

test('F1.12: "mueve la lectura del martes a las 21:00" crea la versión 2 y una restricción respeta lo fijado', async () => {
  await withDemoDraft(async (core) => {
    const v1 = await ok(core, 'week.draft.build');
    const lect = lecturaMartes(v1);
    const v2 = await ok(core, 'week.draft.move', { item_id: lect.id, start: '21:00' });
    assert.equal(v2.version, 2);
    assert.equal(lecturaMartes(v2).starts_at, `${TUE}T21:00:00`);
    assert.equal(v2.diferencias.cambiados.length, 1);
    assert.equal(v2.diferencias.cambiados[0].titulo, 'Lectura');
    // la versión 1 se conserva tal cual
    const again1 = await ok(core, 'week.draft.get', { version: 1 });
    assert.equal(lecturaMartes(again1).starts_at, lect.starts_at);

    // Choque explicado, sin crear versión
    const bad = await op(core, 'week.draft.move', { item_id: lect.id, start: '18:00' });
    assert.equal(bad.success, false);
    assert.match(bad.errors[0].description ?? bad.errors[0].message ?? '', /ocupa|Pierna/);
    assert.equal((await ok(core, 'week.draft.get')).version, 2);

    // Restricción: el miércoles nada después de las 20:00 → se reacomoda, lo fijado sigue
    const v3 = await ok(core, 'week.draft.constraint', { date: WED, after: '20:00' });
    assert.equal(v3.version, 3);
    const tarde = real(v3).filter((b) => b.starts_at.startsWith(WED) && b.starts_at.slice(11, 16) >= '20:00');
    assert.deepEqual(tarde, []);
    assert.equal(lecturaMartes(v3).starts_at, `${TUE}T21:00:00`);
    assert.equal(real(v3).filter((b) => b.title === 'Lectura').length, 7);
    assert.equal(v3.restricciones.length, 1);
  });
});

test('solo el usuario aprueba: el asistente necesita la frase real; luego el sello no se altera (S-4, S-5)', async () => {
  await withDemoDraft(async (core) => {
    const mcp = createNexusMcpServer({ core });
    const built = (await mcp.callTool('nexus_week_draft', { weekStart: WEEK, build: true })).result;
    const lect = lecturaMartes(built);
    const edited = (await mcp.callTool('nexus_week_draft_edit', { weekStart: WEEK, action: 'move', item_id: lect.id, start: '21:00' })).result;
    assert.equal(edited.version, 2);

    // Sin frase del usuario: rechazado
    await assert.rejects(
      mcp.callTool('nexus_week_approve', { weekStart: WEEK }, { userMessage: 'mueve la lectura del martes a las 21:00' }),
      /Solo tú apruebas/
    );
    assert.equal((await ok(core, 'week.draft.get')).estado, 'DRAFT');

    // Con la frase real: sella la versión 2
    const approved = (await mcp.callTool('nexus_week_approve', { weekStart: WEEK }, { userMessage: 'Se ve bien, apruebo la semana' })).result;
    assert.equal(approved.version, 2);
    assert.match(approved.sello, /^[0-9a-f]{64}$/);
    const check = await ok(core, 'week.seal.verify');
    assert.equal(check.ok, true);

    // Después del sello: ni ediciones ni rearmado
    const after = await op(core, 'week.draft.move', { item_id: lect.id, start: '20:00' });
    assert.equal(after.success, false);
    assert.equal((await op(core, 'week.draft.build')).success, false);

    // Ni siquiera escribiendo directo en la base (disparadores v25)
    const db = core.persistenceService.getDatabase();
    const plan = db.prepare('SELECT id FROM week_plans WHERE week_start = ?').get(WEEK);
    assert.throws(() => db.prepare("UPDATE week_items SET title = 'x' WHERE week_plan_id = ? AND version = 2").run(plan.id), /Plan sellado/);
    assert.throws(() => db.prepare('DELETE FROM week_items WHERE week_plan_id = ? AND version = 2').run(plan.id), /Plan sellado/);
    assert.throws(() => db.prepare("UPDATE week_plans SET status = 'DRAFT' WHERE id = ?").run(plan.id), /Plan sellado/);
    assert.throws(() => db.prepare("UPDATE week_plans SET sealed_hash = 'x' WHERE id = ?").run(plan.id), /Plan sellado/);
    assert.equal((await ok(core, 'week.seal.verify')).ok, true);

    // Las ediciones quedaron en la bitácora con su origen
    const log = core.actionLogService.list({ entityType: null, limit: 50 }).filter((e) => /week\.draft/.test(e.operation_type ?? e.action ?? ''));
    assert.ok(log.length >= 2);
  });
});

test('el plan sellado alimenta la noche y la mañana sin cambiar (3 capas)', async () => {
  await withDemoDraft(async (core) => {
    const v1 = await ok(core, 'week.draft.build');
    const lect = lecturaMartes(v1);
    await ok(core, 'week.draft.move', { item_id: lect.id, start: '21:00' });
    await ok(core, 'week.draft.approve');
    const sello = (await ok(core, 'week.seal.verify')).sello;

    // Noche del lunes: "no fui al gym, me dolía la rodilla"
    const ctx = await ok(core, 'night.context', { date: '2026-12-07' });
    const gym = ctx.bloques.find((b) => b.tipo === 'exercise');
    assert.ok(gym, 'la noche ve el ejercicio del plan sellado');
    await ok(core, 'night.recordReality', { date: '2026-12-07', item_id: gym.id, status: 'missed_with_reason', reason: 'Me dolía la rodilla' });
    await ok(core, 'night.addMolestia', { date: '2026-12-07', zona: 'rodilla', nota: 'Dolor al bajar escaleras' });
    await ok(core, 'night.close', { date: '2026-12-07' });

    // Mañana del martes: el plan del día trae la lectura a las 21:00 (capa aprobada)
    const brief = await ok(core, 'morning.brief.preview', { date: TUE });
    assert.ok(brief.texto.includes('21:00'));

    // La capa aprobada sigue idéntica
    const check = await ok(core, 'week.seal.verify');
    assert.equal(check.ok, true);
    assert.equal(check.sello, sello);
  });
});

test('la purga total del usuario sí puede borrar semanas selladas (única excepción)', async () => {
  await withDemoDraft(async (core) => {
    await ok(core, 'week.draft.build');
    await ok(core, 'week.draft.approve');
    const db = core.persistenceService.getDatabase();
    assert.ok(db.prepare("SELECT count(*) AS c FROM week_plans WHERE status IN ('APPROVED', 'CLOSED')").get().c > 1);
    const { PURGE_PHRASE } = await import('../../src/application/system/purge-service.js');
    assert.equal(core.purgeService.purgeAll({ confirm: true, phrase: PURGE_PHRASE }).purged, true);
    assert.equal(db.prepare('SELECT count(*) AS c FROM week_plans').get().c, 0);
    assert.equal(db.prepare('SELECT count(*) AS c FROM seal_maintenance').get().c, 0);
  });
});

test('H-21: el perfil de Demo 40 cumple el contrato de la app y la planeación lo lee', async () => {
  const { validatePersonalProfile } = await import('../../src/domain/personal/personal-profile-contract.js');
  const { planningProfile } = await import('../../src/domain/personal/planning-profile.js');
  // formato plano antiguo y formato de la app dan lo mismo
  const viejo = planningProfile({ sex: 'male', heightCm: 175, employments: [{ name: 'T', days: [1, 2], start: '07:00', end: '16:00' }] });
  const nuevo = planningProfile({
    biometrics: { sex: 'male', heightCm: 175 },
    employments: [{ title: 'T', workingHoursWindows: [{ dayOfWeek: 1, startHour: 7, endHour: 16 }, { dayOfWeek: 2, startHour: 7, endHour: 16 }] }],
  });
  assert.deepEqual(nuevo.work, viejo.work);
  assert.equal(nuevo.sex, 'male');
  assert.deepEqual(nuevo.workDays, [1, 2]);

  await withDemoDraft(async (core) => {
    const raw = core.nightRepository?.readProfile?.() ?? JSON.parse(core.persistenceService.getDatabase().prepare("SELECT profile_json FROM specialized_spaces_profile WHERE id = 'default'").get().profile_json);
    assert.doesNotThrow(() => validatePersonalProfile(raw));
    const d = await ok(core, 'week.draft.build');
    // el trabajo del perfil queda reservado de lunes a viernes de 07:00 a 16:00
    const lunes = d.bloques.filter((b) => b.starts_at.startsWith('2026-12-07') && b.kind === 'work');
    assert.ok(lunes.length > 0);
    assert.equal(lunes[0].starts_at.slice(11, 16), '07:00');
    assert.deepEqual(d.entregables.faltantes, []);
  });
});
