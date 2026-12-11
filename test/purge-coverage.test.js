// Fase B: toda tabla está clasificada para la purga (se borra o se conserva con motivo).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createNexusCore } from '../src/core/nexus-core.js';
import { PURGE_KEPT_TABLES, PURGE_TABLE_GROUPS } from '../src/application/system/purge-service.js';

test('purga — ninguna tabla queda sin clasificar, y ninguna está en las dos listas', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nl-purga-cob-'));
  const core = createNexusCore({ dataDir: dir, backupDir: path.join(dir, 'b'), timezone: 'America/Mexico_City' });
  try {
    const all = core.persistenceService.getReadDatabase()
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").all().map((r) => r.name);
    const purged = new Set(PURGE_TABLE_GROUPS.flatMap(([, t]) => t));
    const kept = new Set(Object.keys(PURGE_KEPT_TABLES));
    const sinClasificar = all.filter((t) => !purged.has(t) && !kept.has(t));
    assert.deepEqual(sinClasificar, [], `Tablas nuevas sin decidir si la purga las borra: ${sinClasificar.join(', ')}`);
    assert.deepEqual([...purged].filter((t) => kept.has(t)), []);
    assert.deepEqual([...purged].filter((t) => !all.includes(t)), [], 'la purga no nombra tablas que no existen');
  } finally {
    core.shutdown();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
