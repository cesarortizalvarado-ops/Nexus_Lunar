// R5: planes mensual y quincenal hacia adelante.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { monthOutlook, quincenaOutlook, incomeForQuincena } from '../../src/domain/planning/period-outlook.js';
import { createNexusCore } from '../../src/core/nexus-core.js';
import { seedDemo40Database } from '../../scripts/seed-demo-40.js';

const pago = (fecha, nombre, monto, extra = {}) => ({ fecha, tipo: 'pago', titulo: `Pagar ${nombre}`, monto_centavos: monto, vence: fecha, origen: { tipo: 'pago_fijo', nombre }, ...extra });

test('mes: pagos, ahorro y fechas en su día; un pago futuro no sale también como vencido', () => {
  const acciones = [
    pago('2027-01-05', 'Renta', 600000),
    { fecha: '2027-01-10', tipo: 'pago_vencido', titulo: 'Pagar Renta (vencido)', monto_centavos: 600000, vence: '2027-01-05' },
    { fecha: '2027-01-04', tipo: 'ahorro', titulo: 'Ahorro: $500', monto_centavos: 50000 },
    { fecha: '2027-01-12', tipo: 'fecha', titulo: 'Cumpleaños de Sofía' },
    { fecha: '2027-01-09', tipo: 'aviso_fecha', titulo: 'En 3 días: Cumpleaños' },
    pago('2027-02-05', 'Renta', 600000),
  ];
  const m = monthOutlook({ bounds: { desde: '2027-01-01', hasta: '2027-01-31' }, acciones, hoy: '2026-12-14' });
  assert.deepEqual(m.eventos.map((e) => e.tipo), ['ahorro', 'pago', 'fecha_importante']);
  assert.equal(m.totales.pagos_centavos, 600000, 'la renta cuenta una sola vez');
  assert.equal(m.totales.ahorro_centavos, 50000);
  assert.equal(m.totales.fechas_importantes, 1);
  // Si el vencimiento ya pasó y no hay pago registrado, sí sale como vencido
  const tarde = monthOutlook({ bounds: { desde: '2027-01-01', hasta: '2027-01-31' }, acciones, hoy: '2027-01-11' });
  assert.ok(tarde.eventos.some((e) => e.tipo === 'pago_vencido'));
});

test('quincena: cobro, apartados con su motivo, prorrateo anual y margen libre', () => {
  const bounds = { desde: '2026-12-16', hasta: '2026-12-31' };
  const acciones = [
    pago('2026-12-20', 'Internet', 45000),
    pago('2026-12-23', 'Google AI Pro', 50000),
    { fecha: '2026-12-21', tipo: 'ahorro', titulo: 'Ahorro: $500', monto_centavos: 50000 },
    { fecha: '2026-12-28', tipo: 'ahorro', titulo: 'Ahorro: $500', monto_centavos: 50000 },
  ];
  const q = quincenaOutlook({
    bounds,
    acciones,
    pagos_fijos: [{ name: 'Seguro del auto', amount: 4800, frequency: 'annual', dueDayOfMonth: 10, dueMonth: 3 }],
    ingresos: [{ amount: 9000, frequency: 'biweekly' }],
    presupuesto_comida_semanal_centavos: 70000,
    hoy: '2026-12-15',
  });
  assert.equal(q.cobro.fecha, '2026-12-15', 'la quincena se abre con el cobro del día 15');
  assert.equal(q.cobro.monto_centavos, 900000);
  const google = q.apartados.find((a) => a.para === 'Google AI Pro');
  assert.equal(google.monto_centavos, 50000);
  assert.equal(google.fecha, '2026-12-15');
  assert.match(google.explicacion, /aparta \$500 porque el miércoles 23 de diciembre se paga Google AI Pro/);
  const seguro = q.apartados.find((a) => a.tipo === 'prorrateo');
  assert.equal(seguro.monto_centavos, 20000, '1/24 de $4,800');
  assert.equal(q.ahorro_centavos, 100000);
  assert.equal(q.comida_centavos, 160000, '16 días de $700 por semana');
  assert.equal(q.margen_libre_centavos, 900000 - 45000 - 50000 - 20000 - 100000 - 160000);
  assert.deepEqual(q.avisos, []);
});

test('quincena: sin ingreso el margen es "sin dato" (nunca cero); si no alcanza, avisa', () => {
  const bounds = { desde: '2026-12-16', hasta: '2026-12-31' };
  const sin = quincenaOutlook({ bounds, acciones: [pago('2026-12-20', 'Renta', 600000)] });
  assert.equal(sin.cobro.monto_centavos, null);
  assert.equal(sin.margen_libre_centavos, null);
  assert.match(sin.avisos[0], /No hay ingreso/);
  const corto = quincenaOutlook({ bounds, acciones: [pago('2026-12-20', 'Renta', 600000)], ingresos: [{ amount: 8000, frequency: 'monthly' }], presupuesto_comida_semanal_centavos: 0 });
  assert.equal(corto.cobro.monto_centavos, 400000, 'sueldo mensual: la mitad por quincena');
  assert.match(corto.avisos.join(' '), /no alcanza: faltan \$2,000/);
  assert.equal(incomeForQuincena([{ amount: 1000, frequency: 'weekly' }], 14).monto_centavos, 200000);
});

test('Demo 40: mes y quincena desde la base, y publicación en el puente según la política', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nl-periodos-r5-'));
  try {
    const dataDir = path.join(root, 'data');
    await seedDemo40Database({ dataDir, backupDir: path.join(root, 'b') });
    const core = createNexusCore({ dataDir, backupDir: path.join(root, 'b'), timezone: 'America/Mexico_City', nowFn: () => new Date('2026-12-14T18:00:00Z') });
    try {
      const enero = core.periodViewService.outlook({ tipo: 'mes', fecha: '2027-01-10' });
      assert.deepEqual(enero.eventos.filter((e) => e.tipo === 'pago').map((e) => e.titulo), ['Pagar Renta', 'Pagar Internet']);
      assert.ok(enero.eventos.some((e) => e.tipo === 'fecha_importante' && e.fecha === '2027-01-12'));
      assert.ok(!enero.eventos.some((e) => e.tipo === 'pago_vencido'));
      const q = core.periodViewService.outlook({ tipo: 'quincena', fecha: '2026-12-20' });
      assert.equal(q.cobro.monto_centavos, 900000, 'ingreso quincenal del perfil');
      assert.equal(q.apartados.length, 1);
      assert.equal(q.apartados[0].para, 'Internet');

      // Publicación: sin montos ni títulos, solo fechas y tipos genéricos
      const ap = path.join(root, 'AsistentePersonal');
      fs.mkdirSync(ap);
      core.bridgeService.setFolder(ap);
      core.exportPolicyService.set({ destinos: { bandeja_salida: { activo: true, campos: ['agenda.horarios'] } } });
      const r = core.bridgeService.publishPlans();
      assert.equal(r.publicado, true);
      assert.ok(r.escritos.includes('mensual/mes_2026-12.json'));
      assert.ok(r.escritos.includes('quincenal/quincena_2026-12-16.json'));
      const qj = JSON.parse(fs.readFileSync(path.join(ap, 'NexusLunar', 'planes', 'quincenal', 'quincena_2026-12-16.json'), 'utf8'));
      assert.equal(qj.alcance, 'quincenal');
      assert.equal(qj.cobro.monto, undefined, 'sin finanzas.montos no salen cantidades');
      assert.equal(qj.margen_libre, undefined);
      assert.equal(qj.apartados[0].para, 'Pago', 'sin agenda.titulos no sale el nombre');
      assert.ok(!JSON.stringify(qj).includes('$'));
      // Sin cambios no se reescribe
      assert.deepEqual(core.bridgeService.publishPlans().escritos.filter((x) => /mensual|quincenal/.test(x)), []);
      // Con títulos (los montos nunca salen: la política no lo permite)
      assert.throws(() => core.exportPolicyService.set({ destinos: { bandeja_salida: { activo: true, campos: ['agenda.horarios', 'finanzas.montos'] } } }), /nunca sale/);
      core.exportPolicyService.set({ destinos: { bandeja_salida: { activo: true, campos: ['agenda.horarios', 'agenda.titulos'] } } });
      core.bridgeService.publishPlans();
      const qj2 = JSON.parse(fs.readFileSync(path.join(ap, 'NexusLunar', 'planes', 'quincenal', 'quincena_2026-12-16.json'), 'utf8'));
      assert.equal(qj2.apartados[0].para, 'Internet');
      assert.equal(qj2.apartados[0].monto, undefined);
      assert.match(qj2.apartados[0].explicacion, /aparta para Internet \(vence el 2026-12-20\)/);
      const md = fs.readFileSync(path.join(ap, 'NexusLunar', 'planes', 'mensual', 'mes_2027-01.md'), 'utf8');
      assert.match(md, /Cumpleaños de Sofía/);
    } finally {
      core.close?.();
    }
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
