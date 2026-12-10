// Paso 11b (F1.12, R-12, R-13): rutas HTTP de la semana, las 3 capas de un
// día, el cierre del día sin IA y el resumen de la mañana. Datos FICTICIOS
// (Demo 40), servidor local en un puerto libre y carpeta temporal.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import { seedDemo40Database } from '../../scripts/seed-demo-40.js';
import { createNexusCore } from '../../src/core/nexus-core.js';
import { createCoreHttpServer } from '../../src/interfaces/http/http-server.js';

const WEEK = '2026-12-06';
const MON = '2026-12-07';
const TUE = '2026-12-08';

test('HTTP: armar, mover, aprobar, 3 capas, cerrar el día y resumen de la mañana', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-semana-http-'));
  const backupDir = path.join(dir, 'backups');
  seedDemo40Database({ dataDir: dir, backupDir });
  // "Hoy" es el lunes 7 por la noche (hora de Ciudad de México)
  const core = createNexusCore({ dataDir: dir, backupDir, nowFn: () => new Date('2026-12-08T04:00:00.000Z') });
  const server = createCoreHttpServer(core);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (method, p, body = null) => {
    const res = await fetch(`${base}${p}`, {
      method,
      headers: body ? { 'content-type': 'application/json' } : {},
      body: body ? JSON.stringify(body) : undefined,
    });
    const json = await res.json();
    return { status: res.status, data: json.data, error: json.error ?? json.errors?.[0] };
  };

  try {
    // Sin borrador todavía: 404 (la vista muestra "Armar borrador")
    assert.equal((await call('GET', `/api/week/draft?weekStart=${WEEK}`)).status, 404);
    // Sin weekStart usa la semana de hoy
    const built = await call('POST', '/api/week/draft', { weekStart: WEEK });
    assert.equal(built.status, 201);
    assert.equal((await call('GET', '/api/week/draft')).data.semana_inicio, WEEK);

    const lect = built.data.bloques.find((b) => b.title === 'Lectura' && b.starts_at.startsWith(TUE));
    const moved = await call('PATCH', '/api/week/draft/move', { weekStart: WEEK, item_id: lect.id, start: '21:00' });
    assert.equal(moved.status, 200);
    assert.equal(moved.data.version, 2);
    // Un choque se explica con 409 y no crea versión
    const clash = await call('PATCH', '/api/week/draft/move', { weekStart: WEEK, item_id: lect.id, start: '18:00' });
    assert.equal(clash.status, 409);
    assert.match(clash.error.description, /ocupa/);
    // Los cambios no se aceptan por GET ni por POST en rutas de edición
    assert.equal((await call('POST', '/api/week/draft/move', { weekStart: WEEK })).status >= 400, true);

    // H-46: sin el token de la pantalla, aprobar se rechaza
    const intruso = await call('POST', '/api/week/draft/approve', { weekStart: WEEK });
    assert.equal(intruso.status, 403);
    const res = await fetch(`${base}/api/week/draft/approve`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-nexus-ui-token': server.uiSessionToken },
      body: JSON.stringify({ weekStart: WEEK }),
    });
    const approved = { status: res.status, ...(await res.json()) };
    assert.equal(approved.status, 201);
    assert.equal(approved.data.version, 2);
    const seal = await call('GET', `/api/week/seal?weekStart=${WEEK}`);
    assert.equal(seal.data.ok, true);

    // 3 capas del lunes antes de cerrar el día
    const before = (await call('GET', `/api/day/layers?date=${MON}`)).data;
    assert.equal(before.sin_plan, false);
    assert.ok(before.aprobado.length > 0);
    assert.equal(before.real.length, 0);
    const gym = before.del_dia.find((b) => b.tipo === 'exercise');
    assert.ok(gym, 'el lunes tiene ejercicio');

    // Cerrar el día con el formulario (sin IA): no fue al gym por la rodilla
    const ctx = (await call('GET', `/api/night/context?date=${MON}`)).data;
    assert.ok(ctx.bloques.some((b) => b.id === gym.id));
    const closed = await call('POST', '/api/night/form', {
      date: MON,
      form: {
        bloques: [{ item_id: gym.id, status: 'missed_with_reason', reason: 'Me dolía la rodilla' }],
        registro: { sleep_hours: 7, mood: 3 },
        molestias: [{ zona: 'rodilla', nota: 'Dolor al bajar escaleras' }],
      },
    });
    assert.equal(closed.status, 201);
    assert.ok(Array.isArray(closed.data.para_decir));
    // H-22: sueño, trabajo, descansos y tiempo libre no se piden como "sin registrar"
    assert.ok(closed.data.sin_registrar.length > 0);
    assert.ok(closed.data.sin_registrar.every((i) => !/Trabajo|Descanso nocturno|Tiempo libre|Pausa|Desconexión/.test(i.titulo)));

    // Capas: lo real quedó aparte y el plan aprobado no cambió
    const after = (await call('GET', `/api/day/layers?date=${MON}`)).data;
    assert.deepEqual(after.aprobado, before.aprobado);
    assert.equal(after.real.find((r) => r.bloque === gym.id).estado, 'missed_with_reason');

    // El martes ya muestra los ajustes de la noche en el plan del día, no en el aprobado
    const tue = (await call('GET', `/api/day/layers?date=${TUE}`)).data;
    // H-20: la sesión del martes cambia a la versión sin rodilla, con su motivo
    const cambio = tue.ajustes.find((a) => a.tipo === 'REPLACE');
    assert.ok(cambio, 'el martes tiene el cambio por la rodilla');
    assert.match(cambio.motivo, /rodilla/);
    const sesion = tue.del_dia.find((b) => b.id === cambio.bloque);
    assert.match(sesion.titulo, /rodilla/i);
    assert.ok(tue.aprobado.every((b) => !/sin carga de rodilla/i.test(b.titulo)));

    // Resumen de la mañana del martes, con la lectura a las 21:00
    const brief = await call('GET', `/api/morning/brief?date=${TUE}`);
    assert.equal(brief.status, 200);
    assert.match(brief.data.texto, /21:00/);

    assert.equal((await call('GET', `/api/week/seal?weekStart=${WEEK}`)).data.ok, true);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    core.shutdown();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
