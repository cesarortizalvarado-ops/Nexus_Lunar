import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { computeLoadFactor } from '../../src/domain/planning/load-factor.js';
import { deriveLearning, learningPart } from '../../src/domain/planning/learning.js';
import { scaleDemands } from '../../src/domain/planning/demand-scaling.js';
import { makeDemand } from '../../src/domain/planning/demand-contract.js';
import { buildWeekDraft } from '../../src/application/planning/week-builder.js';
import { seedDemo40Database } from '../../scripts/seed-demo-40.js';
import { createNexusCore } from '../../src/core/nexus-core.js';

// Datos FICTICIOS (persona Demo 40).
const dias = (from, n, f) => Array.from({ length: n }, (_, i) => ({ date: `${from}${i}`, ...f(i) }));
const src = (id) => ({ area: 'x', entityType: 'demo', entityId: id });

test('alivio — mal sueño y ánimo bajo bajan la carga y dicen por qué (P1)', () => {
  const l = computeLoadFactor({ checkins: dias('2026-09-1', 7, () => ({ sleep_hours: 5.4, mood: 2 })) });
  assert.equal(l.isRelief, true);
  assert.equal(l.factor, 0.7);
  assert.equal(l.reasons.length, 2);
  assert.match(l.reasons[0], /5\.4 h/);
});

test('alivio — sin datos no penaliza (P14) y nunca baja del mínimo', () => {
  const nada = computeLoadFactor({ checkins: [{ date: '2026-09-10', sleep_hours: 4, mood: 1 }] });
  assert.equal(nada.isRelief, false);
  assert.equal(nada.sin_datos.length, 3);
  const todo = computeLoadFactor({
    checkins: dias('2026-09-1', 7, () => ({ sleep_hours: 4, mood: 1 })),
    adherencia_ejercicio: [...Array(4)].map(() => ({ cumplidas: 3, total: 3 })).concat([{ cumplidas: 0, total: 3 }]),
    reglas: { penal_sueno: 0.3, penal_animo: 0.3 },
  });
  assert.equal(todo.factor, 0.6);
});

test('alivio — H-13: un mal horario constante no es alivio; una caída sí', () => {
  const constante = [...Array(5)].map(() => ({ cumplidas: 1, total: 4 })); // P2: 25 % siempre
  assert.equal(computeLoadFactor({ adherencia_ejercicio: constante }).isRelief, false);
  const caida = [...Array(4)].map(() => ({ cumplidas: 3, total: 3 })).concat([{ cumplidas: 0, total: 3 }]); // P8
  const l = computeLoadFactor({ adherencia_ejercicio: caida });
  assert.equal(l.isRelief, true);
  assert.match(l.reasons[0], /lo habitual es 100 %/);
  assert.equal(computeLoadFactor({ adherencia_ejercicio: [{ cumplidas: 0, total: 3 }] }).isRelief, false, 'sin historial no compara');
});

test('aprendizaje — multiplicador por tarea, horario que funciona y lo que casi nunca se cumple', () => {
  const historial = [];
  for (let i = 0; i < 8; i += 1) {
    const d = String(10 + i).padStart(2, '0');
    historial.push({ kind: 'project_work', entity_id: 'mezcla', title: 'Mezcla', starts_at: `2026-10-${d}T19:15:00`, planned_minutes: 60, status: 'completed', actual_minutes: 96 });
    historial.push({ kind: 'exercise', entity_id: 'r', title: 'Rutina', starts_at: `2026-10-${d}T05:30:00`, planned_minutes: 60, status: i % 4 === 0 ? 'completed' : 'missed_with_reason' });
    historial.push({ kind: 'exercise', entity_id: 'r', title: 'Rutina', starts_at: `2026-10-${d}T18:00:00`, planned_minutes: 60, status: i === 3 ? 'missed_with_reason' : 'completed', actual_minutes: 60 });
  }
  // Lectura: 2026-11-01 es domingo
  for (let i = 0; i < 14; i += 1) {
    const d = String(1 + i).padStart(2, '0');
    const dow = i % 7;
    const weekend = dow === 0 || dow === 6;
    historial.push({ kind: 'habit', entity_id: 'lectura', title: 'Lectura', starts_at: `2026-11-${d}T21:30:00`, planned_minutes: 30, status: weekend || i === 2 ? 'completed' : 'missed_with_reason', actual_minutes: 20 });
  }
  historial.push({ kind: 'habit', entity_id: 'lectura', title: 'Lectura', starts_at: '2026-11-20T21:30:00', planned_minutes: 30, status: 'unconfirmed' });
  const L = deriveLearning({ historial });
  assert.equal(L.multiplicadores.porEntidad.mezcla.valor, 1.6);
  assert.ok(L.slotSuccess('exercise', 'evening') > 0.5);
  assert.ok(L.slotSuccess('exercise', 'morning') < 0);
  assert.equal(L.slotSuccess('meal', 'morning'), 0, 'sin datos: neutro');
  assert.equal(learningPart('2026-10-01T05:30:00'), 'morning');
  const lectura = L.cronicos.find((c) => c.entity_id === 'lectura');
  assert.equal(lectura.alcance, 'entre_semana');
  assert.match(lectura.sugerencia, /solo en fin de semana/);
  assert.ok(L.resumen.some((t) => /Mezcla: tardas 1\.6×/.test(t)));
});

test('escalado — Mezcla 60 → 120 min (K-4) y alivio recorta solo lo complementario (K-2)', () => {
  const learning = { multiplicadores: { porEntidad: { mezcla: { valor: 1.6, muestras: 8 } }, porTipo: {} } };
  const demands = [
    makeDemand({ id: 'm', kind: 'project_work', title: 'Mezcla', source: src('mezcla'), minutesPerWeek: 60, session: { min: 30, ideal: 60, max: 120 } }),
    makeDemand({ id: 'c', kind: 'leisure', title: 'Curso', source: src('c'), minutesPerWeek: 180, priorityTier: 'COMPLEMENTARY' }),
    makeDemand({ id: 'h', kind: 'habit', title: 'Hábito', source: src('h'), minutesPerWeek: 210, sessionsPerWeek: 7, session: { min: 30, ideal: 30, max: 60 }, priorityTier: 'OPTIONAL' }),
    makeDemand({ id: 'p', kind: 'finance_action', title: 'Pago', source: src('p'), minutesPerWeek: 30, priorityTier: 'ESSENTIAL' }),
  ];
  const { demands: out, cambios } = scaleDemands(demands, { load: { factor: 0.7, isRelief: true }, learning });
  const by = Object.fromEntries(out.map((d) => [d.id, d]));
  assert.equal(by.m.session.ideal, 120);
  assert.equal(by.m.minutesPerWeek, 120);
  assert.equal(by.c.minutesPerWeek, 120);
  assert.equal(by.h.sessionsPerWeek, 5);
  assert.equal(by.p.minutesPerWeek, 30, 'lo esencial no cambia');
  assert.deepEqual(cambios.map((c) => c.tipo).sort(), ['alivio', 'alivio', 'duracion_aprendida']);
});

test('alivio y aprendizaje con Demo 40 — se leen de la base y llegan al borrador', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-demo40-f18-'));
  const backupDir = path.join(dir, 'backups');
  try {
    const seeded = seedDemo40Database({ dataDir: dir, backupDir });
    const core = createNexusCore({ dataDir: dir, backupDir });
    try {
      const svc = core.weekSignalsService;
      const semana = (n) => new Date(Date.parse('2026-08-09T00:00:00Z') + (n - 1) * 7 * 864e5).toISOString().slice(0, 10);
      const alivio = [];
      for (let w = 2; w <= 18; w += 1) if (svc.loadForWeek(semana(w)).isRelief) alivio.push(w);
      // P1 (sueño de las semanas 6 y 13) y la caída de ejercicio por la rodilla (semana 12)
      assert.deepEqual(alivio, [7, 13, 14]);
      const s7 = svc.loadForWeek(semana(7));
      assert.equal(s7.factor, 0.7);
      assert.equal(s7.reglas, 'tabla.reglas_alivio');

      const L = svc.learningForWeek(semana(18));
      assert.equal(L.reglas, 'tabla.reglas_aprendizaje');
      const mezcla = Object.values(L.multiplicadores.porEntidad).find((m) => /Mezcla/.test(m.titulo));
      assert.equal(mezcla.valor, 1.6); // P3
      assert.ok(L.cronicos.some((c) => c.entity_id === seeded.ids.habit && c.alcance === 'entre_semana')); // P11
      assert.ok(L.slotSuccess('exercise', 'evening') > 0.3); // P2

      // P2 con las semanas de la mañana: el ejercicio se va a la tarde
      const Lp2 = svc.learningForWeek(semana(9));
      assert.ok(Lp2.slotSuccess('exercise', 'morning') < 0);
      const draft = buildWeekDraft({
        weekStart: semana(9),
        includeDefaultRest: false,
        anchors: { sleep: { start: '23:00', end: '06:00' }, work: { days: [1, 2, 3, 4, 5], start: '07:00', end: '16:00' } },
        demands: [makeDemand({ id: 'ej', kind: 'exercise', title: 'Rutina', source: src('r'), minutesPerWeek: 180, session: { min: 60, ideal: 60, max: 60 }, energy: 'high', minGapHours: 20 })],
        learning: Lp2,
        load: svc.loadForWeek(semana(9)),
      });
      const ej = draft.items.filter((it) => it.kind === 'exercise');
      assert.equal(ej.length, 3);
      assert.ok(ej.every((it) => Number(it.startsAt.slice(11, 13)) >= 12), 'fuera de la mañana: ' + ej.map((it) => it.startsAt).join(' '));
      assert.ok(draft.learning.summary.some((t) => /exercise/.test(t)));
    } finally {
      core.shutdown();
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('aprendizaje — H-34: una ausencia por causa externa no cuenta como falla', () => {
  const base = [];
  for (let i = 0; i < 8; i += 1) {
    const d = String(10 + i).padStart(2, '0');
    // Mañana: 6 de 8 fallaron, pero todas por una emergencia familiar ficticia
    base.push({ kind: 'exercise', entity_id: 'r', title: 'Rutina', starts_at: `2026-10-${d}T07:00:00`, planned_minutes: 60, status: i < 2 ? 'completed' : 'missed_with_reason', actual_minutes: 60, causa_externa: i >= 2 });
  }
  const sinMarca = deriveLearning({ historial: base.map((h) => ({ ...h, causa_externa: false })) });
  const conMarca = deriveLearning({ historial: base });
  assert.ok(sinMarca.slotSuccess('exercise', 'morning') < 0, 'sin la marca parece un mal horario');
  assert.equal(conMarca.slotSuccess('exercise', 'morning'), 0, 'con la marca no hay muestras suficientes: neutro');
});
