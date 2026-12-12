// Fase C: puente por carpetas con agentes externos. Solo datos ficticios.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createNexusCore } from '../src/core/nexus-core.js';
import { seedDemo40Database } from '../scripts/seed-demo-40.js';
import { classifyEvent, validateEnvelope } from '../src/domain/integration/bridge-contract.js';

test('contrato del puente — formato estricto, tipos y campos cerrados, lo dudoso a cuarentena', () => {
  assert.equal(validateEnvelope({ formato: 'otro', origen: 'x1', eventos: [] }).ok, false);
  assert.match(validateEnvelope({ formato: 'nexus-puente/1', origen: 'gemini_tasks', eventos: [], extra: 1 }).motivo, /no conoce/);
  const hoy = '2026-12-08';
  assert.equal(classifyEvent({ tipo: 'captura', datos: { texto: 'Hola' } }, { hoy }).estado, 'valido');
  assert.equal(classifyEvent({ tipo: 'borrar_todo', datos: {} }, { hoy }).estado, 'rechazado');
  assert.match(classifyEvent({ tipo: 'tarea', datos: { titulo: 'x', monto: 5 } }, { hoy }).motivo, /no se aceptan: monto/);
  assert.equal(classifyEvent({ tipo: 'realidad', datos: { fecha: '2026-12-20', titulo: 'x', estado: 'completed' } }, { hoy }).estado, 'cuarentena');
  assert.equal(classifyEvent({ tipo: 'realidad', datos: { fecha: '2026-12-07', titulo: 'x', estado: 'inventado' } }, { hoy }).estado, 'rechazado');
});

test('puente — entrada, cuarentena, repetidos, bitácora "llegó de un agente" y salida filtrada', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nl-puente-'));
  const dataDir = path.join(root, 'data');
  const puente = path.join(root, 'Drive', 'NexusPuente');
  fs.mkdirSync(puente, { recursive: true });
  await seedDemo40Database({ dataDir, backupDir: path.join(root, 'b') });
  const core = createNexusCore({ dataDir, backupDir: path.join(root, 'b'), timezone: 'America/Mexico_City', nowFn: () => new Date('2026-11-24T20:00:00Z') });
  try {
    const b = core.bridgeService;
    assert.throws(() => b.processInbox(), /Primero elige la carpeta/);
    assert.throws(() => b.setFolder('relativa/carpeta'), /ruta completa/);
    b.setFolder(puente);
    // R2: al elegir la carpeta se crea la estructura de la versión 2
    for (const d of ['AGemini/capturas', 'AMuse/real-diario', 'NexusLunar/planes/diario', 'NexusLunar/acuses']) assert.ok(fs.existsSync(path.join(puente, d)), d);
    assert.ok(fs.existsSync(path.join(puente, 'NexusLunar', 'LEEME_FORMATO.md')));
    // La versión 1 sigue funcionando en una carpeta que ya la usaba
    for (const d of ['entrada', 'salida', 'cuarentena', 'procesados']) fs.mkdirSync(path.join(puente, d), { recursive: true });

    const doc = {
      formato: 'nexus-puente/1',
      origen: 'gemini_tasks',
      eventos: [
        { event_id: 'e1', tipo: 'captura', datos: { texto: 'Comprar foco para la cocina (ficticio)' } },
        { event_id: 'e2', tipo: 'tarea', datos: { titulo: 'Llamar al plomero ficticio', fecha_limite: '2026-11-28' } },
        { event_id: 'e3', tipo: 'realidad', datos: { fecha: '2026-11-24', titulo: 'Caminata ficticia', estado: 'completed', minutos: 30 } },
        { event_id: 'e4', tipo: 'realidad', datos: { fecha: '2026-12-20', titulo: 'Futuro', estado: 'completed' } },
        { event_id: 'e5', tipo: 'tarea', datos: { titulo: 'x', monto: 99 } },
      ],
    };
    fs.writeFileSync(path.join(puente, 'entrada', 'lote-1.json'), JSON.stringify(doc));
    fs.writeFileSync(path.join(puente, 'entrada', 'roto.json'), '{ esto no es json');
    fs.writeFileSync(path.join(puente, 'entrada', 'parecido.json'), JSON.stringify({ formato: 'nexus-puente/2', origen: 'muse', eventos: [] }));

    const r = b.processInbox();
    assert.equal(r.archivos, 3);
    const lote = r.informe.find((x) => x.archivo === 'lote-1.json');
    assert.deepEqual(lote.resultados.map((x) => x.estado), ['aplicado', 'aplicado', 'aplicado', 'cuarentena', 'rechazado']);
    assert.equal(fs.readdirSync(path.join(puente, 'entrada')).length, 0, 'entrada queda vacía');
    const cuarentena = fs.readdirSync(path.join(puente, 'cuarentena'));
    assert.equal(cuarentena.filter((f) => f.endsWith('.motivo.txt')).length, 2, 'roto y parecido van a cuarentena con su motivo');
    assert.ok(fs.existsSync(path.join(puente, 'salida', 'acuse-lote-1.json')));

    // Bitácora: origen "llegó de un agente" y la tarea se puede deshacer
    const log = core.actionLogService.list({}).filter((e) => e.origin === 'EXTERNAL_AGENT');
    assert.equal(log.length, 3);
    const tarea = log.find((e) => e.entity_type === 'task');
    assert.ok(tarea.undoable);

    // El mismo archivo otra vez: nada se duplica
    fs.writeFileSync(path.join(puente, 'entrada', 'lote-1-otra-vez.json'), JSON.stringify(doc));
    const r2 = b.processInbox();
    assert.ok(r2.informe[0].resultados.every((x) => x.estado === 'repetido'));
    assert.equal(core.taskService.listTasks({}).filter((t) => t.title === 'Llamar al plomero ficticio').length, 1);

    // Cuarentena: el usuario decide
    const q = b.listQuarantine();
    assert.equal(q.length, 1);
    assert.equal(b.resolveQuarantine(q[0].event_id, 'descartar').estado, 'descartado');
    assert.equal(b.listQuarantine().length, 0);

    // Salida: encendida por defecto (2026-12-12); si el usuario la apaga, no sale; con permiso, solo lo permitido
    core.exportPolicyService.set({ destinos: { bandeja_salida: { activo: false, campos: [] } } });
    assert.throws(() => b.exportPlan(), /apagada/);
    core.exportPolicyService.set({ destinos: { bandeja_salida: { activo: true, campos: ['agenda.horarios', 'menu.comidas'] } } });
    const out = b.exportPlan({ dias: 2 });
    const plan = JSON.parse(fs.readFileSync(out.archivo, 'utf8'));
    assert.equal(plan.formato, 'nexus-puente-salida/1');
    const bloques = plan.dias.flatMap((d) => d.bloques);
    assert.ok(bloques.length > 0);
    assert.ok(bloques.filter((x) => x.tipo === 'meal').every((x) => x.titulo), 'comidas con nombre');
    assert.ok(bloques.filter((x) => x.tipo === 'exercise').every((x) => !x.titulo), 'ejercicio sin nombre (no se permitió)');
    const texto = JSON.stringify(plan);
    assert.ok(!/\$|renta|ahorro|cetes/i.test(texto), 'nada de finanzas sale');
  } finally {
    core.shutdown();
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('kit de integraciones — el ejemplo de entrada de la guía pasa el contrato', () => {
  const doc = JSON.parse(fs.readFileSync(new URL('../docs/integraciones/ejemplos/entrada-ejemplo.json', import.meta.url), 'utf8'));
  assert.equal(validateEnvelope(doc).ok, true);
  for (const ev of doc.eventos) assert.equal(classifyEvent(ev, { hoy: '2026-12-08' }).estado, 'valido', JSON.stringify(ev));
});
