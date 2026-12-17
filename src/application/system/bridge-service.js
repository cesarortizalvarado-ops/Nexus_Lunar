// Fase C: puente por carpetas con agentes externos.
//
// El usuario elige UNA carpeta (por ejemplo dentro de Google Drive de
// escritorio, una carpeta sincronizada con rclone o una USB). Nexus solo
// escribe dentro de ella, en cuatro subcarpetas:
//   entrada/     lo que dejan los agentes (Nexus lo lee y lo mueve)
//   salida/      lo que Nexus entrega (plan de los próximos días, acuses)
//   cuarentena/  archivos dañados o con formato incompatible, con su motivo
//   procesados/  archivos de entrada ya leídos
// Nexus no se conecta a internet: quien sincroniza la carpeta es Drive, rclone
// o el usuario. Lo que sale pasa por la política de salida (fase B).

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ERROR_CODES, NexusError } from '../../shared/errors.js';
import { eventIdFor, sha256, stableJson } from '../../domain/integration/external-events.js';
import { createBridgeV2Service } from './bridge-v2-service.js';
import { BRIDGE_V2_FORMAT, PLAN_FORMAT, REAL_DAY_FORMAT } from '../../domain/integration/bridge-contract-v2.js';
import { BRIDGE_EVENT_TYPES, BRIDGE_IN_FORMAT, BRIDGE_LIMITS, BRIDGE_OUT_FORMAT, blockForExport, classifyEvent, validateEnvelope } from '../../domain/integration/bridge-contract.js';

const MODULE_ID = 'ai_prepared';
const SUBDIRS = ['entrada', 'salida', 'cuarentena', 'procesados'];

function addDays(date, n) {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function createBridgeService({
  systemRepository,
  externalEventsRepository,
  exportPolicyService,
  actionLogService,
  nightSessionService,
  taskService,
  captureInbox,
  clock,
  habitService = null,
  goalService = null,
  calendarService = null,
  wellbeingService = null,
  structuredSpacesService = null,
  weatherService = null,
  // R2: puente versión 2 (AsistentePersonal con AGemini/, AMuse/ y NexusLunar/)
  weekDraftService = null,
  projectService = null,
  financialTransactionService = null,
  financialAccountService = null,
  activityImportService = null,
  specializedSpacesService = null,
  planPublisher = null,
  ticketPurchaseService = null,
  attachTicketPhoto = null,
  payDue = null,
  runAsAgent,
}) {
  const nowIso = () => clock.nowIso();
  const today = () => clock.todayDate();
  const stamp = () => nowIso().replace(/[:.]/g, '-');

  function readConfig() {
    return systemRepository.findModuleById(MODULE_ID)?.configuration?.bridge ?? { carpeta: null };
  }

  function folder() {
    const { carpeta } = readConfig();
    if (!carpeta) throw new NexusError(ERROR_CODES.VALIDATION_ERROR, 'Primero elige la carpeta del puente en Ajustes.', { field: 'carpeta' });
    if (!fs.existsSync(carpeta)) throw new NexusError(ERROR_CODES.NOT_FOUND, `La carpeta del puente no existe: ${carpeta}. ¿Está conectada la unidad o Drive?`, { field: 'carpeta' });
    return carpeta;
  }

  const sub = (name) => path.join(folder(), name);
  // Versión 1 (entrada/ y salida/) sigue funcionando si esas carpetas existen
  const hasV1 = () => fs.existsSync(path.join(folder(), 'entrada'));
  const v2 = weekDraftService
    ? createBridgeV2Service({ payDue, attachTicketPhoto, folder, externalEventsRepository, exportPolicyService, actionLogService, nightSessionService, weekDraftService, taskService, projectService, financialTransactionService, financialAccountService, activityImportService, specializedSpacesService, habitService, goalService, calendarService, wellbeingService, structuredSpacesService, weatherService, planPublisher, ticketPurchaseService, captureInbox, clock, runAsAgent })
    : null;

  // ── Aplicar un evento válido ──────────────────────────────────────────────
  function apply(tipo, datos, origen) {
    if (tipo === 'captura') {
      const item = captureInbox({ content: datos.texto, suggestedArea: datos.area || 'general', sourceApp: `agente:${origen}` });
      const entry = actionLogService.recordToolAction({
        toolName: 'puente.captura',
        summary: `Llegó de ${origen}: nota a tu Bandeja de Entrada`,
        entityType: 'memory',
        entityId: item.id,
        compensationOp: 'inbox.resolve',
        compensationPayload: { id: item.id, action: 'ARCHIVE' },
        origin: 'EXTERNAL_AGENT',
      });
      return { id: item.id, action_id: entry?.id ?? null };
    }
    if (tipo === 'tarea') {
      const r = actionLogService.record(
        { operation_type: 'bridge.task', entity_type: 'task', summary: `Llegó de ${origen}: tarea "${datos.titulo}"`, origin: 'EXTERNAL_AGENT' },
        () => {
          const t = taskService.createTask({ title: datos.titulo, description: datos.notas ?? `Llegó de ${origen}`, status: 'PENDING', due_date: datos.fecha_limite ?? null });
          return { entity_id: t.id };
        }
      );
      return { id: r.entity_id, action_id: r.action_id };
    }
    if (tipo === 'realidad') {
      const r = nightSessionService.recordReality(
        datos.fecha,
        { title: datos.titulo, status: datos.estado, actual_minutes: datos.minutos ?? null, notes: datos.notas ?? null, details: { agente: origen } },
        { origin: 'EXTERNAL_AGENT' }
      );
      return { id: r?.reality_id ?? null, action_id: r?.action_id ?? null };
    }
    throw new NexusError(ERROR_CODES.VALIDATION_ERROR, `Tipo no soportado: ${tipo}`);
  }

  function record(eventId, origen, ev, estado, extra = {}) {
    externalEventsRepository.insert({
      event_id: eventId,
      source: `agente:${origen}`,
      event_type: String(ev?.tipo ?? 'desconocido').slice(0, 40),
      status: estado,
      payload_sha256: sha256(stableJson(ev?.datos ?? null)),
      payload_json: extra.payload ? JSON.stringify(extra.payload) : null,
      reason: extra.reason ?? null,
      result_json: extra.result ? JSON.stringify(extra.result) : null,
      occurred_at: typeof ev?.ocurrio_en === 'string' ? ev.ocurrio_en.slice(0, 40) : null,
      received_at: nowIso(),
    });
  }

  // ── Leer un documento ya parseado ─────────────────────────────────────────
  function processDocument(doc) {
    const env = validateEnvelope(doc);
    if (!env.ok) return { ok: false, motivo: env.motivo };
    const resultados = [];
    for (const [i, ev] of env.eventos.entries()) {
      const eventId = eventIdFor(`agente:${env.origen}`, { event_id: ev?.event_id, type: ev?.tipo, recordedAt: ev?.ocurrio_en, payload: ev?.datos });
      const seen = externalEventsRepository.find(eventId);
      if (seen) {
        resultados.push({ indice: i, event_id: ev?.event_id ?? null, estado: 'repetido', antes: seen.status });
        continue;
      }
      const c = classifyEvent(ev, { hoy: today() });
      if (c.estado === 'rechazado') {
        record(eventId, env.origen, ev, 'REJECTED', { reason: c.motivo });
        resultados.push({ indice: i, event_id: ev?.event_id ?? null, estado: 'rechazado', motivo: c.motivo });
      } else if (c.estado === 'cuarentena') {
        record(eventId, env.origen, ev, 'QUARANTINED', { reason: c.motivo, payload: { origen: env.origen, tipo: c.tipo, datos: c.datos } });
        resultados.push({ indice: i, event_id: ev?.event_id ?? null, estado: 'cuarentena', motivo: c.motivo });
      } else {
        try {
          const result = apply(c.tipo, c.datos, env.origen);
          record(eventId, env.origen, ev, 'APPLIED', { result });
          resultados.push({ indice: i, event_id: ev?.event_id ?? null, estado: 'aplicado' });
        } catch (err) {
          record(eventId, env.origen, ev, 'REJECTED', { reason: err.message });
          resultados.push({ indice: i, event_id: ev?.event_id ?? null, estado: 'rechazado', motivo: err.message });
        }
      }
    }
    return { ok: true, origen: env.origen, resultados };
  }

  function quarantineFile(file, motivo) {
    const dest = path.join(sub('cuarentena'), `${stamp()}-${path.basename(file)}`);
    fs.renameSync(file, dest);
    fs.writeFileSync(`${dest}.motivo.txt`, `${motivo}\n`, 'utf8');
    return dest;
  }

  const processInboxV1 = () => service._v1Inbox();
  const service = {
    status() {
      const { carpeta } = readConfig();
      let disponible = false;
      let pendientes = 0;
      if (carpeta && fs.existsSync(carpeta)) {
        disponible = true;
        const dirs = [path.join(carpeta, 'entrada'), ...['AGemini', 'AMuse'].flatMap((a) => ['capturas', 'real-diario'].map((s) => path.join(carpeta, a, s)))];
        for (const d of dirs) if (fs.existsSync(d)) pendientes += fs.readdirSync(d).filter((f) => f.endsWith('.json')).length;
      }
      return {
        carpeta,
        disponible,
        pendientes,
        cuarentena: externalEventsRepository.list({ status: 'QUARANTINED' }).length,
        formato_entrada: BRIDGE_IN_FORMAT,
        formato_salida: BRIDGE_OUT_FORMAT,
        version2: { capturas: BRIDGE_V2_FORMAT, real_diario: REAL_DAY_FORMAT, planes: PLAN_FORMAT },
        tipos: Object.fromEntries(Object.entries(BRIDGE_EVENT_TYPES).map(([k, v]) => [k, { texto: v.texto, campos: v.campos }])),
        limites: BRIDGE_LIMITS,
      };
    },

    // El usuario elige la carpeta (o null para quitar el puente)
    setFolder(carpeta) {
      const mod = systemRepository.findModuleById(MODULE_ID);
      if (!mod) throw new NexusError(ERROR_CODES.SERVICE_UNAVAILABLE, 'Módulo de IA no registrado.');
      let value = null;
      if (carpeta !== null && carpeta !== undefined && String(carpeta).trim()) {
        value = path.resolve(String(carpeta).trim());
        if (!path.isAbsolute(String(carpeta).trim())) throw new NexusError(ERROR_CODES.VALIDATION_ERROR, 'Escribe la ruta completa de la carpeta (empieza con /).', { field: 'carpeta' });
        if (!fs.existsSync(value) || !fs.statSync(value).isDirectory()) throw new NexusError(ERROR_CODES.VALIDATION_ERROR, `No existe esa carpeta: ${value}. Créala primero.`, { field: 'carpeta' });
        // Versión 2 si hay quien la atienda; si no, la estructura de la versión 1
        if (v2) v2.ensureLayout(value);
        else for (const d of SUBDIRS) fs.mkdirSync(path.join(value, d), { recursive: true });
      }
      systemRepository.saveModule({ ...mod, configuration: { ...(mod.configuration ?? {}), bridge: { carpeta: value } } });
      return { carpeta: value };
    },

    processDocument,

    // Lee la versión 2 (AGemini/, AMuse/) y, si existe, la entrada/ de la versión 1
    processInbox() {
      let total = 0;
      const informe = [];
      if (v2) {
        v2.ensureLayout(folder());
        const r2 = v2.processAll();
        total += r2.archivos;
        informe.push(...r2.informe);
      }
      if (hasV1()) {
        const r1 = processInboxV1();
        total += r1.archivos;
        informe.push(...r1.informe);
      }
      return { archivos: total, informe };
    },

    // H-68: al aprobar se entregan los planes en ese momento (no hasta 15 min
    // después). Nunca lanza error: si falta la carpeta lo dice, para que la
    // pantalla ofrezca elegirla.
    deliverPlans() {
      const { carpeta } = readConfig();
      const compartida = path.join(os.homedir(), 'AsistentePersonal');
      const sugerida = fs.existsSync(compartida) ? compartida : null;
      if (!carpeta) {
        return { publicado: false, falta_carpeta: true, sugerida, motivo: 'Todavía no eliges dónde guardar tus planes. Elige una carpeta local (solo para ti) o tu carpeta compartida con Gemini y Muse.' };
      }
      if (!fs.existsSync(carpeta)) {
        return { publicado: false, falta_carpeta: true, carpeta, sugerida, motivo: `No encuentro la carpeta de tus planes (${carpeta}). ¿Está conectada? Puedes elegir otra.` };
      }
      if (!v2) return { publicado: false, motivo: 'El puente versión 2 no está disponible.' };
      try {
        v2.ensureLayout(carpeta);
        const r = v2.publishPlans();
        return { ...r, carpeta, falta_carpeta: false };
      } catch (err) {
        return { publicado: false, carpeta, motivo: `No se pudieron escribir los planes: ${err.message}` };
      }
    },

    // Planes de la versión 2 en NexusLunar/planes/
    publishPlans() {
      if (!v2) throw new NexusError(ERROR_CODES.SERVICE_UNAVAILABLE, 'El puente versión 2 no está disponible.');
      v2.ensureLayout(folder());
      return v2.publishPlans();
    },

    // Plan contra realidad en NexusLunar/diferencias/
    writeReality() {
      if (!v2) return { escritos: [] };
      v2.ensureLayout(folder());
      return v2.writeReality();
    },

    processInboxV1() { return processInboxV1(); },

    // Plan de la versión 1 en salida/ (solo si esa carpeta existe)
    exportPlanV1(opts) {
      if (!fs.existsSync(sub('salida'))) return { omitido: true, motivo: 'La carpeta no usa la versión 1 (no hay salida/).' };
      return service.exportPlan(opts);
    },

    _v1Inbox() {
      const entrada = sub('entrada');
      const archivos = fs.readdirSync(entrada).filter((f) => f.endsWith('.json')).sort();
      const informe = [];
      for (const name of archivos) {
        const file = path.join(entrada, name);
        const size = fs.statSync(file).size;
        if (size > BRIDGE_LIMITS.maxBytes) {
          informe.push({ archivo: name, estado: 'cuarentena', motivo: quarantineFile(file, `El archivo pesa ${size} bytes; el máximo es ${BRIDGE_LIMITS.maxBytes}.`) && 'demasiado grande' });
          continue;
        }
        let doc;
        try {
          doc = JSON.parse(fs.readFileSync(file, 'utf8'));
        } catch (err) {
          const motivo = `No es JSON válido: ${err.message}`;
          quarantineFile(file, motivo);
          informe.push({ archivo: name, estado: 'cuarentena', motivo });
          continue;
        }
        const r = processDocument(doc);
        if (!r.ok) {
          quarantineFile(file, r.motivo);
          informe.push({ archivo: name, estado: 'cuarentena', motivo: r.motivo });
          continue;
        }
        fs.renameSync(file, path.join(sub('procesados'), `${stamp()}-${name}`));
        // Acuse para el agente: solo ids y estados, ningún dato personal
        fs.writeFileSync(path.join(sub('salida'), `acuse-${name}`), JSON.stringify({ formato: BRIDGE_OUT_FORMAT, tipo: 'acuse', archivo: name, procesado_en: nowIso(), resultados: r.resultados.map(({ event_id, estado, motivo }) => ({ event_id, estado, ...(motivo ? { motivo } : {}) })) }, null, 2));
        informe.push({ archivo: name, estado: 'leido', resultados: r.resultados });
      }
      return { archivos: informe.length, informe };
    },

    // Plan de los próximos días, solo con lo que permite la política de salida
    exportPlan({ dias = 3 } = {}) {
      const n = Math.min(Math.max(Number(dias) || 3, 1), 14);
      const politica = exportPolicyService.get().politica.destinos.bandeja_salida;
      if (!politica?.activo) throw new NexusError(ERROR_CODES.VALIDATION_ERROR, 'La bandeja de salida está apagada. Actívala en Ajustes → "Qué sale de tu computadora".', { field: 'bandeja_salida' });
      const allowed = new Set(politica.campos.filter((c) => exportPolicyService.allows('bandeja_salida', c)));
      const desde = today();
      const salida = { formato: BRIDGE_OUT_FORMAT, tipo: 'plan', generado_en: nowIso(), desde, hasta: addDays(desde, n - 1), campos: [...allowed].sort(), dias: [] };
      let bloques = 0;
      for (let i = 0; i < n; i += 1) {
        const fecha = addDays(desde, i);
        const { items = [] } = nightSessionService.planForDate(fecha);
        const out = items.filter((it) => it.kind !== 'sleep').map((it) => blockForExport(it, allowed)).filter(Boolean);
        bloques += out.length;
        salida.dias.push({ fecha, bloques: out });
      }
      const file = path.join(sub('salida'), `nexus-plan-${desde}.json`);
      fs.writeFileSync(file, JSON.stringify(salida, null, 2));
      return { archivo: file, dias: n, bloques, campos: salida.campos };
    },

    listQuarantine() {
      return externalEventsRepository.list({ status: 'QUARANTINED' }).map((e) => ({ event_id: e.event_id, origen: e.source, tipo: e.event_type, motivo: e.reason, datos: e.payload?.datos ?? null, recibido: e.received_at }));
    },

    // El usuario decide: aplicar lo que estaba en duda o descartarlo
    resolveQuarantine(eventId, accion) {
      const e = externalEventsRepository.find(eventId);
      if (!e || e.status !== 'QUARANTINED') throw new NexusError(ERROR_CODES.NOT_FOUND, 'Ese evento no está en cuarentena.', { field: 'event_id' });
      if (accion === 'descartar') {
        externalEventsRepository.resolve(eventId, { status: 'DISCARDED', at: nowIso() });
        return { event_id: eventId, estado: 'descartado' };
      }
      if (accion !== 'aplicar') throw new NexusError(ERROR_CODES.VALIDATION_ERROR, 'accion debe ser "aplicar" o "descartar".', { field: 'accion' });
      const { origen, tipo, datos, version } = e.payload;
      const result = version === 2 && v2 ? v2.applyQuarantined(tipo, datos, origen) : apply(tipo, datos, origen);
      externalEventsRepository.resolve(eventId, { status: 'APPLIED', result, at: nowIso() });
      return { event_id: eventId, estado: 'aplicado', result };
    },
  };
  return service;
}
