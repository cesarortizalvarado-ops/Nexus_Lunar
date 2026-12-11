// Fase G: pruebas de aceptación del documento maestro, todas con datos
// FICTICIOS (Demo 40). Ollama apagado, sin internet, eventos repetidos,
// inválidos o contradictorios, IA que inventa cifras, proveedor caído y
// restaurar un respaldo con las tablas nuevas.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createNexusCore } from '../src/core/nexus-core.js';
import { seedDemo40Database } from '../scripts/seed-demo-40.js';

const WEEK = '2026-12-06';
const TUE = '2026-12-08';
const NOW = () => new Date('2026-12-08T15:00:00Z');
const OFFLINE = async () => { throw new TypeError('fetch failed (sin red)'); };

async function withDemo(fetchFn, fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nl-acept-'));
  const backupDir = path.join(dir, 'b');
  try {
    seedDemo40Database({ dataDir: dir, backupDir });
    const core = createNexusCore({ dataDir: dir, backupDir, timezone: 'America/Mexico_City', nowFn: NOW, fetchFn, ollamaEndpoint: 'http://127.0.0.1:11434', ollamaModel: 'demo:1b' });
    try { await fn(core, dir); } finally { core.shutdown(); }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
const op = async (core, operation_type, payload = {}, actor_type = 'USER') => core.executeOperationAsync({ operation_type, payload, source: { actor_type } });

test('aceptación — Ollama apagado y sin internet: la semana, la noche y la mañana funcionan sin IA', async () => {
  await withDemo(OFFLINE, async (core) => {
    const built = await op(core, 'week.draft.build', { weekStart: '2026-12-13' });
    assert.equal(built.success, true, JSON.stringify(built.errors));
    const brief = await core.morningBriefService.morningBrief(TUE, { useAi: true });
    assert.equal(brief.redaccion?.modo ?? brief.modo, 'plantilla', 'sin IA se usa la plantilla');
    assert.ok((brief.texto ?? '').length > 20);
    // Clima sin red: no rompe nada y lo explica
    core.exportPolicyService.set({ destinos: { clima: { activo: true, campos: ['ubicacion.ciudad'] } } });
    core.weatherService.setLocation({ ciudad: 'Ciudad ficticia', latitud: 19.43, longitud: -99.13 });
    const w = await core.weatherService.refresh();
    assert.equal(w.actualizado, false);
    assert.match(w.motivo, /No se pudo consultar/);
    assert.ok(core.weatherService.forecast({}).ultimo_error);
  });
});

test('aceptación — proveedor caído (500) y respuesta basura: se conserva el último pronóstico', async () => {
  let mode = 'ok';
  const fetchFn = async (url) => {
    const u = String(url);
    if (!u.includes('open-meteo')) return OFFLINE();
    if (mode === '500') return new Response('caído', { status: 500 });
    if (mode === 'basura') return new Response(JSON.stringify({ hola: 1 }), { status: 200 });
    return new Response(JSON.stringify({ daily: { time: [TUE], precipitation_probability_max: [80], temperature_2m_max: [22], temperature_2m_min: [10] } }), { status: 200 });
  };
  await withDemo(fetchFn, async (core) => {
    core.exportPolicyService.set({ destinos: { clima: { activo: true, campos: ['ubicacion.ciudad'] } } });
    core.weatherService.setLocation({ ciudad: 'Ciudad ficticia', latitud: 19.43, longitud: -99.13 });
    assert.equal((await core.weatherService.refresh()).actualizado, true);
    const antes = core.weatherService.forecast({}).pronostico;
    mode = '500';
    assert.match((await core.weatherService.refresh()).motivo, /500/);
    mode = 'basura';
    assert.equal((await core.weatherService.refresh()).actualizado, false);
    assert.deepEqual(core.weatherService.forecast({}).pronostico, antes, 'el último pronóstico bueno sigue');
  });
});

test('aceptación — eventos repetidos, inválidos y contradictorios del puente', async () => {
  await withDemo(OFFLINE, async (core) => {
    const b = core.bridgeService;
    const doc = { formato: 'nexus-puente/1', origen: 'agente_prueba', eventos: [
      { event_id: 'e1', tipo: 'captura', datos: { texto: 'Comprar focos (ficticio)' } },
      { event_id: 'e2', tipo: 'realidad', datos: { fecha: '2026-12-20', titulo: 'Caminata', estado: 'completed' } },
      { event_id: 'e3', tipo: 'tarea', datos: { titulo: 'Pagar algo', fecha_limite: '2026-11-01' } },
      { event_id: 'e4', tipo: 'captura', datos: { texto: 'x', campo_raro: 1 } },
    ] };
    const r1 = b.processDocument(doc);
    assert.deepEqual(r1.resultados.map((r) => r.estado), ['aplicado', 'cuarentena', 'cuarentena', 'rechazado']);
    const r2 = b.processDocument(doc);
    assert.ok(r2.resultados.every((r) => r.estado === 'repetido'), 'lo repetido no se aplica dos veces');
    assert.equal(b.processDocument({ formato: 'otro/9', origen: 'x', eventos: [] }).ok, false);
    assert.equal(b.processDocument({ formato: 'nexus-puente/1', origen: 'x', eventos: [], extra: true }).ok, false, 'un archivo "parecido" no pasa');
  });
});

test('aceptación — una IA que inventa cifras no llega al usuario', async () => {
  const fetchFn = async (url, init = {}) => {
    const u = String(url);
    if (u.endsWith('/api/tags')) return new Response(JSON.stringify({ models: [{ name: 'demo:1b' }] }), { status: 200 });
    if (u.endsWith('/api/generate')) {
      const prompt = JSON.parse(init.body || '{}').prompt ?? '';
      const base = prompt.split('Resumen base:\n')[1]?.split('\n\nDatos:')[0] ?? '';
      return new Response(JSON.stringify({ response: JSON.stringify({ texto: `${base}\nAdemás gastaste $9,999 y a las 05:05 hay junta.` }) }), { status: 200 });
    }
    return OFFLINE();
  };
  await withDemo(fetchFn, async (core) => {
    const brief = await core.morningBriefService.morningBrief(TUE, { useAi: true });
    assert.equal(brief.redaccion?.modo ?? brief.modo, 'plantilla');
    assert.doesNotMatch(brief.texto, /9,999|05:05/);
  });
});

test('aceptación — la semana aprobada no cambia por nada de fuera (clima, puente, actividad)', async () => {
  await withDemo(OFFLINE, async (core) => {
    const built = await op(core, 'week.draft.build', { weekStart: '2026-12-13' });
    assert.equal(built.success, true);
    core.weekDraftService.approve('2026-12-13', { frase: 'apruebo la semana' });
    const sello = core.weekDraftService.verifySeal('2026-12-13');
    core.bridgeService.processDocument({ formato: 'nexus-puente/1', origen: 'agente_prueba', eventos: [{ event_id: 'z1', tipo: 'tarea', datos: { titulo: 'Tarea de un agente' } }] });
    core.activityImportService.importFit({ csv: 'fecha,pasos\n2026-12-14,8000\n' });
    assert.deepEqual(core.weekDraftService.verifySeal('2026-12-13'), sello);
    assert.equal(core.weekDraftService.verifySeal('2026-12-13').ok, true);
  });
});

test('aceptación — restaurar un respaldo devuelve también las tablas nuevas', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nl-acept-rest-'));
  const dataDir = path.join(root, 'data');
  const backupDir = path.join(root, 'b');
  const drive = path.join(root, 'mi-drive');
  const cli = (args) => spawnSync(process.execPath, [path.resolve('src/infrastructure/database-cli.js'), ...args], {
    env: { ...process.env, NEXUS_LUNAR_DATA_DIR: dataDir, NEXUS_LUNAR_BACKUP_DIR: backupDir, NEXUS_LUNAR_TIMEZONE: 'America/Mexico_City' }, encoding: 'utf8',
  });
  try {
    let core = createNexusCore({ dataDir, backupDir });
    core.activityImportService.importFit({ csv: 'fecha,pasos\n2026-12-01,5000\n' });
    core.shutdown();
    const made = cli(['backup', drive]);
    assert.equal(made.status, 0, made.stderr);
    const file = JSON.parse(made.stdout).guardado_en;

    core = createNexusCore({ dataDir, backupDir });
    core.activityImportService.importFit({ csv: 'fecha,pasos\n2026-12-02,7000\n' });
    assert.equal(core.activityImportService.list({ desde: '2026-11-01', hasta: '2026-12-31' }).length, 2);
    core.shutdown();

    const rest = cli(['restore', file, '--confirm-restore']);
    assert.equal(rest.status, 0, rest.stderr);
    core = createNexusCore({ dataDir, backupDir });
    const dias = core.activityImportService.list({ desde: '2026-11-01', hasta: '2026-12-31' });
    assert.deepEqual(dias.map((d) => d.fecha), ['2026-12-01']);
    core.shutdown();
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
