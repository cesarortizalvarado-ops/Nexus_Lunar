// H-47: el sueño, el ánimo y las comidas que se capturan en Inicio, Salud
// Mental y Nutrición van a las mismas tablas que lee la agenda (registro del
// día y lo que pasó), no a notas sueltas. Datos FICTICIOS, carpeta temporal.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createNexusCore } from '../../src/core/nexus-core.js';
import { createCoreHttpServer } from '../../src/interfaces/http/http-server.js';
import { computeLoadFactor } from '../../src/domain/planning/load-factor.js';

const DAY = '2026-12-07';

test('H-47: sueño, ánimo y comida de las pantallas llegan a lo que lee la agenda', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-h47-'));
  const core = createNexusCore({ dataDir: dir, backupDir: path.join(dir, 'b'), nowFn: () => new Date('2026-12-08T04:00:00.000Z') });
  const server = createCoreHttpServer(core);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (method, p, body = null) => {
    const res = await fetch(`${base}${p}`, { method, headers: body ? { 'content-type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
    const json = await res.json();
    return { status: res.status, data: json.data, error: json.error ?? json.errors?.[0] };
  };
  try {
    // Salud Mental: sueño con calidad
    assert.equal((await call('PATCH', '/api/night/checkin', { date: DAY, sleep_hours: 5.5, sleep_quality: 2 })).status, 200);
    // Inicio: ánimo del check-in
    assert.equal((await call('POST', '/api/wellbeing/moods', { entry_date: DAY, mood_score: 2, energy_level: 3, stress_level: 4 })).status, 201);
    const [dia] = (await call('GET', `/api/night/checkins?from=${DAY}&to=${DAY}`)).data;
    assert.equal(dia.sleep_hours, 5.5);
    assert.equal(dia.sleep_quality, 2);
    assert.equal(dia.mood, 2);
    assert.equal(dia.stress, 4);
    // La semana de alivio cuenta ese sueño y ese ánimo
    const carga = computeLoadFactor({ checkins: Array.from({ length: 7 }, () => ({ sleep_hours: dia.sleep_hours, mood: dia.mood })), reglas: {} });
    assert.ok(carga.factor < 1, JSON.stringify(carga));

    // Nutrición: comida fuera del menú con calorías estimadas
    const comida = await call('PATCH', '/api/night/reality', {
      date: DAY, title: 'Torta de pierna', status: 'completed',
      details: { comida_fuera: true, momento: 'Comida', energia_kcal_estimada: 650 },
    });
    assert.equal(comida.status, 200);
    const log = (await call('GET', `/api/night/food-log?from=${DAY}&to=${DAY}`)).data;
    assert.equal(log.length, 1);
    assert.equal(log[0].titulo, 'Torta de pierna');
    assert.equal(log[0].energia_kcal_estimada, 650);
    // Y queda en la bitácora como cambio
    const bit = core.actionLogService.list({ limit: 50 }).filter((e) => e.entity_type === 'daily_checkin' || e.entity_type === 'reality_entry');
    assert.ok(bit.length >= 2);

    // Las pantallas ya no guardan sueño ni comida como notas sueltas
    for (const v of ['dashboard-view', 'mental-view', 'health-view', 'nutrition-view']) {
      const src = fs.readFileSync(path.resolve('public/js/views', `${v}.js`), 'utf8');
      assert.ok(!src.includes("'/api/memory'") && !src.includes('/api/memory?q='), `${v} todavía usa /api/memory`);
    }
  } finally {
    await new Promise((resolve) => server.close(resolve));
    core.shutdown();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
