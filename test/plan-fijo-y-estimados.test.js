import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { createNexusCore } from '../src/core/nexus-core.js';

const perfil = (monto) => ({
  biometrics: { sex: 'male', birthDate: '1986-06-20', heightCm: 175, currentWeightKg: 80 },
  employments: [{ id: 'emp-1', type: 'fixed', title: 'Trabajo ficticio', workingHoursWindows: [{ dayOfWeek: 1, startHour: 9, endHour: 17 }], income: { amount: 1000, frequency: 'biweekly' } }],
  recurringCommitments: [{ name: 'Luz ficticia', amount: monto, frequency: 'monthly', dueDayOfMonth: 28, estimated: true }],
});

test('la quincena queda fija al publicarse y un pago que cambia solo se avisa', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nl-fijo-'));
  const core = createNexusCore({ dataDir: path.join(root, 'data'), backupDir: path.join(root, 'backups') });
  await core.start?.();
  try {
    const pv = core.periodViewService;
    core.specializedSpacesService.saveProfile(perfil(500));
    const lectura = pv.outlook({ tipo: 'quincena' });
    assert.equal(lectura.fijo, null, 'leer no fija nada');
    const hay = (o) => o.eventos.find((e) => e.titulo.includes('Luz ficticia'));
    const estimado = hay(lectura);
    assert.equal(estimado?.estimado, true, 'el pago se marca como estimado');

    pv.document({ tipo: 'quincena', fecha: null, allowed: new Set(['finanzas.montos', 'agenda.titulos']) });
    core.specializedSpacesService.saveProfile(perfil(650));
    const despues = pv.outlook({ tipo: 'quincena' });
    assert.equal(hay(despues).monto_centavos, 50000, 'el plan fijo no se reescribe');
    assert.match(despues.fijo.cambios.map((c) => c.texto).join(' '), /Luz ficticia: antes \$500, ahora \$650/);
  } finally {
    await core.stop?.();
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('el reloj interno fija la quincena y el mes aunque no haya carpeta de Drive', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nl-reloj-'));
  const core = createNexusCore({ dataDir: path.join(root, 'data'), backupDir: path.join(root, 'backups'), timezone: 'America/Mexico_City', nowFn: () => new Date('2026-12-16T18:00:00Z') });
  try {
    const pv = core.periodViewService;
    assert.equal(pv.isFrozen('quincena', '2026-12-16'), false);
    assert.equal(core.bridgeService.status().carpeta, null, 'sin carpeta del puente');
    const r = await core.runScheduledTick({});
    assert.deepEqual(r.periodosFijos.fijados.sort(), ['mes:2026-12', 'quincena:2026-12-16']);
    assert.equal(pv.isFrozen('quincena', '2026-12-16'), true);
    assert.equal(pv.isFrozen('mes', '2026-12-16'), true);
    const otra = await core.runScheduledTick({});
    assert.deepEqual(otra.periodosFijos.fijados, [], 'no se fija dos veces');
  } finally {
    core.shutdown();
    fs.rmSync(root, { recursive: true, force: true });
  }
});
