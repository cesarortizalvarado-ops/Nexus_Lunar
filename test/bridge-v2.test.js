// R2: puente versión 2 (AsistentePersonal: AGemini/, AMuse/, NexusLunar/). Solo datos ficticios.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createNexusCore } from '../src/core/nexus-core.js';
import { seedDemo40Database } from '../scripts/seed-demo-40.js';
import { classifyEventV2, validateEnvelopeV2, validateRealDay } from '../src/domain/integration/bridge-contract-v2.js';

const hoy = '2026-11-24';

test('contrato v2 — sobre, tipos cerrados, reservados, cuarentena y lo real del día', () => {
  assert.match(validateEnvelopeV2({ formato: 'nexus-puente/1', origen: 'gemini', eventos: [{}] }).motivo, /nexus-puente\/2/);
  assert.match(validateEnvelopeV2({ formato: 'nexus-puente/2', origen: 'muse', eventos: [{}] }, { origenCarpeta: 'gemini' }).motivo, /carpeta de "gemini"/);
  const ev = (tipo, datos, id = 'g-1') => classifyEventV2({ event_id: id, tipo, datos }, { hoy });
  assert.equal(ev('nota', { texto: 'Hola' }).estado, 'valido');
  // C5: medicion y avance_proyecto ya están activos
  assert.equal(ev('medicion', { fecha: hoy, tipo: 'glucosa', valor: 95 }).estado, 'valido');
  assert.match(ev('medicion', { fecha: hoy, tipo: 'glucosa', valor: 900 }).motivo, /no es un valor posible/);
  assert.match(ev('medicion', { fecha: hoy, tipo: 'presion', valor: 120 }).motivo, /valor2/);
  assert.match(ev('medicion', { fecha: hoy, tipo: 'glucosa', valor: 95, unidad: 'mmHg' }).motivo, /mg\/dL/);
  assert.equal(ev('medicion', { fecha: '2026-12-01', tipo: 'hdl', valor: 50 }).estado, 'cuarentena', 'fecha futura');
  assert.equal(ev('avance_proyecto', { proyecto: 'Canción', etapa: 'Mezcla' }).estado, 'valido');
  assert.match(ev('avance_proyecto', { proyecto: 'Canción' }).motivo, /etapa.*estado/);
  assert.match(ev('gasto', { fecha: hoy, total: 100, propina: 5 }).motivo, /no se aceptan: propina/);
  assert.match(ev('peso', { fecha: hoy, kg: 900 }).motivo, /no es un peso posible/);
  assert.equal(ev('peso', { fecha: '2026-12-01', kg: 80 }).estado, 'cuarentena', 'fecha futura');
  assert.equal(ev('gasto', { fecha: hoy, total: 25000 }).estado, 'cuarentena', 'monto inusual');
  assert.match(ev('gasto', { fecha: hoy, total: 100, conceptos: [{ descripcion: 'Leche', precio: 30 }, { descripcion: 'Pan', precio: 20 }] }).motivo, /suman \$50.00/);
  assert.equal(ev('gasto', { fecha: hoy, total: 50, conceptos: [{ descripcion: 'Leche', cantidad: 1, unidad: 'L', precio: 30 }, { descripcion: 'Pan', precio: 20 }] }).estado, 'valido');
  assert.match(ev('cambio_borrador', { semana: '2026-11-30', accion: 'quitar', bloque_id: 'x' }).motivo, /no es domingo/);
  assert.match(ev('cambio_borrador', { semana: '2026-11-29', accion: 'mover', bloque_id: 'x' }).motivo, /falta "hora"/);
  assert.match(classifyEventV2({ tipo: 'nota', datos: { texto: 'x' } }, { hoy }).motivo, /event_id/);

  const base = { formato: 'nexus-real-diario/1', origen: 'gemini', fecha: hoy };
  assert.equal(validateRealDay(base, { hoy, nombreArchivo: `${hoy}.json` }).ok, true);
  assert.match(validateRealDay(base, { hoy, nombreArchivo: '2026-11-23.json' }).motivo, /debe llamarse/);
  assert.match(validateRealDay({ ...base, bloques: [{ bloque_id: 'a', estado: 'no_hecho' }] }, { hoy }).motivo, /motivo" es obligatorio/);
  assert.match(validateRealDay({ ...base, animo: 9 }, { hoy }).motivo, /1 a 5/);
  assert.match(validateRealDay({ ...base, humor: 3 }, { hoy }).motivo, /no conoce: humor/);
  assert.equal(validateRealDay({ ...base, fecha: '2026-11-01' }, { hoy }).cuarentena !== null, true);
});

test('puente v2 — capturas, real del día, diferencias, planes y cambios al borrador', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nl-puente2-'));
  const dataDir = path.join(root, 'data');
  const ap = path.join(root, 'AsistentePersonal');
  fs.mkdirSync(ap, { recursive: true });
  await seedDemo40Database({ dataDir, backupDir: path.join(root, 'b') });
  const core = createNexusCore({ dataDir, backupDir: path.join(root, 'b'), timezone: 'America/Mexico_City', nowFn: () => new Date('2026-11-24T20:00:00Z') });
  try {
    const b = core.bridgeService;
    b.setFolder(ap);
    assert.ok(!fs.existsSync(path.join(ap, 'entrada')), 'la versión 2 no crea carpetas de la versión 1');

    // Planes: encendido de fábrica (2026-12-12); apagado por el usuario no publica; con permiso, diario y semanal
    core.exportPolicyService.set({ destinos: { bandeja_salida: { activo: false, campos: [] } } });
    assert.equal(b.publishPlans().publicado, false);
    core.exportPolicyService.set({ destinos: { bandeja_salida: { activo: true, campos: ['agenda.horarios', 'agenda.titulos', 'menu.comidas'] } } });
    const pub = b.publishPlans();
    assert.equal(pub.publicado, true);
    const diario = JSON.parse(fs.readFileSync(path.join(ap, 'NexusLunar/planes/diario', `${hoy}.json`), 'utf8'));
    assert.equal(diario.formato, 'nexus-plan/1');
    assert.ok(diario.bloques.length > 0 && diario.bloques.every((x) => x.bloque_id));
    assert.ok(!/\$\s?\d/.test(JSON.stringify(diario)), 'sin permiso de montos no salen cantidades');
    assert.ok(fs.existsSync(path.join(ap, 'NexusLunar/planes/semanal/semana_2026-11-22.json')));
    assert.deepEqual(b.publishPlans().escritos, [], 'cada plan se publica una sola vez');

    // Capturas de Gemini
    const cuenta = core.financialAccountService.listAccounts({ status: 'ACTIVE' })[0];
    const capturas = {
      formato: 'nexus-puente/2', origen: 'gemini', enviado_en: '2026-11-24T13:30:00-06:00',
      eventos: [
        { event_id: 'g-1', tipo: 'nota', datos: { texto: 'Revisar la llanta (ficticio)' } },
        { event_id: 'g-2', tipo: 'tarea', datos: { titulo: 'Pagar el agua ficticia', fecha_limite: '2026-11-28', minutos_estimados: 15 } },
        { event_id: 'g-3', tipo: 'idea', datos: { titulo: 'Canción amor propio (ficticia)', app_destino: 'music' } },
        { event_id: 'g-4', tipo: 'gasto', datos: { fecha: hoy, total: 50, comercio: 'Tienda ficticia', cuenta: cuenta.name, conceptos: [{ descripcion: 'Leche', cantidad: 1, unidad: 'L', precio: 30 }, { descripcion: 'Pan', precio: 20 }] } },
        { event_id: 'g-5', tipo: 'peso', datos: { fecha: hoy, kg: 81.4 } },
        { event_id: 'g-6', tipo: 'actividad', datos: { fecha: hoy, pasos: 8200 } },
        { event_id: 'g-7', tipo: 'gasto', datos: { fecha: hoy, total: 30000, cuenta: cuenta.name } },
        { event_id: 'g-8', tipo: 'gasto', datos: { fecha: hoy, total: 10, cuenta: 'Cuenta que no existe' } },
      ],
    };
    fs.writeFileSync(path.join(ap, 'AGemini/capturas/2026-11-24_1330_varios.json'), JSON.stringify(capturas));
    fs.writeFileSync(path.join(ap, 'AMuse/capturas/roto.json'), '{ no es json');
    const r = b.processInbox();
    const lote = r.informe.find((x) => x.archivo.endsWith('_varios.json'));
    assert.deepEqual(lote.resultados.map((x) => x.estado), ['aplicado', 'aplicado', 'aplicado', 'aplicado', 'aplicado', 'aplicado', 'cuarentena', 'rechazado'], JSON.stringify(lote.resultados));
    assert.match(lote.resultados[7].motivo, /No encontré la cuenta/);
    assert.equal(fs.readdirSync(path.join(ap, 'AGemini/capturas')).length, 0, 'capturas/ queda vacía');
    assert.ok(fs.existsSync(path.join(ap, 'NexusLunar/acuses/gemini-capturas-2026-11-24_1330_varios.json')));
    assert.equal(r.informe.find((x) => x.archivo === 'AMuse/capturas/roto.json').estado, 'rechazado');
    assert.ok(core.projectService.listProjects({}).some((x) => x.name === 'Canción amor propio (ficticia)' && x.status === 'PLANNING'));
    assert.equal(core.nightSessionService.listCheckins(hoy, hoy)[0].body_weight_kg, 81.4);
    const agente = core.actionLogService.list({}).filter((e) => e.origin === 'EXTERNAL_AGENT');
    assert.ok(agente.length >= 6, 'todo queda en la bitácora como "llegó de un agente"');

    // Reenvío: nada se duplica; lo rechazado se puede corregir con el mismo event_id
    capturas.eventos[7].datos.cuenta = cuenta.name;
    fs.writeFileSync(path.join(ap, 'AGemini/capturas/2026-11-24_1340_reenvio.json'), JSON.stringify(capturas));
    const r2 = b.processInbox().informe[0].resultados.map((x) => x.estado);
    assert.deepEqual(r2, ['repetido', 'repetido', 'repetido', 'repetido', 'repetido', 'repetido', 'repetido', 'aplicado']);

    // Lo real del día
    const bloques = diario.bloques.filter((x) => !['meal', 'sleep'].includes(x.tipo));
    const real = {
      formato: 'nexus-real-diario/1', origen: 'muse', fecha: hoy,
      bloques: [
        { bloque_id: bloques[0].bloque_id, estado: 'hecho', minutos_reales: 50 },
        { bloque_id: bloques[1].bloque_id, estado: 'no_hecho', motivo: 'Junta imprevista (ficticia)' },
        { bloque_id: 'no-existe', estado: 'hecho' },
      ],
      fuera_del_plan: [{ titulo: 'Llamada ficticia', minutos: 20 }],
      sueno_horas: 6.5, animo: 3, energia: 2,
      molestias: [{ zona: 'rodilla', intensidad: 3, sigue: true }],
      causa_externa: 'Lluvia fuerte (ficticia)',
    };
    fs.writeFileSync(path.join(ap, 'AMuse/real-diario', `${hoy}.json`), JSON.stringify(real));
    const rd = b.processInbox().informe[0];
    assert.equal(rd.estado, 'aplicado_con_errores');
    assert.match(rd.errores.join(' '), /no-existe/);
    const capas = core.nightSessionService.dayLayers(hoy);
    const noHecho = capas.real.find((x) => x.bloque === bloques[1].bloque_id);
    assert.equal(noHecho.estado, 'missed_with_reason');
    const dif = fs.readFileSync(path.join(ap, 'NexusLunar/diferencias', `${hoy}.md`), 'utf8');
    assert.match(dif, /Junta imprevista/);
    assert.match(dif, /Llamada ficticia/);
    assert.match(dif, /Causa externa: Lluvia/);
    assert.ok(!/ánimo|animo|rodilla/i.test(dif), 'ni ánimo ni molestias salen en las diferencias');
    // Mismo archivo otra vez: repetido
    fs.writeFileSync(path.join(ap, 'AMuse/real-diario', `${hoy}.json`), JSON.stringify(real));
    assert.equal(b.processInbox().informe[0].estado, 'repetido');

    // Cambios al borrador de la próxima semana; nunca a una semana aprobada
    const ws = '2027-01-03';
    let draft;
    try { draft = core.weekDraftService.getDraft(ws); } catch { draft = core.weekDraftService.buildDraft(ws); }
    assert.equal(draft.estado, 'DRAFT', 'la próxima semana es borrador');
    {
      const blk = draft.bloques.find((x) => x.kind !== 'sleep' && x.flexibility !== 'FIXED') ?? draft.bloques.find((x) => x.kind !== 'sleep');
      const cambio = { formato: 'nexus-puente/2', origen: 'gemini', eventos: [{ event_id: 'g-cb-1', tipo: 'cambio_borrador', datos: { semana: ws, accion: 'quitar', bloque_id: blk.id } }] };
      fs.writeFileSync(path.join(ap, 'AGemini/capturas/2026-11-24_1400_borrador.json'), JSON.stringify(cambio));
      assert.equal(b.processInbox().informe[0].resultados[0].estado, 'aplicado');
      const despues = core.weekDraftService.getDraft(ws);
      assert.equal(despues.version, draft.version + 1);
      assert.ok(!despues.bloques.some((x) => x.id === blk.id));
      assert.equal(despues.versiones.at(-1).origin, 'EXTERNAL_AGENT', 'la versión nueva dice que llegó de un agente');
    }
    const sellada = { formato: 'nexus-puente/2', origen: 'gemini', eventos: [{ event_id: 'g-cb-2', tipo: 'cambio_borrador', datos: { semana: '2026-11-22', accion: 'quitar', bloque_id: bloques[0].bloque_id } }] };
    fs.writeFileSync(path.join(ap, 'AGemini/capturas/2026-11-24_1410_sellada.json'), JSON.stringify(sellada));
    const rs = b.processInbox().informe[0].resultados[0];
    assert.equal(rs.estado, 'rechazado', 'la semana aprobada no se toca');

    // Cuarentena v2: el usuario decide desde Ajustes
    const q = b.listQuarantine().find((x) => x.event_id === 'agente:gemini:g-7');
    assert.ok(q);
    assert.equal(b.resolveQuarantine(q.event_id, 'aplicar').estado, 'aplicado');
  } finally {
    core.shutdown();
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('C5 puente — medicion al historial clínico (con aviso en el borrador) y avance_proyecto cambia la etapa', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nl-puente-c5-'));
  const dataDir = path.join(root, 'data');
  const ap = path.join(root, 'AsistentePersonal');
  fs.mkdirSync(ap, { recursive: true });
  await seedDemo40Database({ dataDir, backupDir: path.join(root, 'b') });
  const core = createNexusCore({ dataDir, backupDir: path.join(root, 'b'), timezone: 'America/Mexico_City', nowFn: () => new Date('2026-11-24T20:00:00Z') });
  try {
    const b = core.bridgeService;
    b.setFolder(ap);
    const pr = core.projectService.createProject({ name: 'Canción ficticia C5', status: 'ACTIVE', stages: ['Letra', 'Maqueta', 'Mezcla'], current_stage: 0 });
    const lote = {
      formato: 'nexus-puente/2', origen: 'muse',
      eventos: [
        { event_id: 'm-1', tipo: 'medicion', datos: { fecha: hoy, tipo: 'glucosa', valor: 112, unidad: 'mg/dL' } },
        { event_id: 'm-2', tipo: 'medicion', datos: { fecha: hoy, tipo: 'presion', valor: 118, valor2: 76 } },
        { event_id: 'm-3', tipo: 'avance_proyecto', datos: { proyecto: 'canción ficticia c5', etapa: 'Mezcla' } },
        { event_id: 'm-4', tipo: 'avance_proyecto', datos: { proyecto: 'No existe', estado: 'terminado' } },
        { event_id: 'm-5', tipo: 'avance_proyecto', datos: { proyecto: 'Canción ficticia C5', etapa: 'Video' } },
      ],
    };
    fs.writeFileSync(path.join(ap, 'AMuse/capturas/c5.json'), JSON.stringify(lote));
    const res = b.processInbox().informe.find((x) => x.archivo.endsWith('c5.json')).resultados;
    assert.deepEqual(res.map((x) => x.estado), ['aplicado', 'aplicado', 'aplicado', 'rechazado', 'rechazado'], JSON.stringify(res));
    assert.match(res[3].motivo, /No encontré el proyecto/);
    assert.match(res[4].motivo, /no tiene la etapa "Video"/);
    const ultimo = core.specializedSpacesService.getLatestClinicalPanel();
    assert.equal(ultimo.systolicPressure, 118);
    assert.equal(core.projectService.listProjects({}).find((x) => x.id === pr.id).current_stage, 2);
    const draft = core.weekDraftService.buildDraft('2026-12-06');
    const avisos = JSON.stringify(draft.entregables);
    assert.match(avisos, /glucosa en ayunas del 2026-11-24 \(112 mg\/dL\) está fuera del rango.*no diagnostica/);
    assert.ok(!/presión sistólica del 2026-11-24/.test(avisos), 'la presión normal no avisa');
    assert.ok(core.actionLogService.list({}).some((e) => e.origin === 'EXTERNAL_AGENT' && /etapa 3/.test(e.summary)));
  } finally {
    core.close?.();
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('H-68 — al aprobar se entregan los planes al momento; sin carpeta, se pide elegirla', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nl-h68-'));
  const dataDir = path.join(root, 'data');
  await seedDemo40Database({ dataDir, backupDir: path.join(root, 'b') });
  const core = createNexusCore({ dataDir, backupDir: path.join(root, 'b'), timezone: 'America/Mexico_City', nowFn: () => new Date('2026-12-05T22:00:00Z') });
  try {
    core.bridgeService.setFolder(null);
    const run = (operation_type, payload) => core.executeOperation({ operation_type, payload, source: { actor_type: 'USER', source_id: 'USER_UI' } });
    const ws = '2026-12-06';
    const built = run('week.draft.build', { weekStart: ws });
    assert.ok(built.success, built.errors?.[0]?.description);
    const ap = run('week.draft.approve', { weekStart: ws });
    assert.ok(ap.success, ap.errors?.[0]?.description);
    assert.equal(ap.result.entrega.publicado, false);
    assert.equal(ap.result.entrega.falta_carpeta, true, 'sin carpeta, la pantalla debe pedirla');

    const carpeta = path.join(root, 'MisPlanes');
    fs.mkdirSync(carpeta);
    const set = run('bridge.folder.set', { carpeta });
    assert.ok(set.success, set.errors?.[0]?.description);
    assert.equal(set.result.entrega.publicado, true, 'al elegir carpeta se entrega en ese momento');
    for (const tipo of ['diario', 'semanal', 'quincenal', 'mensual']) {
      const files = fs.readdirSync(path.join(carpeta, 'NexusLunar', 'planes', tipo));
      assert.ok(files.some((f) => f.endsWith('.md')), `hay plan ${tipo} en .md`);
    }
    const planes = path.join(carpeta, 'NexusLunar', 'planes');
    const semanal = fs.readdirSync(path.join(planes, 'semanal'));
    for (const area of ['alimentacion', 'ejercicio']) assert.ok(semanal.includes(`semana_${ws}_${area}.md`), `archivo del área ${area}`);
    assert.match(fs.readFileSync(path.join(planes, 'semanal', `semana_${ws}_alimentacion.md`), 'utf8'), /Lista de compras[\s\S]*\$\d/, 'con precios aproximados');
    assert.match(fs.readFileSync(path.join(planes, 'semanal', `semana_${ws}_ejercicio.md`), 'utf8'), /series[\s\S]*repeticiones/);
    for (let i = 6; i <= 12; i += 1) assert.ok(fs.existsSync(path.join(planes, 'diario', `2026-12-${String(i).padStart(2, '0')}.md`)), 'los 7 diarios se crean juntos');

    // Se publica una sola vez: ni un cambio de permisos ni una mano externa lo cambian
    const diario = path.join(planes, 'diario', '2026-12-07.md');
    const original = fs.readFileSync(diario, 'utf8');
    core.exportPolicyService.set({ destinos: { bandeja_salida: { activo: true, campos: ['agenda.horarios'] } } });
    assert.deepEqual(core.bridgeService.publishPlans().escritos, []);
    fs.writeFileSync(diario, 'alguien lo cambió');
    fs.rmSync(path.join(planes, 'semanal', `semana_${ws}.md`));
    assert.deepEqual(core.bridgeService.publishPlans().escritos.sort(), ['diario/2026-12-07.md', `semanal/semana_${ws}.md`]);
    assert.equal(fs.readFileSync(diario, 'utf8'), original);
  } finally {
    core.shutdown();
  }
});
