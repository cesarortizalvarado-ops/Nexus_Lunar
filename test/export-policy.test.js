// Fase B: qué puede salir de la computadora, por destino y por campo.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createNexusCore } from '../src/core/nexus-core.js';

test('política de salida — en los planes sale todo por defecto (2026-12-12); el clima solo recibe la ubicación', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nl-salida-'));
  const core = createNexusCore({ dataDir: dir, backupDir: path.join(dir, 'b'), timezone: 'America/Mexico_City' });
  try {
    const s = core.exportPolicyService;
    for (const campo of ['agenda.horarios', 'agenda.titulos', 'finanzas.montos', 'cuerpo.peso', 'salud.molestias', 'salud.clinica', 'bienestar.animo', 'notas.personales']) {
      assert.equal(s.allows('bandeja_salida', campo), true, `${campo} encendido de fábrica`);
    }
    assert.equal(s.allows('clima', 'ubicacion.ciudad'), true);
    for (const campo of ['finanzas.montos', 'cuerpo.peso', 'salud.clinica', 'agenda.titulos']) assert.equal(s.allows('clima', campo), false, `al clima nunca va ${campo}`);
    assert.throws(() => s.set({ destinos: { clima: { activo: true, campos: ['finanzas.montos'] } } }), /no se envía a este destino/);

    // Sin apagadores por dato: aunque se guarde una lista corta, sale todo
    s.set({ destinos: { bandeja_salida: { activo: true, campos: ['agenda.horarios'] } } });
    assert.equal(s.allows('bandeja_salida', 'ejercicio.sesiones'), true);
    assert.equal(s.allows('bandeja_salida', 'finanzas.montos'), true);
    s.set({ destinos: { bandeja_salida: { activo: false, campos: [] } } });
    assert.equal(s.allows('bandeja_salida', 'agenda.horarios'), false, 'el destino completo sí se apaga');
    s.set({ destinos: { bandeja_salida: { activo: true, campos: [] } } });
    assert.throws(() => s.set({ destinos: { otro: { activo: true, campos: [] } } }), /Destino desconocido/);

    const { datos, omitidos } = s.filter('clima', { 'ubicacion.ciudad': 'x', 'finanzas.montos': 500 });
    assert.deepEqual(Object.keys(datos), ['ubicacion.ciudad']);
    assert.deepEqual(omitidos, ['finanzas.montos']);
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
    assert.equal(r1.result.politica.destinos.clima.activo, true);
    const r2 = await core.executeOperationAsync({ operation_type: 'export.policy.set', payload: { destinos: { clima: { activo: true, campos: ['ubicacion.ciudad'] } } }, source: { actor_type: 'USER' } });
    assert.equal(r2.success, true, JSON.stringify(r2.errors));
    assert.equal(core.exportPolicyService.allows('clima', 'ubicacion.ciudad'), true);
  } finally {
    core.shutdown();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('planes — todo sale con nombre; sin permiso de montos se quitan las cantidades; las áreas privadas se configuran en código', async () => {
  const { blockForExport, withoutMoney, PRIVATE_AREAS } = await import('../src/domain/integration/bridge-contract.js');
  const todo = new Set(['agenda.horarios', 'agenda.titulos', 'finanzas.montos']);
  const sinMontos = new Set(['agenda.horarios', 'agenda.titulos']);
  const item = (kind, source_area, title) => ({ kind, source_area, title, starts_at: '2026-12-14T10:00:00-06:00', ends_at: '2026-12-14T10:00:00-06:00' });
  assert.deepEqual(PRIVATE_AREAS, [], 'ninguna área es privada por defecto');
  assert.equal(blockForExport(item('admin', 'fiscal', 'Declaración anual'), todo).titulo, 'Declaración anual');
  assert.equal(blockForExport(item('finance_action', 'finance', 'Ahorro CETES: $500'), todo).titulo, 'Ahorro CETES: $500');
  assert.equal(blockForExport(item('finance_action', 'finance', 'Ahorro CETES: $500'), sinMontos).titulo, 'Ahorro CETES');
  const privado = blockForExport(item('admin', 'fiscal', 'Declaración anual'), todo, ['fiscal']);
  assert.equal(privado.tipo, 'privado');
  assert.equal(privado.titulo, undefined);
  assert.equal(blockForExport(item('rest', 'wellbeing', 'Descanso'), new Set(['agenda.horarios'])).titulo, undefined, 'sin permiso de títulos, no sale el nombre');
  assert.equal(withoutMoney('Ahorro CETES: $1,500.50 MXN'), 'Ahorro CETES');
});
