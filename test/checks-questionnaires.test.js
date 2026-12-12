// Bloque D: checks propios y cuestionarios (PHQ-9, GAD-7, WHO-5).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { createNexusCore } from '../src/core/nexus-core.js';
import { QUESTIONNAIRES, questionnaireDue } from '../src/domain/personal/questionnaires.js';

const DOMINGO = '2026-12-06';

function withCore(fn) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nl-checks-'));
  const core = createNexusCore({ dataDir: path.join(root, 'd'), backupDir: path.join(root, 'b'), timezone: 'America/Mexico_City', nowFn: () => new Date('2026-12-21T04:00:00Z') });
  try { return fn(core); } finally {
    core.shutdown();
    fs.rmSync(root, { recursive: true, force: true });
  }
}

test('cuestionarios — preguntas, puntajes y cada 2 semanas desde el domingo', () => {
  assert.deepEqual(Object.values(QUESTIONNAIRES).map((q) => q.preguntas.length), [9, 7, 5]);
  assert.equal(QUESTIONNAIRES.who5.puntuar([5, 5, 5, 5, 5]).puntos, 100);
  assert.equal(QUESTIONNAIRES.who5.puntuar([3, 3, 3, 3, 1]).nivel, 'bienestar bajo');
  assert.equal(QUESTIONNAIRES.gad7.puntuar([2, 2, 2, 2, 2, 0, 0]).nivel, 'moderado');
  assert.equal(questionnaireDue(DOMINGO, null), true);
  assert.equal(questionnaireDue('2026-12-13', DOMINGO), false);
  assert.equal(questionnaireDue('2026-12-19', DOMINGO), false);
  assert.equal(questionnaireDue('2026-12-20', DOMINGO), true);
  assert.equal(questionnaireDue('2026-12-22', '2026-12-07'), true, 'si no se contestó el domingo, sigue pendiente');
});

test('cuestionarios — guardar, pregunta 9 muestra ayuda, deshacer', () => withCore((core) => {
  const s = core.checksService;
  assert.equal(core.nightSessionService.nightContext(DOMINGO).cuestionarios_pendientes.length, 3);
  assert.throws(() => s.answerQuestionnaire(DOMINGO, { cuestionario: 'phq9', respuestas: [0, 0] }), /9 respuestas/);
  assert.throws(() => s.answerQuestionnaire(DOMINGO, { cuestionario: 'phq9', respuestas: [0, 0, 0, 0, 0, 0, 0, 0, 7] }), /9 respuestas/);
  const bien = s.answerQuestionnaire(DOMINGO, { cuestionario: 'gad7', respuestas: [0, 0, 0, 0, 0, 0, 0] });
  assert.equal(bien.ayuda, undefined);
  const r = s.answerQuestionnaire(DOMINGO, { cuestionario: 'phq9', respuestas: [0, 0, 0, 0, 0, 0, 0, 0, 1], dificultad: 1 });
  assert.equal(r.puntos, 1);
  assert.match(r.ayuda, /800 911 2000/);
  const avisos = () => core.proactiveReadinessService.evaluateReadiness({ referenceDate: '2026-12-08' }).proactiveAlerts;
  assert.ok(avisos().some((a) => a.kind === 'crisis_help'));
  core.actionLogService.undo(r.action_id);
  assert.ok(!avisos().some((a) => a.kind === 'crisis_help'));
  assert.deepEqual(s.forDate(DOMINGO).cuestionarios.map((q) => q.id), ['phq9', 'who5']);
}));

test('checks propios — crear, contestar, sumar una opción y deshacer', () => withCore((core) => {
  const s = core.checksService;
  assert.throws(() => s.saveCheck({ nombre: 'Solo una', opciones: ['sí'] }), /2 a 12/);
  const c = s.saveCheck({ nombre: '¿Saliste a la calle?', opciones: ['Sí', 'No'] });
  assert.throws(() => s.answerCheck(DOMINGO, { check_id: c.id, valor: 'Tal vez' }), /no es una respuesta/);
  const a = s.answerCheck(DOMINGO, { check_id: c.id, valor: 'Tal vez', nueva_opcion: true });
  assert.deepEqual(s.listChecks()[0].opciones, ['Sí', 'No', 'Tal vez']);
  assert.equal(core.nightSessionService.nightContext(DOMINGO).checks[0].respuesta, 'Tal vez');
  core.actionLogService.undo(a.action_id);
  assert.equal(s.forDate(DOMINGO).checks[0].respuesta, null);
  s.saveCheck({ id: c.id, activo: false });
  assert.equal(s.listChecks().length, 0);
  assert.equal(s.listChecks({ todos: true }).length, 1);
}));
