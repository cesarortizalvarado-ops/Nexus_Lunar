// Fase B: qué puede salir de la computadora, por destino y por campo.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createNexusCore } from '../src/core/nexus-core.js';
import { NEVER_EXPORT } from '../src/domain/integration/export-policy.js';

test('política de salida — entrega de planes encendida de fábrica (2026-12-12), clima apagado, lo de NUNCA no se puede activar', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nl-salida-'));
  const core = createNexusCore({ dataDir: dir, backupDir: path.join(dir, 'b'), timezone: 'America/Mexico_City' });
  try {
    const s = core.exportPolicyService;
    assert.equal(s.allows('bandeja_salida', 'agenda.horarios'), true, 'entrega de planes encendida por defecto');
    assert.equal(s.allows('bandeja_salida', 'agenda.titulos'), true);
    assert.equal(s.allows('clima', 'ubicacion.ciudad'), false, 'el clima (internet) sigue apagado');
    for (const campo of NEVER_EXPORT) assert.equal(s.allows('bandeja_salida', campo), false, `${campo} nunca sale`);
    for (const campo of ['salud.clinica', 'finanzas.montos', 'notas.personales', 'bienestar.animo', 'cuerpo.peso']) assert.ok(NEVER_EXPORT.includes(campo));

    s.set({ destinos: { bandeja_salida: { activo: true, campos: ['agenda.horarios', 'menu.comidas'] } } });
    assert.equal(s.allows('bandeja_salida', 'agenda.horarios'), true);
    assert.equal(s.allows('clima', 'agenda.horarios'), false, 'por destino');
    assert.equal(s.allows('bandeja_salida', 'ejercicio.sesiones'), false, 'por campo');

    assert.throws(() => s.set({ destinos: { bandeja_salida: { activo: true, campos: ['finanzas.montos'] } } }), /nunca sale/);
    assert.throws(() => s.set({ destinos: { otro: { activo: true, campos: [] } } }), /Destino desconocido/);

    const { datos, omitidos } = s.filter('bandeja_salida', { 'agenda.horarios': [1], 'finanzas.montos': 500, 'ejercicio.sesiones': [] });
    assert.deepEqual(Object.keys(datos), ['agenda.horarios']);
    assert.deepEqual(omitidos.sort(), ['ejercicio.sesiones', 'finanzas.montos']);
  } finally {
    core.shutdown();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('política de salida — se lee y cambia por la API con el token de la pantalla', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nl-salida-http-'));
  const core = createNexusCore({ dataDir: dir, backupDir: path.join(dir, 'b'), timezone: 'America/Mexico_City' });
  try {
    const r1 = await core.executeOperationAsync({ operation_type: 'export.policy.get', payload: {}, source: { actor_type: 'USER' } });
    assert.equal(r1.success, true);
    assert.equal(r1.result.politica.destinos.clima.activo, false);
    const r2 = await core.executeOperationAsync({ operation_type: 'export.policy.set', payload: { destinos: { clima: { activo: true, campos: ['ubicacion.ciudad'] } } }, source: { actor_type: 'USER' } });
    assert.equal(r2.success, true, JSON.stringify(r2.errors));
    assert.equal(core.exportPolicyService.allows('clima', 'ubicacion.ciudad'), true);
  } finally {
    core.shutdown();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('H-74 — descanso, ocio y avisos de pago o ahorro salen con nombre y sin montos; salud, fiscal y familia siguen privados', async () => {
  const { blockForExport, withoutMoney } = await import('../src/domain/integration/bridge-contract.js');
  const allowed = new Set(['agenda.horarios', 'agenda.titulos']);
  const b = (kind, source_area, title) => blockForExport({ kind, source_area, title, starts_at: '2026-12-14T10:00:00-06:00', ends_at: '2026-12-14T10:00:00-06:00' }, allowed);
  assert.equal(b('rest', 'wellbeing', 'Desconexión y relajación').titulo, 'Desconexión y relajación');
  assert.equal(b('leisure', 'wellbeing', 'Tiempo libre con intención').titulo, 'Tiempo libre con intención');
  assert.equal(b('finance_action', 'finance', 'Ahorro CETES: $500').titulo, 'Ahorro CETES');
  assert.equal(b('finance_action', 'finance', 'Pagar renta ($6,000)').titulo, 'Pagar renta');
  for (const area of ['health_medical', 'fiscal', 'family_care']) {
    const x = b('admin', area, 'Algo sensible');
    assert.equal(x.tipo, 'privado');
    assert.equal(x.titulo, undefined);
  }
  assert.equal(b('rest', 'wellbeing', 'Descanso').tipo, 'rest');
  assert.equal(blockForExport({ kind: 'rest', source_area: 'wellbeing', title: 'Descanso', starts_at: 'a', ends_at: 'b' }, new Set(['agenda.horarios'])).titulo, undefined, 'sin permiso de títulos, no sale el nombre');
  assert.equal(withoutMoney('Ahorro CETES: $1,500.50 MXN'), 'Ahorro CETES');
});
