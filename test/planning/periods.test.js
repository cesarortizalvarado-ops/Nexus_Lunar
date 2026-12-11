// Fase D: mes y quincena calculados desde las semanas, archivados al cerrar.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createNexusCore } from '../../src/core/nexus-core.js';
import { seedDemo40Database } from '../../scripts/seed-demo-40.js';
import { periodBounds, validatePaydays } from '../../src/domain/planning/periods.js';

test('periodos — límites de mes y quincena con días de pago configurables', () => {
  assert.deepEqual(periodBounds('mes', '2026-02-10'), { tipo: 'mes', desde: '2026-02-01', hasta: '2026-02-28', clave: 'mes:2026-02' });
  const q1 = periodBounds('quincena', '2026-11-03');
  assert.equal(q1.desde, '2026-11-01');
  assert.equal(q1.hasta, '2026-11-15');
  const q2 = periodBounds('quincena', '2026-11-16');
  assert.equal(q2.desde, '2026-11-16');
  assert.equal(q2.hasta, '2026-11-30');
  assert.equal(periodBounds('quincena', '2026-11-15').hasta, '2026-11-15', 'el día de pago cierra su quincena');
  const otra = periodBounds('quincena', '2026-11-28', [10, 25]);
  assert.equal(otra.desde, '2026-11-26');
  assert.equal(otra.hasta, '2026-12-10');
  assert.deepEqual(validatePaydays([15, 'ultimo']), []);
  assert.ok(validatePaydays([31]).length);
});

test('periodos — Demo 40: noviembre se calcula de las semanas y queda archivado sin cambios', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nl-periodos-'));
  const dataDir = path.join(root, 'data');
  await seedDemo40Database({ dataDir, backupDir: path.join(root, 'b') });
  const core = createNexusCore({ dataDir, backupDir: path.join(root, 'b'), timezone: 'America/Mexico_City', nowFn: () => new Date('2026-12-08T18:00:00Z') });
  try {
    const nov = core.periodViewService.getPeriod({ tipo: 'mes', fecha: '2026-11-10' });
    assert.equal(nov.desde, '2026-11-01');
    assert.ok(nov.archivado?.sha256, 'un mes cerrado se archiva');
    assert.ok(nov.agenda.planeados > 50, `bloques del mes: ${nov.agenda.planeados}`);
    assert.ok(nov.agenda.cumplimiento_pct !== null);
    assert.ok(nov.semanas.length >= 4);
    assert.ok(nov.descanso.dias_con_registro > 0);
    assert.ok(nov.dinero.pagos_y_ahorro.some((p) => p.tipo === 'ahorro'), 'el ahorro CETES aparece');

    // Leer de nuevo da lo mismo; el archivo no se puede modificar
    const again = core.periodViewService.getPeriod({ tipo: 'mes', fecha: '2026-11-25' });
    assert.equal(again.archivado.sha256, nov.archivado.sha256);
    assert.throws(() => core.persistenceService.getDatabase().prepare("UPDATE period_archives SET resumen_json = '{}' WHERE clave = 'mes:2026-11'").run(), /no se modifica/);
    assert.equal(core.periodViewService.verifyArchive('mes:2026-11').integro, true);

    // El mes en curso no se archiva
    const dic = core.periodViewService.getPeriod({ tipo: 'mes' });
    assert.equal(dic.en_curso, true);
    assert.equal(dic.archivado, null);

    // Día de pago configurable
    const r = await core.executeOperationAsync({ operation_type: 'period.paydays.set', payload: { paydays: [10, 25] }, source: { actor_type: 'USER' } });
    assert.equal(r.success, true, JSON.stringify(r.errors));
    const q = core.periodViewService.getPeriod({ tipo: 'quincena' });
    assert.equal(q.desde, '2026-11-26');
    assert.equal(q.hasta, '2026-12-10');
  } finally {
    core.shutdown();
    fs.rmSync(root, { recursive: true, force: true });
  }
});
