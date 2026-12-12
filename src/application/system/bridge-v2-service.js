// Puente versión 2 (R2): carpeta AsistentePersonal sincronizada con Drive.
//
//   AGemini/ y AMuse/      ← escriben los agentes (capturas/ y real-diario/)
//   NexusLunar/            ← escribe Nexus (planes/, diferencias/, acuses/, procesados/)
//
// Nexus no se conecta a internet: quien sincroniza es rclone (docs/integraciones/
// DRIVE_KUBUNTU.md). Los agentes solo traducen; Nexus valida, guarda y decide.
// Lo que sale pasa por la política de salida ("Qué sale de tu computadora").

import fs from 'node:fs';
import path from 'node:path';
import { NexusError, ERROR_CODES } from '../../shared/errors.js';
import { sha256, stableJson } from '../../domain/integration/external-events.js';
import { blockForExport } from '../../domain/integration/bridge-contract.js';
import {
  ACK_FORMAT,
  AGENT_FOLDERS,
  BRIDGE_V2_FORMAT,
  BRIDGE_V2_LIMITS,
  BRIDGE_V2_TYPES,
  PLAN_FORMAT,
  REAL_DAY_FORMAT,
  classifyEventV2,
  differencesMarkdown,
  mealInput,
  painLevel,
  redactHealth,
  validateEnvelopeV2,
  validateRealDay,
} from '../../domain/integration/bridge-contract-v2.js';

export const V2_LAYOUT = Object.freeze([
  'AGemini/capturas', 'AGemini/real-diario',
  'AMuse/capturas', 'AMuse/real-diario',
  'NexusLunar/planes/diario', 'NexusLunar/planes/semanal', 'NexusLunar/planes/quincenal', 'NexusLunar/planes/mensual',
  'NexusLunar/diferencias', 'NexusLunar/acuses', 'NexusLunar/procesados',
]);

const KIND_TEXT = { work: 'Trabajo', exercise: 'Ejercicio', meal: 'Comida', meal_prep: 'Preparar comida', task: 'Pendiente', project_work: 'Proyecto', habit: 'Hábito', sleep: 'Dormir', finance_action: 'Finanzas', privado: 'Privado', other: 'Otro' };
const DAY_NAMES = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
const MEAL_NAMES = { desayuno: 'Desayuno', colacion_manana: 'Colación de la mañana', comida: 'Comida', colacion_tarde: 'Colación de la tarde', cena: 'Cena' };

function addDays(date, n) {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
const weekStartOf = (date) => addDays(date, -new Date(`${date}T12:00:00Z`).getUTCDay());
const hhmm = (iso) => (iso ? String(iso).slice(11, 16) : '');
const dayName = (date) => DAY_NAMES[new Date(`${date}T12:00:00Z`).getUTCDay()];

export function createBridgeV2Service({
  folder,
  externalEventsRepository,
  exportPolicyService,
  actionLogService,
  nightSessionService,
  weekDraftService,
  taskService,
  projectService,
  financialTransactionService,
  financialAccountService,
  activityImportService,
  // C5: historial clínico (medicion)
  specializedSpacesService = null,
  periodPublisher = null,
  captureInbox,
  clock,
  // Corre fn con origen "llegó de un agente" (lo da el núcleo)
  runAsAgent = (_origen, fn) => fn(),
}) {
  const nowIso = () => clock.nowIso();
  const today = () => clock.todayDate();
  const stamp = () => nowIso().replace(/[:.]/g, '-');
  const p = (...parts) => path.join(folder(), ...parts);

  function ensureLayout(root) {
    for (const d of V2_LAYOUT) fs.mkdirSync(path.join(root, d), { recursive: true });
    writeIfChanged(path.join(root, 'NexusLunar', 'LEEME_FORMATO.md'), formatReadme());
  }

  // Escribe solo si cambió: así rclone no sube archivos iguales una y otra vez
  function writeIfChanged(file, content) {
    if (fs.existsSync(file) && fs.readFileSync(file, 'utf8') === content) return false;
    const tmp = `${file}.tmp-${process.pid}`;
    fs.writeFileSync(tmp, content, 'utf8');
    fs.renameSync(tmp, file);
    return true;
  }

  function moveProcessed(file, origen) {
    const dest = path.join(p('NexusLunar', 'procesados'), `${stamp()}-${origen}-${path.basename(file)}`);
    fs.renameSync(file, dest);
    return dest;
  }

  function ack(nombre, origen, carpeta, contenido) {
    const file = p('NexusLunar', 'acuses', `${origen}-${carpeta}-${nombre}`);
    fs.writeFileSync(file, JSON.stringify({ formato: ACK_FORMAT, archivo: `${origen === 'gemini' ? 'AGemini' : 'AMuse'}/${carpeta}/${nombre}`, procesado_en: nowIso(), ...contenido }, null, 2));
  }

  function recordEvent(eventId, origen, tipo, datos, estado, extra = {}) {
    externalEventsRepository.insert({
      event_id: eventId,
      source: `agente:${origen}`,
      event_type: String(tipo ?? 'desconocido').slice(0, 40),
      status: estado,
      payload_sha256: sha256(stableJson(datos ?? null)),
      payload_json: extra.payload ? JSON.stringify(extra.payload) : null,
      reason: extra.reason ?? null,
      result_json: extra.result ? JSON.stringify(extra.result) : null,
      occurred_at: extra.occurred_at ?? null,
      received_at: nowIso(),
    });
  }

  // ── Aplicar una captura válida ─────────────────────────────────────────────
  function findAccount(nombre) {
    const activas = financialAccountService.listAccounts({ status: 'ACTIVE' });
    if (nombre) {
      const n = nombre.trim().toLowerCase();
      const a = activas.find((x) => x.name.trim().toLowerCase() === n);
      if (!a) throw new NexusError(ERROR_CODES.VALIDATION_ERROR, `No encontré la cuenta "${nombre}". Usa el nombre exacto de la cuenta en Nexus.`, { field: 'cuenta' });
      return a;
    }
    if (activas.length === 1) return activas[0];
    throw new NexusError(ERROR_CODES.VALIDATION_ERROR, activas.length === 0 ? 'No hay cuentas activas en Finanzas.' : 'Hay varias cuentas: di en "cuenta" a cuál va el gasto.', { field: 'cuenta' });
  }

  function applyCapture(tipo, datos, origen) {
    const quien = origen === 'gemini' ? 'Gemini' : 'Muse';
    return runAsAgent(origen, () => {
      if (tipo === 'nota') {
        const item = captureInbox({ content: datos.texto, suggestedArea: datos.area || 'general', sourceApp: `agente:${origen}` });
        const e = actionLogService.recordToolAction({ toolName: 'puente.nota', summary: `Llegó de ${quien}: nota a tu Bandeja de Entrada`, entityType: 'memory', entityId: item.id, compensationOp: 'inbox.resolve', compensationPayload: { id: item.id, action: 'ARCHIVE' }, origin: 'EXTERNAL_AGENT' });
        return { id: item.id, action_id: e?.id ?? null };
      }
      if (tipo === 'tarea') {
        let project = null;
        if (datos.proyecto) project = projectService.listProjects({}).find((x) => x.name.trim().toLowerCase() === datos.proyecto.toLowerCase()) ?? null;
        const r = actionLogService.record({ operation_type: 'bridge.task', entity_type: 'task', summary: `Llegó de ${quien}: tarea "${datos.titulo}"`, origin: 'EXTERNAL_AGENT' }, () => {
          const t = taskService.createTask({
            title: datos.titulo,
            description: [datos.notas, datos.proyecto && !project ? `Proyecto indicado: ${datos.proyecto} (no existe en Nexus)` : null].filter(Boolean).join('\n') || `Llegó de ${quien}`,
            status: 'PENDING',
            due_date: datos.fecha_limite ?? null,
            estimated_duration_minutes: datos.minutos_estimados ?? null,
            project_id: project?.id ?? null,
          });
          return { entity_id: t.id };
        });
        return { id: r.entity_id, action_id: r.action_id, proyecto: project?.id ?? null };
      }
      if (tipo === 'idea') {
        const r = actionLogService.record({ operation_type: 'bridge.idea', entity_type: 'project', summary: `Llegó de ${quien}: idea "${datos.titulo}"`, origin: 'EXTERNAL_AGENT' }, () => {
          const pr = projectService.createProject({
            name: datos.titulo,
            description: [datos.descripcion, datos.app_destino ? `App destino: ${datos.app_destino}` : null, 'Idea: aún no entra a la agenda.'].filter(Boolean).join('\n'),
            purpose: datos.area ?? '',
            status: 'PLANNING',
          });
          return { entity_id: pr.id };
        });
        return { id: r.entity_id, action_id: r.action_id, app_destino: datos.app_destino ?? null };
      }
      if (tipo === 'proyecto') {
        const r = actionLogService.record({ operation_type: 'bridge.project', entity_type: 'project', summary: `Llegó de ${quien}: proyecto "${datos.titulo}" (${datos.horas_semana} h/sem)`, origin: 'EXTERNAL_AGENT' }, () => {
          const pr = projectService.createProject({
            name: datos.titulo,
            description: datos.descripcion ?? '',
            status: 'ACTIVE',
            target_date: datos.fecha_objetivo ?? null,
            hours_per_week: datos.horas_semana,
          });
          return { entity_id: pr.id };
        });
        return { id: r.entity_id, action_id: r.action_id };
      }
      if (tipo === 'gasto') {
        const cuenta = findAccount(datos.cuenta);
        const conceptos = datos.conceptos ?? [];
        const descripcion = [datos.comercio ?? 'Gasto', conceptos.length ? `(${conceptos.length} concepto${conceptos.length === 1 ? '' : 's'})` : null].filter(Boolean).join(' ');
        const tx = financialTransactionService.recordExpense({ account_id: cuenta.id, amount: datos.total, occurred_at: `${datos.fecha}T12:00:00.000Z`, category: datos.categoria ?? 'general', description: descripcion, reason: datos.notas ?? null });
        const e = actionLogService.recordToolAction({ toolName: 'puente.gasto', summary: `Llegó de ${quien}: gasto de $${datos.total.toFixed(2)}${datos.comercio ? ` en ${datos.comercio}` : ''}`, entityType: 'financial_transaction', entityId: tx.id, origin: 'EXTERNAL_AGENT' });
        return { id: tx.id, action_id: e?.id ?? null, cuenta: cuenta.id, conceptos };
      }
      if (tipo === 'peso') {
        const r = nightSessionService.recordCheckin(datos.fecha, { body_weight_kg: datos.kg }, { origin: 'EXTERNAL_AGENT' });
        return { id: datos.fecha, action_id: r.action_id };
      }
      if (tipo === 'actividad') {
        activityImportService.recordDay({ fecha: datos.fecha, pasos: datos.pasos, minutos_activos: datos.minutos_activos, kcal: datos.kcal }, origen);
        return { id: datos.fecha };
      }
      if (tipo === 'medicion') {
        if (!specializedSpacesService) throw new NexusError(ERROR_CODES.VALIDATION_ERROR, 'Las mediciones de salud no están disponibles.');
        const MARCADOR = { glucosa: 'fastingGlucose', trigliceridos: 'triglycerides', colesterol_total: 'totalCholesterol', ldl: 'ldlCholesterol', hdl: 'hdlCholesterol' };
        const panel = datos.tipo === 'presion'
          ? { systolicPressure: datos.valor, diastolicPressure: datos.valor2 }
          : { [MARCADOR[datos.tipo]]: datos.valor };
        if (datos.notas) panel.notes = datos.notas;
        const r = specializedSpacesService.recordClinicalLabPanel(panel, { recordedAt: `${datos.fecha}T12:00:00.000Z` });
        const texto = datos.tipo === 'presion' ? `presión ${datos.valor}/${datos.valor2} mmHg` : `${datos.tipo.replace('_', ' ')} ${datos.valor} mg/dL`;
        const e = actionLogService.recordToolAction({ toolName: 'puente.medicion', summary: `Llegó de ${quien}: ${texto} (${datos.fecha})`, entityType: 'clinical_panel', entityId: datos.fecha, origin: 'EXTERNAL_AGENT' });
        return { id: datos.fecha, action_id: e?.id ?? null, fuera_de_rango: r.evaluation.evaluations.filter((x) => x.isOutOfRange).map((x) => x.label) };
      }
      if (tipo === 'avance_proyecto') {
        const nombre = datos.proyecto.trim().toLowerCase();
        const pr = projectService.listProjects({}).find((x) => x.name.trim().toLowerCase() === nombre);
        if (!pr) throw new NexusError(ERROR_CODES.NOT_FOUND, `No encontré el proyecto "${datos.proyecto}". Usa el nombre exacto que tiene en Nexus.`, { field: 'proyecto' });
        let etapa = null;
        if (datos.etapa !== undefined) {
          let etapas = [];
          try { etapas = JSON.parse(pr.stages_json ?? '[]'); } catch { etapas = []; }
          const nombres = etapas.map((x) => String(typeof x === 'string' ? x : x?.nombre ?? '').trim().toLowerCase());
          etapa = /^\d+$/.test(datos.etapa) ? Number(datos.etapa) - 1 : nombres.indexOf(datos.etapa.trim().toLowerCase());
          if (etapa < 0 || etapa >= etapas.length) throw new NexusError(ERROR_CODES.VALIDATION_ERROR, `El proyecto "${pr.name}" no tiene la etapa "${datos.etapa}". Etapas: ${nombres.join(', ') || '(sin etapas)'}.`, { field: 'etapa' });
        }
        const status = { pausado: 'PAUSED', terminado: 'COMPLETED', en_curso: 'ACTIVE' }[datos.estado];
        const r = actionLogService.record({ operation_type: 'bridge.project_progress', entity_type: 'project', entity_id: pr.id, summary: `Llegó de ${quien}: "${pr.name}"${etapa !== null ? ` pasa a la etapa ${etapa + 1}` : ''}${status ? ` (${datos.estado.replace('_', ' ')})` : ''}`, origin: 'EXTERNAL_AGENT' }, () => {
          if (etapa !== null) projectService.setProjectStage(pr.id, etapa);
          if (status) projectService.updateProject(pr.id, { status });
          return { entity_id: pr.id };
        });
        return { id: pr.id, action_id: r.action_id, etapa, estado: status ?? null };
      }
      if (tipo === 'cambio_borrador') {
        const ws = datos.semana;
        let out;
        if (datos.accion === 'mover') out = weekDraftService.moveItem(ws, { item_id: datos.bloque_id, date: datos.fecha ?? null, start: datos.hora });
        else if (datos.accion === 'duracion') out = weekDraftService.resizeItem(ws, { item_id: datos.bloque_id, minutes: datos.minutos });
        else if (datos.accion === 'quitar') out = weekDraftService.removeItem(ws, { item_id: datos.bloque_id });
        else if (datos.accion === 'agregar') out = weekDraftService.addItem(ws, { title: datos.titulo, date: datos.fecha, start: datos.hora, minutes: datos.minutos });
        else out = weekDraftService.setConstraint(ws, { date: datos.fecha, after: datos.despues_de ?? null, before: datos.antes_de ?? null, reason: datos.motivo ?? `Pedido por ${quien}` });
        return { semana: ws, version: out.version };
      }
      throw new NexusError(ERROR_CODES.VALIDATION_ERROR, `Tipo no soportado: ${tipo}`);
    });
  }

  function processCaptureDoc(doc, origen) {
    const env = validateEnvelopeV2(doc, { origenCarpeta: origen });
    if (!env.ok) return { ok: false, motivo: env.motivo };
    const resultados = [];
    for (const [i, ev] of env.eventos.entries()) {
      const id = typeof ev?.event_id === 'string' ? `agente:${origen}:${ev.event_id}` : null;
      const seen = id ? externalEventsRepository.find(id) : null;
      if (seen) { resultados.push({ indice: i, event_id: ev.event_id, estado: 'repetido', antes: seen.status }); continue; }
      const c = classifyEventV2(ev, { hoy: today() });
      const occurred = typeof ev?.ocurrio_en === 'string' ? ev.ocurrio_en.slice(0, 40) : c.datos?.fecha ?? null;
      // Lo rechazado no se guarda: el agente lo corrige y lo reenvía con el mismo event_id
      if (c.estado === 'rechazado') {
        resultados.push({ indice: i, event_id: ev?.event_id ?? null, estado: 'rechazado', motivo: c.motivo });
        continue;
      }
      if (c.estado === 'cuarentena') {
        recordEvent(id, origen, c.tipo, c.datos, 'QUARANTINED', { reason: c.motivo, payload: { version: 2, origen, tipo: c.tipo, datos: c.datos }, occurred_at: occurred });
        resultados.push({ indice: i, event_id: ev.event_id, estado: 'cuarentena', motivo: c.motivo });
        continue;
      }
      try {
        const result = applyCapture(c.tipo, c.datos, origen);
        recordEvent(id, origen, c.tipo, c.datos, 'APPLIED', { result, occurred_at: occurred });
        resultados.push({ indice: i, event_id: ev.event_id, estado: 'aplicado' });
      } catch (err) {
        resultados.push({ indice: i, event_id: ev.event_id, estado: 'rechazado', motivo: err.message });
      }
    }
    return { ok: true, resultados };
  }

  // ── Lo real del día ───────────────────────────────────────────────────────
  function applyRealDay(dia) {
    const { fecha, origen } = dia;
    const opts = { origin: 'EXTERNAL_AGENT' };
    const errores = [];
    const aplicados = [];
    const tryDo = (que, fn) => {
      try { const r = fn(); aplicados.push(que); return r; } catch (err) { errores.push(`${que}: ${err.message}`); return null; }
    };
    return runAsAgent(origen, () => {
      for (const b of dia.bloques) {
        const details = { agente: origen, ...(dia.causa_externa && b.status !== 'completed' ? { causa_externa: true } : {}), ...(b.nueva_hora ? { nueva_hora: b.nueva_hora } : {}) };
        tryDo(`bloque ${b.bloque_id}`, () => nightSessionService.recordReality(fecha, { item_id: b.bloque_id, status: b.status, actual_minutes: b.minutos, reason: b.motivo, notes: b.nueva_hora ? `Movido a las ${b.nueva_hora}` : null, details }, opts));
      }
      for (const f of dia.fuera_del_plan) {
        tryDo(`fuera del plan "${f.titulo}"`, () => nightSessionService.recordReality(fecha, { title: f.titulo, status: 'off_schedule', actual_minutes: f.minutos, details: { agente: origen, ...(f.area ? { area: f.area } : {}) } }, opts));
      }
      if (dia.comidas.length) tryDo('comidas', () => nightSessionService.recordMeals(fecha, { comidas: dia.comidas.map(mealInput) }, opts));
      if (Object.keys(dia.registro).length) tryDo('registro del día', () => nightSessionService.recordCheckin(fecha, dia.registro, opts));
      for (const m of dia.molestias) {
        tryDo(`molestia ${m.zona}`, () => (m.sigue
          ? nightSessionService.addMolestia(fecha, { zona: m.zona, intensidad: painLevel(m.intensidad) }, opts)
          : nightSessionService.addMolestia(fecha, { zona: m.zona, estado: 'resuelta' }, opts)));
      }
      let cierre = null;
      try { cierre = nightSessionService.closeNight(fecha); } catch (err) { errores.push(`cierre de la noche: ${err.message}`); }
      return { aplicados, errores, cierre };
    });
  }

  function writeDifferences(dia, cierre) {
    let capas = null;
    try { capas = nightSessionService.dayLayers(dia.fecha); } catch { capas = null; }
    // Sin bandeja de salida, nada de títulos: todo sale como "Privado"
    const allowed = allowedFields() ?? new Set();
    const items = nightSessionService.planForDate(dia.fecha).items ?? [];
    const privados = new Set(items.filter((it) => !blockForExport(it, new Set([...allowed, 'agenda.horarios']))?.titulo).map((it) => it.id));
    const md = differencesMarkdown({ fecha: dia.fecha, capas, dia, cierre, privados, allowed });
    fs.writeFileSync(p('NexusLunar', 'diferencias', `${dia.fecha}.md`), md, 'utf8');
  }

  function processRealDayFile(file, origen) {
    const nombre = path.basename(file);
    let doc;
    try { doc = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (err) { return { estado: 'rechazado', motivo: `No es JSON válido: ${err.message}` }; }
    const v = validateRealDay(doc, { origenCarpeta: origen, hoy: today(), nombreArchivo: nombre });
    if (!v.ok) return { estado: 'rechazado', motivo: v.motivo };
    const id = `real-diario:${origen}:${v.dia.fecha}:${sha256(stableJson(doc)).slice(0, 16)}`;
    if (externalEventsRepository.find(id)) return { estado: 'repetido' };
    if (v.cuarentena) {
      recordEvent(id, origen, 'real_diario', doc, 'QUARANTINED', { reason: v.cuarentena, payload: { version: 2, origen, tipo: 'real_diario', datos: v.dia }, occurred_at: v.dia.fecha });
      return { estado: 'cuarentena', motivo: v.cuarentena };
    }
    const r = applyRealDay(v.dia);
    if (r.aplicados.length) recordEvent(id, origen, 'real_diario', doc, 'APPLIED', { result: { aplicados: r.aplicados, errores: r.errores }, occurred_at: v.dia.fecha });
    try { writeDifferences(v.dia, r.cierre); } catch (err) { r.errores.push(`diferencias: ${err.message}`); }
    return { estado: r.errores.length ? (r.aplicados.length ? 'aplicado_con_errores' : 'rechazado') : 'aplicado', aplicados: r.aplicados.length, errores: r.errores, motivo: r.aplicados.length ? undefined : r.errores.join(' | ') };
  }

  // ── Publicar planes (solo con la bandeja de salida activa) ────────────────
  function allowedFields() {
    const pol = exportPolicyService.get().politica.destinos.bandeja_salida;
    if (!pol?.activo) return null;
    return new Set(pol.campos.filter((c) => exportPolicyService.allows('bandeja_salida', c)));
  }

  function exportBlock(it, allowed) {
    const b = blockForExport(it, allowed);
    if (!b) return null;
    return { bloque_id: it.id, ...b };
  }

  function dailyPlan(fecha, allowed) {
    const plan = nightSessionService.planForDate(fecha);
    const items = (plan.items ?? []).filter((it) => it.kind !== 'sleep');
    const bloques = items.map((it) => ({ ...exportBlock(it, allowed), ...(it.cancelado ? { cancelado: true } : {}) })).filter((b) => b.bloque_id && b.inicio);
    const ajustes = (plan.adjustments ?? []).filter((a) => a.status !== 'REJECTED').map((a) => {
      const b = bloques.find((x) => x.bloque_id === a.target_item_id);
      return { bloque_id: a.target_item_id ?? null, tipo: a.change_type, motivo: b?.tipo === 'privado' ? 'Ajuste en un bloque privado' : redactHealth(a.reason, allowed) };
    });
    let menu = null;
    if (allowed.has('menu.comidas')) {
      try { menu = nightSessionService.mealsOfDay(fecha).map((m) => ({ comida: m.momento, nombre: m.nombre })); } catch { menu = null; }
    }
    return {
      formato: PLAN_FORMAT, tipo: 'diario', fecha, generado_en: nowIso(),
      semana_aprobada: Boolean(plan.plan), campos: [...allowed].sort(),
      bloques, ajustes, menu,
      avisos: plan.plan ? [] : ['Este día no tiene semana aprobada todavía.'],
    };
  }

  function dailyMarkdown(j) {
    const lines = [`# Plan del ${dayName(j.fecha).toLowerCase()} ${j.fecha}`, ''];
    for (const a of j.avisos) lines.push(`> ${a}`, '');
    if (j.bloques.length) {
      lines.push('| Hora | Qué |', '|---|---|');
      for (const b of j.bloques) lines.push(`| ${b.inicio === b.fin ? `${hhmm(b.inicio)} (aviso)` : `${hhmm(b.inicio)}–${hhmm(b.fin)}`} | ${b.titulo ?? KIND_TEXT[b.tipo] ?? b.tipo}${b.cancelado ? ' (cancelado)' : ''} |`);
    }
    if (j.ajustes.length) { lines.push('', '## Ajustes de hoy', ''); for (const a of j.ajustes) lines.push(`- ${a.motivo}`); }
    if (j.menu?.length) { lines.push('', '## Menú', ''); for (const m of j.menu) lines.push(`- ${MEAL_NAMES[m.comida] ?? m.comida}: ${m.nombre}`); }
    return `${lines.join('\n')}\n`;
  }

  function weeklyPlan(weekStart, allowed) {
    let d;
    try { d = weekDraftService.getDraft(weekStart); } catch { return null; }
    const aprobada = d.estado !== 'DRAFT' || Boolean(d.sello);
    const bloques = (d.bloques ?? []).filter((it) => it.kind !== 'sleep').map((it) => exportBlock(it, allowed)).filter(Boolean);
    const ent = d.entregables ?? {};
    const out = {
      formato: PLAN_FORMAT, tipo: 'semanal', semana_inicio: weekStart, semana_fin: addDays(weekStart, 6), generado_en: nowIso(),
      estado: aprobada ? 'aprobada' : 'borrador', version: aprobada ? d.version_aprobada ?? d.version : d.version,
      campos: [...allowed].sort(), bloques,
      menu: allowed.has('menu.comidas') ? (ent.menu ?? null) : null,
      lista_compras: allowed.has('menu.comidas') ? (ent.lista_compras ?? null)?.map?.((x) => ({ alimento: x.nombre ?? x.alimento ?? x.id, cantidad: x.cantidad ?? x.gramos ?? null, unidad: x.unidad ?? (x.gramos ? 'g' : null) })) ?? null : null,
      rutina: allowed.has('ejercicio.sesiones') ? (ent.rutina?.sesiones ?? null) : null,
      pagos_y_fechas: allowed.has('finanzas.montos') ? (ent.pagos_y_fechas ?? []) : (ent.pagos_y_fechas ?? []).map((a) => ({ fecha: a.fecha ?? a.date ?? null, titulo: 'Pago o fecha (privado)' })),
      nota: aprobada ? 'Semana aprobada y sellada: no se modifica.' : 'Borrador: para cambiarlo, deja una captura "cambio_borrador". Solo el usuario lo aprueba, dentro de Nexus.',
    };
    return out;
  }

  function weeklyMarkdown(j) {
    const lines = [`# Semana del ${j.semana_inicio} al ${j.semana_fin} (${j.estado}${j.estado === 'borrador' ? `, versión ${j.version}` : ''})`, '', `> ${j.nota}`, ''];
    const byDay = new Map();
    for (const b of j.bloques) {
      const f = String(b.inicio).slice(0, 10);
      if (!byDay.has(f)) byDay.set(f, []);
      byDay.get(f).push(b);
    }
    for (const [f, bs] of [...byDay.entries()].sort()) {
      lines.push(`## ${dayName(f)} ${f}`, '');
      for (const b of bs) lines.push(`- ${b.inicio === b.fin ? `${hhmm(b.inicio)} (aviso)` : `${hhmm(b.inicio)}–${hhmm(b.fin)}`} ${b.titulo ?? KIND_TEXT[b.tipo] ?? b.tipo} \`${b.bloque_id}\``);
      lines.push('');
    }
    if (j.lista_compras?.length) { lines.push('## Lista de compras', ''); for (const x of j.lista_compras) lines.push(`- ${x.alimento}${x.cantidad ? `: ${x.cantidad}${x.unidad ? ` ${x.unidad}` : ''}` : ''}`); lines.push(''); }
    return `${lines.join('\n')}\n`;
  }

  function formatReadme() {
    const tipos = Object.entries(BRIDGE_V2_TYPES).map(([k, v]) => `| \`${k}\` | ${v.texto} | ${Object.entries(v.campos).map(([c, r]) => (r.endsWith('?') ? c : `**${c}**`)).join(', ')} |`);
    return [
      '# Formato vigente para hablar con Nexus Lunar',
      '',
      'Este archivo lo escribe Nexus. Léelo antes de escribir. Si no coincide con lo que recuerdas, manda este.',
      '',
      `- Capturas en \`AGemini/capturas/\` o \`AMuse/capturas/\`: formato \`${BRIDGE_V2_FORMAT}\`, un archivo \`AAAA-MM-DD_HHMM_<tema>.json\` por envío.`,
      `- Lo real del día en \`AGemini/real-diario/\` o \`AMuse/real-diario/\`: formato \`${REAL_DAY_FORMAT}\`, archivo \`AAAA-MM-DD.json\`.`,
      `- Planes en \`NexusLunar/planes/\` (formato \`${PLAN_FORMAT}\`). Resultado de cada archivo en \`NexusLunar/acuses/\`.`,
      '- `origen`: "gemini" en AGemini, "muse" en AMuse. Cada evento lleva un `event_id` único que no cambia si se reenvía.',
      '- Un campo que no esté aquí hace que el evento se rechace. En **negrita**, los obligatorios.',
      '- En `gasto.conceptos[].precio` va lo que se pagó por ese renglón (no el precio unitario).',
      '- `cambio_borrador` solo cambia un borrador; una semana aprobada nunca se modifica. Nadie más que el usuario aprueba la semana.',
      '',
      '| tipo | Qué es | datos |',
      '|---|---|---|',
      ...tipos,
      '',
      `Van a revisión del usuario (cuarentena): fechas futuras, cosas de hace más de ${BRIDGE_V2_LIMITS.diasAtras} días, gastos de más de $${BRIDGE_V2_LIMITS.gastoInusual}, conceptos que no suman el total y fechas límite vencidas.`,
      '',
      'Formato completo con ejemplos: docs/integraciones/INSTRUCCIONES_AGENTES.md en el repositorio de Nexus Lunar.',
      '',
    ].join('\n');
  }

  return {
    ensureLayout,
    processCaptureDoc,

    // Lee capturas/ y real-diario/ de AGemini y AMuse
    processAll() {
      const informe = [];
      for (const [carpetaAgente, origen] of Object.entries(AGENT_FOLDERS)) {
        for (const sub of ['capturas', 'real-diario']) {
          const dir = p(carpetaAgente, sub);
          if (!fs.existsSync(dir)) continue;
          const archivos = fs.readdirSync(dir).filter((f) => f.endsWith('.json') && !/conflict/i.test(f)).sort();
          for (const nombre of archivos) {
            const file = path.join(dir, nombre);
            const size = fs.statSync(file).size;
            let r;
            if (size > BRIDGE_V2_LIMITS.maxBytes) r = { estado: 'rechazado', motivo: `El archivo pesa ${size} bytes; el máximo es ${BRIDGE_V2_LIMITS.maxBytes}.` };
            else if (sub === 'real-diario') r = processRealDayFile(file, origen);
            else {
              let doc;
              try { doc = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (err) { doc = undefined; r = { estado: 'rechazado', motivo: `No es JSON válido: ${err.message}` }; }
              if (doc !== undefined) {
                const out = processCaptureDoc(doc, origen);
                r = out.ok ? { estado: 'leido', resultados: out.resultados } : { estado: 'rechazado', motivo: out.motivo };
              }
            }
            moveProcessed(file, origen);
            ack(nombre, origen, sub, r);
            informe.push({ archivo: `${carpetaAgente}/${sub}/${nombre}`, ...r });
          }
        }
      }
      return { archivos: informe.length, informe };
    },

    // Plan diario (hoy y mañana) y semanal (esta y la próxima)
    publishPlans() {
      const allowed = allowedFields();
      if (!allowed) return { publicado: false, motivo: 'La bandeja de salida está apagada (Ajustes → "Qué sale de tu computadora").' };
      if (!allowed.has('agenda.horarios')) return { publicado: false, motivo: 'La política de salida no permite horarios.' };
      const escritos = [];
      const hoy = today();
      for (const fecha of [hoy, addDays(hoy, 1)]) {
        const j = dailyPlan(fecha, allowed);
        const base = p('NexusLunar', 'planes', 'diario', fecha);
        const { generado_en, ...estable } = j;
        const prev = fs.existsSync(`${base}.json`) ? (() => { try { const { generado_en: _g, ...x } = JSON.parse(fs.readFileSync(`${base}.json`, 'utf8')); return x; } catch { return null; } })() : null;
        if (!prev || stableJson(prev) !== stableJson(estable)) {
          fs.writeFileSync(`${base}.json`, JSON.stringify(j, null, 2));
          escritos.push(`diario/${fecha}.json`);
        }
        if (writeIfChanged(`${base}.md`, dailyMarkdown(j))) escritos.push(`diario/${fecha}.md`);
      }
      const ws = weekStartOf(hoy);
      for (const semana of [ws, addDays(ws, 7)]) {
        const j = weeklyPlan(semana, allowed);
        if (!j) continue;
        const base = p('NexusLunar', 'planes', 'semanal', `semana_${semana}`);
        const { generado_en, ...estable } = j;
        const prev = fs.existsSync(`${base}.json`) ? (() => { try { const { generado_en: _g, ...x } = JSON.parse(fs.readFileSync(`${base}.json`, 'utf8')); return x; } catch { return null; } })() : null;
        if (!prev || stableJson(prev) !== stableJson(estable)) {
          fs.writeFileSync(`${base}.json`, JSON.stringify(j, null, 2));
          escritos.push(`semanal/semana_${semana}.json`);
        }
        if (writeIfChanged(`${base}.md`, weeklyMarkdown(j))) escritos.push(`semanal/semana_${semana}.md`);
      }
      if (periodPublisher) escritos.push(...periodPublisher({ allowed, dir: (tipo) => p('NexusLunar', 'planes', tipo), writeIfChanged }));
      return { publicado: true, escritos };
    },

    // Para resolver desde Ajustes lo que quedó en cuarentena
    applyQuarantined(tipo, datos, origen) {
      if (tipo === 'real_diario') {
        const r = applyRealDay(datos);
        try { writeDifferences(datos, r.cierre); } catch { /* el informe ya dice qué se aplicó */ }
        return { aplicados: r.aplicados, errores: r.errores };
      }
      return applyCapture(tipo, datos, origen);
    },
  };
}
