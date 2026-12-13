// Planes vencidos a la carpeta solo de Drive (2026-12-13). rclone simulado: nunca toca un Drive real.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createNexusCore } from '../src/core/nexus-core.js';

async function setup(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nl-archivo-'));
  const shared = path.join(root, 'AsistentePersonal');
  fs.mkdirSync(shared);
  // Otros archivos de la carpeta compartida: la tanda es la quinta parte del total
  for (let i = 0; i < 30; i += 1) fs.writeFileSync(path.join(shared, `otro_${i}.md`), 'x');
  const state = { now: new Date('2026-12-06T18:00:00Z'), online: true, ready: true, moved: [] };
  const runRclone = async ([, local, dest]) => {
    if (!state.online) return { ok: false, salida: 'no network' };
    state.moved.push(dest);
    fs.rmSync(local);
    return { ok: true, salida: '' };
  };
  const core = createNexusCore({ dataDir: path.join(root, 'data'), backupDir: path.join(root, 'b'), timezone: 'America/Mexico_City', nowFn: () => state.now, runRclone, syncReady: () => state.ready });
  t.after(() => { core.close?.(); fs.rmSync(root, { recursive: true, force: true }); });
  core.bridgeService.setFolder(shared);
  const run = (operation_type, payload) => core.executeOperation({ operation_type, payload, source: { actor_type: 'USER', source_id: 'USER_UI' } });
  const planFile = (rel) => path.join(shared, 'NexusLunar', 'planes', rel);
  const publish = (key, tipo, desde, hasta, rel) => {
    core.publishedPlansRepository.insert({ key, tipo, desde, hasta, files: { [rel]: 'plan' }, at: state.now.toISOString() });
    fs.mkdirSync(path.dirname(planFile(rel)), { recursive: true });
    fs.writeFileSync(planFile(rel), 'plan');
  };
  const at = (date) => { state.now = new Date(`${date}T18:00:00Z`); return core.planArchiveService.tick(); };
  return { core, state, run, publish, at, planFile };
}

test('cada plan se mueve dos días después de terminar: lunes, días 17 y 2', async (t) => {
  const { publish, at, planFile } = await setup(t);
  publish('semana:2026-12-06', 'semana', '2026-12-06', '2026-12-12', 'semanal/semana_2026-12-06.md');
  publish('diario:2026-12-07', 'diario', '2026-12-07', '2026-12-07', 'diario/2026-12-07.md');
  publish('quincena:2026-12-01', 'quincena', '2026-12-01', '2026-12-15', 'quincenal/quincena_2026-12-01.md');
  publish('mes:2026-12', 'mes', '2026-12-01', '2026-12-31', 'mensual/mes_2026-12.md');

  assert.deepEqual((await at('2026-12-13')).movidos, [], 'el domingo todavía no');
  assert.deepEqual((await at('2026-12-14')).movidos.sort(), ['diario/2026-12-07.md', 'semanal/semana_2026-12-06.md']);
  assert.deepEqual((await at('2026-12-16')).movidos, []);
  assert.deepEqual((await at('2026-12-17')).movidos, ['quincenal/quincena_2026-12-01.md']);
  assert.deepEqual((await at('2027-01-01')).movidos, []);
  assert.deepEqual((await at('2027-01-02')).movidos, ['mensual/mes_2026-12.md']);
  assert.equal(fs.existsSync(planFile('mensual/mes_2026-12.md')), false);
});

test('sin internet el plan se queda en la computadora y se reintenta', async (t) => {
  const { publish, at, state, planFile } = await setup(t);
  publish('mes:2026-11', 'mes', '2026-11-01', '2026-11-30', 'mensual/mes_2026-11.md');
  state.online = false;
  assert.deepEqual((await at('2026-12-14')).movidos, []);
  assert.equal(fs.existsSync(planFile('mensual/mes_2026-11.md')), true);
  state.online = true;
  const r = await at('2026-12-15');
  assert.deepEqual(r.movidos, ['mensual/mes_2026-11.md']);
  assert.deepEqual(state.moved, ['gdrive:AsistentePersonal/NexusLunar/PlanesVencidos/mensual/mes_2026-11.md']);
});

test('lo atrasado se mueve por tandas, para no detener la sincronización', async (t) => {
  const { publish, at } = await setup(t);
  for (let d = 1; d <= 20; d += 1) {
    const fecha = `2026-11-${String(d).padStart(2, '0')}`;
    publish(`diario:${fecha}`, 'diario', fecha, fecha, `diario/${fecha}.md`);
  }
  const primera = await at('2026-12-14');
  assert.ok(primera.movidos.length > 0 && primera.restantes > 0, JSON.stringify(primera));
  assert.deepEqual((await at('2026-12-14')).movidos, [], 'una tanda por pasada de sincronización');
  const segunda = await at('2026-12-15');
  assert.ok(segunda.movidos.length > 0);
});

test('lo movido no vuelve a escribirse al publicar de nuevo', async (t) => {
  const { core, run, at, state, planFile } = await setup(t);
  const ws = '2026-12-06';
  assert.equal(run('week.draft.build', { weekStart: ws }).success, true);
  const ap = run('week.draft.approve', { weekStart: ws });
  assert.equal(ap.success, true, ap.errors?.[0]?.description);
  core.bridgeService.publishPlans();
  assert.equal(fs.existsSync(planFile('diario/2026-12-07.md')), true);
  // A mitad de semana no se mueve ningún diario: se van con la semana
  assert.deepEqual((await at('2026-12-09')).movidos.filter((f) => f.startsWith('diario/')), []);
  for (const d of ['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17']) await at(d);
  assert.equal(fs.existsSync(planFile('diario/2026-12-07.md')), false);
  assert.equal(fs.existsSync(planFile(`semanal/semana_${ws}.md`)), false);
  state.now = new Date('2026-12-17T18:00:00Z');
  const otra = core.bridgeService.publishPlans();
  assert.equal(otra.escritos.some((f) => f.includes(ws) || f.startsWith('diario/2026-12-0')), false, otra.escritos.join(', '));
  assert.equal(fs.existsSync(planFile('diario/2026-12-07.md')), false);
});

test('sin el filtro instalado no se mueve nada', async (t) => {
  const { publish, at, state, planFile } = await setup(t);
  publish('mes:2026-11', 'mes', '2026-11-01', '2026-11-30', 'mensual/mes_2026-11.md');
  state.ready = false;
  const r = await at('2026-12-14');
  assert.deepEqual(r.movidos, []);
  assert.match(r.motivo, /filtro/);
  assert.equal(fs.existsSync(planFile('mensual/mes_2026-11.md')), true);
});

test('diferencias, acuses y procesados también salen dos días después', async (t) => {
  const { at, planFile } = await setup(t);
  const otro = (rel, fecha) => {
    const f = planFile(`../${rel}`);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, 'x');
    fs.utimesSync(f, new Date(`${fecha}T18:00:00Z`), new Date(`${fecha}T18:00:00Z`));
    return f;
  };
  otro('diferencias/2026-12-10.md', '2026-12-14');
  otro('acuses/gemini-capturas-a.json', '2026-12-10');
  const reciente = otro('procesados/b.json', '2026-12-13');
  assert.deepEqual((await at('2026-12-14')).movidos.sort(), ['acuses/gemini-capturas-a.json', 'diferencias/2026-12-10.md']);
  assert.equal(fs.existsSync(reciente), true);
});
