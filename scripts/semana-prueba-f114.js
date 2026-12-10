#!/usr/bin/env node
// F1.14: semana de prueba completa (sábado 5 a sábado 12 de diciembre de 2026) con la
// persona FICTICIA Demo 40, recorrida por las mismas puertas que usas tú:
//   - la pantalla (rutas HTTP con el token de la interfaz),
//   - el chat (herramientas del asistente, con la frase que dirías),
// y revisando los requisitos R-01 a R-19 del plan técnico uno por uno.
// Uso: npm run prueba:f114   → escribe docs/conocimiento/informes/F1.14_SEMANA_DE_PRUEBA_<fecha>.md
// Siempre trabaja en una carpeta temporal; nunca toca data/.
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { crearEntorno } from './simulacion/entorno.js';
import { createCoreHttpServer } from '../src/interfaces/http/http-server.js';

const W1 = '2026-12-06';
const W2 = '2026-12-13';
const DIAS = ['2026-12-06', '2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12'];
const REQS = {
  'R-01': 'Semana de domingo a sábado; borrador listo el sábado por la noche',
  'R-02': 'La agenda la arma el código con reglas: reproducible y sin IA',
  'R-03': 'Revisión conversacional o en pantalla; solo tú apruebas',
  'R-04': 'Tres capas: plan aprobado inmutable, plan del día y realidad',
  'R-05': 'Parte de anclajes fijos: trabajo, sueño, compromisos',
  'R-06': 'Llena el tiempo restante con intención',
  'R-07': 'Entrelaza ejercicio y alimentación según la meta',
  'R-08': 'Pagos, ahorro y fechas en su día',
  'R-09': 'Semana de alivio cuando hay cansancio, y explica por qué',
  'R-10': 'Aprende de la diferencia entre plan y realidad',
  'R-11': 'Entregables: agenda, menú de 5 comidas, compras, pagos/ahorro/fechas, rutina',
  'R-12': 'Sesión nocturna: qué se logró, qué no y por qué',
  'R-13': 'Resumen matutino calculado por reglas, con el plan del día ajustado',
  'R-14': 'Ajuste inferido: se menciona en la noche, aparece aplicado en la mañana, se confirma',
  'R-15': 'Lo que pides se registra directo, con bitácora y deshacer',
  'R-16': 'Lo inferido se aplica marcado como inferido y filtrable',
  'R-17': 'Aprende qué inferencias valen la pena',
  'R-18': 'Cero confirmaciones en el uso diario; todo se deshace; nunca paga',
  'R-19': 'La purga es solo tuya: ni IA, ni motor, ni API genérica',
};

const ok = (evidencia) => ({ estado: 'ok', evidencia });
const mal = (evidencia) => ({ estado: 'falla', evidencia });
const si = (c, ev, evMal = ev) => (c ? ok(ev) : mal(evMal));
const hora = (iso) => String(iso ?? '').slice(11, 16);
const fecha = (iso) => String(iso ?? '').slice(0, 10);

export async function semanaPrueba({ outDir = null, fechaInforme = new Date().toISOString().slice(0, 10) } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-f114-'));
  const ctx = crearEntorno({ dataDir: dir, backupDir: path.join(dir, 'backups') });
  const server = createCoreHttpServer(ctx.core, { port: 0 });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const token = server.uiSessionToken;

  // Pantalla: la misma ruta que usa la app, con el token de la interfaz
  async function api(method, ruta, body = undefined, { conToken = true, headers = {} } = {}) {
    const h = { ...headers };
    if (conToken) h['x-nexus-ui-token'] = token;
    if (body !== undefined) h['content-type'] = 'application/json';
    const res = await fetch(`${base}${ruta}`, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) });
    const json = await res.json().catch(() => ({}));
    return { status: res.status, data: json.data ?? json.result ?? null, error: json.error ?? json.errors?.[0] ?? null };
  }

  const res = Object.fromEntries(Object.keys(REQS).map((r) => [r, []]));
  const anotar = (req, texto, r) => res[req].push({ texto, ...r });
  const bitacora = [];
  const paso = async (texto, fn) => {
    try {
      await fn();
      bitacora.push(`✔ ${texto}`);
    } catch (e) {
      bitacora.push(`✖ ${texto}: ${e.message}`);
    }
  };
  const m = {};

  try {
    // ── Sábado 5, noche ─────────────────────────────────────────────
    ctx.irA('2026-12-05', '20:45');
    await paso('Sáb 5, 20:45: cierras el día desde la pantalla', async () => {
      m.cierre5 = await api('POST', '/api/night/form', { date: '2026-12-05', form: { registro: { sleep_hours: 7, mood: 4 } } });
    });
    ctx.irA('2026-12-05', '20:59');
    m.antes = await ctx.op('week.draft.auto', {}, 'ENGINE');
    ctx.irA('2026-12-05', '21:00');
    await paso('Sáb 5, 21:00: Nexus arma solo el borrador', async () => {
      m.auto = await ctx.op('week.draft.auto', {}, 'ENGINE');
      m.d1 = (await api('GET', `/api/week/draft?weekStart=${W1}`)).data;
    });
    const d1 = m.d1;
    const bloques = d1?.bloques ?? [];
    const dias = [...new Set(bloques.map((b) => fecha(b.starts_at)))].sort();
    anotar('R-01', 'A las 20:59 todavía no arma nada; a las 21:00 del sábado sí', si(!m.antes?.armado && m.auto?.armado && m.auto.weekStart === W1, `20:59: ${m.antes?.motivo ?? '—'} · 21:00: ${m.auto?.motivo ?? '—'}`));
    anotar('R-01', 'El borrador va del domingo 6 al sábado 12', si(dias[0] === '2026-12-06' && dias.at(-1) === '2026-12-12' && dias.length === 7, `Días con bloques: ${dias.join(', ')}`));

    // R-02: dos instalaciones con los mismos datos dan el mismo borrador, sin IA
    const otra = fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-f114b-'));
    const ctx2 = crearEntorno({ dataDir: otra, backupDir: path.join(otra, 'backups') });
    try {
      ctx2.irA('2026-12-05', '20:45');
      await ctx2.op('night.close', { date: '2026-12-05' });
      await ctx2.op('night.form', { date: '2026-12-05', form: { registro: { sleep_hours: 7, mood: 4 } } }).catch(() => null);
      ctx2.irA('2026-12-05', '21:00');
      await ctx2.op('week.draft.auto', {}, 'ENGINE');
      const d2 = ctx2.core.weekDraftService.getDraft(W1);
      const huella = (d) => crypto.createHash('sha256').update(JSON.stringify((d?.bloques ?? []).map((b) => [b.kind, b.title, b.starts_at, b.ends_at]))).digest('hex').slice(0, 12);
      const menu = (d) => JSON.stringify(d?.entregables?.menu ?? []);
      anotar('R-02', 'Dos instalaciones con los mismos datos arman exactamente el mismo borrador', si(huella(d1) === huella(d2) && menu(d1) === menu(d2), `Huella de la agenda: ${huella(d1)} y ${huella(d2)}; menú igual: ${menu(d1) === menu(d2)}`));
    } finally {
      ctx2.cerrar();
      fs.rmSync(otra, { recursive: true, force: true });
    }
    anotar('R-02', 'Se armó sin modelo de IA (Ollama apagado en la prueba)', si(bloques.length > 0 && !ctx.core.config?.ollamaEndpoint, `${bloques.length} bloques sin IA`));

    // R-05 anclajes
    const trabajo = bloques.filter((b) => b.kind === 'work');
    const sueno = bloques.filter((b) => b.kind === 'sleep');
    const diasTrabajo = [...new Set(trabajo.map((b) => fecha(b.starts_at)))];
    anotar('R-05', 'Trabajo de lunes a viernes', si(diasTrabajo.length === 5 && !diasTrabajo.includes('2026-12-06') && !diasTrabajo.includes('2026-12-12'), `Días con trabajo: ${diasTrabajo.join(', ')} (${trabajo[0] ? `${hora(trabajo[0].starts_at)}–${hora(trabajo[0].ends_at)}` : '—'})`));
    anotar('R-05', 'Sueño todas las noches', si(new Set(sueno.map((b) => fecha(b.starts_at))).size >= 7, `${sueno.length} bloques de sueño`));

    // R-06 tiempo con intención: cobertura de 6:00 a 23:00
    const cobertura = DIAS.map((dia) => {
      const ini = Date.parse(`${dia}T06:00:00Z`);
      const fin = Date.parse(`${dia}T23:00:00Z`);
      let cubierto = 0;
      const tramos = bloques
        .map((b) => [Math.max(ini, Date.parse(`${b.local_start ?? b.starts_at}`.replace(' ', 'T').replace(/Z?$/, 'Z'))), Math.min(fin, Date.parse(`${b.local_end ?? b.ends_at}`.replace(' ', 'T').replace(/Z?$/, 'Z')))])
        .filter(([a, z]) => z > a)
        .sort((x, y) => x[0] - y[0]);
      let cursor = ini;
      for (const [a, z] of tramos) {
        if (z <= cursor) continue;
        cubierto += z - Math.max(a, cursor);
        cursor = Math.max(cursor, z);
      }
      return Math.round((cubierto / (fin - ini)) * 100);
    });
    const tipos = [...new Set(bloques.map((b) => b.kind))].sort();
    anotar('R-06', 'De 6:00 a 23:00 cada día está cubierto por bloques con intención', si(cobertura.every((c) => c >= 95), `Cobertura por día: ${cobertura.map((c) => `${c} %`).join(', ')}`));
    anotar('R-06', 'Hay de todo: proyectos y tareas, hábitos, ejercicio, cocina, pagos, descanso y ocio', si(['exercise', 'habit', 'task', 'meal_prep', 'rest', 'leisure', 'finance_action'].every((k) => tipos.includes(k)) && bloques.some((b) => /mezcla/i.test(b.title)), `Tipos de bloque: ${tipos.join(', ')}`));

    // R-07 / R-11 entregables
    const ent = d1?.entregables ?? {};
    const comidas = (ent.menu ?? []).map((d) => d.comidas?.length ?? 0);
    const ejercicio = bloques.filter((b) => b.kind === 'exercise');
    const metas = ent.nutricion_metas ?? {};
    const sesiones = ent.rutina?.sesiones ?? [];
    const peso = Number((ent.nutricion_avisos ?? []).join(' ').match(/Peso usado: ([\d.]+)/)?.[1] ?? 0);
    anotar('R-07', 'Ganar músculo: rutina dividida y proteína de al menos 1.6 g por kg', si(sesiones.length >= 4 && peso > 0 && metas.proteina_g_dia / peso >= 1.59, `${ent.rutina?.rutina_semanal}: ${sesiones.map((x) => `${x.dia} ${x.nombre}`).join(', ')} · proteína ${Math.round(metas.proteina_g_dia)} g/día con ${peso} kg (${(metas.proteina_g_dia / peso).toFixed(2)} g/kg) · ${Math.round(metas.energia_kcal_dia)} kcal/día`));
    anotar('R-07', 'Las sesiones de la agenda coinciden con la rutina del menú', si(sesiones.length === ejercicio.length, `Rutina: ${sesiones.length} sesiones · agenda: ${ejercicio.length} bloques de ejercicio`));
    anotar('R-11', 'Agenda por día y hora', si(bloques.length > 0, `${bloques.length} bloques`));
    anotar('R-11', 'Menú de 5 comidas × 7 días', si(comidas.length === 7 && comidas.every((n) => n === 5), `Comidas por día: ${comidas.join(', ')}`));
    anotar('R-11', 'Lista de compras para el domingo', si((ent.lista_compras ?? []).length > 0, `${(ent.lista_compras ?? []).length} alimentos, con gramos y costo`));
    anotar('R-11', 'Pagos, ahorro y fechas', si((ent.pagos_y_fechas ?? []).length > 0, (ent.pagos_y_fechas ?? []).map((a) => `${a.fecha} ${a.titulo}`).join(' · ')));
    anotar('R-11', 'Rutina de ejercicio', si((ent.rutina?.sesiones ?? []).length > 0, `${ent.rutina?.rutina_semanal}: ${(ent.rutina?.sesiones ?? []).length} sesiones`));

    // R-08
    const acciones = ent.pagos_y_fechas ?? [];
    const cetes = bloques.find((b) => /cetes/i.test(b.title));
    anotar('R-08', 'El ahorro CETES cae el lunes 7', si(cetes && fecha(cetes.starts_at) === '2026-12-07', cetes ? `${cetes.title} · ${cetes.starts_at}` : 'No hay bloque de CETES'));
    anotar('R-08', 'Cada pago, ahorro o fecha explica por qué está ahí', si(acciones.length > 0 && acciones.every((a) => a.explicacion), acciones.slice(0, 3).map((a) => a.explicacion).join(' · ')));

    // R-09 / R-10 (con la historia de Demo 40)
    const carga = ent.carga ?? null;
    anotar('R-09', 'La semana muestra su carga y las señales que revisó (esta semana es normal)', si(carga && carga.isRelief === false && carga.senales, `Carga ${Math.round(carga?.factor * 100)} %; señales: ${JSON.stringify(carga?.senales)}`, 'El borrador no informa la carga'));
    const ctxSem7 = ctx.core.weekSignalsService?.signalsFor?.('2026-09-20') ?? null;
    if (ctxSem7) anotar('R-09', 'Tras la semana de mal sueño (sept.), la siguiente sale de alivio con razones', si(ctxSem7.carga?.isRelief || ctxSem7.load?.isRelief, JSON.stringify(ctxSem7.carga?.reasons ?? ctxSem7.load?.reasons ?? []).slice(0, 200)));
    const mezcla = bloques.find((b) => /mezcla/i.test(b.title));
    const durMezcla = mezcla ? (Date.parse(`${mezcla.ends_at}Z`) - Date.parse(`${mezcla.starts_at}Z`)) / 60000 : 0;
    anotar('R-10', '"Mezcla" se planea más larga porque en la realidad tarda 1.6×', si(durMezcla >= 90, mezcla ? `Mezcla: ${durMezcla} min (planeado original 60)` : 'No apareció Mezcla'));
    anotar('R-10', 'El ejercicio ya no va a las 5:30, donde casi nunca se cumplía', si(ejercicio.every((b) => hora(b.starts_at) >= '12:00'), ejercicio.map((b) => `${fecha(b.starts_at)} ${hora(b.starts_at)}`).join(', ')));
    anotar('R-10', 'Explica lo aprendido y sugiere sin cambiar tus hábitos por su cuenta', si((ent.aprendizaje?.summary ?? []).length > 0 && (ent.aprendizaje?.suggestions ?? []).length > 0, [...(ent.aprendizaje?.summary ?? []), ...(ent.aprendizaje?.suggestions ?? []).map((x) => x.texto)].join(' · ').slice(0, 300)));

    // ── Revisión: pantalla y conversación ──────────────────────────
    ctx.irA('2026-12-05', '21:30');
    const lect = bloques.find((b) => /lectura/i.test(b.title) && fecha(b.starts_at) === '2026-12-08');
    await paso('Sáb 5, 21:30: "mueve la lectura del martes a las 21:00" (chat)', async () => {
      m.v2 = await ctx.decir('mueve la lectura del martes a las 21:00', 'nexus_week_draft_edit', { weekStart: W1, action: 'move', item_id: lect.id, start: '21:00' });
    });
    const dV2 = (await api('GET', `/api/week/draft?weekStart=${W1}`)).data;
    const lectV2 = (dV2?.bloques ?? []).find((b) => /lectura/i.test(b.title) && fecha(b.starts_at) === '2026-12-08');
    anotar('R-03', 'Por chat: mover la lectura crea la versión 2', si(dV2?.version === 2 && hora(lectV2?.starts_at) === '21:00', `Versión ${dV2?.version}; lectura del martes a las ${hora(lectV2?.starts_at)}`));
    await paso('Cambio en pantalla: "el miércoles nada después de las 20:00"', async () => {
      m.restr = await api('PATCH', '/api/week/draft/constraint', { weekStart: W1, date: '2026-12-09', after: '20:00' });
    });
    const dV3 = (await api('GET', `/api/week/draft?weekStart=${W1}`)).data;
    const tardeMie = (dV3?.bloques ?? []).filter((b) => fecha(b.starts_at) === '2026-12-09' && hora(b.starts_at) >= '20:00' && !['sleep', 'meal'].includes(b.kind) && !String(b.id).startsWith('fill-') && !String(b.id).startsWith('anchor-'));
    anotar('R-03', 'En pantalla: una restricción reacomoda la semana (versión 3)', si(m.restr?.status === 200 && dV3?.version === 3 && tardeMie.length === 0, `HTTP ${m.restr?.status}${m.restr?.error ? ` (${m.restr.error.description ?? m.restr.error.message})` : ''}; versión ${dV3?.version}; actividades el miércoles después de 20:00: ${tardeMie.map((b) => b.title).join(', ') || 'ninguna'}`));
    const sinFrase = await ctx.decir('se ve bien', 'nexus_week_approve', { weekStart: W1 }).catch((e) => ({ error: e.message }));
    anotar('R-03', 'El asistente no puede aprobar sin tu frase', si(JSON.stringify(sinFrase).match(/frase|Solo tú/i), String(sinFrase?.error ?? sinFrase?.message ?? JSON.stringify(sinFrase)).slice(0, 160)));
    const sinToken = await api('POST', '/api/week/draft/approve', { weekStart: W1 }, { conToken: false });
    anotar('R-03', 'Aprobar desde la pantalla exige el token de la interfaz (otro programa no puede aprobar)', si(sinToken.status === 403, `Sin token: HTTP ${sinToken.status}`));
    await paso('Apruebas en pantalla con "Aprobar y sellar"', async () => {
      m.aprob = await api('POST', '/api/week/draft/approve', { weekStart: W1 });
    });
    anotar('R-03', 'Con tu aprobación en pantalla, la semana queda sellada', si(m.aprob?.status === 201 && m.aprob.data?.sello, `HTTP ${m.aprob?.status}; sello ${String(m.aprob?.data?.sello ?? '').slice(0, 12)}…`));

    // R-04 inmutabilidad
    const mover = await api('PATCH', '/api/week/draft/move', { weekStart: W1, item_id: lect.id, start: '20:00' });
    anotar('R-04', 'Un plan aprobado no se puede editar', si(mover.status >= 400, `Editar después del sello: HTTP ${mover.status} (${mover.error?.description ?? mover.error?.message ?? ''})`));
    let sqlBloqueado = false;
    try {
      ctx.db().prepare("UPDATE week_items SET title = 'alterado' WHERE week_plan_id = (SELECT id FROM week_plans WHERE week_start = ?)").run(W1);
    } catch {
      sqlBloqueado = true;
    }
    anotar('R-04', 'Ni escribiendo directo en la base se puede cambiar lo sellado', si(sqlBloqueado, sqlBloqueado ? 'La base rechazó el cambio' : 'La base permitió cambiar un bloque sellado'));

    // ── La semana día por día ─────────────────────────────────────
    const avisosManana = {};
    for (const dia of DIAS) {
      ctx.irA(dia, '06:30');
      const brief = await api('GET', `/api/morning/brief?date=${dia}`);
      avisosManana[dia] = brief;
      ctx.irA(dia, '21:30');
      const noche = (await api('GET', `/api/night/context?date=${dia}`)).data;
      if (dia === '2026-12-09') m.preguntaMie = noche?.molestias_por_confirmar ?? [];
      const reales = (noche?.bloques ?? []).filter((b) => !b.cancelado);
      const ej = reales.find((b) => b.tipo === 'exercise');
      if (dia === '2026-12-08' && ej) {
        // Martes: por el chat, como lo dirías
        const frase = 'no fui al gym, me dolía la rodilla';
        await paso(`Mar 8, noche: "${frase}" (chat)`, async () => {
          m.real8 = await ctx.decir(frase, 'nexus_night_record_reality', { date: dia, item_id: ej.id, status: 'missed_with_reason', reason: 'Me dolió la rodilla' });
          m.inf8 = await ctx.decir(frase, 'nexus_infer', { date: dia, inference_type: 'molestia_fisica', evidence: frase, confidence: 0.8, operation: { kind: 'molestia', zona: 'rodilla', intensidad: 'media' } });
          m.noche8 = await ctx.decir(frase, 'nexus_night_close', { date: dia });
        });
      } else {
        // Los demás días: el formulario de la pantalla, sin IA
        const form = {
          bloques: reales.filter((b) => ['exercise', 'habit', 'task', 'finance_action', 'meal_prep'].includes(b.tipo)).map((b) => ({ item_id: b.id, status: 'completed' })),
          comidas: { todas: 'comi' },
          registro: { sleep_hours: 7, mood: 4 },
          ajustes: Object.fromEntries((noche?.ajustes_por_confirmar ?? []).map((a) => [a.id, 'si'])),
        };
        await paso(`${dia}, noche: cierras el día en pantalla`, async () => {
          const r = await api('POST', '/api/night/form', { date: dia, form });
          if (r.status !== 201) throw new Error(`HTTP ${r.status} ${r.error?.description ?? ''}`);
          m[`noche_${dia}`] = r.data;
        });
      }
    }

    // R-12
    const real8 = (await api('GET', '/api/day/layers?date=2026-12-08')).data;
    const capaReal = real8?.real ?? [];
    anotar('R-12', 'El martes queda la sesión no hecha con su motivo', si(JSON.stringify(capaReal).includes('missed_with_reason') && JSON.stringify(capaReal).includes('rodilla'), JSON.stringify(capaReal.find?.((r) => r.estado === 'missed_with_reason') ?? capaReal).slice(0, 200)));
    anotar('R-12', 'La noche siguiente pregunta "¿Sigue la molestia en rodilla?" (O-45)', si((m.preguntaMie ?? []).some((p) => p.zona === 'rodilla'), (m.preguntaMie ?? []).map((p) => p.pregunta).join(' · ') || 'No preguntó'));
    const formsOk = DIAS.filter((d) => d !== '2026-12-08').every((d) => m[`noche_${d}`]);
    anotar('R-12', 'Los otros 6 días se cerraron con el formulario, sin IA', si(formsOk, bitacora.filter((b) => b.includes('cierras el día en pantalla')).map((b) => b.slice(0, 1)).join(' ')));

    // R-14
    const brief9 = avisosManana['2026-12-09'];
    const capas9 = (await api('GET', '/api/day/layers?date=2026-12-09')).data;
    anotar('R-14', 'La noche del martes propone el cambio por la rodilla', si(JSON.stringify(m.noche8 ?? {}).match(/rodilla/i), JSON.stringify(m.noche8?.ajustes_manana ?? m.noche8?.ajustes ?? m.noche8 ?? {}).slice(0, 200)));
    const adj = ctx.db().prepare("SELECT substr(COALESCE(json_extract(i.details_json, '$.local_start'), datetime(i.starts_at, '-6 hours')), 1, 10) AS target_date, a.status, a.reason FROM day_adjustments a JOIN week_items i ON i.id = a.target_item_id WHERE a.change_type = 'REPLACE' ORDER BY a.created_at").get();
    const textoBrief = String(avisosManana[adj?.target_date]?.data?.texto ?? '');
    const lineaEj = textoBrief.split('\n').find((x) => /rodilla/i.test(x)) ?? '';
    anotar('R-14', 'El resumen de la mañana del día ajustado ya trae el cambio aplicado', si(Boolean(adj) && /rodilla/i.test(lineaEj), adj ? `${adj.target_date}: «${lineaEj.trim().slice(0, 200)}»` : 'No se creó el ajuste'));
    anotar('R-14', 'Esa noche se confirma que ocurrió', si(adj?.status === 'CONFIRMED', `Estado del ajuste: ${adj?.status ?? '—'}`));
    anotar('R-14', 'El plan aprobado no cambia; el cambio vive en el plan del día', si((capas9?.aprobado ?? []).length > 0 && (await api('GET', `/api/week/seal?weekStart=${W1}`)).data?.ok === true, 'Sello verificado después de la semana: intacto'));

    // R-13
    const briefs = DIAS.map((d) => avisosManana[d]);
    anotar('R-13', 'Cada mañana hay resumen, calculado sin IA', si(briefs.every((b) => b.status === 200 && (b.data?.texto || b.data?.plantilla || b.data?.bloques)), briefs.map((b, i) => `${DIAS[i].slice(8)}:${b.status}`).join(' ')));

    // R-15 / R-16 / R-18
    const log = (await api('GET', '/api/action-log?limit=500')).data ?? [];
    const lista = Array.isArray(log) ? log : log.items ?? log.entradas ?? [];
    const pedidas = lista.filter((e) => e.origin === 'USER_REQUEST');
    const inferidas = (await api('GET', '/api/action-log?inferred=1&limit=500')).data;
    const listaInf = Array.isArray(inferidas) ? inferidas : inferidas?.items ?? inferidas?.entradas ?? [];
    anotar('R-15', 'Lo que dijiste en el chat se registró directo, sin pedirte confirmación', si(pedidas.length > 0 && m.real8, `${pedidas.length} registros con origen "pedido"; ej.: ${pedidas[0]?.summary ?? ''}`));
    anotar('R-16', 'La molestia de rodilla quedó como inferida y se puede filtrar', si(listaInf.some((e) => /rodilla/i.test(e.summary ?? '')) && listaInf.every((e) => String(e.origin).startsWith('INFERRED')), `${listaInf.length} inferidas; ${listaInf.slice(0, 3).map((e) => `${e.origin}: ${e.summary}`).join(' · ')}`));
    const deshacible = pedidas.find((e) => e.undoable !== false && e.review_status !== 'undone');
    if (deshacible) {
      const u = await api('POST', `/api/action-log/${encodeURIComponent(deshacible.id)}/undo`, {});
      anotar('R-18', 'Se puede deshacer desde la app, sin frase ni confirmación extra', si(u.status === 200, `Deshacer "${deshacible.summary}": HTTP ${u.status} ${u.error?.description ?? ''}`));
    } else anotar('R-18', 'Se puede deshacer desde la app', mal('No hubo nada que deshacer'));
    const pagosAuto = ctx.db().prepare("SELECT COUNT(*) n FROM financial_transactions WHERE created_at >= '2026-12-06'").get()?.n ?? 0;
    anotar('R-18', 'Nexus nunca pagó por su cuenta: los pagos solo se recuerdan', si(pagosAuto === 0, `Movimientos creados por Nexus en la semana: ${pagosAuto}`));
    const confirmaciones = bitacora.filter((b) => /autoriz|confirm/i.test(b) && b.startsWith('✖'));
    anotar('R-18', 'En toda la semana no se pidió ninguna confirmación de uso diario', si(confirmaciones.length === 0, confirmaciones.join(' · ') || 'Ninguna'));

    // R-17
    const pol = (await api('GET', '/api/inference/policy')).data;
    const tipos17 = Array.isArray(pol) ? pol : pol?.tipos ?? [];
    const exceso = tipos17.find((t) => t.tipo === 'exceso_comida' || t.inference_type === 'exceso_comida');
    anotar('R-17', 'Cada tipo de inferencia tiene su modo según lo que conservas', si(tipos17.length > 0, tipos17.map((t) => `${t.tipo ?? t.inference_type}: ${t.modo ?? t.mode} (${t.casos ?? t.cases ?? 0} casos)`).join(' · ')));
    anotar('R-17', 'Con la historia (4 de 5 deshechas), "exceso en una comida" aún se aplica y espera el sexto caso', si(exceso && (exceso.modo ?? exceso.mode) !== 'solo_mencionar', exceso ? `${exceso.modo ?? exceso.mode}: ${exceso.motivo ?? exceso.reason ?? ''}` : 'No aparece el tipo'));

    // R-19 purga
    const ops = await api('POST', '/api/operations', { operation_type: 'system.purgeTestData', payload: { confirm: true, phrase: 'BORRAR TODO' }, authorization: { approved: true, authorized_by: 'X' } });
    const sinTok = await api('POST', '/api/system/purge', { confirm: true, phrase: 'BORRAR TODO' }, { conToken: false });
    const herramientas = (ctx.mcp.listTools?.() ?? []).map((t) => t.name ?? t);
    const mcpPurga = herramientas.filter((n) => /purge|purga/i.test(n));
    let motorPurga = null;
    try {
      motorPurga = await ctx.core.executeOperationAsync({ operation_type: 'system.purgeTestData', payload: { confirm: true, phrase: 'BORRAR TODO' }, source: { actor_type: 'ENGINE' } });
    } catch (e) {
      motorPurga = { success: false, errors: [{ description: e.message }] };
    }
    const sigueHabiendo = ctx.db().prepare('SELECT COUNT(*) n FROM week_items').get().n;
    anotar('R-19', 'La API genérica no alcanza la purga', si(ops.status >= 400, `/api/operations: HTTP ${ops.status}`));
    anotar('R-19', 'Sin el token de tu pantalla, la purga se rechaza', si(sinTok.status === 403, `/api/system/purge sin token: HTTP ${sinTok.status}`));
    anotar('R-19', 'El asistente no tiene herramienta de purga', si(mcpPurga.length === 0 && herramientas.length > 0, `${herramientas.length} herramientas; de purga: ${mcpPurga.join(', ') || 'ninguna'}`));
    anotar('R-19', 'El motor tampoco puede purgar', si(!motorPurga?.success && sigueHabiendo > 0, `Motor: ${motorPurga?.errors?.[0]?.description ?? motorPurga?.errors?.[0]?.code ?? 'rechazado'}; datos intactos (${sigueHabiendo} bloques)`));

    // ── Sábado 12: el ciclo se repite ─────────────────────────────
    ctx.irA('2026-12-12', '21:00');
    await paso('Sáb 12, 21:00: Nexus arma solo el borrador de la semana siguiente', async () => {
      m.auto2 = await ctx.op('week.draft.auto', {}, 'ENGINE');
    });
    const dW2 = (await api('GET', `/api/week/draft?weekStart=${W2}`)).data;
    anotar('R-01', 'El sábado 12 a las 21:00 ya está el borrador del 13 al 19', si(m.auto2?.armado && dW2?.bloques?.length > 0, `${m.auto2?.motivo ?? ''} · ${dW2?.bloques?.length ?? 0} bloques`));
    const ejW2 = (dW2?.bloques ?? []).filter((b) => b.kind === 'exercise');
    anotar('R-10', 'La semana siguiente usa lo aprendido de esta (rodilla: rutina sin carga de rodilla)', si(JSON.stringify(dW2?.entregables?.entrenamiento ?? '').match(/rodilla/i) || ejW2.some((b) => /rodilla/i.test(b.title)), ejW2.map((b) => b.title).join(' · ').slice(0, 200)));
  } finally {
    await new Promise((r) => server.close(r));
    ctx.cerrar();
    fs.rmSync(dir, { recursive: true, force: true });
  }

  const todas = Object.values(res).flat();
  const resumen = {
    total: todas.length,
    ok: todas.filter((c) => c.estado === 'ok').length,
    falla: todas.filter((c) => c.estado === 'falla').length,
    requisitosOk: Object.entries(res).filter(([, l]) => l.length && l.every((c) => c.estado === 'ok')).map(([r]) => r),
  };
  const markdown = informe(res, resumen, bitacora, fechaInforme);
  let archivo = null;
  if (outDir) {
    fs.mkdirSync(outDir, { recursive: true });
    archivo = path.join(outDir, `F1.14_SEMANA_DE_PRUEBA_${fechaInforme}.md`);
    fs.writeFileSync(archivo, markdown);
  }
  return { res, resumen, bitacora, markdown, archivo };
}

const celda = (t) => String(t ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ');

function informe(res, resumen, bitacora, fechaInforme) {
  const l = [];
  l.push(`# F1.14 — Semana de prueba completa (${fechaInforme})`);
  l.push('');
  l.push('**Persona FICTICIA Demo 40.** Semana del sábado 5 al sábado 12 de diciembre de 2026, recorrida por la pantalla (rutas HTTP con el token de la interfaz) y por el chat (herramientas del asistente con la frase que dirías). Carpeta temporal; nunca se tocó `data/`. Generado con `npm run prueba:f114`.');
  l.push('');
  l.push(`**Resultado:** ${resumen.ok} de ${resumen.total} comprobaciones ✅, ${resumen.falla} ❌. Requisitos completos: ${resumen.requisitosOk.length} de ${Object.keys(res).length}.`);
  l.push('');
  l.push('| Req. | Qué pide | Estado |');
  l.push('|---|---|---|');
  for (const [r, lista] of Object.entries(res)) {
    const est = !lista.length ? '— sin comprobar' : lista.every((c) => c.estado === 'ok') ? '✅' : `❌ ${lista.filter((c) => c.estado !== 'ok').length} de ${lista.length}`;
    l.push(`| ${r} | ${celda(REQS[r])} | ${est} |`);
  }
  l.push('');
  for (const [r, lista] of Object.entries(res)) {
    l.push(`## ${r} · ${REQS[r]}`);
    l.push('');
    l.push('| | Comprobación | Evidencia |');
    l.push('|---|---|---|');
    for (const c of lista) l.push(`| ${c.estado === 'ok' ? '✅' : '❌'} | ${celda(c.texto)} | ${celda(c.evidencia)} |`);
    l.push('');
  }
  l.push('## Bitácora del recorrido');
  l.push('');
  for (const b of bitacora) l.push(`- ${b}`);
  l.push('');
  return l.join('\n');
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const r = await semanaPrueba({ outDir: path.join(repo, 'docs', 'conocimiento', 'informes') });
  console.log(`F1.14 terminada: ${r.resumen.ok}/${r.resumen.total} ✅, ${r.resumen.falla} ❌. Requisitos completos: ${r.resumen.requisitosOk.length} de 19.`);
  console.log(r.archivo);
}
