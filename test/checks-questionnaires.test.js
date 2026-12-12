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

test('noche por agente — hábitos, checks y cuestionarios en el archivo del día; lista y diferencias', async () => {
  const { validateRealDay, differencesMarkdown } = await import('../src/domain/integration/bridge-contract-v2.js');
  const base = { formato: 'nexus-real-diario/1', origen: 'gemini', fecha: DOMINGO };
  const ok = validateRealDay({ ...base, habitos: [{ habito_id: 'h1', estado: 'no_cumplido' }], checks: [{ check_id: 'c1', respuesta: 'Sí' }], cuestionarios: [{ cuestionario: 'gad7', respuestas: [0, 0, 0, 0, 0, 0, 0] }] }, { origenCarpeta: 'gemini', hoy: DOMINGO });
  assert.equal(ok.ok, true, ok.motivo);
  assert.deepEqual(ok.dia.habitos, [{ habit_id: 'h1', status: 'MISSED' }]);
  assert.match(validateRealDay({ ...base, cuestionarios: [{ cuestionario: 'phq9', respuestas: [1] }] }, { origenCarpeta: 'gemini', hoy: DOMINGO }).motivo, /9 respuestas/);
  const md = differencesMarkdown({ fecha: DOMINGO, allowed: new Set(), checks: [{ nombre: 'Secreto', respuesta: 'Sí' }], cuestionarios: [{ nombre: 'PHQ-9', puntos: 9, de: 27, nivel: 'leve' }] });
  assert.ok(!md.includes('Secreto') && !md.includes('PHQ-9'), 'sin permiso no salen');
});

test('puente — el archivo de Gemini marca hábito, check y cuestionario, y escribe noche.json', () => withCore((core) => {
  const carpeta = fs.mkdtempSync(path.join(os.tmpdir(), 'nl-puente-noche-'));
  try {
    core.bridgeService.setFolder(carpeta);
    const habit = core.habitService.createHabit({ name: 'Tomar agua', frequency: { type: 'DAILY' }, momentary: true, start_date: '2026-12-01' });
    const check = core.checksService.saveCheck({ nombre: '¿Saliste?', opciones: ['Sí', 'No'] });
    core.bridgeService.writeReality();
    const lista = JSON.parse(fs.readFileSync(path.join(carpeta, 'NexusLunar', 'noche.json'), 'utf8'));
    assert.equal(lista.habitos[0].habito_id, habit.id);
    assert.deepEqual(lista.checks[0].opciones, ['Sí', 'No']);
    assert.equal(lista.cuestionarios.length, 3);
    const dir = path.join(carpeta, 'AGemini', 'real-diario');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, '2026-12-20.json'), JSON.stringify({ formato: 'nexus-real-diario/1', origen: 'gemini', fecha: '2026-12-20', habitos: [{ habito_id: habit.id, estado: 'cumplido' }], checks: [{ check_id: check.id, respuesta: 'No' }], cuestionarios: [{ cuestionario: 'phq9', respuestas: [0, 0, 0, 0, 0, 0, 0, 0, 2] }] }));
    core.bridgeService.processInbox();
    assert.equal(core.checksService.forDate('2026-12-20').checks[0].respuesta, 'No');
    assert.equal(core.nightSessionService.nightContext('2026-12-20').habitos[0].estado, 'COMPLETED');
    const md = fs.readFileSync(path.join(carpeta, 'NexusLunar', 'diferencias', '2026-12-20.md'), 'utf8');
    assert.match(md, /Tomar agua: cumplido/);
    assert.match(md, /800 911 2000/);
  } finally {
    fs.rmSync(carpeta, { recursive: true, force: true });
  }
}));
