// O-28: retiro del motor anterior. Comprueba lo que lo reemplaza: el sello de
// las semanas que copió la migración v22 (H-33), los eventos del calendario como
// anclajes fijos (H-35) y la "semana actual" del chat con el motor nuevo.
// Datos FICTICIOS (Demo 40) en carpetas temporales.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { seedDemo40Database } from '../../scripts/seed-demo-40.js';
import { createNexusCore } from '../../src/core/nexus-core.js';
import { isLegacySnapshot, verifyLegacySeal } from '../../src/domain/planning/legacy-seal.js';
import { fixedAnchorsFrom } from '../../src/domain/planning/fixed-anchors.js';
import { buildWeekDraft } from '../../src/application/planning/week-builder.js';

// Sello con la regla del motor anterior (canónico: llaves ordenadas)
function legacyBaseline() {
  const canonical = (v) => {
    if (v === null || typeof v !== 'object') return v;
    if (Array.isArray(v)) return v.map(canonical);
    return Object.fromEntries(Object.keys(v).sort().map((k) => [k, canonical(v[k])]));
  };
  const body = {
    baselineId: 'baseline-ficticia-01',
    approvedAt: '2026-12-12T20:00:00.000Z',
    approvedBy: 'user',
    plan: { weekStartDate: '2027-01-04', dailySchedules: [{ dayOfWeek: 1, blocks: [{ id: 'b1', title: 'Caminar', startHour: 7, endHour: 8 }] }] },
  };
  const integrityHash = createHash('sha256').update(JSON.stringify(canonical(body))).digest('hex');
  return { ...body, status: 'approved_immutable', integrityHash };
}

test('H-33: el sello de una semana del motor anterior se verifica (y detecta alteraciones)', async () => {
  const b = legacyBaseline();
  assert.equal(isLegacySnapshot(JSON.stringify(b)), true);
  assert.equal(verifyLegacySeal(JSON.stringify(b), b.integrityHash).ok, true);
  const tampered = structuredClone(b);
  tampered.plan.dailySchedules[0].blocks[0].startHour = 9;
  assert.equal(verifyLegacySeal(JSON.stringify(tampered), b.integrityHash).ok, false);
  assert.equal(isLegacySnapshot('{"semana_inicio":"2027-01-03"}'), false);

  // Una semana copiada por la migración v22 (formato viejo) no sale como "sello inválido"
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-legacy-seal-'));
  const backupDir = path.join(dir, 'backups');
  seedDemo40Database({ dataDir: dir, backupDir });
  const core = createNexusCore({ dataDir: dir, backupDir, nowFn: () => new Date('2026-12-05T18:00:00.000Z') });
  try {
    core.persistenceService.getDatabase().prepare(`
      INSERT INTO week_plans (id, week_start, timezone, status, current_version, approved_version, approved_at,
        sealed_hash, sealed_snapshot_json, load_factor, load_reasons_json, created_at, updated_at)
      VALUES (?, '2027-01-03', 'America/Mexico_City', 'APPROVED', 1, 1, ?, ?, ?, NULL, '[]', ?, ?)
    `).run(b.baselineId, b.approvedAt, b.integrityHash, JSON.stringify(b), b.approvedAt, b.approvedAt);
    const seal = core.weekDraftService.verifySeal('2027-01-03');
    assert.equal(seal.ok, true);
    assert.equal(seal.origen, 'motor_anterior');
    const report = await core.doctorService.runDiagnostics({ referenceDate: '2026-12-05' });
    assert.deepEqual(report.checks.sealedWeeks.corruptedIds, []);
    assert.ok(report.checks.sealedWeeks.validCount >= 18);
  } finally {
    core.shutdown();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('H-35: eventos y compromisos con hora pasan a anclajes fijos en hora local', () => {
  // Reloj ficticio: UTC-6 fijo
  const toLocal = (iso) => {
    const d = new Date(new Date(iso).getTime() - 6 * 3600 * 1000);
    return { date: d.toISOString().slice(0, 10), time: d.toISOString().slice(11, 16) };
  };
  const { fixed, avisos } = fixedAnchorsFrom({
    weekStart: '2026-11-29',
    toLocal,
    events: [
      { id: 'e1', title: 'Clase nocturna', start_at: '2026-12-02T01:00:00.000Z', end_at: '2026-12-02T02:00:00.000Z' },
      { id: 'e2', title: 'Cancelado', status: 'CANCELLED', start_at: '2026-12-02T15:00:00.000Z', end_at: '2026-12-02T16:00:00.000Z' },
      { id: 'e3', title: 'Fuera de la semana', start_at: '2026-12-10T15:00:00.000Z', end_at: '2026-12-10T16:00:00.000Z' },
      { id: 'e4', title: 'Fiesta', start_at: '2026-12-06T04:00:00.000Z', end_at: '2026-12-06T08:00:00.000Z' },
    ],
    commitments: [{ id: 'c1', title: 'Entrega reporte', due_at: '2026-12-02T21:00:00.000Z' }],
  });
  assert.deepEqual(fixed.map((f) => [f.title, f.startsAt, f.endsAt]), [
    ['Clase nocturna', '2026-12-01T19:00:00', '2026-12-01T20:00:00'],
    ['Entrega reporte', '2026-12-02T15:00:00', '2026-12-02T16:00:00'],
    ['Fiesta', '2026-12-05T22:00:00', '2026-12-05T23:59:00'],
  ]);
  // La segunda parte de la fiesta (00:00–02:00 del 6) cae en la semana siguiente: esa semana la toma
  assert.deepEqual(avisos, []);
  const siguiente = fixedAnchorsFrom({ weekStart: '2026-12-06', toLocal, events: [{ id: 'e4', title: 'Fiesta', start_at: '2026-12-06T04:00:00.000Z', end_at: '2026-12-06T08:00:00.000Z' }] });
  assert.deepEqual(siguiente.fixed.map((f) => [f.startsAt, f.endsAt]), [['2026-12-06T00:00:00', '2026-12-06T02:00:00']]);
});

// Decisión del 2026-12-11 (auditoría de perfiles): el evento real gana sobre el horario habitual
test('H-35: un evento en horario de trabajo entra a la agenda y el trabajo de ese día se recorta, con aviso', () => {
  const draft = buildWeekDraft({
    weekStart: '2026-12-06',
    includeDefaultRest: false,
    anchors: {
      sleep: { start: '23:00', end: '06:00' },
      work: { days: [1, 2, 3, 4, 5], start: '09:00', end: '17:00' },
      fixed: [
        { id: 'cal-1', title: 'Dentista', startsAt: '2026-12-07T10:00:00', endsAt: '2026-12-07T11:00:00' },
        { id: 'cal-2', title: 'Clase', startsAt: '2026-12-08T19:00:00', endsAt: '2026-12-08T20:00:00' },
      ],
    },
  });
  assert.ok(!draft.unplaced.some((u) => u.title === 'Dentista'));
  const dentista = draft.items.find((i) => i.title === 'Dentista');
  assert.equal(dentista.startsAt, '2026-12-07T10:00:00');
  assert.ok(draft.notices.some((n) => /Dentista ocupa parte de tu horario de trabajo/.test(n)), 'avisa el recorte');
  const clase = draft.items.find((i) => i.title === 'Clase');
  assert.equal(clase.startsAt, '2026-12-08T19:00:00');
  assert.equal(clase.flexibility, 'FIXED');
});

test('Chat: "semana actual" responde con el motor nuevo', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-chat-week-'));
  const backupDir = path.join(dir, 'backups');
  seedDemo40Database({ dataDir: dir, backupDir });
  const core = createNexusCore({ dataDir: dir, backupDir, nowFn: () => new Date('2026-12-07T18:00:00.000Z') });
  try {
    const sinPlan = await core.copilotChatService.sendMessage({ message: '¿Cómo va mi semana actual?', referenceDate: '2026-12-07' });
    assert.match(sinPlan.assistantMessage.content, /todavía no hay plan para esta semana/);
    core.weekDraftService.buildDraft('2026-12-06');
    core.weekDraftService.approve('2026-12-06', { frase: 'apruebo la semana' });
    const conPlan = await core.copilotChatService.sendMessage({ message: '¿Cómo va mi semana actual?', referenceDate: '2026-12-07' });
    assert.match(conPlan.assistantMessage.content, /semana del 2026-12-06, aprobada y sellada/);
    assert.doesNotMatch(conPlan.assistantMessage.content, /[Bb]aseline/);
  } finally {
    core.shutdown();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
