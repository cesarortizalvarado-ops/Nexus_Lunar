// F-1 (C-1, C-2): comidas del día desde el menú sellado. Persona Demo 40 (FICTICIA).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createNexusCore } from '../../src/core/nexus-core.js';
import { createNexusMcpServer } from '../../src/integration/mcp/nexus-mcp-server.js';
import { localDateTimeToUtcIso } from '../../src/shared/clock.js';
import { seedDemo40Database } from '../../scripts/seed-demo-40.js';
import { mealRealityFields } from '../../src/domain/planning/meals.js';

const TZ = 'America/Mexico_City';
const W = '2026-12-06';
const MON = '2026-12-07';

async function withSealedWeek(fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-comidas-'));
  try {
    seedDemo40Database({ dataDir: dir, backupDir: path.join(dir, 'b') });
    let now = new Date(localDateTimeToUtcIso('2026-12-05', '21:00', TZ));
    const core = createNexusCore({ dataDir: dir, backupDir: path.join(dir, 'b'), timezone: TZ, nowFn: () => now });
    try {
      const run = async (operation_type, payload = {}) => {
        const r = await core.executeOperationAsync({ operation_type, payload, source: { actor_type: 'USER' } });
        assert.equal(r.success, true, `${operation_type}: ${JSON.stringify(r.errors)}`);
        return r.result;
      };
      await run('week.draft.build', { weekStart: W });
      await run('week.draft.approve', { weekStart: W });
      now = new Date(localDateTimeToUtcIso(MON, '21:00', TZ));
      await fn(core, run);
    } finally {
      core.shutdown();
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test('regla pura: cambiar por otra guarda la receta real y "no me gusta" cuenta como rechazo (C-2)', () => {
  const meal = { momento: 'cena', receta: 'receta.x', nombre: 'X', porcion: 1.2 };
  const comi = mealRealityFields(meal, { estado: 'comi' });
  assert.equal(comi.status, 'completed');
  assert.equal(comi.details.comida.receta_real, 'receta.x');
  assert.equal(comi.details.comida.porcion_real, 1.2);
  const cambie = mealRealityFields(meal, { estado: 'cambie', receta_real: 'receta.y', motivo: 'no_le_gusta' });
  assert.equal(cambie.details.receta_real, 'receta.y');
  assert.deepEqual(cambie.details.rechazo, { receta: 'receta.x', motivo: 'no_le_gusta' });
  assert.equal(mealRealityFields(meal, { estado: 'no_comi' }).details.comida.porcion_real, 0);
  assert.match(mealRealityFields(meal, { estado: 'cambie' }).error, /qué comiste/);
  assert.match(mealRealityFields(meal, { estado: 'tal_vez' }).error, /desconocido/);
});

test('F-1: "comí todo" registra las 5 comidas del menú sellado; luego se corrige una (C-1)', async () => {
  await withSealedWeek(async (core, run) => {
    const antes = await run('night.meals', { date: MON });
    assert.equal(antes.length, 5);
    assert.ok(antes.every((c) => c.real === null));
    const mcp = createNexusMcpServer({ core });
    const r = (await mcp.callTool('nexus_night_record_meals', { date: MON, todas: 'comi' }, { userMessage: 'Entrené completo y comí todo' })).result;
    assert.equal(r.registradas.length, 5);
    const despues = core.nightSessionService.mealsOfDay(MON);
    assert.ok(despues.every((c) => c.real?.estado === 'comi'));
    const log = core.actionLogService.list({ from: '2000-01-01', limit: 50 }).filter((e) => e.operation_type === 'meal.record');
    assert.equal(log.length, 5);
    assert.ok(log.every((e) => e.origin === 'USER_REQUEST'));

    // Corregir la cena: la cambió por otra receta (actualiza, no duplica)
    const otra = core.knowledgeLibraryService.listPieces().find((p) => p.tipo === 'receta' && p.id !== despues[4].receta).id;
    await run('night.recordMeals', { date: MON, comidas: [{ momento: 'cena', estado: 'cambie', receta_real: otra }] });
    const cena = core.nightSessionService.mealsOfDay(MON).find((c) => c.momento === 'cena');
    assert.equal(cena.real.estado, 'cambie');
    assert.equal(cena.real.receta_real, otra);
    const n = core.persistenceService.getDatabase().prepare("SELECT COUNT(*) AS n FROM reality_entries WHERE occurred_on = ? AND json_extract(details_json, '$.comida.momento') IS NOT NULL").get(MON).n;
    assert.equal(n, 5);
    // El contexto de la noche las trae para el formulario
    const ctx = core.nightSessionService.nightContext(MON);
    assert.equal(ctx.comidas.length, 5);
    assert.ok(ctx.recetas.length > 10);
  });
});
