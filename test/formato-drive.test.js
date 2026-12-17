// Formato de lo que llega por Drive (Gemini y Muse): el documento que se les da, el contrato y el motor
// deben decir lo mismo, y lo que llega mal no puede perder ni duplicar nada. Solo datos ficticios.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createNexusCore } from '../src/core/nexus-core.js';
import { BRIDGE_V2_TYPES, REAL_BLOCK_STATES, REAL_MEAL_STATES, REAL_MEAL_MOMENTS, classifyEventV2, validateEnvelopeV2, validateRealDay } from '../src/domain/integration/bridge-contract-v2.js';

const leer = (f) => fs.readFileSync(new URL(`../docs/integraciones/${f}`, import.meta.url), 'utf8');
const INSTR = leer('INSTRUCCIONES_AGENTES.md');
const HOY = '2026-12-14';

// Filas de la tabla de §3: `tipo` | datos | qué hace
const filas = [...INSTR.matchAll(/^\| `([a-z_]+)` \| (.+?) \| .+ \|$/gm)].map((m) => ({ tipo: m[1], datos: m[2] }));
const ES_TIPO = (t) => t in BRIDGE_V2_TYPES;

test('INSTRUCCIONES_AGENTES.md §3: la tabla dice lo mismo que el contrato (tipos y campos)', () => {
  const documentados = filas.filter((f) => ES_TIPO(f.tipo)).map((f) => f.tipo);
  assert.deepEqual([...documentados].sort(), Object.keys(BRIDGE_V2_TYPES).sort(), 'cada tipo del contrato está en la tabla y al revés');
  for (const f of filas.filter((x) => ES_TIPO(x.tipo))) {
    for (const [campo, regla] of Object.entries(BRIDGE_V2_TYPES[f.tipo].campos)) {
      const re = new RegExp(`(^|[^a-z_])\\*{0,2}${campo}\\*{0,2}([^a-z_]|$)`);
      assert.match(f.datos, re, `${f.tipo}: el campo "${campo}" no está en la tabla`);
      if (!regla.endsWith('?') && f.tipo !== 'avance_proyecto') {
        assert.match(f.datos, new RegExp(`\\*\\*${campo}\\*\\*`), `${f.tipo}: "${campo}" es obligatorio y la tabla no lo marca en negrita`);
      }
    }
    for (const [, negrita] of f.datos.matchAll(/\*\*([a-z_]+)\*\*/g)) {
      if (f.tipo === 'gasto' && negrita === 'descripcion') continue; // dentro de conceptos
      assert.ok(BRIDGE_V2_TYPES[f.tipo].campos[negrita] && !BRIDGE_V2_TYPES[f.tipo].campos[negrita].endsWith('?'), `${f.tipo}: la tabla marca "${negrita}" como obligatorio y el contrato no`);
    }
  }
});

test('INSTRUCCIONES_AGENTES.md §4: los valores del real del día coinciden con el contrato', () => {
  const seccion = INSTR.split('## 4. Formato de lo real del día')[1].split('## 5.')[0];
  for (const e of Object.keys(REAL_BLOCK_STATES)) assert.match(seccion, new RegExp(`\`${e}\``), `estado de bloque ${e}`);
  for (const e of REAL_MEAL_STATES) assert.match(seccion, new RegExp(`\`${e}\``), `estado de comida ${e}`);
  for (const e of REAL_MEAL_MOMENTS) assert.match(seccion, new RegExp(`\`${e}\``), `comida ${e}`);
  // el ejemplo JSON, con sus marcas «…» cambiadas por ids, pasa el contrato tal cual
  const ejemplo = JSON.parse(seccion.match(/```json\n([\s\S]*?)```/)[1].replaceAll('…', 'id1'));
  const r = validateRealDay(ejemplo, { origenCarpeta: 'gemini', hoy: HOY, nombreArchivo: `${HOY}.json` });
  assert.equal(r.ok, true, r.motivo);
});

test('INSTRUCCIONES_AGENTES.md §3: el ejemplo de sobre y el ejemplo de la guía de integraciones son válidos', () => {
  const sobre = JSON.parse(INSTR.match(/## 3\.[\s\S]*?```json\n([\s\S]*?)```/)[1]);
  assert.equal(validateEnvelopeV2(sobre, { origenCarpeta: 'gemini' }).ok, true);
  const v1 = JSON.parse(leer('ejemplos/entrada-ejemplo.json'));
  assert.equal(v1.formato, 'nexus-puente/1', 'los ejemplos de la versión 1 siguen siendo de la versión 1');
  assert.match(validateEnvelopeV2(v1, { origenCarpeta: 'gemini' }).motivo, /nexus-puente\/2/, 'la versión 1 no se acepta como versión 2');
});

test('el contrato rechaza todo lo que el formato dice que rechaza', () => {
  const ev = (tipo, datos, extra = {}) => classifyEventV2({ event_id: 'x-1', tipo, datos, ...extra }, { hoy: HOY });
  assert.match(ev('nota', { texto: 'a', extra: 1 }).motivo, /no se aceptan: extra/);
  assert.match(ev('nota', { texto: 'a' }, { campo_raro: 1 }).motivo, /no conoce/);
  assert.match(ev('nota', {}).motivo, /falta "texto"/);
  assert.match(ev('inventado', {}).motivo, /Tipo desconocido/);
  assert.match(classifyEventV2({ event_id: 'a b', tipo: 'nota', datos: { texto: 'a' } }, { hoy: HOY }).motivo, /event_id/);
  assert.equal(ev('gasto', { fecha: '2026-11-01', total: 50 }).estado, 'cuarentena', 'más de 14 días');
  assert.equal(ev('tarea', { titulo: 't', fecha_limite: '2026-12-01' }).estado, 'cuarentena', 'fecha límite que ya pasó');
  assert.match(validateRealDay({ formato: 'nexus-real-diario/1', origen: 'gemini', fecha: HOY, cuestionarios: [{ cuestionario: 'who5', respuestas: [1, 2] }] }, { hoy: HOY }).motivo ?? '', /./, 'cuestionario incompleto');
});

async function conPuente(fn) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nl-formato-drive-'));
  const ap = path.join(root, 'AsistentePersonal');
  for (const d of ['AGemini/capturas', 'AGemini/real-diario', 'AMuse/capturas']) fs.mkdirSync(path.join(ap, d), { recursive: true });
  const core = createNexusCore({ dataDir: path.join(root, 'data'), backupDir: path.join(root, 'b'), timezone: 'America/Mexico_City', nowFn: () => new Date('2026-12-14T18:00:00Z') });
  try {
    const user = { actor_type: 'USER', source_id: 'USER_UI' };
    core.executeOperation({ operation_type: 'bridge.folder.set', payload: { carpeta: ap }, source: user });
    const procesar = () => core.executeOperationAsync({ operation_type: 'bridge.process', payload: {}, source: { actor_type: 'SYSTEM', source_id: 'bridge-ticker' } });
    const acuses = () => {
      const dir = path.join(ap, 'NexusLunar', 'acuses');
      return fs.existsSync(dir) ? fs.readdirSync(dir).map((f) => fs.readFileSync(path.join(dir, f), 'utf8')).join('\n') : '';
    };
    await fn({ core, ap, procesar, acuses });
  } finally {
    core.close?.();
    fs.rmSync(root, { recursive: true, force: true });
  }
}
const sobre = (origen, eventos) => JSON.stringify({ formato: 'nexus-puente/2', origen, enviado_en: '2026-12-14T12:00:00-06:00', eventos });
const cuenta = (texto, palabra) => (texto.match(new RegExp(`"${palabra}"`, 'g')) ?? []).length;

test('llegada por Drive: lo válido se aplica una vez, lo malo se rechaza con motivo y no frena lo demás', async () => {
  await conPuente(async ({ core, ap, procesar, acuses }) => {
    const buenos = [
      { event_id: 'g-001', tipo: 'nota', datos: { texto: 'Comprar focos' } },
      { event_id: 'g-002', tipo: 'tarea', datos: { titulo: 'Llamar al plomero ficticio', fecha_limite: '2026-12-20' } },
      { event_id: 'g-003', tipo: 'peso', datos: { fecha: HOY, kg: 78.4 } },
      { event_id: 'g-004', tipo: 'meta', datos: { titulo: 'Leer 12 libros' } },
      { event_id: 'g-005', tipo: 'habito', datos: { nombre: 'Estirar', frecuencia: 'diario' } },
    ];
    const malos = [
      { event_id: 'g-101', tipo: 'peso', datos: { fecha: HOY, kg: 900 } },
      { event_id: 'g-102', tipo: 'nota', datos: { texto: 'x', color: 'azul' } },
      { event_id: 'g-103', tipo: 'no_existe', datos: {} },
    ];
    fs.writeFileSync(path.join(ap, 'AGemini/capturas/uno.json'), sobre('gemini', [...buenos, ...malos]));
    fs.writeFileSync(path.join(ap, 'AGemini/capturas/roto.json'), '{ esto no es json');
    fs.writeFileSync(path.join(ap, 'AGemini/capturas/de-muse.json'), sobre('muse', [{ event_id: 'm-1', tipo: 'nota', datos: { texto: 'carpeta equivocada' } }]));
    fs.writeFileSync(path.join(ap, 'AMuse/capturas/buena.json'), sobre('muse', [{ event_id: 'm-2', tipo: 'clima', datos: { fecha: '2026-12-15', lluvia_pct: 40 } }]));
    await procesar();
    const a = acuses();
    assert.equal(cuenta(a, 'aplicado'), buenos.length + 1, a);
    assert.equal(cuenta(a, 'rechazado') >= malos.length, true, a);
    assert.match(a, /900|peso posible/);
    assert.match(a, /color/);
    assert.match(a, /Tipo desconocido/);
    assert.equal(core.taskService.listTasks({}).filter((t) => t.title === 'Llamar al plomero ficticio').length, 1);

    // reenviar el mismo contenido con otro nombre de archivo no duplica nada
    fs.writeFileSync(path.join(ap, 'AGemini/capturas/uno-otra-vez.json'), sobre('gemini', buenos));
    await procesar();
    assert.equal(core.taskService.listTasks({}).filter((t) => t.title === 'Llamar al plomero ficticio').length, 1, 'mismo event_id: no se repite');

    // corregir lo rechazado y reenviarlo con el mismo event_id sí se aplica
    fs.writeFileSync(path.join(ap, 'AGemini/capturas/corregido.json'), sobre('gemini', [{ event_id: 'g-101', tipo: 'peso', datos: { fecha: HOY, kg: 79 } }]));
    await procesar();
    assert.ok(cuenta(acuses(), 'aplicado') >= buenos.length + 2, 'el evento corregido se aplicó');
  });
});

test('llegada por Drive: el real del día por Gemini se aplica, el mismo archivo se ignora y uno malo no se aplica', async () => {
  await conPuente(async ({ core, ap, procesar, acuses }) => {
    const dir = path.join(ap, 'AGemini/real-diario');
    const dia = { formato: 'nexus-real-diario/1', origen: 'gemini', fecha: HOY, sueno_horas: 6.5, animo: 3, energia: 2, notas: 'Día pesado', comidas: [{ comida: 'desayuno', estado: 'comi_todo' }] };
    fs.writeFileSync(path.join(dir, `${HOY}.json`), JSON.stringify(dia));
    await procesar();
    const antes = acuses();
    assert.ok(/real|aplicad/i.test(antes), antes);
    await procesar();
    assert.equal(acuses(), antes, 'sin cambios no se vuelve a aplicar ni a acusar');

    fs.writeFileSync(path.join(dir, '2026-12-13.json'), JSON.stringify({ ...dia, fecha: '2026-12-13', animo: 9 }));
    await procesar();
    assert.match(acuses(), /1 a 5/);
    assert.ok(core.persistenceService.getReadDatabase().prepare('SELECT 1 FROM daily_checkins WHERE date = ?').get(HOY), 'el día bueno quedó guardado');
    assert.equal(core.persistenceService.getReadDatabase().prepare('SELECT 1 FROM daily_checkins WHERE date = ?').get('2026-12-13'), undefined, 'el malo no se guardó');
  });
});
