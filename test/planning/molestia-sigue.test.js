// O-45: la noche pregunta "¿sigue la molestia?" y el plan solo cuida las zonas que siguen.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { crearEntorno } from '../../scripts/simulacion/entorno.js';
import { activeMolestias } from '../../src/domain/planning/night-rules.js';

const W1 = '2026-12-06';

test('activeMolestias: gana lo más reciente; "resuelta" cierra la zona', () => {
  const c = (date, lista) => ({ date, pain_notes: JSON.stringify(lista) });
  assert.deepEqual(activeMolestias([c('2026-12-08', [{ zona: 'rodilla', intensidad: 'media' }])]).map((m) => m.zona), ['rodilla']);
  assert.deepEqual(activeMolestias([c('2026-12-10', [{ zona: 'rodilla', estado: 'resuelta' }]), c('2026-12-08', [{ zona: 'rodilla' }])]), []);
  const sigue = activeMolestias([c('2026-12-08', [{ zona: 'rodilla' }]), c('2026-12-10', [{ zona: 'rodilla', nota: 'Sigue' }])]);
  assert.equal(sigue[0].desde, '2026-12-08');
  assert.equal(sigue[0].ultima, '2026-12-10');
});

async function semanaConRodilla(respuesta) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-o45-'));
  const ctx = crearEntorno({ dataDir: dir, backupDir: path.join(dir, 'b') });
  try {
    ctx.irA('2026-12-05', '21:00');
    await ctx.op('week.draft.auto', {}, 'ENGINE');
    await ctx.decir('apruebo la semana', 'nexus_week_approve', { weekStart: W1 });
    ctx.irA('2026-12-08', '21:30');
    const frase = 'no fui al gym, me dolía la rodilla';
    await ctx.decir(frase, 'nexus_infer', { date: '2026-12-08', inference_type: 'molestia_fisica', evidence: frase, confidence: 0.8, operation: { kind: 'molestia', zona: 'rodilla', intensidad: 'media' } });
    await ctx.op('night.close', { date: '2026-12-08' });
    ctx.irA('2026-12-09', '21:30');
    const pregunta = ctx.core.nightSessionService.nightContext('2026-12-09').molestias_por_confirmar;
    if (respuesta !== null) await ctx.op('night.form', { date: '2026-12-09', form: { molestias_siguen: { rodilla: respuesta } } });
    const despues = ctx.core.nightSessionService.nightContext('2026-12-09').molestias_por_confirmar;
    ctx.irA('2026-12-12', '21:00');
    await ctx.op('week.draft.auto', {}, 'ENGINE');
    const sesiones = ctx.core.weekDraftService.getDraft('2026-12-13').entregables.rutina.sesiones.map((s) => s.nombre);
    const log = ctx.core.actionLogService.list({ from: '2000-01-01', limit: 1000 }).map((e) => e.summary);
    const jueves = ctx.db().prepare("SELECT a.status FROM day_adjustments a WHERE a.change_type = 'REPLACE'").all().map((a) => a.status);
    return { pregunta, despues, sesiones, log, jueves };
  } finally {
    ctx.cerrar();
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test('O-45: la noche siguiente pregunta; "ya no" devuelve la rutina normal', async () => {
  const r = await semanaConRodilla(false);
  assert.deepEqual(r.pregunta.map((p) => p.pregunta), ['¿Sigue la molestia en rodilla?']);
  assert.deepEqual(r.despues, []);
  assert.ok(r.log.includes('Ya no hay molestia en rodilla'));
  // El cambio del jueves por la rodilla se descarta: el jueves vuelve Torso 2
  assert.deepEqual(r.jueves, ['DISCARDED']);
  assert.ok(r.sesiones.length >= 4 && r.sesiones.every((n) => !/rodilla/i.test(n)), r.sesiones.join(', '));
});

test('O-45: "sí, sigue" mantiene la rutina sin rodilla', async () => {
  const r = await semanaConRodilla(true);
  assert.ok(r.log.includes('Molestia en rodilla: Sigue'));
  assert.deepEqual(r.jueves, ['PLANNED']);
  assert.ok(r.sesiones.every((n) => /rodilla/i.test(n)), r.sesiones.join(', '));
});

test('O-45: sin respuesta, la molestia sigue (conservador) y se vuelve a preguntar', async () => {
  const r = await semanaConRodilla(null);
  assert.equal(r.despues.length, 1);
  assert.ok(r.sesiones.every((n) => /rodilla/i.test(n)));
});
