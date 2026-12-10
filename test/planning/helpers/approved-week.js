// Semana aprobada FICTICIA (2026-12-06 a 2026-12-12) para probar la noche y
// la mañana sobre Demo 40, mientras el sellado de planes llega en el paso 11.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createNexusCore } from '../../../src/core/nexus-core.js';
import { seedDemo40Database } from '../../../scripts/seed-demo-40.js';

export const WEEK = '2026-12-06';
export const MON = '2026-12-07';
export const TUE = '2026-12-08';

export function insertApprovedWeek(core) {
  const db = core.persistenceService.getDatabase();
  const at = '2026-12-05T21:00:00';
  db.prepare(`INSERT INTO week_plans (id, week_start, timezone, status, current_version, approved_version, approved_at, created_at, updated_at)
    VALUES ('plan-prueba', ?, 'America/Mexico_City', 'DRAFT', 1, 1, ?, ?, ?)`).run(WEEK, at, at, at);
  const items = [
    ['it-torso', 'exercise', 'Torso 1', `${MON}T18:00:00`, `${MON}T19:00:00`, 'IMPORTANT', { rutina: 'rutina.torso_1', rutina_semanal: 'rutina.semana_torso_pierna' }],
    ['it-renta', 'finance_action', 'Pagar renta', `${MON}T20:00:00`, `${MON}T20:30:00`, 'ESSENTIAL', {}],
    ['it-comida', 'meal', 'Pollo con brócoli cocido', `${MON}T14:00:00`, `${MON}T14:30:00`, 'IMPORTANT', { receta: 'receta.pollo_brocoli_cocido' }],
    ['it-pierna', 'exercise', 'Pierna 1', `${TUE}T18:00:00`, `${TUE}T19:00:00`, 'IMPORTANT', { rutina: 'rutina.pierna_1', rutina_semanal: 'rutina.semana_torso_pierna' }],
    ['it-lectura', 'habit', 'Lectura', `${TUE}T21:30:00`, `${TUE}T22:00:00`, 'COMPLEMENTARY', {}],
  ];
  const ins = db.prepare(`INSERT INTO week_items (id, week_plan_id, version, kind, title, starts_at, ends_at, priority_tier, flexibility, details_json)
    VALUES (?, 'plan-prueba', 1, ?, ?, ?, ?, ?, 'FLEXIBLE', ?)`);
  for (const [id, kind, title, s, e, tier, details] of items) ins.run(id, kind, title, s, e, tier, JSON.stringify(details));
  db.prepare("UPDATE week_plans SET status = 'APPROVED' WHERE id = 'plan-prueba'").run();
  return () => db.prepare("SELECT id, title, starts_at, ends_at, details_json FROM week_items WHERE week_plan_id = 'plan-prueba' ORDER BY id").all().map((r) => ({ ...r }));
}

export async function withDemo(fn, coreOptions = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-semana-'));
  const backupDir = path.join(dir, 'backups');
  try {
    seedDemo40Database({ dataDir: dir, backupDir });
    const core = createNexusCore({ dataDir: dir, backupDir, ...coreOptions });
    try {
      const snapshot = insertApprovedWeek(core);
      await fn(core, snapshot);
    } finally {
      core.shutdown();
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
