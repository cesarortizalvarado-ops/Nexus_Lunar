import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createNexusCore } from '../src/core/nexus-core.js';
import { SPACE_AREA_CATALOG } from '../src/domain/spaces/space-catalog.js';
import { BRIDGE_V2_TYPES, classifyEventV2, validateEnvelopeV2, validateRealDay } from '../src/domain/integration/bridge-contract-v2.js';

// Los ejemplos que se le dan a Muse deben pasar el contrato tal cual
test('FORMATO_MUSE.md: todos los ejemplos son válidos y cubren todos los tipos', () => {
  const md = fs.readFileSync(new URL('../docs/integraciones/FORMATO_MUSE.md', import.meta.url), 'utf8');
  const docs = [...md.matchAll(/```json\n([\s\S]*?)```/g)].map((m) => JSON.parse(m[1]));
  const tipos = new Set();
  const ids = new Set();
  for (const doc of docs) {
    if (doc.formato === 'nexus-real-diario/1') {
      const r = validateRealDay(doc, { origenCarpeta: 'muse', hoy: '2026-12-14' });
      assert.equal(r.ok, true, r.motivo);
      assert.equal(r.cuarentena, null);
      continue;
    }
    assert.equal(validateEnvelopeV2(doc, { origenCarpeta: 'muse' }).ok, true);
    for (const ev of doc.eventos) {
      const c = classifyEventV2(ev, { hoy: '2026-12-14' });
      assert.equal(c.estado, 'valido', `${ev.event_id}: ${c.motivo}`);
      assert.ok(!ids.has(ev.event_id), `event_id repetido: ${ev.event_id}`);
      ids.add(ev.event_id);
      tipos.add(ev.tipo);
      if (ev.tipo === 'espacio') assert.ok(SPACE_AREA_CATALOG[ev.datos.area]?.kinds[ev.datos.clase], `espacio inválido: ${ev.datos.area}/${ev.datos.clase}`);
    }
  }
  assert.deepEqual([...tipos].sort(), Object.keys(BRIDGE_V2_TYPES).sort());
});

test('puente: un pronóstico nuevo necesita event_id nuevo; el último recibido manda', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nl-clima-'));
  const ap = path.join(root, 'AsistentePersonal');
  const dir = path.join(ap, 'AMuse', 'capturas');
  fs.mkdirSync(dir, { recursive: true });
  const core = createNexusCore({ dataDir: path.join(root, 'data'), backupDir: path.join(root, 'b'), timezone: 'America/Mexico_City', nowFn: () => new Date('2026-12-14T12:00:00Z') });
  try {
    const source = { actor_type: 'USER', source_id: 'USER_UI' };
    core.executeOperation({ operation_type: 'bridge.folder.set', payload: { carpeta: ap }, source });
    const manda = async (nombre, event_id, lluvia_pct) => {
      fs.writeFileSync(path.join(dir, nombre), JSON.stringify({ formato: 'nexus-puente/2', origen: 'muse', eventos: [{ event_id, tipo: 'clima', datos: { fecha: '2026-12-15', lluvia_pct } }] }));
      await core.executeOperationAsync({ operation_type: 'bridge.process', payload: {}, source: { actor_type: 'SYSTEM', source_id: 'bridge-ticker' } });
      return core.weatherService.forecast({}).pronostico.find((d) => d.fecha === '2026-12-15').lluvia_pct;
    };
    assert.equal(await manda('a.json', 'muse-clima-envio1-15', 10), 10);
    assert.equal(await manda('b.json', 'muse-clima-envio1-15', 90), 10, 'mismo event_id: se ignora');
    assert.equal(await manda('c.json', 'muse-clima-envio2-15', 70), 70);
  } finally {
    core.close?.();
  }
});
