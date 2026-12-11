// Fase B: un evento externo repetido (móvil o app del ecosistema) no se aplica dos veces.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createNexusCore } from '../src/core/nexus-core.js';
import { eventIdFor } from '../src/domain/integration/external-events.js';

test('eventIdFor — usa el id del evento o una huella estable del contenido', () => {
  assert.equal(eventIdFor('movil:x', { event_id: 'abc' }), 'movil:x:abc');
  const a = eventIdFor('movil:x', { type: 'mood_checkin', payload: { b: 1, a: 2 } });
  const b = eventIdFor('movil:x', { type: 'mood_checkin', payload: { a: 2, b: 1 } });
  assert.equal(a, b, 'mismo contenido en otro orden: mismo id');
  assert.notEqual(a, eventIdFor('movil:y', { type: 'mood_checkin', payload: { a: 2, b: 1 } }), 'otra fuente: otro id');
});

test('móvil y ecosistema — el mismo evento enviado dos veces se aplica una sola vez', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nl-idem-'));
  const core = createNexusCore({ dataDir: dir, backupDir: path.join(dir, 'b'), timezone: 'America/Mexico_City', nowFn: () => new Date('2026-12-08T19:00:00Z') });
  try {
    const tarea = { event_id: 'evt-001', type: 'create_task', payload: { title: 'Tarea ficticia de agente' } };
    const r1 = core.ecosystemHubService.pushEcosystemUpdate({ appId: 'agente_ficticio', updates: [tarea] });
    const r2 = core.ecosystemHubService.pushEcosystemUpdate({ appId: 'agente_ficticio', updates: [tarea] });
    assert.equal(r1.appliedCount, 1);
    assert.equal(r2.appliedCount, 0);
    assert.equal(r2.duplicateCount, 1);
    const tareas = core.taskService.listTasks({}).filter((t) => t.title === 'Tarea ficticia de agente');
    assert.equal(tareas.length, 1, 'una sola tarea');

    const animo = { type: 'mood_checkin', recordedAt: '2026-12-08T08:00:00Z', payload: { entry_date: '2026-12-08', mood_score: 4, energy_level: 3, stress_level: 2, mood_label: 'good' } };
    const m1 = core.syncBundleService.ingestMobileUpdates({ deviceId: 'tel-ficticio', updates: [animo, animo] });
    assert.equal(m1.appliedCount, 1);
    assert.equal(m1.duplicateCount, 1, 'repetido dentro del mismo envío');
    const m2 = core.syncBundleService.ingestMobileUpdates({ deviceId: 'tel-ficticio', updates: [animo] });
    assert.equal(m2.duplicateCount, 1, 'repetido en otro envío');
    assert.equal(core.externalEventsRepository.list({}).length, 2);
  } finally {
    core.shutdown();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
