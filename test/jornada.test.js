// La jornada de app no es obligatoria para nada: sin cuentas en Finanzas se guarda igual.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createNexusCore } from '../src/core/nexus-core.js';

test('sin cuentas en Finanzas la jornada se guarda y no registra ingreso', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nl-jornada-'));
  const core = createNexusCore({ dataDir: path.join(root, 'data'), backupDir: path.join(root, 'b'), timezone: 'America/Mexico_City' });
  t.after(() => { core.close?.(); fs.rmSync(root, { recursive: true, force: true }); });
  const item = core.structuredSpacesService.saveItem({ area: 'career', kind: 'shift', title: 'Jornada', due_date: '2026-12-08', amount: 500, attrs: { horas: 5 } });
  assert.equal(item.amount, 500);
  assert.equal(item.attrs.ingreso, undefined);
});
