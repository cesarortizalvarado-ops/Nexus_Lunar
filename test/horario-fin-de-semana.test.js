import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createNexusCore } from '../src/core/nexus-core.js';
import { buildWeekDraft } from '../src/application/planning/week-builder.js';
import { createNexusMcpServer } from '../src/integration/mcp/nexus-mcp-server.js';

const sueno = (draft, date) => draft.items
  .filter((i) => i.kind === 'sleep' && i.startsAt.startsWith(date))
  .map((i) => `${i.startsAt.slice(11, 16)}-${i.endsAt.slice(11, 16)}`);

test('fin de semana: sábado y domingo usan su propio horario de sueño', () => {
  // Semana del domingo 20 al sábado 26 de diciembre de 2026
  const draft = buildWeekDraft({
    weekStart: '2026-12-20',
    timezone: 'America/Mexico_City',
    anchors: { sleep: { start: '23:00', end: '06:00' }, sleepWeekend: { start: '00:00', end: '08:00' } },
  });
  assert.deepEqual(sueno(draft, '2026-12-20'), ['00:00-08:00']);
  assert.deepEqual(sueno(draft, '2026-12-21'), ['00:00-06:00', '23:00-00:00']);
  assert.deepEqual(sueno(draft, '2026-12-25'), ['00:00-06:00', '23:00-00:00']);
  assert.deepEqual(sueno(draft, '2026-12-26'), ['00:00-08:00']);
});

test('fin de semana: sin horario propio, todos los días iguales', () => {
  const draft = buildWeekDraft({ weekStart: '2026-12-20', timezone: 'America/Mexico_City', anchors: { sleep: { start: '22:00', end: '05:00' } } });
  for (const d of ['2026-12-20', '2026-12-23', '2026-12-26']) assert.deepEqual(sueno(draft, d), ['00:00-05:00', '22:00-00:00']);
});

test('horario por MCP: se guarda con bitácora, se deshace y valida', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nx-sueno-'));
  const core = createNexusCore({ dataDir: path.join(dir, 'data'), backupDir: path.join(dir, 'backups'), timezone: 'America/Mexico_City', nowFn: () => new Date('2026-12-13T18:00:00.000Z') });
  try {
    const mcp = createNexusMcpServer({ core });
    await mcp.callTool('nexus_set_sleep_schedule', { entre_semana: { dormir: '23:00', despertar: '06:00' } });
    const r = await mcp.callTool('nexus_set_sleep_schedule', { fin_de_semana: { dormir: '00:30', despertar: '08:30' } });
    assert.equal(r.executed, true);
    assert.deepEqual((await mcp.callTool('nexus_get_sleep_schedule', {})).fin_de_semana, { dormir: '00:30', despertar: '08:30' });
    assert.deepEqual(core.sleepScheduleService.get().entre_semana, { dormir: '23:00', despertar: '06:00' }, 'lo que no se manda no cambia');

    const ultima = core.actionLogService.list({ limit: 1 })[0];
    assert.match(ultima.summary, /fin de semana/);
    core.actionLogService.undo(ultima.id);
    assert.equal(core.sleepScheduleService.get().fin_de_semana, null);

    assert.throws(() => core.sleepScheduleService.set({ entre_semana: { dormir: '06:00', despertar: '23:00' } }), /16 horas/);
    assert.throws(() => core.sleepScheduleService.set({ entre_semana: { dormir: 'tarde', despertar: '06:00' } }), /HH:MM/);
    assert.throws(() => core.sleepScheduleService.set({}), /Di qué horario/);
  } finally {
    core.shutdown();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
