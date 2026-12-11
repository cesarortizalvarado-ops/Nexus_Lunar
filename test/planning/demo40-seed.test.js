import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { seedDemo40Database } from '../../scripts/seed-demo-40.js';
import { readKnowledgeFolder } from '../../src/infrastructure/knowledge/library-files.js';
import { collectLibraryPieces } from '../../src/domain/knowledge/library-validator.js';

// Escenario FICTICIO "Demo 40" (docs/pruebas/DEMO40.md §2–§3).
function tmp(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

const libraryIds = new Set(
  collectLibraryPieces(readKnowledgeFolder(path.resolve('conocimiento-demo')).archivos).map(({ pieza }) => pieza.id)
);

const dataDir = tmp('nexus-demo40-a-');
const backupDir = tmp('nexus-demo40-bkp-a-');
const result = seedDemo40Database({ dataDir, backupDir });
const db = new DatabaseSync(path.join(dataDir, 'db', 'nexus-lunar.sqlite'), { readOnly: true });
const all = (sql, ...args) => db.prepare(sql).all(...args);
const one = (sql, ...args) => db.prepare(sql).get(...args);

test.after(() => {
  db.close();
  fs.rmSync(dataDir, { recursive: true, force: true });
  fs.rmSync(backupDir, { recursive: true, force: true });
});

test('Demo 40 — mismo seed, mismos patrones', () => {
  const dir = tmp('nexus-demo40-b-');
  const bkp = tmp('nexus-demo40-bkp-b-');
  try {
    const again = seedDemo40Database({ dataDir: dir, backupDir: bkp });
    assert.deepEqual(again.patterns, result.patterns);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
    fs.rmSync(bkp, { recursive: true, force: true });
  }
});

test('Demo 40 — se niega a sembrar en la carpeta de datos reales', () => {
  assert.throws(() => seedDemo40Database({ dataDir: path.resolve('data'), reset: false }), /Ruta insegura/);
});

test('Demo 40 — 17 semanas cerradas de domingo a sábado, cada bloque con su realidad', () => {
  const plans = all('SELECT week_start, status, sealed_hash FROM week_plans ORDER BY week_start');
  assert.equal(plans.length, 17);
  assert.equal(plans[0].week_start, '2026-08-09');
  assert.equal(plans[16].week_start, '2026-11-29');
  for (const p of plans) {
    assert.equal(p.status, 'CLOSED');
    assert.equal(new Date(`${p.week_start}T12:00:00Z`).getUTCDay(), 0, `${p.week_start} no es domingo`);
    assert.match(p.sealed_hash, /^[0-9a-f]{64}$/);
  }
  const withoutReality = one(`
    SELECT COUNT(*) AS n FROM week_items i
    WHERE NOT EXISTS (SELECT 1 FROM reality_entries r WHERE r.item_id = i.id)`).n;
  assert.equal(withoutReality, 0);
  assert.equal(one('SELECT COUNT(*) AS n FROM daily_checkins').n, 119);
});

test('Demo 40 — los bloques usan piezas que existen en conocimiento-demo', () => {
  const items = all("SELECT kind, details_json FROM week_items WHERE kind IN ('meal', 'exercise')");
  assert.equal(items.filter((i) => i.kind === 'meal').length, 17 * 7 * 5);
  for (const item of items) {
    const details = JSON.parse(item.details_json);
    const ref = item.kind === 'meal' ? details.receta : details.rutina;
    assert.ok(libraryIds.has(ref), `${ref} no existe en la biblioteca demo`);
  }
  const eaten = all("SELECT details_json FROM reality_entries WHERE details_json LIKE '%receta_real%'")
    .map((r) => JSON.parse(r.details_json).receta_real)
    .filter(Boolean);
  assert.ok(eaten.length > 500);
  assert.ok(eaten.every((id) => libraryIds.has(id)));
  // La biblioteca demo también quedó cargada dentro de la base (v23)
  assert.equal(result.knowledgePiecesLoaded, libraryIds.size); // incluye el diccionario de cantidades
  // R3: cuatro bibliotecas, una por área
  assert.equal(one("SELECT COUNT(*) AS n FROM knowledge_pieces WHERE is_current = 1 AND library LIKE 'demo-%'").n, libraryIds.size);
  const areas = all('SELECT slug, spaces_json FROM knowledge_libraries ORDER BY slug').map((r) => [r.slug, JSON.parse(r.spaces_json)]);
  assert.deepEqual(areas, [['demo-agenda', ['agenda']], ['demo-general', ['general']], ['demo-nutricion', ['nutrition']], ['demo-salud-fisica', ['health']]]);
  const profile = JSON.parse(one('SELECT profile_json FROM specialized_spaces_profile').profile_json);
  assert.ok(profile.bodyGoalHistory.every((g) => libraryIds.has(g.profile)));
  assert.ok(profile.dislikedFoods.every((id) => libraryIds.has(id)));
  // La atún no se planea nunca: la persona lo dijo desde el inicio.
  assert.equal(one("SELECT COUNT(*) AS n FROM week_items WHERE details_json LIKE '%atun%'").n, 0);
});

test('Demo 40 — los 14 patrones quedan sembrados', () => {
  const p = result.patterns;
  assert.ok(p.P1_badSleepAvgHours < 6 && p.P1_badSleepAvgMood <= 2, 'P1');
  assert.ok(p.P2_morningMissRate >= 0.7 && p.P2_eveningDoneRate >= 0.8, 'P2');
  assert.equal(p.P3_mixRatio, 1.6, 'P3');
  assert.ok(p.P4_stallWeightSpreadKg <= 0.2, 'P4: peso estancado');
  assert.ok(p.P5_proteinRatio <= 0.85, 'P5: proteína al menos 15 % abajo');
  assert.equal(p.P6_overBudgetRatio, 1.25, 'P6');
  assert.equal(p.P7_broccoliRejections, 3, 'P7');
  assert.equal(p.P8_kneeSessionsMissed, '3/3', 'P8');
  assert.equal(p.P11_readingWeekdayRate, 0.2, 'P11');
  assert.ok(p.P11_readingWeekendRate >= 0.9, 'P11');
  assert.equal(p.P12_inferencesUndone, '4/5', 'P12');
  assert.equal(p.P13_goalChangeDate, '2026-11-15', 'P13');
  assert.equal(p.P14_longestDaysWithoutWeight, 9, 'P14');
  assert.ok(p.weightStartKg > 81.5 && p.weightEndKg < 79, 'trayectoria de peso');
});

test('Demo 40 — los patrones se ven en la base, no solo en el resumen', () => {
  // P2: en las semanas 1–8 el ejercicio era a las 05:30; después a las 18:00
  const morning = all("SELECT starts_at FROM week_items WHERE kind = 'exercise' AND starts_at < '2026-10-04'");
  assert.ok(morning.every((i) => i.starts_at.endsWith('T05:30:00')));
  const evening = all("SELECT starts_at FROM week_items WHERE kind = 'exercise' AND starts_at >= '2026-10-04'");
  assert.ok(evening.every((i) => i.starts_at.endsWith('T18:00:00')));
  // P13: desde el 15 de noviembre, 4 sesiones por semana de torso y pierna
  assert.equal(one("SELECT COUNT(*) AS n FROM week_items WHERE kind = 'exercise' AND starts_at >= '2026-11-15'").n, 12);
  // P7: el brócoli se rechazó con motivo
  const broccoli = all(`
    SELECT r.status, r.reason FROM reality_entries r JOIN week_items i ON i.id = r.item_id
    WHERE i.details_json LIKE '%pollo_brocoli_cocido%'`);
  assert.equal(broccoli.length, 3);
  assert.ok(broccoli.every((r) => r.status === 'missed_with_reason' && /brócoli/.test(r.reason)));
  // P8: dolor de rodilla toda la semana 12
  assert.equal(one("SELECT COUNT(*) AS n FROM daily_checkins WHERE pain_notes LIKE '%rodilla%'").n, 7);
  // P9: la renta de octubre se pagó el 8
  const rent = one("SELECT status, occurred_on FROM reality_entries r JOIN week_items i ON i.id = r.item_id WHERE i.title = 'Pagar renta' AND i.starts_at LIKE '2026-10-05%'");
  assert.deepEqual({ ...rent }, { status: 'off_schedule', occurred_on: '2026-10-08' });
  assert.equal(one("SELECT COUNT(*) AS n FROM financial_transactions WHERE category = 'renta' AND occurred_at LIKE '2026-10-08%'").n, 1);
  // P10: festejo fuera de plan, sin bloque
  const party = one('SELECT occurred_on, details_json FROM reality_entries WHERE item_id IS NULL');
  assert.equal(party.occurred_on, '2026-11-28');
  assert.deepEqual(JSON.parse(party.details_json), { tipo: 'comida_fuera_de_plan', energia_kcal_estimada: 1200, estimada: true });
  // P12: inferencias del mismo tipo, casi todas deshechas
  const inferences = all("SELECT review_status FROM action_log WHERE inference_type = 'exceso_comida' AND origin = 'INFERRED_LLM'");
  assert.equal(inferences.length, 5);
  assert.equal(inferences.filter((i) => i.review_status === 'UNDONE').length, 4);
  // P13: la meta anterior quedó cumplida y la nueva activa
  const goals = Object.fromEntries(all('SELECT name, status FROM goals').map((g) => [g.name, g.status]));
  assert.equal(goals['Bajar grasa conservando músculo'], 'ACHIEVED');
  assert.equal(goals['Ganar músculo'], 'ACTIVE');
  // P14: del 6 al 14 de noviembre no hay peso
  assert.equal(one("SELECT COUNT(*) AS n FROM daily_checkins WHERE date BETWEEN '2026-11-06' AND '2026-11-14' AND body_weight_kg IS NULL").n, 9);
  // Ahorro: 17 transferencias a CETES
  assert.equal(one("SELECT COUNT(*) AS n FROM financial_transactions WHERE transaction_type = 'TRANSFER' AND category = 'ahorro'").n, 17);
});
