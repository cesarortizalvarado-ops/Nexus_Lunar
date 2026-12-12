// Fase E: banco (CSV), actividad (Google Fit / ActivityWatch) y clima.
// Todo con datos ficticios y sin internet (el clima usa un servicio simulado).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createNexusCore } from '../src/core/nexus-core.js';
import { seedDemo40Database } from '../scripts/seed-demo-40.js';
import { parseAmount, parseBankCsv } from '../src/domain/finance/bank-csv.js';
import { parseActivityWatch, parseFitCsv } from '../src/domain/personal/activity-import.js';
import { weatherSuggestions } from '../src/domain/integration/weather.js';

function withCore(fn, extra = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nl-fase-e-'));
  const core = createNexusCore({ dataDir: dir, backupDir: path.join(dir, 'b'), timezone: 'America/Mexico_City', nowFn: () => new Date('2026-12-08T18:00:00Z'), ...extra });
  return Promise.resolve().then(() => fn(core, dir)).finally(() => { core.shutdown(); fs.rmSync(dir, { recursive: true, force: true }); });
}

test('banco — montos y formatos comunes', () => {
  assert.equal(parseAmount('$1,234.56'), 1234.56);
  assert.equal(parseAmount('(250.00)'), -250);
  assert.equal(parseAmount('1.234,50'), 1234.5);
  assert.equal(parseAmount('-89'), -89);
  assert.ok(Number.isNaN(parseAmount('doce')));
  const r = parseBankCsv('Fecha;Concepto;Cargo;Abono\n03/12/2026;WALMART SUC 123;850,00;\n04/12/2026;NOMINA FICTICIA;;15.000,00\n31/02/2026;MAL;1;\n');
  assert.equal(r.ok, true);
  assert.equal(r.delimitador, ';');
  assert.deepEqual(r.movimientos.map((m) => [m.fecha, m.tipo, m.monto, m.categoria]), [['2026-12-03', 'EXPENSE', 850, 'comida'], ['2026-12-04', 'INCOME', 15000, 'ingreso']]);
  assert.equal(r.errores.length, 1, 'fecha inexistente se reporta');
  assert.equal(parseBankCsv('a,b\n1,2').ok, false);
});

test('banco — vista previa, importar una vez y omitir repetidos', () => withCore(async (core) => {
  const acc = core.financialAccountService.createAccount({ name: 'Débito ficticio', account_type: 'BANK', currency: 'MXN', initial_balance: 10000 });
  const csv = 'fecha,descripcion,monto\n2026-12-01,OXXO 55,-45.50\n2026-12-01,OXXO 55,-45.50\n2026-12-02,CFE recibo,-380\n';
  const pre = core.bankImportService.preview({ csv, account_id: acc.id });
  assert.equal(pre.movimientos.length, 3);
  assert.ok(pre.movimientos.every((m) => !m.repetido));
  const r1 = await core.executeOperationAsync({ operation_type: 'bank.csv.import', payload: { csv, account_id: acc.id }, source: { actor_type: 'USER' } });
  assert.equal(r1.success, true, JSON.stringify(r1.errors));
  assert.equal(r1.result.importados, 3, 'dos cafés iguales el mismo día son dos movimientos');
  const r2 = core.bankImportService.import({ csv, account_id: acc.id });
  assert.equal(r2.importados, 0);
  assert.equal(r2.repetidos, 3);
  const tx = core.financialTransactionService.listTransactions({ account_id: acc.id }).filter((t) => t.transaction_type === 'EXPENSE');
  assert.equal(tx.length, 3);
  assert.ok(tx.some((t) => t.category === 'comida'), 'OXXO cuenta como comida para la agenda (F-4)');
  assert.ok(core.bankImportService.preview({ csv, account_id: acc.id }).movimientos.every((m) => m.repetido));
}));

test('actividad — Google Fit y ActivityWatch por día, reimportar no duplica', () => withCore(async (core) => {
  const fit = 'Fecha,Recuento de minutos de movimiento,Calorías (kcal),Distancia (m),Recuento de pasos\n2026-12-01,42,2100,5400,7012\n2026-12-02,15,1900,1200,2300\nmal,1,1,1,1\n';
  assert.equal(parseFitCsv(fit).dias.length, 2);
  const r = core.activityImportService.importFit({ csv: fit });
  assert.equal(r.dias, 2);
  assert.equal(r.con_error, 1);
  core.activityImportService.importFit({ csv: fit });
  const aw = { buckets: { 'aw-watcher-window_pc': { events: [
    { timestamp: '2026-12-01T15:00:00Z', duration: 3600, data: { app: 'Firefox' } },
    { timestamp: '2026-12-01T17:00:00Z', duration: 1800, data: { app: 'Code' } },
    { timestamp: '2026-12-02T05:00:00Z', duration: 600, data: { app: 'Firefox' } },
  ] } } };
  const parsed = parseActivityWatch(aw);
  assert.equal(parsed.ok, true);
  core.activityImportService.importActivityWatch({ json: JSON.stringify(aw) });
  const dias = core.activityImportService.list({ desde: '2026-11-30', hasta: '2026-12-08' });
  const d1 = dias.find((d) => d.fecha === '2026-12-01');
  assert.equal(d1.pasos, 7012);
  assert.equal(d1.minutos_computadora, 100, '60 + 30 + 10 (el de las 23:00 locales cuenta para el día 1)');
  assert.deepEqual(d1.fuentes.sort(), ['activitywatch', 'google_fit']);
  // 05:00 UTC del 2 de diciembre es todavía el 1 de diciembre en Ciudad de México
  assert.equal(dias.find((d) => d.fecha === '2026-12-02').minutos_computadora, null);
  assert.equal(d1.apps[0].app, 'Firefox');
  assert.throws(() => core.activityImportService.importActivityWatch({ json: '{nada' }), /JSON válido/);
}));

test('clima — apagado no consulta; activo sugiere sin cambiar el plan; servicio caído no rompe nada', async () => {
  assert.equal(weatherSuggestions([{ fecha: '2026-12-09', lluvia_pct: 80, max_c: 20, min_c: 10 }], [{ id: 'x', title: 'Caminata en el parque', starts_at: '2026-12-09T18:00:00' }])[0].motivo, 'lluvia');
  assert.equal(weatherSuggestions([{ fecha: '2026-12-09', lluvia_pct: 80 }], [{ id: 'y', title: 'Pesas en casa', starts_at: '2026-12-09T18:00:00' }]).length, 0, 'solo actividades al aire libre');

  const llamadas = [];
  let caido = false;
  const fetchFn = async (url) => {
    llamadas.push(url);
    if (caido) throw new Error('sin conexión');
    return { ok: true, json: async () => ({ daily: { time: ['2026-12-08', '2026-12-09'], precipitation_probability_max: [10, 85], temperature_2m_max: [22, 19], temperature_2m_min: [9, 8] } }) };
  };
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nl-clima-'));
  await seedDemo40Database({ dataDir: path.join(root, 'd'), backupDir: path.join(root, 'b') });
  const core = createNexusCore({ dataDir: path.join(root, 'd'), backupDir: path.join(root, 'b'), timezone: 'America/Mexico_City', nowFn: () => new Date('2026-12-08T15:00:00Z'), fetchFn });
  try {
    core.exportPolicyService.set({ destinos: { clima: { activo: false, campos: [] } } });
    core.weatherService.setLocation({ ciudad: 'Ciudad ficticia', latitud: 19.43261, longitud: -99.13321 });
    const off = await core.weatherService.refresh();
    assert.equal(off.actualizado, false);
    assert.equal(llamadas.length, 0, 'sin permiso no sale nada');

    core.exportPolicyService.set({ destinos: { clima: { activo: true, campos: ['ubicacion.ciudad'] } } });
    const on = await core.weatherService.refresh();
    assert.equal(on.actualizado, true);
    assert.match(llamadas[0], /latitude=19\.4&longitude=-99\.1/, 'coordenadas redondeadas');
    assert.ok(!/ficticia/i.test(llamadas[0]), 'el nombre de la ciudad no sale');
    const f = core.weatherService.forecast({});
    assert.equal(f.pronostico.length, 2);

    caido = true;
    const fail = await core.weatherService.refresh();
    assert.equal(fail.actualizado, false);
    assert.match(fail.motivo, /último pronóstico/);
    assert.equal(core.weatherService.forecast({}).pronostico.length, 2, 'se conserva el último pronóstico');
  } finally {
    core.shutdown();
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('actividad — encabezados con guion bajo (minutos_activos) también se leen', async () => {
  const { parseFitCsv } = await import('../src/domain/personal/activity-import.js');
  const r = parseFitCsv('fecha,pasos,minutos_activos\n2026-12-08,7400,35\n');
  assert.equal(r.ok, true);
  assert.equal(r.dias[0].minutos_activos, 35);
});

test('clima — la ciudad se detecta por IP, se corrige por nombre y lo escrito manda', async () => {
  const llamadas = [];
  let ahora = '2026-12-08T15:00:00Z';
  const fetchFn = async (url) => {
    const u = String(url);
    llamadas.push(u);
    if (u.includes('ipapi.co')) return { ok: true, json: async () => ({ ip: '203.0.113.7', city: 'Puebla', latitude: 19.0413, longitude: -98.2062 }) };
    if (u.includes('geocoding-api')) return { ok: true, json: async () => ({ results: [{ name: 'Toluca', latitude: 19.2878, longitude: -99.6532 }] }) };
    return { ok: true, json: async () => ({ daily: { time: ['2026-12-09'], precipitation_probability_max: [10], temperature_2m_max: [22], temperature_2m_min: [9] } }) };
  };
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nl-ubicacion-'));
  const core = createNexusCore({ dataDir: path.join(root, 'd'), backupDir: path.join(root, 'b'), timezone: 'America/Mexico_City', nowFn: () => new Date(ahora), fetchFn });
  try {
    assert.equal((await core.weatherService.refresh()).actualizado, true);
    assert.deepEqual(core.weatherService.forecast({}).ubicacion, { ciudad: 'Puebla', origen: 'ip' });
    assert.ok(!JSON.stringify(core.persistenceService.getDatabase().prepare('SELECT * FROM system_modules').all()).includes('203.0.113.7'), 'la IP no se guarda');

    const antes = llamadas.length;
    await core.weatherService.refresh();
    assert.ok(!llamadas.slice(antes).some((u) => u.includes('ipapi')), 'no se vuelve a detectar el mismo día');

    await core.weatherService.setCity('Toluca');
    ahora = '2026-12-10T15:00:00Z';
    await core.weatherService.refresh();
    assert.deepEqual(core.weatherService.forecast({}).ubicacion, { ciudad: 'Toluca', origen: 'manual' });
    assert.match(llamadas.at(-1), /latitude=19\.3&longitude=-99\.7/);

    core.exportPolicyService.set({ destinos: { clima: { activo: true, campos: ['ubicacion.ciudad'] } } });
    const n = llamadas.length;
    await core.weatherService.setCity('');
    assert.equal(llamadas.length, n, 'sin permiso de IP no se detecta');
    assert.equal(core.weatherService.forecast({}).ubicacion, null);
  } finally {
    core.shutdown();
    fs.rmSync(root, { recursive: true, force: true });
  }
});
