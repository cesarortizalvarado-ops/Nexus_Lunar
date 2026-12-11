import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { createNexusCore } from '../src/core/nexus-core.js';

function makeTempDirs() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nl-b05-test-'));
  return {
    root,
    dataDir: path.join(root, 'data'),
    backupDir: path.join(root, 'backups'),
    cleanup() {
      fs.rmSync(root, { recursive: true, force: true });
    },
  };
}

// H-49: B05.1 probaba la preagenda anterior (planning-engine), retirada; la agenda nueva se prueba en test/planning/.

test('B05.2 (DP-03) — Análisis adaptativo sin duplicados y separación estricta CANDIDATE -> PROPOSED -> ACCEPTED -> APPLIED', () => {
  const dirs = makeTempDirs();
  const core = createNexusCore({
    dataDir: dirs.dataDir,
    backupDir: dirs.backupDir,
    timezone: 'America/Mexico_City',
    nowFn: () => new Date('2026-11-24T18:00:00.000Z'),
  });

  try {
    // 1. Tarea con estimación de 30 min pero 2 ejecuciones reales de 75 y 85 min (promedio 80 min)
    const task = core.taskService.createTask({
      title: 'Compilar informe mensual',
      estimated_duration_minutes: 30,
    });
    for (const [start, end] of [
      ['2026-11-20T15:00:00.000Z', '2026-11-20T16:15:00.000Z'],
      ['2026-11-22T15:00:00.000Z', '2026-11-22T16:25:00.000Z'],
    ]) {
      const ex = core.executionService.startExecution({ related_entity_type: 'task', related_entity_id: task.id, started_at: start });
      const s = core.workSessionService.startSession({ execution_id: ex.id, started_at: start });
      core.workSessionService.endSession(s.id, { ended_at: end });
      core.executionService.completeExecution(ex.id);
    }

    // 2. Obstáculo recurrente y proyecto estancado
    core.observationService.createObservation({ related_entity_type: 'task', related_entity_id: task.id, content: 'Interrupción por ruido externo' });
    core.observationService.createObservation({ related_entity_type: 'task', related_entity_id: task.id, content: 'Interrupción por ruido externo' });

    const stalledProj = core.projectService.createProject({ name: 'Proyecto Detenido', status: 'ACTIVE' });
    core.taskService.createTask({ project_id: stalledProj.id, title: 'Tarea bloqueada', status: 'BLOCKED' });

    // 3. Ejecutar identifyPatterns dos veces seguidas -> deduplicación estricta (cero duplicados CANDIDATE)
    const firstPass = core.adaptiveAnalysisService.identifyPatterns();
    const secondPass = core.adaptiveAnalysisService.identifyPatterns();
    assert.equal(firstPass.length, secondPass.length);
    assert.equal(core.adaptiveAnalysisService.listObservations().length, firstPass.length);

    const obsTypes = new Set(firstPass.map(o => o.observation_type));
    assert.ok(obsTypes.has('DURATION_DEVIATION'));
    assert.ok(obsTypes.has('RECURRING_OBSTACLE'));
    assert.ok(obsTypes.has('STALLED_PROJECT'));

    // 4. Generar sugerencias dos veces -> deduplicación estricta
    const sugs1 = core.adaptiveAnalysisService.generateAdaptationSuggestions();
    const sugs2 = core.adaptiveAnalysisService.generateAdaptationSuggestions();
    assert.equal(sugs1.length, sugs2.length);

    const durSug = sugs1.find(s => s.suggestion_type === 'ADJUST_ESTIMATED_DURATION');
    assert.ok(durSug);
    assert.equal(durSug.status, 'PROPOSED');
    assert.equal(durSug.proposed_change.suggested_value, 80);

    // 5. Intentar applySuggestion antes de aceptar debe fallar (DP-03)
    assert.throws(
      () => core.adaptiveAnalysisService.applySuggestion(durSug.id, { authorizedBy: 'dante' }),
      err => err.code === 'CONFLICT'
    );

    // 6. Aceptar sugerencia: pasa a ACCEPTED, pero NO modifica todavía la tarea (DP-03)
    const acceptRes = core.adaptiveAnalysisService.respondToSuggestion(durSug.id, {
      decision: 'ACCEPT',
      authorizedBy: 'dante',
    });
    assert.equal(acceptRes.status, 'ACCEPTED');
    assert.equal(acceptRes.applied, false);
    assert.equal(core.taskService.getTask(task.id).estimated_duration_minutes, 30, 'Aceptar NO debe mutar automáticamente la tarea');

    // 7. Aplicar sugerencia con autorización explícita vía OperationDispatcher -> ejecuta cambio en TaskService y pasa a APPLIED
    const applyOp = core.executeOperation({
      operation_type: 'adaptation.applySuggestion',
      payload: { id: durSug.id },
      authorization: { approved: true, authorized_by: 'dante', scope: 'adaptation.applySuggestion' },
    });
    assert.equal(applyOp.success, true);
    assert.equal(applyOp.result.status, 'APPLIED');
    assert.equal(core.taskService.getTask(task.id).estimated_duration_minutes, 80, 'Ahora sí se aplicó la nueva estimación vía TaskService');
  } finally {
    core.shutdown();
    dirs.cleanup();
  }
});
