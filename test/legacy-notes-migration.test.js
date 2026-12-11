// Notas viejas (sueño y comidas en memory_records, ánimo en mood_entries) →
// registro del día y "lo que pasó". Solo datos ficticios.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createNexusCore } from '../src/core/nexus-core.js';
import { sleepFromMemory, mealFromMemory } from '../src/domain/personal/legacy-notes.js';

test('notas viejas — se leen sueño y comida con el formato que guardaban las pantallas', () => {
  const s = sleepFromMemory({ id: 'm1', summary: 'Sueño 2026-11-03: 6.5h (Buena)', content: 'Dormí 6.5 horas el 2026-11-03. Calidad: Buena. Nota: ficticia', context_json: JSON.stringify({ origin: 'MORNING_SLEEP', date: '2026-11-03', sleepHours: 6.5, sleepQuality: 'Buena' }) });
  assert.deepEqual(s, { memory_id: 'm1', date: '2026-11-03', sleep_hours: 6.5, sleep_quality: 4, nota: 'ficticia' });
  const c = mealFromMemory({ id: 'm2', summary: 'Comida 2026-11-03 (Cena): Tacos ficticios', content: 'Cena del 2026-11-03: Tacos ficticios (650 kcal).' });
  assert.equal(c.energia_kcal_estimada, 650);
  assert.equal(c.momento, 'Cena');
  assert.equal(mealFromMemory({ summary: 'Otra cosa' }), null);
});

test('notas viejas — el comando llena huecos, no reemplaza, deja bitácora y no repite', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nl-notas-viejas-'));
  const core = createNexusCore({ dataDir: dir, backupDir: path.join(dir, 'b'), timezone: 'America/Mexico_City', nowFn: () => new Date('2026-11-10T20:00:00Z') });
  try {
    core.memoryService.createMemory({ information_type: 'FACT', summary: 'Sueño 2026-11-03: 6.5h (Buena)', content: 'Dormí 6.5 horas el 2026-11-03. Calidad: Buena.', sensitivity: 'PERSONAL', context: { origin: 'MORNING_SLEEP', date: '2026-11-03', sleepHours: 6.5, sleepQuality: 'Buena' } });
    core.memoryService.createMemory({ information_type: 'FACT', summary: 'Sueño 2026-11-04: 5h', content: 'Registrado en check-in matutino (2026-11-04): 5 horas de sueño.', context: { origin: 'MORNING_SLEEP', date: '2026-11-04', sleepHours: 5 } });
    core.memoryService.createMemory({ information_type: 'FACT', summary: 'Comida 2026-11-03 (Cena): Tacos ficticios', content: 'Cena del 2026-11-03: Tacos ficticios (650 kcal).', sensitivity: 'PERSONAL' });
    // El 4 ya tiene sueño registrado en el lugar nuevo: no se reemplaza
    core.nightSessionService.recordCheckin('2026-11-04', { sleep_hours: 7 });

    const plan = core.legacyNotesMigrationService.preview();
    assert.equal(plan.checkins.length, 1);
    assert.deepEqual(plan.checkins[0].fields, { sleep_hours: 6.5, sleep_quality: 4 });
    assert.ok(plan.omitidos.some((o) => o.date === '2026-11-04' && o.field === 'sleep_hours'));
    assert.equal(plan.comidas.length, 1);

    const r = core.legacyNotesMigrationService.apply();
    assert.deepEqual(r, { registros_del_dia: 1, comidas: 1, omitidos: 1 });
    const dias = core.nightSessionService.listCheckins('2026-11-01', '2026-11-05');
    assert.equal(dias.find((d) => d.date === '2026-11-03').sleep_hours, 6.5);
    assert.equal(dias.find((d) => d.date === '2026-11-04').sleep_hours, 7, 'el dato nuevo se respeta');
    const comida = core.nightSessionService.foodLog('2026-11-01', '2026-11-05').find((c) => c.titulo === 'Tacos ficticios');
    assert.equal(comida.energia_kcal_estimada, 650);
    assert.ok(core.actionLogService.list({}).some((e) => e.origin === 'SYSTEM' && e.entity_type === 'daily_checkin'), 'queda en la bitácora');

    // Correrlo otra vez no duplica
    const again = core.legacyNotesMigrationService.preview();
    assert.equal(again.checkins.length, 0);
    assert.equal(again.comidas.length, 0);
  } finally {
    core.shutdown();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
