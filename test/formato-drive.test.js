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

// Lo que de verdad escriben las IAs: lo que se acepta, lo que se rechaza (con motivo) y que los documentos lo digan.
test('tolerancia del formato: lo inequívoco se acepta y lo ambiguo se rechaza con su motivo', () => {
  const ev = (tipo, datos) => classifyEventV2({ event_id: 'p-001', tipo, datos }, { hoy: HOY });
  // se acepta tal cual o normalizado
  assert.equal(ev('nota', { texto: '  hola  ' }).estado, 'valido');
  assert.equal(ev('tarea', { titulo: 't', fecha_limite: null, notas: '' }).estado, 'valido', 'opcionales vacíos o null');
  assert.equal(ev('clima', { fecha: HOY, max_c: -3 }).estado, 'valido', 'temperatura negativa');
  const norm = [
    ['peso', { fecha: HOY, kg: '78.4' }, 'kg', 78.4],
    ['gasto', { fecha: HOY, total: '300' }, 'total', 300],
    ['clima', { fecha: HOY, lluvia_pct: '40' }, 'lluvia_pct', 40],
    ['clima', { fecha: HOY, max_c: '24' }, 'max_c', 24],
    ['evento', { titulo: 'x', fecha: HOY, hora: '7:00' }, 'hora', '07:00'],
    ['habito', { nombre: 'x', frecuencia: 'Diario' }, 'frecuencia', 'diario'],
    ['evento', { titulo: 'x', fecha: HOY, categoria: 'Cumpleaños' }, 'categoria', 'cumpleanos'],
  ];
  for (const [tipo, datos, campo, esperado] of norm) {
    const c = ev(tipo, datos);
    assert.equal(c.estado, 'valido', `${tipo} ${JSON.stringify(datos)}: ${c.motivo}`);
    assert.equal(c.datos[campo], esperado);
  }
  const conc = ev('gasto', { fecha: HOY, total: 50, conceptos: [{ descripcion: 'Leche', precio: '30', cantidad: '1' }, { descripcion: 'Pan', precio: 20 }] });
  assert.equal(conc.estado, 'valido');
  assert.equal(conc.datos.conceptos[0].precio, 30);
  // se rechaza con un motivo que dice qué corregir
  const malos = [
    ['peso', { fecha: HOY, kg: '78,4' }, /"kg" debe ser un número/],
    ['gasto', { fecha: HOY, total: '$300' }, /"total" debe ser un número/],
    ['peso', { fecha: '2026-12-14T10:00:00', kg: 78 }, /AAAA-MM-DD/],
    ['peso', { fecha: '14/12/2026', kg: 78 }, /AAAA-MM-DD/],
    ['evento', { titulo: 'x', fecha: HOY, hora: '07:00 am' }, /HH:MM/],
    ['habito', { nombre: 'x', frecuencia: 'a diario' }, /uno de: diario/],
    ['clima', { fecha: HOY, lluvia_pct: 40.5 }, /entero/],
    ['clima', { fecha: HOY, max_c: '24°C' }, /temperatura/],
  ];
  for (const [tipo, datos, motivo] of malos) {
    const c = ev(tipo, datos);
    assert.equal(c.estado, 'rechazado', JSON.stringify(datos));
    assert.match(c.motivo, motivo);
  }
});

test('archivos que llegan por Drive: qué se acepta, qué se rechaza con acuse y qué se avisa', async () => {
  await conPuente(async ({ ap, procesar, acuses }) => {
    const dir = path.join(ap, 'AGemini/capturas');
    const ok = (id) => JSON.stringify({ formato: 'nexus-puente/2', origen: 'gemini', eventos: [{ event_id: id, tipo: 'nota', datos: { texto: `n ${id}` } }] });
    const archivos = {
      'minimo.json': ok('f-min'),
      'saltos-crlf.json': ok('f-crlf').replace(/,/g, ',\r\n'),
      'doble.json.json': ok('f-doble'),
      'nombre ñ é.json': ok('f-nombre'),
      'bom.json': `\ufeff${ok('f-bom')}`,
      'cerco.json': `\`\`\`json\n${ok('f-cerco')}\n\`\`\``,
      'MAYUS.JSON': ok('f-mayus'),
      'coma.json': ok('f-coma').replace('}]}', '},]}'),
      'mitad.json': ok('f-mitad').slice(0, 40),
      'vacio.json': '',
      'texto.txt': ok('f-txt'),
      'raro.json.txt': ok('f-raro'),
      'sync.json.partial': ok('f-partial'),
    };
    for (const [n, c] of Object.entries(archivos)) fs.writeFileSync(path.join(dir, n), c);
    await procesar();
    const a = acuses();
    const aplicados = [...a.matchAll(/"event_id": "([^"]+)",\s+"estado": "aplicado"/g)].map((m) => m[1]).sort();
    assert.deepEqual(aplicados, ['f-bom', 'f-cerco', 'f-crlf', 'f-doble', 'f-mayus', 'f-min', 'f-nombre']);
    for (const f of ['coma.json', 'mitad.json', 'vacio.json', 'texto.txt', 'raro.json.txt']) assert.match(a, new RegExp(`"archivo": "AGemini/capturas/${f.replace('.', '\\.')}",\\s+"procesado_en": "[^"]+",\\s+"estado": "rechazado"`), `${f} debe quedar rechazado con acuse`);
    assert.match(a, /No es JSON válido/);
    assert.match(a, /no termina en \.json/);
    assert.ok(fs.existsSync(path.join(dir, 'sync.json.partial')), 'un archivo a medio sincronizar no se toca');
    // no se vuelve a avisar lo mismo
    const antes = a;
    await procesar();
    assert.equal(acuses(), antes);
  });
});

test('los tres documentos del formato dicen cuáles son los errores comunes', async () => {
  const frases = [/BOM/, /```json/, /punto decimal/, /AAAA-MM-DD/, /HH:MM/, /\.json/];
  const docs = [INSTR, leer('FORMATO_MUSE.md')];
  await conPuente(async ({ ap, core }) => {
    core.bridgeService.ensureLayout?.();
    const leeme = fs.readFileSync(path.join(ap, 'NexusLunar', 'LEEME_FORMATO.md'), 'utf8');
    docs.push(leeme);
  });
  assert.equal(docs.length, 3);
  for (const d of docs) for (const f of frases) assert.match(d, f);
});
