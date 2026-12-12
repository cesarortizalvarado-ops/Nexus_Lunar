// Bloque C: horas de aprobación y publicación, aprobación automática y puesta
// al día al encender. Solo datos ficticios (Demo 40).

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createNexusCore } from '../../src/core/nexus-core.js';
import { seedDemo40Database } from '../../scripts/seed-demo-40.js';
import { dueWeeks, duePeriods } from '../../src/domain/planning/plan-slots.js';

const local = (date, time) => ({ date, time, dow: new Date(`${date}T12:00:00Z`).getUTCDay() });

test('qué toca: la semana el sábado a las 23:00; quincena y mes el último día a las 23:00', () => {
  assert.deepEqual(dueWeeks(local('2026-12-12', '22:59')).map((w) => w.weekStart), ['2026-12-06']);
  assert.deepEqual(dueWeeks(local('2026-12-12', '23:00')).map((w) => w.weekStart), ['2026-12-06', '2026-12-13']);
  assert.deepEqual(dueWeeks(local('2026-12-12', '21:00'), { semana: '20:00' }).map((w) => w.weekStart), ['2026-12-06', '2026-12-13']);
  const fechas = (d, t) => duePeriods(local(d, t)).map((p) => `${p.tipo}:${p.fecha}`);
  assert.deepEqual(fechas('2026-12-15', '22:59'), ['quincena:2026-12-15', 'mes:2026-12-15']);
  assert.deepEqual(fechas('2026-12-15', '23:00'), ['quincena:2026-12-15', 'quincena:2026-12-16', 'mes:2026-12-15']);
  assert.deepEqual(fechas('2026-12-31', '23:00'), ['quincena:2026-12-31', 'quincena:2027-01-01', 'mes:2026-12-31', 'mes:2027-01-01']);
});

async function entorno(fn) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nl-horarios-'));
  const dataDir = path.join(root, 'data');
  const carpeta = path.join(root, 'Planes');
  fs.mkdirSync(carpeta);
  await seedDemo40Database({ dataDir, backupDir: path.join(root, 'b') });
  const abrir = (iso) => createNexusCore({ dataDir, backupDir: path.join(root, 'b'), timezone: 'America/Mexico_City', nowFn: () => new Date(iso) });
  try {
    await fn({ abrir, carpeta, planes: path.join(carpeta, 'NexusLunar', 'planes') });
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
}

test('sábado: antes de las 23:00 no aprueba; a las 23:00 sella, marca y publica una vez', () => entorno(async ({ abrir, carpeta, planes }) => {
  // Sábado 5 de diciembre, 22:00 en Ciudad de México
  let core = abrir('2026-12-06T04:00:00Z');
  core.bridgeService.setFolder(carpeta);
  const antes = await core.runScheduledTick();
  assert.deepEqual(antes.aprobadas, []);
  assert.equal(core.weekPlanRepository.findByWeekStart('2026-12-06').status, 'DRAFT');
  assert.ok(!fs.existsSync(path.join(planes, 'semanal', 'semana_2026-12-06.md')), 'los borradores no se publican');
  core.shutdown();

  core = abrir('2026-12-06T05:05:00Z');
  const despues = await core.runScheduledTick();
  assert.deepEqual(despues.aprobadas.map((a) => a.semana_inicio), ['2026-12-06']);
  const plan = core.weekPlanRepository.findByWeekStart('2026-12-06');
  assert.equal(plan.status, 'APPROVED');
  assert.equal(plan.approval_origin, 'AUTO');
  assert.equal(core.weekDraftService.verifySeal('2026-12-06').ok, true);
  assert.ok(core.actionLogService.list({}).some((e) => /aprobó automáticamente/.test(e.summary) && e.origin === 'ENGINE'));
  assert.match(fs.readFileSync(path.join(planes, 'semanal', 'semana_2026-12-06.md'), 'utf8'), /aprobado automáticamente/);
  assert.ok(fs.existsSync(path.join(planes, 'diario', '2026-12-12.md')));
  const otra = await core.runScheduledTick();
  assert.deepEqual(otra.aprobadas, []);
  assert.deepEqual(otra.publicado.escritos, [], 'nada se vuelve a publicar');
  const brief = await core.morningBriefService.morningBrief('2026-12-06', { useAi: false });
  assert.match(brief.texto, /se aprobó automáticamente/);
  // No existe una operación que la IA o la API puedan llamar
  const r = await core.executeOperationAsync({ operation_type: 'week.auto.approve', payload: {}, source: { actor_type: 'USER' } });
  assert.equal(r.success, false);
  core.shutdown();
}));

test('al encender tarde: aprueba la semana que corre y publica lo que faltó', () => entorno(async ({ abrir, carpeta, planes }) => {
  // Lunes 14 de diciembre, 10:00: la semana del 6 nunca se armó y la del 13 tampoco
  const core = abrir('2026-12-14T16:00:00Z');
  core.bridgeService.setFolder(carpeta);
  const r = await core.runScheduledTick();
  assert.deepEqual(r.aprobadas.map((a) => a.semana_inicio), ['2026-12-13'], 'solo la que corre, no las que ya pasaron');
  assert.ok(fs.existsSync(path.join(planes, 'diario', '2026-12-14.md')));
  assert.ok(fs.existsSync(path.join(planes, 'mensual', 'mes_2026-12.md')));
  assert.ok(fs.existsSync(path.join(planes, 'quincenal', 'quincena_2026-12-01.md')));
  assert.ok(!fs.existsSync(path.join(planes, 'quincenal', 'quincena_2026-12-16.md')));
  core.shutdown();
}));

test('las horas se cambian en Ajustes y se validan', () => entorno(async ({ abrir }) => {
  const core = abrir('2026-12-06T04:00:00Z');
  assert.deepEqual(core.planScheduleService.get(), { semana: '23:00', periodos: '23:00' });
  assert.equal(core.planScheduleService.set({ semana: '21:30' }).semana, '21:30');
  assert.throws(() => core.planScheduleService.set({ periodos: '25:00' }), /Hora inválida/);
  const r = await core.runScheduledTick();
  assert.deepEqual(r.aprobadas.map((a) => a.semana_inicio), ['2026-12-06'], 'con la hora en 21:30, a las 22:00 ya aprueba');
  core.shutdown();
}));
