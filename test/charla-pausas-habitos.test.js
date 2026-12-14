// Bloque 1 (2026-12-13): charla de actualización, un solo deshacer por hábito
// marcado y rutinas con el día en que de verdad quedaron.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { createNexusCore } from '../src/core/nexus-core.js';
import { createNexusMcpServer } from '../src/integration/mcp/nexus-mcp-server.js';

function arrancar() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nl-charla-'));
  const core = createNexusCore({ dataDir: path.join(root, 'd'), backupDir: path.join(root, 'b'), timezone: 'America/Mexico_City', nowFn: () => new Date('2026-12-13T18:00:00Z') });
  return { core, cerrar: () => { core.shutdown(); fs.rmSync(root, { recursive: true, force: true }); } };
}

const charlas = (draft) => draft.bloques.filter((b) => b.kind === 'review').map((b) => `${b.starts_at.slice(11, 16)}-${b.ends_at.slice(11, 16)}`);

test('charla: sale a las 22:00 sin configurar, se cambia por MCP y se deshace', async () => {
  const { core, cerrar } = arrancar();
  try {
    const armado = core.weekDraftService.buildDraft('2026-12-20');
    assert.deepEqual(charlas(armado), Array(7).fill('22:00-22:15'));
    assert.ok(!armado.bloques.some((b) => /pausa/i.test(b.title)), 'sin pausas');

    const mcp = createNexusMcpServer({ core });
    const r = await mcp.callTool('nexus_set_night_talk', { hora: '21:30', minutos: 30 });
    assert.equal(r.executed, true);
    assert.deepEqual(charlas(core.weekDraftService.buildDraft('2026-12-20')), Array(7).fill('21:30-22:00'));
    const ultima = core.actionLogService.list({ limit: 20 }).find((e) => /Charla/.test(e.summary));
    core.actionLogService.undo(ultima.id);
    assert.deepEqual(core.nightTalkService.get(), { hora: '22:00', minutos: 15 });
    assert.throws(() => core.nightTalkService.set({ hora: '23:50', minutos: 30 }), /medianoche/);
  } finally { cerrar(); }
});

test('hábito con hueco: marcarlo deja una sola línea y un deshacer revierte todo', () => {
  const { core, cerrar } = arrancar();
  try {
    const leer = core.habitService.createHabit({ name: 'Leer', frequency: { type: 'DAILY' }, start_date: '2026-12-01' });
    core.weekDraftService.buildDraft('2026-12-20');
    core.weekDraftService.approve('2026-12-20');
    const date = '2026-12-21';
    const night = core.nightSessionService;
    const antes = core.actionLogService.list({ limit: 500 }).length;
    const marca = night.markHabit(date, { habit_id: leer.id });
    const lineas = core.actionLogService.list({ limit: 500 });
    assert.equal(lineas.length, antes + 1, 'una sola línea');
    assert.equal(night.nightContext(date).habitos[0].estado, 'COMPLETED');
    core.actionLogService.undo(marca.action_id);
    assert.equal(night.nightContext(date).habitos[0].estado, null);
    assert.ok(night.nightContext(date).bloques.every((b) => !b.realidad));
  } finally { cerrar(); }
});
