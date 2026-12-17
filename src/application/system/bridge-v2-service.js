// Puente versión 2 (R2): carpeta AsistentePersonal sincronizada con Drive.
//
//   AGemini/ y AMuse/      ← escriben los agentes (capturas/ y real-diario/)
//   NexusLunar/            ← escribe Nexus (planes/, diferencias/, acuses/, procesados/)
//
// Nexus no se conecta a internet: quien sincroniza es rclone (docs/integraciones/
// DRIVE_KUBUNTU.md). Los agentes solo traducen; Nexus valida, guarda y decide.
// Lo que sale pasa por la política de salida ("Qué sale de tu computadora").

import { findSameExpense } from '../../domain/finance/same-expense.js';
import fs from 'node:fs';
import path from 'node:path';
import { NexusError, ERROR_CODES } from '../../shared/errors.js';
import { sha256, stableJson } from '../../domain/integration/external-events.js';
import { localDateTimeToUtcIso } from '../../shared/clock.js';
import { SPACE_AREA_CATALOG } from '../../domain/spaces/space-catalog.js';
import { blockForExport } from '../../domain/integration/bridge-contract.js';
import {
  ACK_FORMAT,
  AGENT_FOLDERS,
  BRIDGE_V2_FORMAT,
  BRIDGE_V2_LIMITS,
  BRIDGE_V2_TYPES,
  PLAN_FORMAT,
  REAL_DAY_FORMAT,
  NIGHT_LIST_FORMAT,
  REAL_HABIT_STATES,
  classifyEventV2,
  differencesMarkdown,
  diasDeTexto,
  mealInput,
  parseJsonFromAgent,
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

function addDays(date, n) {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function createBridgeV2Service({
  attachTicketPhoto = null,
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
  habitService = null,
  goalService = null,
  calendarService = null,
  wellbeingService = null,
  structuredSpacesService = null,
  weatherService = null,
  planPublisher,
  ticketPurchaseService = null,
  payDue = null,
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

  // La foto del ticket llega junto al archivo, en capturas/. Si no está, el gasto
  // se registra igual y el acuse lo dice.
  function attachPhoto(datos, origen, transactionId) {
    const carpeta = Object.keys(AGENT_FOLDERS).find((k) => AGENT_FOLDERS[k] === origen);
    const nombre = String(datos.foto);
    if (!carpeta || !attachTicketPhoto || !/^[\w.-]{1,100}\.(jpg|jpeg|png|webp|pdf)$/i.test(nombre)) return 'no se guardó: el nombre debe ser de un jpg, png, webp o pdf de la misma carpeta';
    const file = p(carpeta, 'capturas', nombre);
    if (!fs.existsSync(file) || !fs.lstatSync(file).isFile()) return 'no llegó el archivo de la foto';
    if (fs.statSync(file).size > 12 * 1024 * 1024) return 'no se guardó: la foto pesa más de 12 MB';
    attachTicketPhoto({ filePath: file, transactionId, merchant: datos.comercio ?? '', total: datos.total, date: datos.fecha });
    moveProcessed(file, origen);
    return 'guardada';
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
        let compra = null;
        try { compra = ticketPurchaseService?.record({ comercio: datos.comercio ?? '', fecha: datos.fecha, conceptos, origin: 'EXTERNAL_AGENT', silent: true }) ?? null; } catch (err) { compra = { error: err.message }; }
        const nueva = compra?.purchase_id && !compra.repetida ? compra : null;
        const e = actionLogService.recordToolAction({
          toolName: 'puente.gasto',
          summary: `Llegó de ${quien}: gasto de $${datos.total.toFixed(2)}${datos.comercio ? ` en ${datos.comercio}` : ''}${nueva ? ` · compra de ${nueva.renglones} renglón(es)` : ''}`,
          entityType: 'financial_transaction',
          entityId: tx.id,
          origin: 'EXTERNAL_AGENT',
          compensationOp: 'tickets.undoExpense',
          compensationPayload: { transaction_id: tx.id, account_id: cuenta.id, amount: datos.total, description: `Reversión de ${descripcion}`, purchase_id: nueva?.purchase_id ?? null },
        });
        const foto = datos.foto ? attachPhoto(datos, origen, tx.id) : undefined;
        return { id: tx.id, action_id: e?.id ?? null, cuenta: cuenta.id, conceptos, compra, ...(foto ? { foto } : {}) };
      }
      // Creaciones desde el teléfono: quedan en la bitácora y se pueden deshacer
      const anotar = (resumen, entityType, entityId, compensationOp, compensationPayload) => actionLogService.recordToolAction({
        toolName: `puente.${tipo}`, summary: `Llegó de ${quien}: ${resumen}`, entityType, entityId, origin: 'EXTERNAL_AGENT', compensationOp, compensationPayload,
      })?.id ?? null;
      if (tipo === 'clima') {
        weatherService.receive(datos, quien);
        return { id: datos.fecha };
      }
      if (tipo === 'jornada') {
        const item = structuredSpacesService.saveItem({
          area: 'career', kind: 'shift', title: `Jornada ${datos.fecha}${datos.app ? ` · ${datos.app}` : ''}`,
          due_date: datos.fecha, amount: datos.ganancia, attrs: { horas: datos.horas, km: datos.km ?? null }, origin: 'ai',
          account_id: datos.cuenta ? findAccount(datos.cuenta).id : undefined,
        });
        return { id: item.id, action_id: anotar(`jornada del ${datos.fecha}: ${datos.horas} h, $${datos.ganancia.toFixed(2)}`, `space_v2:${item.area}`, item.id, 'spacesV2.items.update', { id: item.id, is_deleted: true }) };
      }
      if (tipo === 'habito') {
        const frequency = datos.frecuencia === 'dias' ? { type: 'SPECIFIC_DAYS', weekdays: diasDeTexto(datos.dias) }
          : datos.frecuencia === 'veces_semana' ? { type: 'TIMES_PER_WEEK', times_per_week: datos.veces } : { type: 'DAILY' };
        const r = actionLogService.record({ operation_type: 'bridge.habit', entity_type: 'habit', summary: `Llegó de ${quien}: hábito "${datos.nombre}"`, origin: 'EXTERNAL_AGENT' }, () => ({
          entity_id: habitService.createHabit({ name: datos.nombre, description: datos.descripcion ?? '', frequency }).id,
        }));
        return { id: r.entity_id, action_id: r.action_id };
      }
      if (tipo === 'meta') {
        const g = goalService.createGoal({ name: datos.titulo, description: datos.descripcion ?? '', target_date: datos.fecha_objetivo ?? null });
        return { id: g.id, action_id: anotar(`meta "${datos.titulo}"`, 'goal', g.id, 'goals.update', { id: g.id, status: 'ARCHIVED' }) };
      }
      if (tipo === 'evento') {
        if (datos.hora) {
          const inicio = localDateTimeToUtcIso(datos.fecha, `${datos.hora}:00`, clock.timezone);
          const fin = new Date(Date.parse(inicio) + (datos.minutos || 60) * 60000).toISOString();
          const { event } = calendarService.createEvent({ title: datos.titulo, description: datos.notas ?? '', start_at: inicio, end_at: fin, status: 'CONFIRMED' });
          return { id: event.id, action_id: anotar(`evento "${datos.titulo}" (${datos.fecha} ${datos.hora})`, 'calendar_event', event.id, 'calendar.cancelEvent', { id: event.id }) };
        }
        const category = { cumpleanos: 'birthday', aniversario: 'anniversary', renovacion: 'renewal', vencimiento: 'deadline' }[datos.categoria] ?? 'custom';
        const [year, month, day] = datos.fecha.split('-').map(Number);
        const anual = category === 'birthday' || category === 'anniversary';
        const f = wellbeingService.createImportantDate({ title: datos.titulo, category, month, day, year: anual ? null : year, recurrence: anual ? 'ANNUAL' : 'ONCE', notes: datos.notas ?? '' });
        return { id: f.id, action_id: anotar(`fecha "${datos.titulo}" (${datos.fecha})`, 'important_date', f.id, 'wellbeing.dates.archive', { id: f.id }) };
      }
      if (tipo === 'ingreso') {
        const cuenta = findAccount(datos.cuenta);
        const descripcion = datos.concepto ?? 'Ingreso';
        const tx = financialTransactionService.recordIncome({ account_id: cuenta.id, amount: datos.total, occurred_at: `${datos.fecha}T12:00:00.000Z`, category: datos.categoria ?? 'ingreso', description: descripcion });
        return { id: tx.id, cuenta: cuenta.id, action_id: anotar(`ingreso de $${datos.total.toFixed(2)} (${descripcion})`, 'financial_transaction', tx.id, 'finance.recordAdjustment', { account_id: cuenta.id, amount: -datos.total, category: 'reversion_ia', description: `Reversión de ${descripcion}`, reason: `Deshiciste un ingreso que llegó de ${quien}` }) };
      }
      if (tipo === 'espacio') {
        const item = structuredSpacesService.saveItem({
          area: datos.area.trim().toLowerCase(), kind: datos.clase.trim().toLowerCase(), title: datos.titulo,
          ...(datos.estado ? { status: datos.estado } : {}),
          ...(datos.prioridad ? { priority: { baja: 2, media: 3, alta: 4 }[datos.prioridad] } : {}),
          ...(datos.fecha_limite ? { due_date: datos.fecha_limite } : {}),
          ...(datos.monto !== undefined ? { amount: datos.monto } : {}),
          ...(datos.notas ? { attrs: { notes: datos.notas } } : {}),
          origin: 'ai',
        });
        return { id: item.id, action_id: anotar(`"${item.title}" en ${item.area}`, `space_v2:${item.area}`, item.id, 'spacesV2.items.update', { id: item.id, is_deleted: true }) };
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
      if (tipo === 'tarea_hecha') {
        const buscado = datos.titulo.trim().toLowerCase();
        const abiertas = taskService.listTasks({}).filter((t) => String(t.title).trim().toLowerCase() === buscado && !['COMPLETED', 'CANCELLED', 'ARCHIVED'].includes(t.status));
        if (abiertas.length === 0) throw new NexusError(ERROR_CODES.NOT_FOUND, `No encontré una tarea pendiente llamada "${datos.titulo}". Usa el título exacto que tiene en Nexus.`, { field: 'titulo' });
        if (abiertas.length > 1) throw new NexusError(ERROR_CODES.CONFLICT, `Hay ${abiertas.length} tareas pendientes con el título "${datos.titulo}"; no sé cuál. Cámbiale el nombre a una.`, { field: 'titulo' });
        const t = taskService.updateTask(abiertas[0].id, { status: 'COMPLETED' });
        return { id: t.id, action_id: anotar(`tarea "${datos.titulo}" hecha`, 'task', t.id, 'tasks.restoreStatus', { id: t.id, status: abiertas[0].status, desde: 'COMPLETED' }) };
      }
      if (tipo === 'pago_hecho') {
        if (!payDue) throw new NexusError(ERROR_CODES.VALIDATION_ERROR, 'Marcar pagos no está disponible.');
        const cuenta = findAccount(datos.cuenta);
        const r = payDue.payDueByName({ nombre: datos.nombre, monto: datos.monto ?? null, account_id: cuenta.id, paidAt: datos.fecha ? `${datos.fecha}T12:00:00.000Z` : null });
        return { id: r.transaction_id, cuenta: cuenta.id, action_id: anotar(`pago "${datos.nombre}" hecho`, 'financial_transaction', r.transaction_id, 'finance.voidTransaction', { id: r.transaction_id }) };
      }
      if (tipo === 'registro_espacio') {
        const area = datos.area.trim().toLowerCase();
        const buscado = datos.elemento.trim().toLowerCase();
        const items = structuredSpacesService.queryItems({ area, limit: 500 }).items.filter((i) => String(i.title).trim().toLowerCase() === buscado);
        if (items.length === 0) throw new NexusError(ERROR_CODES.NOT_FOUND, `No encontré "${datos.elemento}" en ${area}. Usa el título exacto, o créalo antes con el tipo "espacio".`, { field: 'elemento' });
        if (items.length > 1) throw new NexusError(ERROR_CODES.CONFLICT, `Hay ${items.length} elementos llamados "${datos.elemento}" en ${area}; no sé cuál.`, { field: 'elemento' });
        const evento = { servicio: 'service', contacto: 'contact', sesion: 'session', metrica: 'metric', pago: 'payment' }[datos.tipo];
        const e = structuredSpacesService.logEvent({ item_id: items[0].id, event_type: evento, event_date: datos.fecha, duration_minutes: datos.minutos, value_num: datos.valor, unit: datos.unidad, notes: datos.notas, ...(datos.tema ? { attrs: { tema: datos.tema } } : {}), origin: 'ai' });
        const ev = e.event ?? e;
        return { id: ev.id, action_id: anotar(`${datos.tipo} en "${items[0].title}" (${area})`, `space_v2:${area}`, items[0].id, 'spacesV2.events.undo', { id: ev.id }) };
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
      // Un gasto igual a uno ya registrado espera a que el usuario decida
      const repetido = c.tipo === 'gasto' ? findSameExpense(financialTransactionService.listTransactions({ transaction_type: 'EXPENSE' }), { total: c.datos.total, desde: c.datos.fecha }) : null;
      if (repetido) {
        const motivo = `Parece repetido: ya hay un gasto de $${Number(repetido.amount).toFixed(2)} el ${c.datos.fecha} (${repetido.description}). Aplícalo solo si es otra compra.`;
        recordEvent(id, origen, c.tipo, c.datos, 'QUARANTINED', { reason: motivo, payload: { version: 2, origen, tipo: c.tipo, datos: c.datos }, occurred_at: occurred });
        resultados.push({ indice: i, event_id: ev.event_id, estado: 'cuarentena', motivo });
        continue;
      }
      try {
        const result = applyCapture(c.tipo, c.datos, origen);
        recordEvent(id, origen, c.tipo, c.datos, 'APPLIED', { result, occurred_at: occurred });
        resultados.push({ indice: i, event_id: ev.event_id, estado: 'aplicado', ...(result?.foto ? { foto: result.foto } : {}) });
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
      for (const h of dia.habitos ?? []) tryDo(`hábito ${h.habit_id}`, () => nightSessionService.markHabit(fecha, h, opts));
      for (const c of dia.checks ?? []) tryDo(`check ${c.check_id}`, () => nightSessionService.answerCheck(fecha, c, opts));
      const ayudas = [];
      for (const q of dia.cuestionarios ?? []) {
        const r = tryDo(`cuestionario ${q.cuestionario}`, () => nightSessionService.answerQuestionnaire(fecha, q, opts));
        if (r?.ayuda) ayudas.push(r.ayuda);
      }
      let cierre = null;
      try { cierre = nightSessionService.closeNight(fecha); } catch (err) { errores.push(`cierre de la noche: ${err.message}`); }
      return { aplicados, errores, cierre, ayudas };
    });
  }

  // Lo real de un día contra el plan base. Es la única capa que sí se reescribe.
  function writeDifferences(dia, cierre) {
    let capas = null;
    try { capas = nightSessionService.dayLayers(dia.fecha); } catch { capas = null; }
    // Sin bandeja de salida, nada de títulos: todo sale como "Privado"
    const allowed = allowedFields() ?? new Set();
    const items = nightSessionService.planForDate(dia.fecha).approved ?? [];
    const privados = new Set(items.filter((it) => !blockForExport(it, new Set([...allowed, 'agenda.horarios']))?.titulo).map((it) => it.id));
    let noche = null;
    try { noche = nightSessionService.nightContext(dia.fecha); } catch { noche = null; }
    const registro = noche?.registro_del_dia ?? null;
    const gastos = (financialTransactionService?.listTransactions?.({}) ?? [])
      .filter((t) => t.transaction_type === 'EXPENSE' && t.status === 'POSTED' && String(t.occurred_at).slice(0, 10) === dia.fecha)
      .map((t) => ({ descripcion: t.description || t.category || 'Gasto', monto: t.amount }));
    const md = differencesMarkdown({ fecha: dia.fecha, capas, dia, cierre, privados, allowed, registro, molestias: registro?.molestias ?? [], gastos,
      habitos: (noche?.habitos ?? []).filter((h) => h.estado),
      checks: (noche?.checks ?? []).filter((c) => c.respuesta),
      cuestionarios: noche?.cuestionarios_contestados ?? [] });
    fs.mkdirSync(p('NexusLunar', 'diferencias'), { recursive: true });
    return writeIfChanged(p('NexusLunar', 'diferencias', `${dia.fecha}.md`), md);
  }

  // Ayer y hoy: si hay algo registrado (en pantalla, por chat o por un agente)
  // Lo que toca marcar hoy, para que un agente pueda preguntarlo conversando.
  // Va aparte de los planes: estos se publican una vez y la lista cambia.
  function writeNightList(allowed) {
    let noche = null;
    try { noche = nightSessionService.nightContext(today()); } catch { return false; }
    const conTitulos = allowed.has('agenda.titulos');
    const conSalud = allowed.has('bienestar.cuestionarios');
    const lista = {
      formato: NIGHT_LIST_FORMAT,
      fecha: today(),
      habitos: conTitulos ? (noche.habitos ?? []).map((h) => ({ habito_id: h.id, nombre: h.nombre })) : [],
      checks: conSalud ? (noche.checks ?? []).map((c) => ({ check_id: c.id, nombre: c.nombre, opciones: c.opciones })) : [],
      cuestionarios: conSalud ? (noche.cuestionarios_pendientes ?? []) : [],
    };
    fs.mkdirSync(p('NexusLunar'), { recursive: true });
    return writeIfChanged(p('NexusLunar', 'noche.json'), `${JSON.stringify(lista, null, 2)}\n`);
  }

  function writeReality() {
    const allowed = allowedFields();
    if (!allowed) return { escritos: [] };
    const escritos = [];
    if (writeNightList(allowed)) escritos.push('noche.json');
    for (const fecha of [addDays(today(), -1), today()]) {
      let capas = null;
      let noche = null;
      try {
        capas = nightSessionService.dayLayers(fecha);
        noche = nightSessionService.nightContext(fecha);
      } catch { continue; }
      const marcado = noche.habitos?.some((h) => h.estado) || noche.checks?.some((c) => c.respuesta) || noche.cuestionarios_contestados?.length;
      if (!capas?.real?.length && !noche.registro_del_dia && !marcado) continue;
      // Si ya hay un informe de ese día (con sus sugerencias), no se pisa
      if (fs.existsSync(p('NexusLunar', 'diferencias', `${fecha}.md`)) && !fs.readFileSync(p('NexusLunar', 'diferencias', `${fecha}.md`), 'utf8').includes('Origen: pantalla')) continue;
      if (writeDifferences({ fecha, origen: 'pantalla' }, null)) escritos.push(`diferencias/${fecha}.md`);
    }
    return { escritos };
  }

  function processRealDayFile(file, origen) {
    const nombre = path.basename(file);
    let doc;
    try { doc = parseJsonFromAgent(fs.readFileSync(file, 'utf8')); } catch (err) { return { estado: 'rechazado', motivo: `No es JSON válido: ${err.message}` }; }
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
    return { ...(r.ayudas.length ? { ayuda: r.ayudas.join(' ') } : {}), estado: r.errores.length ? (r.aplicados.length ? 'aplicado_con_errores' : 'rechazado') : 'aplicado', aplicados: r.aplicados.length, errores: r.errores, motivo: r.aplicados.length ? undefined : r.errores.join(' | ') };
  }

  // ── Qué permite la política de salida ─────────────────────────────────────
  function allowedFields() {
    const pol = exportPolicyService.get().politica.destinos.bandeja_salida;
    if (!pol?.activo) return null;
    return new Set(pol.campos.filter((c) => exportPolicyService.allows('bandeja_salida', c)));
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
      '- Cada plan (día, semana, quincena, mes) se publica UNA sola vez y no cambia: es la base y es una guía. La semana trae un resumen y un archivo por área.',
      '- Lo que pasó de verdad (cumplimiento, sueño, ánimo, peso, molestias, comidas, gastos) está en `NexusLunar/diferencias/AAAA-MM-DD.md`: úsalo para ayudar al usuario.',
      `- Qué marcar hoy (hábitos, checks y cuestionarios pendientes, con sus ids): \`NexusLunar/noche.json\`. Lo contestado va en lo real del día: \`habitos\` [{habito_id, estado: ${Object.keys(REAL_HABIT_STATES).join('|')}}], \`checks\` [{check_id, respuesta}], \`cuestionarios\` [{cuestionario, respuestas, dificultad?}].`,
      '- Los cuestionarios se preguntan con su texto y sus opciones tal cual. Si en el `phq9` la pregunta 9 es mayor que 0, da de inmediato la Línea de la Vida (México, 24 h): 800 911 2000, o emergencias 911.',
      '- `origen`: "gemini" en AGemini, "muse" en AMuse. Cada evento lleva un `event_id` único que no cambia si se reenvía.',
      '- Un campo que no esté aquí hace que el evento se rechace. En **negrita**, los obligatorios.',
      '- `clima`: un evento por día (hoy y los 6 siguientes). Su `event_id` SÍ cambia en cada envío (incluye la fecha y hora del envío); si se repite, el pronóstico nuevo se ignora. Para cada día vale el último recibido.',
      '- En `gasto.conceptos[].precio` va lo que se pagó por ese renglón (no el precio unitario).',
      '- Los borradores no se publican; una semana aprobada nunca se modifica. La aprueba el usuario y, si no lo hace, Nexus la sella el sábado a las 23:00. Ningún agente aprueba.',
      '',
      '**Errores comunes que hacen que el archivo o el evento se rechace:**',
      '- Nexus corrige solo lo inequívoco: un BOM, la cerca ```json, números entre comillas (`"78.4"`), `7:00` (queda `07:00`) y mayúsculas o acentos en los valores de una lista. Aun así, escribe el formato exacto.',
      '- Se rechaza: comas al final, comentarios o texto antes o después del JSON; decimales con coma (`"78,4"`) o símbolos (`"$300"`, `"24°C"`); fechas con hora o como `14/12/2026`; horas como `07:00 am`; enteros con decimales.',
      '- El nombre del archivo termina en `.json`. Si termina en `.txt`, `.md` o `.json.txt`, Nexus lo rechaza con un acuse que lo dice.',
      '',
      'En `espacio`, "area" y "clase" deben ser una de estas:',
      ...Object.values(SPACE_AREA_CATALOG).map((a) => `- \`${a.area}\`: ${Object.keys(a.kinds).join(', ')}`),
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
          const todos = fs.readdirSync(dir).filter((f) => !/conflict/i.test(f) && !/\.(partial|tmp|crdownload)$|^\.|~$/i.test(f)).sort();
          // Un archivo de texto que parece de Nexus pero no termina en .json: se avisa una sola vez
          for (const nombre of todos.filter((f) => !/\.json$/i.test(f) && /(\.json\.|\.txt$|\.md$)/i.test(f))) {
            const file = path.join(dir, nombre);
            if (!fs.statSync(file).isFile()) continue;
            const r = { estado: 'rechazado', motivo: `El archivo "${nombre}" no termina en .json: Nexus solo lee archivos .json (JSON puro, sin otra extensión).` };
            moveProcessed(file, origen);
            ack(nombre, origen, sub, r);
            informe.push({ archivo: `${carpetaAgente}/${sub}/${nombre}`, ...r });
          }
          const archivos = todos.filter((f) => /\.json$/i.test(f));
          for (const nombre of archivos) {
            const file = path.join(dir, nombre);
            const size = fs.statSync(file).size;
            let r;
            if (size > BRIDGE_V2_LIMITS.maxBytes) r = { estado: 'rechazado', motivo: `El archivo pesa ${size} bytes; el máximo es ${BRIDGE_V2_LIMITS.maxBytes}.` };
            else if (sub === 'real-diario') r = processRealDayFile(file, origen);
            else {
              let doc;
              try { doc = parseJsonFromAgent(fs.readFileSync(file, 'utf8')); } catch (err) { doc = undefined; r = { estado: 'rechazado', motivo: `No es JSON válido: ${err.message}` }; }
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

    // Bloque C: cada plan se publica una sola vez (ver plan-publication-service)
    publishPlans() {
      return planPublisher.publishDue(folder());
    },

    writeReality,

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
