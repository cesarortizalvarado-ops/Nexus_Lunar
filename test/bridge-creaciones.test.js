// Puente: hábitos, metas, eventos, ingresos y espacios que llegan de Gemini o Muse.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createNexusCore } from '../src/core/nexus-core.js';

test('puente — crea hábito, meta, evento, fecha, ingreso y elemento de espacio; todo queda en la bitácora', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nl-crea-'));
  const ap = path.join(root, 'AsistentePersonal');
  fs.mkdirSync(ap, { recursive: true });
  const core = createNexusCore({ dataDir: path.join(root, 'data'), backupDir: path.join(root, 'b'), timezone: 'America/Mexico_City', nowFn: () => new Date('2026-12-08T18:00:00Z') });
  try {
    const run = (operation_type, payload = {}) => {
      const r = core.executeOperation({ operation_type, payload, source: { actor_type: 'USER', source_id: 'USER_UI' } });
      assert.ok(r.success, `${operation_type}: ${r.errors?.[0]?.description}`);
      return r.result;
    };
    run('finance.accounts.create', { name: 'Débito ficticio', currency: 'MXN', account_type: 'CHECKING' });
    core.bridgeService.setFolder(ap);
    const eventos = [
      ['habito', { nombre: 'Leer', frecuencia: 'dias', dias: 'lunes, miércoles' }],
      ['meta', { titulo: 'Meta ficticia', fecha_objetivo: '2027-03-01' }],
      ['evento', { titulo: 'Dentista', fecha: '2026-12-10', hora: '17:00', minutos: 45 }],
      ['evento', { titulo: 'Cumpleaños de Ana', fecha: '2027-01-05', categoria: 'cumpleanos' }],
      ['ingreso', { fecha: '2026-12-08', total: 900, concepto: 'Pago ficticio' }],
      ['espacio', { area: 'home_logistics', clase: 'maintenance', titulo: 'Cambiar filtro', prioridad: 'alta' }],
      ['habito', { nombre: 'Sin días', frecuencia: 'dias' }],
      ['espacio', { area: 'home_logistics', clase: 'inexistente', titulo: 'X' }],
      ['jornada', { fecha: '2026-12-08', horas: 6, ganancia: 900, km: 120 }],
      ['clima', { fecha: '2026-12-09', lluvia_pct: 80, min_c: -2, ciudad: 'Ciudad ficticia' }],
    ].map(([tipo, datos], i) => ({ event_id: `ficticio-${i}`, tipo, datos }));
    fs.mkdirSync(path.join(ap, 'AGemini', 'capturas'), { recursive: true });
    fs.writeFileSync(path.join(ap, 'AGemini', 'capturas', 'x.json'), JSON.stringify({ formato: 'nexus-puente/2', origen: 'gemini', eventos }));
    run('bridge.folder.set', { carpeta: ap });
    await core.executeOperationAsync({ operation_type: 'bridge.process', payload: {}, source: { actor_type: 'SYSTEM', source_id: 'bridge-ticker' } });
    const acuse = fs.readdirSync(path.join(ap, 'NexusLunar', 'acuses')).map((f) => fs.readFileSync(path.join(ap, 'NexusLunar', 'acuses', f), 'utf8')).join('\n');
    assert.equal((acuse.match(/"aplicado"/g) ?? []).length, 8, acuse);
    const jornada = core.structuredSpacesService.queryItems({ area: 'career' }).items.find((i) => i.kind === 'shift');
    assert.deepEqual([jornada.amount, jornada.attrs.horas, jornada.attrs.km], [900, 6, 120]);
    const ingresos = () => core.financialTransactionService.listTransactions({}).filter((x) => x.description.startsWith('Jornada ')).map((x) => [x.transaction_type ?? x.type, x.amount]);
    assert.equal(ingresos().length, 1, JSON.stringify(ingresos()));
    assert.equal(jornada.attrs.ingreso.monto, 900);
    core.structuredSpacesService.saveItem({ id: jornada.id, is_deleted: true });
    assert.equal(ingresos().length, 2, 'quitar la jornada revierte el ingreso');
    assert.equal(ingresos().reduce((s, x) => s + x[1], 0), 0, JSON.stringify(ingresos()));
    const clima = core.weatherService.forecast({});
    assert.equal(clima.activo, true);
    assert.equal(clima.pronostico.find((d) => d.fecha === '2026-12-09').fuente, 'Gemini');
    assert.equal((acuse.match(/"rechazado"/g) ?? []).length, 2, acuse);

    assert.deepEqual(run('habits.list').find((h) => h.name === 'Leer').frequency.weekdays, [1, 3]);
    assert.ok(run('goals.list').some((g) => g.name === 'Meta ficticia'));
    assert.ok(core.calendarService.listEvents({}).some((e) => e.title === 'Dentista' && e.status === 'CONFIRMED' && e.start_at.startsWith('2026-12-10T23:00')));
    assert.ok(core.wellbeingService.listImportantDates({ status: 'ACTIVE' }).some((d) => d.title === 'Cumpleaños de Ana' && d.recurrence === 'ANNUAL'));
    assert.ok(core.financialTransactionService.listTransactions({ transaction_type: 'INCOME' }).some((t) => t.description === 'Pago ficticio'));
    assert.equal(core.structuredSpacesService.queryItems({ area: 'home_logistics' }).items.find((i) => i.title === 'Cambiar filtro').priority, 4);

    const log = core.actionLogService.list({ from: '2000-01-01', limit: 200 }).filter((e) => /Llegó de Gemini/.test(e.summary));
    assert.equal(log.length, 7);
    assert.ok(log.every((e) => e.origin === 'EXTERNAL_AGENT' && e.undoable), JSON.stringify(log.map((e) => [e.summary, e.origin, e.undoable])));
    for (const e of log) {
      const r = await core.executeOperationAsync({ operation_type: 'actionlog.undo', payload: { id: e.id }, source: { actor_type: 'USER', source_id: 'USER_UI' } });
      assert.ok(r.success, `${e.summary}: ${r.errors?.[0]?.description}`);
    }
    assert.ok(!core.calendarService.listEvents({}).some((e) => e.title === 'Dentista' && e.status !== 'CANCELLED'), 'el evento se cancela');
    assert.ok(!core.wellbeingService.listImportantDates({ status: 'ACTIVE' }).some((d) => d.title === 'Cumpleaños de Ana'));
  } finally {
    core.shutdown();
    fs.rmSync(root, { recursive: true, force: true });
  }
});
