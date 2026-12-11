// O-13/O-19: una sola bitácora. Lo que hace el asistente queda en action_log
// (una línea por acción) y ya no en memory_records.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createNexusCore } from '../src/core/nexus-core.js';
import { createNexusMcpServer } from '../src/integration/mcp/nexus-mcp-server.js';

test('O-13 — el asistente escribe una sola línea en la bitácora nueva y nada en la vieja', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nl-una-bitacora-'));
  const core = createNexusCore({ dataDir: path.join(root, 'data'), backupDir: path.join(root, 'b'), timezone: 'America/Mexico_City', nowFn: () => new Date('2026-12-08T19:00:00.000Z') });
  try {
    const mcp = createNexusMcpServer({ core });
    const act = await mcp.callTool('nexus_create_task', { title: 'Tarea ficticia del asistente', due_date: '2026-12-10' });
    assert.equal(act.executed, true);
    const db = core.persistenceService.getReadDatabase();
    const viejas = db.prepare("SELECT COUNT(*) AS n FROM memory_records WHERE context_json LIKE '%ai_agent_action%'").get().n;
    assert.equal(viejas, 0, 'la bitácora vieja ya no recibe acciones');
    const lineas = core.actionLogService.list({ entityType: 'task' }).filter((e) => e.entity_id === act.result.id && !e.undo_of);
    assert.equal(lineas.length, 1, 'una sola línea por acción');
    assert.equal(lineas[0].id, act.actionId);
    assert.equal(lineas[0].tool_name, 'nexus_create_task');
    assert.equal(lineas[0].origin, 'USER_REQUEST');
    // Deshacer desde la bitácora (ruta general)
    const r = await core.executeOperationAsync({ operation_type: 'actionlog.undo', payload: { id: act.actionId }, source: { actor_type: 'USER' } });
    assert.equal(r.success, true, JSON.stringify(r.errors));
  } finally {
    core.shutdown();
    fs.rmSync(root, { recursive: true, force: true });
  }
});
