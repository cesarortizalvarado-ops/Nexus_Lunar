// Paso 12 (F1.13; R-16, R-17): política de inferencias. Decisiones I-1 a I-6.
// Persona Demo 40 (FICTICIA) en una carpeta temporal.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createNexusMcpServer } from '../../src/integration/mcp/nexus-mcp-server.js';
import { policyForStats, statsByType } from '../../src/domain/actions/inference-policy.js';
import { MON, TUE, withDemo } from './helpers/approved-week.js';

test('regla pura — pocos casos aplica; 1 de 6 conservada pasa a solo mencionar (I-1)', () => {
  assert.equal(policyForStats({ kept: 1, undone: 4 }).modo, 'APPLY', 'con 5 casos todavía aprende');
  const seis = policyForStats({ kept: 1, undone: 5 });
  assert.equal(seis.modo, 'MENTION_ONLY');
  assert.equal(seis.tasa, 0.25);
  assert.equal(policyForStats({ kept: 3, undone: 3 }).modo, 'APPLY_AND_HIGHLIGHT');
  assert.equal(policyForStats({ kept: 6 }).modo, 'APPLY');
  const forzado = policyForStats({ kept: 1, undone: 5 }, undefined, 'APPLY');
  assert.equal(forzado.modo, 'APPLY');
  assert.equal(forzado.calculado, 'MENTION_ONLY');
  // I-6: las menciones no cuentan, salvo "sí, anótalo"
  const stats = statsByType([
    { inference_type: 'x', review_status: 'UNDONE' },
    { inference_type: 'x', policy_mode: 'MENTION_ONLY', mention_state: 'PENDING', review_status: 'UNREVIEWED' },
    { inference_type: 'x', policy_mode: 'MENTION_ONLY', mention_state: 'CONFIRMED', review_status: 'UNREVIEWED' },
  ]);
  assert.deepEqual(stats.x, { kept: 1, modified: 0, undone: 1 });
});

test('P12 — la 6.ª "se pasó en la cena" se aplica; al deshacerla, el tipo pasa a solo mencionar (F1.13)', async () => {
  await withDemo(async (core) => {
    const db = core.persistenceService.getDatabase();
    const mcp = createNexusMcpServer({ core });
    const antes = core.actionLogService.policyFor('exceso_comida');
    assert.equal(antes.casos, 5, 'Demo 40 trae 5 inferencias revisadas (4 deshechas y 1 conservada)');
    assert.equal(antes.modo, 'APPLY');

    const inferir = () => mcp.callTool('nexus_infer', {
      date: MON, inference_type: 'exceso_comida', evidence: 'cené tacos de más', confidence: 0.6,
      operation: { kind: 'realidad', title: 'Cena con exceso', status: 'completed', details: { exceso: true } },
    });
    const contar = () => db.prepare("SELECT COUNT(*) AS n FROM reality_entries WHERE details_json LIKE '%Cena con exceso%'").get().n;

    const sexta = (await inferir()).result;
    assert.ok(!sexta.mencionado, 'la sexta todavía se aplica');
    assert.equal(contar(), 1);
    core.actionLogService.undo(sexta.action_id);
    assert.equal(contar(), 0);

    const despues = core.actionLogService.policyFor('exceso_comida');
    assert.equal(despues.casos, 6);
    assert.equal(despues.modo, 'MENTION_ONLY', 'deshecha 5 de 6 veces');

    // La séptima ya no cambia datos: queda como mención
    const septima = (await inferir()).result;
    assert.equal(septima.mencionado, true);
    assert.equal(contar(), 0, 'solo mencionar no escribe');
    const entrada = core.actionLogService.get(septima.action_id);
    assert.equal(entrada.policy_mode, 'MENTION_ONLY');
    assert.equal(entrada.mention_state, 'PENDING');
    assert.equal(entrada.undoable, false);
    const ctx = core.nightSessionService.nightContext(core.clock.todayDate());
    assert.equal(ctx.menciones.length, 1);
    assert.equal(ctx.menciones[0].evidencia, 'cené tacos de más');

    // "Sí, anótalo": se registra como lo dijo el usuario y cuenta como conservada (I-6)
    await mcp.callTool('nexus_mention_resolve', { id: septima.action_id, confirm: true });
    assert.equal(contar(), 1);
    assert.equal(core.actionLogService.get(septima.action_id).mention_state, 'CONFIRMED');
    const aplicada = core.actionLogService.list({ from: '2000-01-01' }).find((e) => e.operation_type === 'reality.record' && e.summary.startsWith('Cena con exceso') && e.review_status !== 'UNDONE');
    assert.equal(aplicada.origin, 'USER_REQUEST');
    assert.equal(core.actionLogService.policyFor('exceso_comida').conservadas, 2);
    assert.equal(core.nightSessionService.nightContext(core.clock.todayDate()).menciones.length, 0);
  });
});

test('Ajustes — forzar un modo; las reglas de la noche respetan la política (I-4, I-5)', async () => {
  await withDemo(async (core) => {
    const db = core.persistenceService.getDatabase();
    const raw = (operation_type, payload) => core.executeOperationAsync({ operation_type, payload, source: { actor_type: 'USER' } });
    const run = async (operation_type, payload) => {
      const r = await raw(operation_type, payload);
      assert.equal(r.success, true, `${operation_type}: ${JSON.stringify(r.errors)}`);
      return r.result;
    };
    const tabla = await run('inference.override', { type: 'molestia_fisica', mode: 'MENTION_ONLY' });
    const fila = tabla.find((r) => r.tipo === 'molestia_fisica');
    assert.equal(fila.modo, 'MENTION_ONLY');
    assert.equal(fila.forzado, 'MENTION_ONLY');

    // Lunes: no fue al gym por la rodilla; la regla propondría cambiar el martes
    await run('night.recordReality', { date: MON, item_id: 'it-torso', status: 'missed_with_reason', reason: 'Me dolía la rodilla' });
    await run('night.addMolestia', { date: MON, zona: 'rodilla', intensidad: 'media' });
    const close = await run('night.close', { date: MON });
    const ajustesMartes = () => db.prepare("SELECT COUNT(*) AS n FROM day_adjustments WHERE target_item_id = 'it-pierna'").get().n;
    const knee = close.menciones.find((m) => /rodilla/.test(m.texto));
    assert.ok(knee, 'la regla de la rodilla solo se menciona');
    assert.equal(ajustesMartes(), 0, 'no cambió el plan del martes');
    assert.ok(close.para_decir.some((t) => /No lo cambié/.test(t)));

    await run('night.mention.confirm', { id: knee.action_id });
    assert.equal(ajustesMartes(), 1, '"sí, anótalo" lo aplica');
    const adj = db.prepare("SELECT origin FROM day_adjustments WHERE target_item_id = 'it-pierna'").get();
    assert.equal(adj.origin, 'USER_DIRECT');

    // Volver a automático
    const auto = await run('inference.override', { type: 'molestia_fisica', mode: 'AUTO' });
    assert.equal(auto.find((r) => r.tipo === 'molestia_fisica').forzado, null);
    assert.equal((await raw('inference.override', { type: 'inventado', mode: 'APPLY' })).success, false);
  });
});
