// Bloque D: los hábitos no avisan, los de un momento no ocupan hueco y todos se
// marcan en la noche.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { createNexusCore } from '../src/core/nexus-core.js';
import { collectHabitDemands } from '../src/application/planning/demand-sources/habits.js';

test('un hábito de un momento no aparta hueco; los demás sí', () => {
  const habits = [
    { id: 'a', name: 'Tomar agua', frequency: { type: 'DAILY' }, momentary: true },
    { id: 'b', name: 'Leer', frequency: { type: 'DAILY' }, momentary: false },
  ];
  assert.deepEqual(collectHabitDemands({ habits }).map((d) => d.id), ['habit:b']);
});

test('noche — lista de hábitos, marcar, deshacer y sin avisos', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nl-habitos-'));
  const core = createNexusCore({ dataDir: path.join(root, 'd'), backupDir: path.join(root, 'b'), timezone: 'America/Mexico_City', nowFn: () => new Date('2026-12-09T04:00:00Z') });
  try {
    const agua = core.habitService.createHabit({ name: 'Tomar agua', frequency: { type: 'DAILY' }, momentary: true, start_date: '2026-12-01' });
    assert.equal(core.habitService.getHabit(agua.id).momentary, true);
    const date = '2026-12-08';
    const night = core.nightSessionService;
    assert.deepEqual(night.nightContext(date).habitos, [{ id: agua.id, nombre: 'Tomar agua', de_un_momento: true, estado: null }]);

    const marca = night.markHabit(date, { habit_id: agua.id });
    assert.equal(night.nightContext(date).habitos[0].estado, 'COMPLETED');
    core.actionLogService.undo(marca.action_id);
    assert.equal(night.nightContext(date).habitos[0].estado, null);
    night.markHabit(date, { habit_id: agua.id, status: 'MISSED' });
    assert.equal(night.nightContext(date).habitos[0].estado, 'MISSED');
    assert.throws(() => night.markHabit(date, { habit_id: agua.id, status: 'quizá' }), /Marca desconocida/);

    const cambio = night.setHabitMomentary(agua.id, false);
    assert.equal(core.habitService.getHabit(agua.id).momentary, false);
    core.actionLogService.undo(cambio.action_id);
    assert.equal(core.habitService.getHabit(agua.id).momentary, true);

    const readiness = core.proactiveReadinessService.evaluateReadiness({ referenceDate: '2026-12-09' });
    assert.ok(!readiness.proactiveAlerts.some((a) => a.kind === 'habit_streak'));
  } finally {
    core.shutdown();
    fs.rmSync(root, { recursive: true, force: true });
  }
});
