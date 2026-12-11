import { SPACE_AREA_CATALOG } from '../../domain/spaces/space-catalog.js';
import { eventIdFor, sha256, stableJson } from '../../domain/integration/external-events.js';
import { ACTION_ORIGINS } from '../../domain/actions/action-log-rules.js';
import path from 'node:path';
import { createReceiptVaultService } from './receipt-vault-service.js';
import { detectCrisisSignal } from '../../shared/crisis-guard.js';
import { ERROR_CODES, NexusError } from '../../shared/errors.js';

export const EXTENDED_DOMAINS = Object.freeze([
  'learning',
  'home_logistics',
  'creative',
  'career',
  'social',
  'family_care',
  'fiscal',
]);

export const VALID_PERMISSION_LEVELS = Object.freeze([
  'read_only',
  'confirm_writes',
  'auto_capture_with_undo',
]);

export const DEFAULT_AI_PERMISSIONS = Object.freeze({
  inbox: 'auto_capture_with_undo',
  finance: 'auto_capture_with_undo',
  health: 'auto_capture_with_undo',
  nutrition: 'auto_capture_with_undo',
  mental: 'auto_capture_with_undo',
  growth: 'auto_capture_with_undo',
  learning: 'auto_capture_with_undo',
  home_logistics: 'auto_capture_with_undo',
  creative: 'auto_capture_with_undo',
  career: 'auto_capture_with_undo',
  social: 'auto_capture_with_undo',
});

const SATELLITE_ROLES = Object.freeze({
  academy_owl: { domain: 'learning', role: 'tutor_academico', description: 'Seguimiento de temarios, dudas y progreso' },
  owl_study: { domain: 'learning', role: 'tutor_academico', description: 'Seguimiento de estudio y certificaciones' },
  owl_investigacion: { domain: 'learning', role: 'investigador', description: 'Síntesis de fuentes y notas atómicas' },
  efecto_luna_music: { domain: 'creative', role: 'productor_musical', description: 'Avances de canciones, letras y mezclas' },
  efecto_luna_animation: { domain: 'creative', role: 'director_animacion', description: 'Avances de animación y renders' },
  efecto_luna_motion: { domain: 'creative', role: 'motion_designer', description: 'Piezas de motion graphics y lanzamientos' },
  werewolf_tube: { domain: 'social', role: 'curador_medios', description: 'Suscripciones y videos formativos/ocio' },
  finance_app: { domain: 'finance', role: 'asistente_financiero', description: 'Sincronización de movimientos y presupuestos' },
  health_app: { domain: 'health', role: 'entrenador_fisico', description: 'Entrenamientos y biometría' },
  nutrition_app: { domain: 'nutrition', role: 'nutriologo_local', description: 'Alimentos, recetas y lista de súper' },
  android_companion: { domain: 'inbox', role: 'captura_movil', description: 'Dictado rápido, check-ins y recordatorios' },
});

export function createEcosystemHubService({
  memoryService,
  systemRepository = null,
  moduleRegistry = null,
  goalService,
  projectService,
  taskService,
  habitService,
  specializedSpacesService,
  dashboardAggregatorService,
  financialAccountService = null,
  financialTransactionService = null,
  knowledgeDocumentService = null,
  wellbeingService = null,
  backupService = null,
  persistenceService = null,
  dataDir = null,
  filesDir = null,
  ollamaRuntimeService = null,
  actionLogService = null,
  externalEventsRepository = null,
  // C5 (R-22): los registros de espacio se guardan como elementos de espacio
  getStructuredSpacesService = null,
  clock,
}) {
  const todayDate = () => (clock ? clock.todayDate() : new Date().toISOString().slice(0, 10));
  const nowIso = () => (clock ? clock.nowIso() : new Date().toISOString());
  const resolvedFilesDir = filesDir || (dataDir ? path.join(dataDir, 'files') : null);

  function getProductionMode() {
    try {
      const mod = systemRepository?.findModuleById?.('ai_prepared');
      const flag = Boolean(mod?.configuration?.productionDataStarted);
      return {
        enabled: flag,
        productionDataStarted: flag,
        startedAt: mod?.configuration?.productionDataStartedAt ?? null,
      };
    } catch {
      return { enabled: false, productionDataStarted: false, startedAt: null };
    }
  }

  function setProductionMode({ enabled = true } = {}) {
    const flag = Boolean(enabled);
    const existingMod = systemRepository?.findModuleById?.('ai_prepared') ?? null;
    if (existingMod && systemRepository?.saveModule) {
      const nextConfiguration = {
        ...(existingMod.configuration ?? {}),
        productionDataStarted: flag,
        productionDataStartedAt: flag ? nowIso() : null,
      };
      systemRepository.saveModule({ ...existingMod, configuration: nextConfiguration });
      if (moduleRegistry?.getModule) {
        try {
          const inMem = moduleRegistry.getModule('ai_prepared');
          if (inMem && moduleRegistry.registerModule) {
            moduleRegistry.registerModule({ ...inMem, configuration: nextConfiguration });
          }
        } catch {
          // SQLite conserva el estado
        }
      }
    }
    return getProductionMode();
  }

  function readPersistedPermissions() {
    try {
      const mod = systemRepository?.findModuleById?.('ai_prepared');
      const saved = mod?.configuration?.permissions;
      if (saved && typeof saved === 'object' && !Array.isArray(saved)) {
        return { ...DEFAULT_AI_PERMISSIONS, ...saved };
      }
    } catch {
      // Ignorar si aún no está inicializado
    }
    return { ...DEFAULT_AI_PERMISSIONS };
  }

  // Paso 12 (I-5): modos forzados por tipo de inferencia, junto a los permisos de la IA
  const INFERENCE_OVERRIDE_MODES = ['APPLY', 'APPLY_AND_HIGHLIGHT', 'MENTION_ONLY'];
  function getInferenceOverrides() {
    try {
      const saved = systemRepository?.findModuleById?.('ai_prepared')?.configuration?.inferenceOverrides;
      if (saved && typeof saved === 'object' && !Array.isArray(saved)) return { ...saved };
    } catch {
      // Ignorar si aún no está inicializado
    }
    return {};
  }

  function setInferenceOverride(type, mode, knownTypes = []) {
    if (knownTypes.length > 0 && !knownTypes.includes(type)) {
      throw new NexusError(ERROR_CODES.VALIDATION_ERROR, `Tipo de inferencia desconocido: ${type}`, { field: 'type' });
    }
    if (mode !== null && mode !== 'AUTO' && !INFERENCE_OVERRIDE_MODES.includes(mode)) {
      throw new NexusError(ERROR_CODES.VALIDATION_ERROR, `Modo inválido: ${mode}. Usa AUTO, ${INFERENCE_OVERRIDE_MODES.join(', ')}.`, { field: 'mode' });
    }
    const next = getInferenceOverrides();
    if (mode === null || mode === 'AUTO') delete next[type];
    else next[type] = mode;
    const existingMod = systemRepository?.findModuleById?.('ai_prepared') ?? null;
    if (!existingMod || !systemRepository?.saveModule) {
      throw new NexusError(ERROR_CODES.CONFLICT, 'El módulo de IA no está inicializado; no se pudo guardar el modo.');
    }
    const nextConfiguration = { ...(existingMod.configuration ?? {}), inferenceOverrides: next };
    systemRepository.saveModule({ ...existingMod, configuration: nextConfiguration });
    try {
      const inMem = moduleRegistry?.getModule?.('ai_prepared');
      if (inMem && moduleRegistry.registerModule) moduleRegistry.registerModule({ ...inMem, configuration: nextConfiguration });
    } catch {
      // SQLite conserva la configuración
    }
    return next;
  }

  function getAiPermissions() {
    return {
      permissions: readPersistedPermissions(),
      allowedLevels: [...VALID_PERMISSION_LEVELS],
    };
  }

  function updateAiPermissions(patch = {}) {
    if (!patch || typeof patch !== 'object' || Array.isArray(patch)) {
      throw new NexusError(ERROR_CODES.VALIDATION_ERROR, 'permissions debe ser un objeto clave -> nivel.', {
        field: 'permissions',
      });
    }
    const sourcePatch = patch.permissions && typeof patch.permissions === 'object' ? patch.permissions : patch;
    const next = readPersistedPermissions();

    for (const [area, level] of Object.entries(sourcePatch)) {
      if (!Object.hasOwn(DEFAULT_AI_PERMISSIONS, area)) {
        throw new NexusError(ERROR_CODES.VALIDATION_ERROR, `Área de permisos desconocida: ${area}`, { field: area });
      }
      if (!VALID_PERMISSION_LEVELS.includes(level)) {
        throw new NexusError(
          ERROR_CODES.VALIDATION_ERROR,
          `Nivel de permiso inválido para ${area}: ${level}`,
          { field: area }
        );
      }
      next[area] = level;
    }

    const existingMod = systemRepository?.findModuleById?.('ai_prepared') ?? null;
    if (existingMod && systemRepository?.saveModule) {
      const nextConfiguration = {
        ...(existingMod.configuration ?? {}),
        permissions: next,
      };
      systemRepository.saveModule({
        ...existingMod,
        configuration: nextConfiguration,
      });
      if (moduleRegistry?.getModule) {
        try {
          const inMem = moduleRegistry.getModule('ai_prepared');
          if (inMem && moduleRegistry.registerModule) {
            moduleRegistry.registerModule({ ...inMem, configuration: nextConfiguration });
          }
        } catch {
          // SQLite conserva la configuración
        }
      }
    }

    return getAiPermissions();
  }

  function listInbox({ status = 'PENDING' } = {}) {
    const all = memoryService.searchMemory({ origin: 'INBOX', limit: 500 }) || [];
    return all
      .filter((m) => m.context?.origin === 'INBOX')
      .filter((m) => !status || status === 'ALL' || (m.context?.inboxStatus || 'PENDING') === status)
      .map((m) => ({
        id: m.id,
        content: m.content,
        summary: m.summary,
        inboxStatus: m.context?.inboxStatus || 'PENDING',
        suggestedArea: m.context?.suggestedArea || 'general',
        sourceApp: m.context?.sourceApp || 'nexus_lunar',
        convertedTaskId: m.context?.convertedTaskId ?? null,
        createdAt: m.recorded_at || m.created_at,
        updatedAt: m.updated_at,
      }));
  }

  function captureInbox({ content, suggestedArea = 'general', sourceApp = 'nexus_lunar' } = {}) {
    if (typeof content !== 'string' || !content.trim()) {
      throw new NexusError(ERROR_CODES.VALIDATION_ERROR, 'content es obligatorio en inbox.capture.', {
        field: 'content',
      });
    }
    const clean = content.trim();
    const crisisAlert = detectCrisisSignal(clean, { timezone: clock?.timezone });
    const inboxStatus = crisisAlert ? 'CRISIS_FLAGGED' : 'PENDING';
    const resolvedArea = crisisAlert ? 'mental' : String(suggestedArea || 'general');
    const created = memoryService.createMemory({
      information_type: 'USER_STATEMENT',
      summary: crisisAlert ? 'Alerta de bienestar en Inbox' : `Inbox: ${clean.slice(0, 64)}`,
      content: clean,
      sensitivity: crisisAlert ? 'SENSITIVE' : 'PERSONAL',
      context: {
        origin: 'INBOX',
        inboxStatus,
        suggestedArea: resolvedArea,
        sourceApp: String(sourceApp || 'nexus_lunar'),
        ...(crisisAlert ? { crisisFlagged: true } : {}),
      },
    });
    return {
      id: created.id,
      content: created.content,
      inboxStatus,
      suggestedArea: created.context.suggestedArea,
      sourceApp: created.context.sourceApp,
      createdAt: created.recorded_at,
      ...(crisisAlert ? { crisisAlert } : {}),
    };
  }

  function resolveInboxItem(id, { action = 'ARCHIVE', targetArea = null, dueDate = null } = {}) {
    const current = memoryService.getMemory(id);
    if (current.context?.origin !== 'INBOX') {
      throw new NexusError(ERROR_CODES.VALIDATION_ERROR, `El registro ${id} no pertenece a la Bandeja de Entrada.`);
    }
    const cleanAction = String(action || 'ARCHIVE').toUpperCase();
    let createdTask = null;
    if (cleanAction === 'CONVERT_TASK') {
      const areaLabel = targetArea || current.context?.suggestedArea || 'general';
      createdTask = taskService.createTask({
        title: current.content.slice(0, 140),
        description: `Convertido desde Inbox (${areaLabel})`,
        status: 'PENDING',
        due_date: dueDate || null,
      });
    }
    const nextStatus = cleanAction === 'CONVERT_TASK' ? 'CONVERTED' : 'DONE';
    const updated = memoryService.updateMemory(
      id,
      {
        context: {
          ...current.context,
          inboxStatus: nextStatus,
          convertedTaskId: createdTask?.id ?? null,
          resolvedAt: nowIso(),
        },
      },
      { reason: `Resolución de Inbox (${cleanAction})` }
    );
    return {
      id: updated.id,
      inboxStatus: nextStatus,
      createdTask,
    };
  }

  function listAiQueue({ status = null } = {}) {
    const all = memoryService.searchMemory({ origin: 'AI_QUEUE_JOB', limit: 500 }) || [];
    return all
      .filter((m) => m.context?.origin === 'AI_QUEUE_JOB')
      .filter((m) => !status || (m.context?.jobStatus || 'QUEUED') === status)
      .map((m) => ({
        id: m.id,
        title: m.context?.title || m.summary,
        prompt: m.content,
        scheduleWindow: m.context?.scheduleWindow || 'night_22_06',
        preferredModel: m.context?.preferredModel ?? null,
        roleProfile: m.context?.roleProfile || 'general',
        sourceApp: m.context?.sourceApp || 'nexus_lunar',
        jobStatus: m.context?.jobStatus || 'QUEUED',
        resultText: m.context?.resultText ?? null,
        vramReleased: Boolean(m.context?.vramReleased),
        completedAt: m.context?.completedAt ?? null,
        createdAt: m.recorded_at,
      }));
  }

  function enqueueAiJob({
    title,
    prompt,
    scheduleWindow = 'night_22_06',
    preferredModel = null,
    roleProfile = 'general',
    sourceApp = 'nexus_lunar',
  } = {}) {
    if (typeof prompt !== 'string' || !prompt.trim()) {
      throw new NexusError(ERROR_CODES.VALIDATION_ERROR, 'prompt es obligatorio para encolar tarea IA.', {
        field: 'prompt',
      });
    }
    const cleanTitle = typeof title === 'string' && title.trim() ? title.trim() : prompt.trim().slice(0, 72);
    const created = memoryService.createMemory({
      information_type: 'INTENTION',
      summary: `Cola IA: ${cleanTitle}`,
      content: prompt.trim(),
      sensitivity: 'INTERNAL',
      context: {
        origin: 'AI_QUEUE_JOB',
        title: cleanTitle,
        scheduleWindow,
        preferredModel: typeof preferredModel === 'string' && preferredModel.trim() ? preferredModel.trim() : null,
        roleProfile,
        sourceApp,
        jobStatus: 'QUEUED',
        resultText: null,
        vramReleased: false,
      },
    });
    return {
      id: created.id,
      title: cleanTitle,
      prompt: created.content,
      scheduleWindow,
      preferredModel: created.context.preferredModel,
      roleProfile,
      jobStatus: 'QUEUED',
    };
  }

  async function runAiJob(jobId) {
    const current = memoryService.getMemory(jobId);
    if (current.context?.origin !== 'AI_QUEUE_JOB') {
      throw new NexusError(ERROR_CODES.VALIDATION_ERROR, `El registro ${jobId} no es una tarea de la Cola IA.`);
    }

    const cfg = ollamaRuntimeService?.getConfig?.() ?? { endpoint: null, model: null };
    const modelToUse = current.context?.preferredModel || cfg.model || null;
    const refDate = todayDate();
    const pg = dashboardAggregatorService.getProjectsAndGoalsDashboard({ referenceDate: refDate });
    let resultText = '';
    let executedWithModel = 'deterministic_fallback';
    let vramReleased = false;

    if (cfg.endpoint && modelToUse && typeof ollamaRuntimeService?.chat === 'function') {
      try {
        const res = await ollamaRuntimeService.chat({
          model: modelToUse,
          keepAlive: 0,
          messages: [
            {
              role: 'system',
              content:
                `Eres el agente en segundo plano de Nexus Lunar (rol: ${current.context?.roleProfile || 'general'}). Responde en español, concreto y útil.`,
            },
            {
              role: 'user',
              content: `Contexto rápido (${refDate}): ${pg.summary.activeGoals} metas activas, ${pg.summary.pendingTasks} tareas pendientes.\n\nTarea encolada: ${current.content}`,
            },
          ],
        });
        const text = res?.message?.content;
        if (typeof text === 'string' && text.trim()) {
          resultText = text.trim();
          executedWithModel = modelToUse;
        }
      } catch (err) {
        resultText = `No pudo ejecutarse con ${modelToUse} (${err.message}); resumen determinista: ${pg.summary.activeGoals} metas activas, ${pg.summary.pendingTasks} tareas pendientes.`;
      }

      if (typeof ollamaRuntimeService?.unloadLoadedModels === 'function') {
        const unloadRes = await ollamaRuntimeService
          .unloadLoadedModels({ keepModel: null })
          .catch(() => ({ clean: false }));
        vramReleased = Boolean(unloadRes?.clean);
      }
    } else {
      resultText = `Síntesis determinista (${refDate}): ${pg.summary.activeGoals} metas activas, ${pg.summary.activeProjects} proyectos, ${pg.summary.pendingTasks} tareas pendientes. Configura Ollama para ejecutar con modelo "${modelToUse || 'especialista'}".`;
    }

    const completedAt = nowIso();
    const updated = memoryService.updateMemory(
      jobId,
      {
        context: {
          ...current.context,
          jobStatus: 'COMPLETED',
          reviewStatus: 'PENDING_REVIEW',
          executedWithModel,
          resultText,
          vramReleased,
          completedAt,
        },
      },
      { reason: 'Ejecución de tarea en cola IA', source_type: 'SYSTEM' }
    );

    return {
      id: updated.id,
      title: updated.context.title,
      jobStatus: 'COMPLETED',
      executedWithModel,
      vramReleased,
      resultText,
      completedAt,
    };
  }

  // C5 (R-22): un solo sistema. Los "registros de espacio" ya no se guardan como
  // notas en memory_records: se guardan como elementos de espacio (space_items),
  // los mismos que llegan a la agenda. Estas funciones conservan su forma de
  // respuesta para el asistente, el ecosistema y la API.
  const RECORD_KIND = Object.freeze({ learning: 'resource', home_logistics: 'obligation', creative: 'idea', career: 'work_item', social: 'leisure', family_care: 'care_task', fiscal: 'tax_obligation' });
  const DONE_STATUS = new Set(['completed', 'converted', 'published', 'closed']);
  function spaces() {
    if (!getStructuredSpacesService) throw new NexusError(ERROR_CODES.VALIDATION_ERROR, 'Los espacios no están disponibles.');
    return getStructuredSpacesService();
  }
  function doneStatusFor(area, kind) {
    const def = SPACE_AREA_CATALOG[area].kinds[kind];
    return def.statuses.find((st) => DONE_STATUS.has(st)) ?? def.defaultStatus;
  }
  function toRecord(it) {
    const attrs = it.attrs ?? {};
    return {
      id: it.id,
      domain: it.area,
      category: attrs.categoria || 'general',
      title: it.title,
      content: attrs.notes || it.title,
      status: it.is_deleted ? 'ARCHIVED' : DONE_STATUS.has(it.status) ? 'COMPLETED' : 'ACTIVE',
      dueDate: it.due_date ?? null,
      sourceApp: attrs.sourceApp || 'nexus_lunar',
      metadata: attrs.metadata ?? {},
      kind: it.kind,
      createdAt: it.created_at,
      updatedAt: it.updated_at,
    };
  }

  function listDomainRecords({ domain = null, status = null } = {}) {
    if (domain && !EXTENDED_DOMAINS.includes(domain)) {
      throw new NexusError(ERROR_CODES.VALIDATION_ERROR, `Dominio extendido inválido: ${domain}`, {
        field: 'domain',
      });
    }
    const areas = domain ? [domain] : EXTENDED_DOMAINS;
    const all = areas.flatMap((area) => spaces().queryItems({ area, includeDeleted: status === 'ALL' || status === 'ARCHIVED', limit: 500 }).items ?? []);
    return all
      .map(toRecord)
      .filter((r) => {
        if (status === 'ALL') return true;
        if (status) return r.status === status;
        return r.status !== 'ARCHIVED';
      });
  }

  function createDomainRecord({
    domain,
    category = 'general',
    title,
    content = '',
    status = 'ACTIVE',
    dueDate = null,
    sourceApp = 'nexus_lunar',
    metadata = {},
    kind = null,
  } = {}) {
    if (!EXTENDED_DOMAINS.includes(domain)) {
      throw new NexusError(ERROR_CODES.VALIDATION_ERROR, `Dominio extendido inválido: ${domain}`, {
        field: 'domain',
      });
    }
    if (typeof title !== 'string' || !title.trim()) {
      throw new NexusError(ERROR_CODES.VALIDATION_ERROR, 'title es obligatorio para crear un registro de dominio.', {
        field: 'title',
      });
    }
    const k = kind && SPACE_AREA_CATALOG[domain].kinds[kind] ? kind : RECORD_KIND[domain];
    const item = spaces().saveItem({
      area: domain,
      kind: k,
      title: title.trim(),
      status: status === 'COMPLETED' ? doneStatusFor(domain, k) : undefined,
      due_date: dueDate || null,
      origin: sourceApp === 'nexus_lunar' ? 'human' : String(sourceApp),
      attrs: {
        notes: typeof content === 'string' && content.trim() ? content.trim() : '',
        categoria: String(category || 'general'),
        sourceApp: String(sourceApp || 'nexus_lunar'),
        ...(metadata && typeof metadata === 'object' && Object.keys(metadata).length ? { metadata } : {}),
      },
    });
    return toRecord(item);
  }

  function updateDomainRecord(
    id,
    {
      title = undefined,
      content = undefined,
      notes = undefined,
      category = undefined,
      status = undefined,
      dueDate = undefined,
      progressPct = undefined,
      metadata = undefined,
    } = {}
  ) {
    const current = spaces().getItem(id);
    if (!EXTENDED_DOMAINS.includes(current.area)) {
      throw new NexusError(ERROR_CODES.VALIDATION_ERROR, `El registro ${id} no pertenece a un espacio extendido.`);
    }
    const hasInlinePatch = [title, content, notes, category, dueDate, progressPct, metadata].some((v) => v !== undefined);
    const currentStatus = toRecord(current).status;
    const nextStatus = status !== undefined && status !== null
      ? String(status)
      : hasInlinePatch ? currentStatus : (currentStatus === 'COMPLETED' ? 'ACTIVE' : 'COMPLETED');
    if (title !== undefined && !String(title).trim()) {
      throw new NexusError(ERROR_CODES.VALIDATION_ERROR, 'title no puede estar vacío.', { field: 'title' });
    }
    const def = SPACE_AREA_CATALOG[current.area].kinds[current.kind];
    const rawContent = notes !== undefined ? notes : content;
    const attrs = {
      ...(rawContent !== undefined ? { notes: String(rawContent).trim() } : {}),
      ...(category !== undefined ? { categoria: String(category).trim() || 'general' } : {}),
      ...(progressPct !== undefined && progressPct !== null ? { progress_pct: Number(progressPct) } : {}),
      ...(metadata && typeof metadata === 'object' ? { metadata: { ...(current.attrs?.metadata ?? {}), ...metadata } } : {}),
    };
    const updated = spaces().saveItem({
      id,
      ...(title !== undefined ? { title: String(title).trim() } : {}),
      ...(dueDate !== undefined ? { due_date: dueDate || null } : {}),
      status: nextStatus === 'COMPLETED' ? doneStatusFor(current.area, current.kind) : nextStatus === 'ACTIVE' && DONE_STATUS.has(current.status) ? def.defaultStatus : undefined,
      is_deleted: nextStatus === 'ARCHIVED',
      ...(Object.keys(attrs).length ? { attrs } : {}),
    });
    return toRecord(updated);
  }

  function toggleDomainRecordStatus(id, { status = null } = {}) {
    return updateDomainRecord(id, status !== null && status !== undefined ? { status } : {});
  }


  // O-13/O-19: una sola bitácora. Las acciones del asistente, de la bóveda de
  // tickets y de la revisión de la mañana se guardan en action_log (con su
  // operación inversa si no se puede reponer la fila). Esta forma de lista se
  // conserva para el chat y Ajustes.
  function serializeAiActionRow(e) {
    return {
      id: e.id,
      actionId: e.id,
      toolName: e.tool_name || String(e.operation_type || '').replace(/^tool\./, '') || 'unknown',
      summary: e.summary,
      entityType: e.entity_type || 'unknown',
      entityId: e.entity_id ?? null,
      undoOp: e.compensation_op ?? null,
      undoPayload: e.compensation_payload ?? null,
      undoSupported: Boolean(e.undoable) && e.review_status !== 'UNDONE',
      undone: e.review_status === 'UNDONE',
      undoneAt: e.review_status === 'UNDONE' ? e.reviewed_at : null,
      conversationId: e.conversation_id ?? null,
      sourceApp: 'nexus_lunar',
      origin: e.origin,
      model: e.model ?? null,
      executedAt: e.occurred_at,
    };
  }

  const ASSISTANT_ORIGINS = ['USER_REQUEST', 'INFERRED_LLM', 'INFERRED_RULE', 'ENGINE'];

  function requireActionLog() {
    if (!actionLogService) throw new NexusError(ERROR_CODES.SERVICE_UNAVAILABLE, 'Bitácora no disponible.');
    return actionLogService;
  }

  function recordAiAction({
    toolName,
    summary,
    entityType = 'record',
    entityId = null,
    undoOp = null,
    undoPayload = null,
    conversationId = null,
    since = null,
    origin = null,
    model = null,
  } = {}) {
    const entry = requireActionLog().recordToolAction({
      toolName,
      summary,
      entityType,
      entityId,
      since,
      compensationOp: undoOp,
      compensationPayload: undoPayload,
      // El origen lo da la operación en curso (asistente, pantalla…); los textos
      // viejos como 'mcp' o 'morning_review' no son orígenes de la bitácora.
      origin: ACTION_ORIGINS.includes(origin) ? origin : null,
      conversationId,
      model,
    });
    return serializeAiActionRow(entry);
  }

  function listAiActions({ limit = 30 } = {}) {
    const safeLimit = Number.isInteger(limit) && limit > 0 ? Math.min(limit, 200) : 30;
    return requireActionLog()
      .list({ limit: safeLimit * 3 })
      .filter((e) => !e.undo_of && (e.tool_name || ASSISTANT_ORIGINS.includes(e.origin)))
      .slice(0, safeLimit)
      .map(serializeAiActionRow);
  }

  async function undoAiAction(actionId, { executeOperationAsync } = {}) {
    const log = requireActionLog();
    const entry = log.get ? log.get(actionId) : null;
    const out = await log.undoAny(actionId, { origin: 'USER_DIRECT', executeOperationAsync });
    // Un gasto que venía de un comprobante: el comprobante queda libre para volver a usarse
    if (entry?.entity_type === 'financial_transaction' && entry.entity_id) {
      const linkedReceipts = (memoryService.searchMemory({ origin: 'VAULT_RECEIPT', limit: 500 }) || []).filter(
        (m) => m.context?.recordedTxId === entry.entity_id
      );
      for (const rec of linkedReceipts) {
        memoryService.updateMemory(
          rec.id,
          { context: { ...rec.context, recordedTxId: null, lastReversedTxId: entry.entity_id } },
          { reason: 'Desvinculado gasto tras deshacer acción en Bitácora' }
        );
      }
    }
    return {
      actionId,
      toolName: entry?.tool_name ?? null,
      summary: entry?.summary ?? null,
      undone: true,
      undoneAt: nowIso(),
      undoOp: entry?.compensation_op ?? null,
      result: out.result ?? out,
    };
  }

  function getEcosystemFeed({ appId = 'all', referenceDate = null } = {}) {
    const refDate = referenceDate || todayDate();
    const roleProfile = SATELLITE_ROLES[appId] || null;
    const pg = dashboardAggregatorService.getProjectsAndGoalsDashboard({ referenceDate: refDate });
    const snapshot = specializedSpacesService.getSnapshot();
    const goals = goalService.listGoals({}) || [];
    const projects = projectService.listProjects({}) || [];
    const tasks = taskService.listTasks({}) || [];
    const habits = habitService.listHabits({}) || [];

    const domainRecords = roleProfile && EXTENDED_DOMAINS.includes(roleProfile.domain)
      ? listDomainRecords({ domain: roleProfile.domain })
      : listDomainRecords({});

    return {
      schemaVersion: '1.0',
      generatedAt: nowIso(),
      referenceDate: refDate,
      requestedApp: appId,
      satelliteProfile: roleProfile,
      registeredApps: SATELLITE_ROLES,
      aiPermissions: getAiPermissions().permissions,
      summary: pg.summary,
      financeSummary: pg.financeSummary,
      goals: goals.slice(0, 20).map((g) => ({ id: g.id, title: g.title, area: g.area, status: g.status })),
      projects: projects.slice(0, 20).map((p) => ({ id: p.id, title: p.title, status: p.status })),
      pendingTasks: tasks.filter((t) => t.status !== 'COMPLETED' && t.status !== 'CANCELLED').slice(0, 25),
      habits: habits.slice(0, 20).map((h) => ({ id: h.id, name: h.name, frequency: h.target_frequency })),
      domainRecords: domainRecords.slice(0, 30),
      pendingInboxCount: listInbox({ status: 'PENDING' }).length,
      hasProfile: Boolean(snapshot?.profile),
    };
  }

  function pushEcosystemUpdate({ appId = 'external_app', updates = [] } = {}) {
    if (!Array.isArray(updates)) {
      throw new NexusError(ERROR_CODES.VALIDATION_ERROR, 'updates debe ser un arreglo.', { field: 'updates' });
    }
    const applied = [];
    const errors = [];
    const duplicates = [];
    const source = `app:${String(appId).slice(0, 60)}`;

    for (const [index, item] of updates.entries()) {
      try {
        if (!item || typeof item !== 'object') {
          throw new NexusError(ERROR_CODES.VALIDATION_ERROR, `updates[${index}] inválido.`);
        }
        // Idempotencia (v30): el mismo evento no se aplica dos veces
        const eventId = eventIdFor(source, item);
        const seen = externalEventsRepository?.find(eventId);
        if (seen && seen.status === 'APPLIED') {
          duplicates.push({ index, type: item.type, event_id: eventId, applied_at: seen.received_at });
          continue;
        }
        const before = applied.length;
        const type = item.type;
        const p = item.payload || {};
        if (type === 'create_task') {
          const task = taskService.createTask({
            title: p.title,
            description: p.description || `Creada por ${appId}`,
            status: 'PENDING',
            due_date: p.due_date || null,
          });
          applied.push({ index, type, id: task.id });
        } else if (type === 'domain_record') {
          const rec = createDomainRecord({ ...p, sourceApp: appId });
          applied.push({ index, type, id: rec.id });
        } else if (type === 'inbox_capture') {
          const itemInbox = captureInbox({ ...p, sourceApp: appId });
          applied.push({ index, type, id: itemInbox.id });
        } else if (type === 'enqueue_ai_job') {
          const job = enqueueAiJob({ ...p, sourceApp: appId });
          applied.push({ index, type, id: job.id });
        } else {
          throw new NexusError(ERROR_CODES.VALIDATION_ERROR, `Tipo de actualización no soportado en ecosistema: ${type}`);
        }
        if (externalEventsRepository && applied.length > before) {
          applied[applied.length - 1].event_id = eventId;
          externalEventsRepository.insert({
            event_id: eventId, source, event_type: type, status: 'APPLIED',
            payload_sha256: sha256(stableJson(item.payload ?? null)), occurred_at: item.occurred_at ?? item.recordedAt ?? null,
            result_json: JSON.stringify(applied[applied.length - 1]), received_at: nowIso(),
          });
        }
      } catch (err) {
        errors.push({ index, type: item?.type ?? 'unknown', error: err.message });
      }
    }

    return {
      appId,
      receivedAt: nowIso(),
      appliedCount: applied.length,
      errorCount: errors.length,
      duplicateCount: duplicates.length,
      applied,
      errors,
      duplicates,
    };
  }

  const DEFAULT_MODEL_ROUTER = {
    daily: 'gemma4:12b',
    vision: 'gemma4:e4b',
    night_heavy: 'gemma4:12b',
    vramLimitGb: 12,
  };

  function readModelRouter() {
    try {
      const mod = systemRepository?.findModuleById?.('ai_prepared');
      const saved = mod?.configuration?.modelRouter;
      if (saved && typeof saved === 'object' && !Array.isArray(saved)) {
        return { ...DEFAULT_MODEL_ROUTER, ...saved };
      }
    } catch {
      // Ignorar si aún no existe configuración
    }
    return { ...DEFAULT_MODEL_ROUTER };
  }

  function evaluateVramFit(modelName, vramLimitGb = 12) {
    if (!modelName) return { fitsCleanly: true, warning: null };
    const lower = String(modelName).toLowerCase();
    const match = lower.match(/(\d+(?:\.\d+)?)b/);
    const paramsB = match ? Number(match[1]) : null;
    // Un modelo ~20B+ o >=12B para chat rápido diario suele saturar o quedar muy justo en 12 GB VRAM con contexto
    if (paramsB !== null && paramsB >= 14) {
      return {
        fitsCleanly: false,
        warning: `Modelo grande (${paramsB}B) frente a ${vramLimitGb} GB VRAM: provocará offloading a RAM. Ideal solo para Cola Nocturna o Tiempos Muertos.`,
      };
    }
    if (paramsB !== null && paramsB >= 11 && vramLimitGb <= 12) {
      return {
        fitsCleanly: false,
        warning: `Modelo de ${paramsB}B queda muy justo con contexto largo en ${vramLimitGb} GB VRAM (útil bajo demanda o en revisión semanal).`,
      };
    }
    return { fitsCleanly: true, warning: null };
  }

  function getModelRouter() {
    const router = readModelRouter();
    const activeOllamaModel = ollamaRuntimeService?.getConfig?.()?.model || null;
    const dailyTarget = router.daily || activeOllamaModel;
    const vramCheck = evaluateVramFit(dailyTarget, router.vramLimitGb);
    return {
      router,
      activeOllamaModel,
      dailyTarget,
      vramCheck,
    };
  }

  function updateModelRouter(patch = {}) {
    if (!patch || typeof patch !== 'object' || Array.isArray(patch)) {
      throw new NexusError(ERROR_CODES.VALIDATION_ERROR, 'router debe ser un objeto válido.', { field: 'router' });
    }
    const current = readModelRouter();
    const next = {
      ...current,
      ...(Object.hasOwn(patch, 'daily') ? { daily: patch.daily ? String(patch.daily).trim() : null } : {}),
      ...(Object.hasOwn(patch, 'vision') ? { vision: patch.vision ? String(patch.vision).trim() : null } : {}),
      ...(Object.hasOwn(patch, 'night_heavy') ? { night_heavy: patch.night_heavy ? String(patch.night_heavy).trim() : null } : {}),
      ...(patch.vramLimitGb !== undefined ? { vramLimitGb: Math.max(4, Math.min(128, Number(patch.vramLimitGb) || 12)) } : {}),
    };

    const existingMod = systemRepository?.findModuleById?.('ai_prepared') ?? null;
    if (existingMod && systemRepository?.saveModule) {
      const nextConfiguration = { ...(existingMod.configuration ?? {}), modelRouter: next };
      systemRepository.saveModule({ ...existingMod, configuration: nextConfiguration });
      if (moduleRegistry?.getModule) {
        try {
          const inMem = moduleRegistry.getModule('ai_prepared');
          if (inMem && moduleRegistry.registerModule) {
            moduleRegistry.registerModule({ ...inMem, configuration: nextConfiguration });
          }
        } catch {
          // SQLite conserva el cambio
        }
      }
    }

    return getModelRouter();
  }

  function listMorningReview() {
    const all = memoryService.searchMemory({ origin: 'AI_QUEUE_JOB', limit: 500 }) || [];
    return all
      .filter(
        (m) =>
          m.context?.origin === 'AI_QUEUE_JOB' &&
          m.context?.jobStatus === 'COMPLETED' &&
          (m.context?.reviewStatus || 'PENDING_REVIEW') === 'PENDING_REVIEW'
      )
      .sort((a, b) => String(b.context?.completedAt || b.recorded_at || '').localeCompare(String(a.context?.completedAt || a.recorded_at || '')))
      .map((m) => ({
        id: m.id,
        title: m.context?.title || m.summary,
        prompt: m.content,
        resultText: m.context?.resultText ?? '',
        executedWithModel: m.context?.executedWithModel || 'deterministic',
        vramReleased: Boolean(m.context?.vramReleased),
        completedAt: m.context?.completedAt || m.recorded_at,
        reviewStatus: m.context?.reviewStatus || 'PENDING_REVIEW',
      }));
  }

  function resolveMorningReview(jobId, { action = 'ACCEPTED' } = {}) {
    const current = memoryService.getMemory(jobId);
    if (current.context?.origin !== 'AI_QUEUE_JOB') {
      throw new NexusError(ERROR_CODES.VALIDATION_ERROR, `El registro ${jobId} no pertenece a la cola nocturna.`);
    }
    const nextReview = String(action || 'ACCEPTED').toUpperCase() === 'DISMISSED' ? 'DISMISSED' : 'ACCEPTED';
    const updated = memoryService.updateMemory(
      jobId,
      {
        context: {
          ...current.context,
          reviewStatus: nextReview,
          reviewedAt: nowIso(),
        },
      },
      { reason: `Revisión de la mañana (${nextReview})` }
    );
    recordAiAction({
      toolName: 'morning_review_resolve',
      summary: `Revisión de la mañana (${nextReview === 'ACCEPTED' ? 'Aceptada' : 'Descartada'}): ${updated.context.title}`,
      entityType: 'morning_review',
      entityId: updated.id,
      sourceApp: 'nexus_lunar',
      origin: 'morning_review',
      model: current.context?.executedWithModel || 'deterministic',
    });
    return {
      id: updated.id,
      title: updated.context.title,
      reviewStatus: nextReview,
    };
  }

  function globalSearch({ q = '', limit = 30 } = {}) {
    const query = String(q || '').trim().toLowerCase();
    if (!query) return { query: '', total: 0, results: [] };
    const safeLimit = Number.isInteger(limit) && limit > 0 ? Math.min(limit, 100) : 30;
    const matches = [];
    const contains = (val) => typeof val === 'string' && val.toLowerCase().includes(query);

    for (const t of taskService.listTasks({}) || []) {
      if (contains(t.title) || contains(t.description)) {
        matches.push({ kind: 'task', area: 'growth', view: 'growth', id: t.id, title: t.title, detail: t.status, date: t.due_date || t.created_at });
      }
    }
    for (const g of goalService.listGoals({}) || []) {
      if (contains(g.name) || contains(g.description)) {
        matches.push({ kind: 'goal', area: 'growth', view: 'growth', id: g.id, title: g.name, detail: g.status, date: g.target_date || g.created_at });
      }
    }
    for (const p of projectService.listProjects({}) || []) {
      if (contains(p.name) || contains(p.description)) {
        matches.push({ kind: 'project', area: 'growth', view: 'growth', id: p.id, title: p.name, detail: p.status, date: p.target_date || p.created_at });
      }
    }
    for (const h of habitService.listHabits({}) || []) {
      if (contains(h.name) || contains(h.category)) {
        matches.push({ kind: 'habit', area: 'growth', view: 'growth', id: h.id, title: h.name, detail: h.category || 'Hábito', date: h.created_at });
      }
    }
    for (const r of listDomainRecords({}) || []) {
      if (contains(r.title) || contains(r.content) || contains(r.category)) {
        matches.push({ kind: 'space_record', area: r.domain, view: r.domain, id: r.id, title: r.title, detail: `${r.domain} · ${r.category}`, date: r.createdAt });
      }
    }
    for (const ib of listInbox({ status: 'ALL' }) || []) {
      if (contains(ib.content)) {
        matches.push({ kind: 'inbox', area: ib.suggestedArea, view: 'dashboard', id: ib.id, title: ib.content, detail: ib.inboxStatus, date: ib.createdAt });
      }
    }
    if (financialTransactionService?.listTransactions) {
      for (const tx of financialTransactionService.listTransactions({}) || []) {
        if (contains(tx.description) || contains(tx.category)) {
          matches.push({ kind: 'transaction', area: 'finance', view: 'finance', id: tx.id, title: `${tx.description || tx.category} ($${tx.amount})`, detail: tx.transaction_type, date: tx.occurred_at });
        }
      }
    }
    if (knowledgeDocumentService?.searchDocuments) {
      for (const doc of knowledgeDocumentService.searchDocuments({ q: query }) || []) {
        matches.push({ kind: 'library_doc', area: 'knowledge', view: 'nutrition', id: doc.id, title: doc.title, detail: doc.document_type, date: doc.created_at });
      }
    }
    if (wellbeingService?.listImportantDates) {
      for (const dt of wellbeingService.listImportantDates({ status: 'ACTIVE' }) || []) {
        if (contains(dt.title) || contains(dt.related_person) || contains(dt.notes)) {
          matches.push({ kind: 'important_date', area: 'plan', view: 'plan', id: dt.id, title: dt.title, detail: `${dt.day}/${dt.month}`, date: dt.created_at });
        }
      }
    }

    return {
      query,
      total: matches.length,
      results: matches.slice(0, safeLimit),
    };
  }

  // Bóveda de tickets: vive en su propio archivo (fase B, división del servicio)
  const receiptVault = createReceiptVaultService({
    memoryService,
    financialTransactionService,
    financialAccountService,
    ollamaRuntimeService,
    recordAiAction,
    readModelRouter,
    todayDate,
    filesDir: resolvedFilesDir,
  });

  return {
    getAiPermissions,
    updateAiPermissions,
    getInferenceOverrides,
    setInferenceOverride,
    getModelRouter,
    updateModelRouter,
    listMorningReview,
    resolveMorningReview,
    globalSearch,
    listReceipts: receiptVault.listReceipts,
    saveReceipt: receiptVault.saveReceipt,
    recordExpenseFromReceipt: receiptVault.recordExpenseFromReceipt,
    getProductionMode,
    setProductionMode,
    listInbox,
    captureInbox,
    resolveInboxItem,
    listAiQueue,
    enqueueAiJob,
    runAiJob,
    listDomainRecords,
    createDomainRecord,
    updateDomainRecord,
    toggleDomainRecordStatus,
    recordAiAction,
    listAiActions,
    undoAiAction,
    getEcosystemFeed,
    pushEcosystemUpdate,
  };
}
