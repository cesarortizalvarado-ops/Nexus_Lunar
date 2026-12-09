import fs from 'node:fs';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { addDays } from '../../shared/clock.js';
import { detectCrisisSignal } from '../../shared/crisis-guard.js';
import { ERROR_CODES, NexusError } from '../../shared/errors.js';

function isValidCivilDateInRange(dateStr, minDate, maxDate) {
  if (typeof dateStr !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    return { ok: false, reason: 'formato inválido' };
  }
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() + 1 !== m || dt.getUTCDate() !== d) {
    return { ok: false, reason: `fecha inexistente (${dateStr})` };
  }
  if ((minDate && dateStr < minDate) || (maxDate && dateStr > maxDate)) {
    return { ok: false, reason: `fecha fuera de rango (${dateStr})` };
  }
  return { ok: true };
}

export const EXTENDED_DOMAINS = Object.freeze([
  'learning',
  'home_logistics',
  'creative',
  'career',
  'social',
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

  function listDomainRecords({ domain = null, status = null } = {}) {
    if (domain && !EXTENDED_DOMAINS.includes(domain)) {
      throw new NexusError(ERROR_CODES.VALIDATION_ERROR, `Dominio extendido inválido: ${domain}`, {
        field: 'domain',
      });
    }
    const all = memoryService.searchMemory({ origin: 'DOMAIN_RECORD', limit: 500 }) || [];
    return all
      .filter((m) => m.context?.origin === 'DOMAIN_RECORD')
      .filter((m) => !domain || m.context?.domain === domain)
      .filter((m) => {
        const curStatus = m.context?.status || 'ACTIVE';
        if (status === 'ALL') return true;
        if (status) return curStatus === status;
        return curStatus !== 'ARCHIVED';
      })
      .map((m) => ({
        id: m.id,
        domain: m.context.domain,
        category: m.context.category || 'general',
        title: m.summary,
        content: m.content,
        status: m.context.status || 'ACTIVE',
        dueDate: m.context.dueDate ?? null,
        sourceApp: m.context.sourceApp || 'nexus_lunar',
        metadata: m.context.metadata ?? {},
        createdAt: m.recorded_at,
        updatedAt: m.updated_at,
      }));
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
    const cleanTitle = title.trim();
    const cleanContent = typeof content === 'string' && content.trim() ? content.trim() : cleanTitle;
    const created = memoryService.createMemory({
      information_type: 'FACT',
      summary: cleanTitle,
      content: cleanContent,
      sensitivity: 'PERSONAL',
      context: {
        origin: 'DOMAIN_RECORD',
        domain,
        category: String(category || 'general'),
        status: status === 'COMPLETED' ? 'COMPLETED' : 'ACTIVE',
        dueDate: dueDate || null,
        sourceApp: String(sourceApp || 'nexus_lunar'),
        metadata: metadata && typeof metadata === 'object' ? metadata : {},
      },
    });
    return {
      id: created.id,
      domain,
      category: created.context.category,
      title: created.summary,
      content: created.content,
      status: created.context.status,
      dueDate: created.context.dueDate,
      sourceApp: created.context.sourceApp,
      metadata: created.context.metadata,
      createdAt: created.recorded_at,
    };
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
    const current = memoryService.getMemory(id);
    if (current.context?.origin !== 'DOMAIN_RECORD') {
      throw new NexusError(ERROR_CODES.VALIDATION_ERROR, `El registro ${id} no pertenece a un espacio extendido.`);
    }

    const hasInlinePatch =
      title !== undefined ||
      content !== undefined ||
      notes !== undefined ||
      category !== undefined ||
      dueDate !== undefined ||
      progressPct !== undefined ||
      metadata !== undefined;

    const currentStatus = current.context?.status || 'ACTIVE';
    const nextStatus =
      status !== undefined && status !== null
        ? String(status)
        : hasInlinePatch
          ? currentStatus
          : (currentStatus === 'COMPLETED' ? 'ACTIVE' : 'COMPLETED');

    const nextTitle = title !== undefined ? String(title).trim() : current.summary;
    if (!nextTitle) {
      throw new NexusError(ERROR_CODES.VALIDATION_ERROR, 'title no puede estar vacío.', { field: 'title' });
    }
    const rawContent = notes !== undefined ? notes : content;
    const nextContent = rawContent !== undefined ? (String(rawContent).trim() || nextTitle) : current.content;
    const nextCategory = category !== undefined ? (String(category).trim() || 'general') : (current.context?.category || 'general');
    const nextDueDate = dueDate !== undefined ? (dueDate || null) : (current.context?.dueDate ?? null);
    const nextMetadata = {
      ...(current.context?.metadata ?? {}),
      ...(metadata && typeof metadata === 'object' ? metadata : {}),
      ...(progressPct !== undefined && progressPct !== null ? { progressPct: Number(progressPct) } : {}),
    };

    const updated = memoryService.updateMemory(
      id,
      {
        summary: nextTitle,
        content: nextContent,
        context: {
          ...current.context,
          category: nextCategory,
          status: nextStatus,
          dueDate: nextDueDate,
          metadata: nextMetadata,
          updatedAt: nowIso(),
          ...(nextStatus !== currentStatus ? { toggledAt: nowIso() } : {}),
        },
      },
      { reason: hasInlinePatch ? `Edición de registro (${nextStatus})` : `Cambio de estado a ${nextStatus}` }
    );
    return {
      id: updated.id,
      domain: updated.context.domain,
      category: nextCategory,
      title: updated.summary,
      content: updated.content,
      status: nextStatus,
      dueDate: nextDueDate,
      metadata: nextMetadata,
    };
  }

  function toggleDomainRecordStatus(id, { status = null } = {}) {
    return updateDomainRecord(id, status !== null && status !== undefined ? { status } : {});
  }

  function serializeAiActionRow(m) {
    return {
      id: m.id,
      actionId: m.id,
      toolName: m.context?.toolName || 'unknown',
      summary: m.summary,
      entityType: m.context?.entityType || 'unknown',
      entityId: m.context?.entityId ?? null,
      undoOp: m.context?.undoOp ?? null,
      undoPayload: m.context?.undoPayload ?? null,
      undoSupported: Boolean(m.context?.undoOp),
      undone: Boolean(m.context?.undone),
      undoneAt: m.context?.undoneAt ?? null,
      conversationId: m.context?.conversationId ?? null,
      sourceApp: m.context?.sourceApp || 'nexus_lunar',
      origin: m.context?.originMethod || 'mcp',
      model: m.context?.model ?? null,
      executedAt: m.recorded_at || m.created_at,
    };
  }

  function recordAiAction({
    toolName,
    summary,
    entityType = 'record',
    entityId = null,
    undoOp = null,
    undoPayload = null,
    conversationId = null,
    sourceApp = 'nexus_lunar',
    origin = 'mcp',
    model = null,
  } = {}) {
    if (typeof toolName !== 'string' || !toolName.trim()) {
      throw new NexusError(ERROR_CODES.VALIDATION_ERROR, 'toolName es obligatorio en recordAiAction.', {
        field: 'toolName',
      });
    }
    const cleanSummary = typeof summary === 'string' && summary.trim() ? summary.trim() : `Acción ${toolName.trim()}`;
    const created = memoryService.createMemory({
      information_type: 'FACT',
      summary: cleanSummary,
      content: JSON.stringify({ toolName, entityType, entityId, undoOp, undoPayload, origin, model }),
      sensitivity: 'INTERNAL',
      context: {
        origin: 'ai_agent_action',
        toolName: toolName.trim(),
        entityType,
        entityId,
        undoOp,
        undoPayload,
        conversationId,
        sourceApp,
        originMethod: origin || 'mcp',
        model: model || null,
        status: 'executed',
        undone: false,
        undoneAt: null,
      },
    });
    return serializeAiActionRow(created);
  }

  function listAiActions({ limit = 30 } = {}) {
    const safeLimit = Number.isInteger(limit) && limit > 0 ? Math.min(limit, 200) : 30;
    const all = memoryService.searchMemory({ origin: 'ai_agent_action', limit: Math.max(safeLimit, 400) }) || [];
    return all
      .filter((m) => m.context?.origin === 'ai_agent_action')
      .sort((a, b) => String(b.recorded_at || b.created_at || '').localeCompare(String(a.recorded_at || a.created_at || '')))
      .slice(0, safeLimit)
      .map(serializeAiActionRow);
  }

  async function undoAiAction(actionId, { executeOperationAsync } = {}) {
    const current = memoryService.getMemory(actionId);
    if (current.context?.origin !== 'ai_agent_action') {
      throw new NexusError(ERROR_CODES.VALIDATION_ERROR, `El registro ${actionId} no corresponde a una acción de IA.`);
    }
    if (current.context?.undone) {
      throw new NexusError(ERROR_CODES.CONFLICT, `La acción ${actionId} ya fue deshecha previamente.`);
    }
    const undoOp = current.context?.undoOp;
    const undoPayload = current.context?.undoPayload ?? {};
    if (!undoOp) {
      throw new NexusError(ERROR_CODES.VALIDATION_ERROR, `La acción ${actionId} no tiene reversión registrada.`);
    }
    if (typeof executeOperationAsync !== 'function') {
      throw new NexusError(ERROR_CODES.SERVICE_UNAVAILABLE, 'Dispatcher no disponible para deshacer acción de IA.');
    }

    const resp = await executeOperationAsync({
      operation_type: undoOp,
      payload: undoPayload,
      source: { actor_type: 'USER', actor_id: 'undo-ui' },
    });
    if (!resp.success) {
      const err = resp.errors?.[0];
      throw new NexusError(
        err?.code ?? ERROR_CODES.OPERATION_FAILED,
        err?.description ?? `No se pudo deshacer la acción usando ${undoOp}.`,
        { details: err }
      );
    }

    const undoneAt = nowIso();
    memoryService.updateMemory(
      actionId,
      {
        context: {
          ...current.context,
          status: 'undone',
          undone: true,
          undoneAt,
        },
      },
      { reason: `Usuario deshizo acción IA (${current.context.toolName})` }
    );

    if (current.context?.entityType === 'financial_transaction' && current.context?.entityId) {
      const linkedReceipts = (memoryService.searchMemory({ origin: 'VAULT_RECEIPT', limit: 500 }) || []).filter(
        (m) => m.context?.recordedTxId === current.context.entityId
      );
      for (const rec of linkedReceipts) {
        memoryService.updateMemory(
          rec.id,
          {
            context: {
              ...rec.context,
              recordedTxId: null,
              lastReversedTxId: current.context.entityId,
            },
          },
          { reason: 'Desvinculado gasto tras deshacer acción en Bitácora' }
        );
      }
    }

    return {
      actionId,
      toolName: current.context.toolName,
      summary: current.summary,
      undone: true,
      undoneAt,
      undoOp,
      result: resp.result,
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

    for (const [index, item] of updates.entries()) {
      try {
        if (!item || typeof item !== 'object') {
          throw new NexusError(ERROR_CODES.VALIDATION_ERROR, `updates[${index}] inválido.`);
        }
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
      } catch (err) {
        errors.push({ index, type: item?.type ?? 'unknown', error: err.message });
      }
    }

    return {
      appId,
      receivedAt: nowIso(),
      appliedCount: applied.length,
      errorCount: errors.length,
      applied,
      errors,
    };
  }

  const DEFAULT_MODEL_ROUTER = {
    daily: 'gemma4:12b',
    vision: 'gemma4:e4b',
    night_heavy: 'gemma4:12b',
    embeddings: 'qwen3-embedding:4b',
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
      ...(Object.hasOwn(patch, 'embeddings') ? { embeddings: patch.embeddings ? String(patch.embeddings).trim() : null } : {}),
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

  function listReceipts({ limit = 50 } = {}) {
    const safeLimit = Number.isInteger(limit) && limit > 0 ? Math.min(limit, 200) : 50;
    const all = memoryService.searchMemory({ origin: 'VAULT_RECEIPT', limit: Math.max(safeLimit, 500) }) || [];
    return all
      .filter((m) => m.context?.origin === 'VAULT_RECEIPT')
      .sort((a, b) => String(b.recorded_at || '').localeCompare(String(a.recorded_at || '')))
      .slice(0, safeLimit)
      .map((m) => ({
        id: m.id,
        filename: m.context.filename,
        relativePath: m.context.relativePath,
        mimeType: m.context.mimeType,
        sizeBytes: m.context.sizeBytes,
        sha256: m.context.sha256 || null,
        merchant: m.context.merchant || 'Comercio sin especificar',
        total: m.context.total ?? null,
        category: m.context.category || 'general',
        date: m.context.date || String(m.recorded_at || '').slice(0, 10),
        notes: m.context.notes || '',
        visionExtracted: Boolean(m.context.visionExtracted),
        pdfTextExtracted: Boolean(m.context.pdfTextExtracted),
        recordedTxId: m.context.recordedTxId ?? null,
        linkedToFinance: Boolean(m.context.recordedTxId),
        createdAt: m.recorded_at,
      }));
  }

  function extractPdfDeterministicMetadata(buf) {
    const latin = buf.toString('latin1');
    const parenChunks = [];
    const parenRe = /\(([^()\\\r\n]{2,140})\)/g;
    let m;
    while ((m = parenRe.exec(latin)) !== null && parenChunks.length < 150) {
      const cleaned = m[1].replace(/[^\x20-\x7E\xA0-\xFF]/g, ' ').trim();
      if (cleaned.length >= 2) parenChunks.push(cleaned);
    }
    const rawFallback = latin
      .replace(/[^\x20-\x7E\xA0-\xFF\n]/g, ' ')
      .split(/\n+/)
      .map((s) => s.trim())
      .filter((s) => s.length >= 3 && !/^(%PDF|obj\b|endobj\b|stream\b|endstream\b|xref\b|trailer\b|startxref|<<|>>)/i.test(s))
      .slice(0, 60)
      .join(' ');
    const extractedText = (parenChunks.length > 0 ? parenChunks.join(' ') : rawFallback).replace(/\s+/g, ' ').trim();

    let total = null;
    const totalMatch =
      extractedText.match(/(?:total(?:\s+a\s+pagar)?|importe|monto)\s*[:$]?\s*\$?\s*([\d,]+(?:\.\d{1,2})?)/i) ||
      extractedText.match(/\$\s*([\d,]+(?:\.\d{1,2})?)/);
    if (totalMatch) {
      const num = Number(totalMatch[1].replace(/,/g, ''));
      if (Number.isFinite(num) && num > 0) total = num;
    }

    let date = null;
    const isoMatch = extractedText.match(/\b(\d{4}-\d{2}-\d{2})\b/);
    if (isoMatch) {
      date = isoMatch[1];
    } else {
      const dmyMatch = extractedText.match(/\b(\d{2})\/(\d{2})\/(\d{4})\b/);
      if (dmyMatch) date = `${dmyMatch[3]}-${dmyMatch[2]}-${dmyMatch[1]}`;
    }

    return {
      text: extractedText.slice(0, 1200),
      total,
      date,
    };
  }

  function linkReceiptExpenseTransaction({
    merchant,
    total,
    category,
    date,
    cleanBaseName,
    accountId = null,
    originMethod = 'vault_receipt',
    model = 'deterministic',
    visionTagged = false,
  }) {
    if (!(total > 0) || !financialTransactionService || !financialAccountService) {
      return { recordedTx: null, actionRecord: null };
    }
    const targetAccount =
      accountId ||
      (financialAccountService.listAccounts({ status: 'ACTIVE' }) || [])[0]?.id ||
      null;
    if (!targetAccount) {
      return { recordedTx: null, actionRecord: null };
    }
    const aiTag = visionTagged ? ' [Leído por IA]' : '';
    const recordedTx = financialTransactionService.recordExpense({
      account_id: targetAccount,
      amount: Number(total),
      category: category || 'compras',
      description: `Comprobante${aiTag}: ${merchant || cleanBaseName}`,
      occurred_at: `${date}T12:00:00.000Z`,
    });
    const actionRecord = recordAiAction({
      toolName: 'vault_receipt_expense',
      summary: `Gasto desde comprobante (${merchant || cleanBaseName}): $${Number(total)}`,
      entityType: 'financial_transaction',
      entityId: recordedTx.id,
      undoOp: 'finance.recordAdjustment',
      undoPayload: {
        account_id: targetAccount,
        amount: Number(total),
        category: 'reversion_ia',
        description: `Reversión de comprobante (${merchant || cleanBaseName})`,
        reason: 'Usuario deshizo gasto registrado desde comprobante',
      },
      sourceApp: 'nexus_lunar',
      origin: originMethod,
      model,
    });
    return { recordedTx, actionRecord };
  }

  async function saveReceipt({
    filename = 'ticket.png',
    base64Content,
    merchant = '',
    total = null,
    category = null,
    date = null,
    notes = '',
    analyzeWithVision = false,
    autoRecordExpense = false,
    accountId = null,
    allowDuplicate = false,
  } = {}) {
    if (typeof base64Content !== 'string' || !base64Content.trim()) {
      throw new NexusError(ERROR_CODES.VALIDATION_ERROR, 'base64Content es obligatorio para guardar comprobante.', {
        field: 'base64Content',
      });
    }
    const cleaned = base64Content.trim().replace(/^data:[^;]+;base64,/i, '');
    const buf = Buffer.from(cleaned, 'base64');
    if (buf.length === 0) {
      throw new NexusError(ERROR_CODES.VALIDATION_ERROR, 'El comprobante está vacío o no es base64 válido.');
    }

    const sha256 = createHash('sha256').update(buf).digest('hex');
    if (allowDuplicate !== true) {
      const dupMatch = (memoryService.searchMemory({ origin: 'VAULT_RECEIPT', sha256, limit: 5 }) || []).find(
        (m) => m.context?.origin === 'VAULT_RECEIPT' && m.context?.sha256 === sha256
      );
      if (dupMatch) {
        const duplicateOf = {
          id: dupMatch.id,
          filename: dupMatch.context?.filename,
          date: dupMatch.context?.date || String(dupMatch.recorded_at || '').slice(0, 10),
          sha256,
        };
        return {
          duplicate: true,
          duplicateOf,
          sha256,
          message: `Comprobante duplicado: ya existe "${duplicateOf.filename}" del ${duplicateOf.date}.`,
        };
      }
    }

    const receiptId = randomUUID();
    const cleanBaseName = path.basename(String(filename || 'ticket.png')).replace(/[^a-zA-Z0-9._-]/g, '_');
    const ext = path.extname(cleanBaseName) || '.png';
    const isPdf = ext.toLowerCase() === '.pdf' || buf.subarray(0, 5).toString('latin1') === '%PDF-';
    const hasManualMerchant = typeof merchant === 'string' && merchant.trim().length > 0;
    const hasManualCategory = typeof category === 'string' && category.trim().length > 0;
    const hasManualDate = typeof date === 'string' && date.trim().length > 0;
    const refToday = todayDate();
    const receiptDate = hasManualDate ? date.trim() : refToday;
    const ym = receiptDate.slice(0, 7) || 'general';
    const relPath = path.join('vault', 'receipts', ym, `${receiptId.slice(0, 8)}-${cleanBaseName}`);
    const writtenFullPath = resolvedFilesDir ? path.join(resolvedFilesDir, relPath) : null;

    if (writtenFullPath) {
      fs.mkdirSync(path.dirname(writtenFullPath), { recursive: true });
      fs.writeFileSync(writtenFullPath, buf);
    }

    const manualTotal = total !== null && total !== undefined && total !== '' ? Number(total) : null;
    let resolvedMerchant = hasManualMerchant ? merchant.trim() : '';
    let resolvedTotal = manualTotal;
    let resolvedCategory = hasManualCategory ? category.trim() : 'compras';
    let resolvedDate = receiptDate;
    let visionExtracted = false;
    let visionModelUsed = 'deterministic';
    let visionError = null;
    let pdfTextExtracted = false;
    let extractedPdfText = '';
    let visionItems = [];
    const warnings = [];

    if (isPdf) {
      const pdfMeta = extractPdfDeterministicMetadata(buf);
      pdfTextExtracted = Boolean(pdfMeta.text);
      extractedPdfText = pdfMeta.text;
      if (resolvedTotal === null && pdfMeta.total !== null) resolvedTotal = pdfMeta.total;
      if (!hasManualDate && pdfMeta.date) {
        const minDate = addDays(refToday, -365);
        const check = isValidCivilDateInRange(pdfMeta.date, minDate, refToday);
        if (check.ok) resolvedDate = pdfMeta.date;
      }
    } else if (analyzeWithVision && ollamaRuntimeService?.getConfig?.()?.endpoint && typeof ollamaRuntimeService?.chat === 'function') {
      try {
        const router = readModelRouter();
        const visionModel = router.vision || ollamaRuntimeService.getConfig().model || 'gemma4:e4b';
        visionModelUsed = visionModel;
        const res = await ollamaRuntimeService.chat({
          model: visionModel,
          keepAlive: 0,
          messages: [
            {
              role: 'user',
              content:
                'Extrae los datos de este ticket o comprobante y responde ÚNICAMENTE JSON válido con formato {"merchant": string, "date": "YYYY-MM-DD", "subtotal": number|null, "tax": number|null, "tip": number|null, "total": number, "category": string, "items": string[]}. Nota: "total" debe ser el importe total pagado final.',
              images: [cleaned],
            },
          ],
        });
        const rawText = res?.message?.content || '';
        const jsonMatch = rawText.match(/\{[\s\S]*\}/);
        if (jsonMatch) {
          const parsed = JSON.parse(jsonMatch[0]);
          if (!hasManualMerchant && parsed.merchant) resolvedMerchant = String(parsed.merchant).trim();
          const parsedVisionTotal = Number.isFinite(Number(parsed.total)) ? Number(parsed.total) : null;
          if (manualTotal !== null && parsedVisionTotal !== null && Math.abs(manualTotal - parsedVisionTotal) > 0.01) {
            warnings.push(`El monto escrito a mano ($${manualTotal}) difiere del leído por IA ($${parsedVisionTotal}); se conservó tu monto manual.`);
          } else if (resolvedTotal === null && parsedVisionTotal !== null) {
            resolvedTotal = parsedVisionTotal;
          }
          const sub = Number(parsed.subtotal);
          const tax = Number(parsed.tax || 0);
          const tip = Number(parsed.tip || 0);
          if (Number.isFinite(sub) && sub > 0 && parsedVisionTotal > 0) {
            const sum = sub + (Number.isFinite(tax) ? tax : 0) + (Number.isFinite(tip) ? tip : 0);
            if (Math.abs(sum - parsedVisionTotal) > parsedVisionTotal * 0.02 + 1) {
              warnings.push(`Desglose por confirmar: subtotal+IVA+propina ($${sum.toFixed(2)}) no coincide con total ($${parsedVisionTotal}).`);
            }
          }
          if (!hasManualCategory && parsed.category) resolvedCategory = String(parsed.category).trim();
          if (!hasManualDate && parsed.date) {
            const minDate = addDays(refToday, -365);
            const dateCheck = isValidCivilDateInRange(String(parsed.date).trim(), minDate, refToday);
            if (dateCheck.ok) {
              resolvedDate = String(parsed.date).trim();
            } else {
              warnings.push(`Fecha leída por IA descartada por ${dateCheck.reason}; se conservó ${resolvedDate}.`);
            }
          }
          if (Array.isArray(parsed.items)) visionItems = parsed.items.slice(0, 20);
          visionExtracted = true;
        } else {
          visionError = 'No se pudo interpretar JSON desde el modelo de visión; se guardó el archivo.';
        }
      } catch (err) {
        visionError = `No se pudo leer con IA (${err?.message || 'error de visión'}); se conservó el archivo.`;
      } finally {
        if (typeof ollamaRuntimeService?.unloadLoadedModels === 'function') {
          await ollamaRuntimeService.unloadLoadedModels({ keepModel: null }).catch(() => {});
        }
      }
    }

    const amountDiscrepancyWarning = warnings.length > 0 ? warnings.join(' ') : null;

    let recordedTx = null;
    let actionRecord = null;
    let autoRecordSkippedReason = null;
    try {
      if (autoRecordExpense) {
        if (!(resolvedTotal > 0)) {
          autoRecordSkippedReason = 'No se registró el gasto en Finanzas porque no se detectó ni indicó un monto mayor a 0.';
        } else {
          const linked = linkReceiptExpenseTransaction({
            merchant: resolvedMerchant || cleanBaseName,
            total: resolvedTotal,
            category: resolvedCategory,
            date: resolvedDate,
            cleanBaseName,
            accountId,
            originMethod: visionExtracted ? 'vision_ocr' : 'vault_receipt',
            model: visionExtracted ? visionModelUsed : 'deterministic',
            visionTagged: visionExtracted && manualTotal === null,
          });
          if (!linked.recordedTx) {
            autoRecordSkippedReason = 'No se registró el gasto en Finanzas porque no hay una cuenta financiera activa.';
          } else {
            recordedTx = linked.recordedTx;
            actionRecord = linked.actionRecord;
          }
        }
      }

      const summaryContent = notes
        ? String(notes).trim()
        : visionItems.length
          ? `Conceptos: ${visionItems.join(', ')}`
          : extractedPdfText || cleanBaseName;

      const mem = memoryService.createMemory({
        information_type: 'FACT',
        summary: `Comprobante: ${resolvedMerchant || cleanBaseName}${resolvedTotal !== null ? ` ($${resolvedTotal})` : ''}`,
        content: summaryContent,
        sensitivity: 'PERSONAL',
        context: {
          origin: 'VAULT_RECEIPT',
          filename: cleanBaseName,
          ext,
          relativePath: relPath,
          sizeBytes: buf.length,
          sha256,
          merchant: resolvedMerchant || cleanBaseName,
          total: resolvedTotal,
          category: resolvedCategory,
          date: resolvedDate,
          notes: notes || '',
          visionExtracted,
          pdfTextExtracted,
          visionItems,
          recordedTxId: recordedTx?.id ?? null,
        },
      });

      return {
        id: mem.id,
        duplicate: false,
        sha256,
        filename: cleanBaseName,
        relativePath: relPath,
        sizeBytes: buf.length,
        merchant: resolvedMerchant || cleanBaseName,
        total: resolvedTotal,
        category: resolvedCategory,
        date: resolvedDate,
        visionExtracted,
        visionError,
        pdfTextExtracted,
        visionItems,
        amountDiscrepancyWarning,
        autoRecordSkippedReason,
        recordedTx,
        actionId: actionRecord?.actionId ?? null,
        undoSupported: Boolean(actionRecord?.undoSupported),
      };
    } catch (err) {
      if (writtenFullPath && fs.existsSync(writtenFullPath)) {
        try {
          fs.unlinkSync(writtenFullPath);
        } catch {
          // Mejor esfuerzo de limpieza
        }
      }
      throw err;
    }
  }

  function recordExpenseFromReceipt(receiptId, { accountId = null, amount = null, merchant = null, category = null } = {}) {
    const current = memoryService.getMemory(receiptId);
    if (current.context?.origin !== 'VAULT_RECEIPT') {
      throw new NexusError(ERROR_CODES.VALIDATION_ERROR, `El registro ${receiptId} no es un comprobante de la bóveda.`);
    }
    if (current.context?.recordedTxId) {
      throw new NexusError(ERROR_CODES.CONFLICT, 'Este comprobante ya está registrado en Finanzas.');
    }
    const resolvedTotal =
      amount !== null && amount !== undefined && amount !== ''
        ? Number(amount)
        : Number(current.context?.total);
    if (!Number.isFinite(resolvedTotal) || resolvedTotal <= 0) {
      throw new NexusError(ERROR_CODES.VALIDATION_ERROR, 'Indica un monto mayor a 0 para registrar el gasto del comprobante.', {
        field: 'amount',
      });
    }
    const resolvedMerchant =
      (typeof merchant === 'string' && merchant.trim()) || current.context?.merchant || current.context?.filename || 'Comprobante';
    const resolvedCategory =
      (typeof category === 'string' && category.trim()) || current.context?.category || 'compras';
    const resolvedDate = current.context?.date || todayDate();

    const { recordedTx, actionRecord } = linkReceiptExpenseTransaction({
      merchant: resolvedMerchant,
      total: resolvedTotal,
      category: resolvedCategory,
      date: resolvedDate,
      cleanBaseName: current.context?.filename || 'comprobante',
      accountId,
      originMethod: 'vault_receipt',
      model: 'deterministic',
    });
    if (!recordedTx) {
      throw new NexusError(ERROR_CODES.CONFLICT, 'Crea primero una cuenta financiera activa para registrar el gasto del comprobante.');
    }

    memoryService.updateMemory(
      receiptId,
      {
        summary: `Comprobante: ${resolvedMerchant} ($${resolvedTotal})`,
        context: {
          ...current.context,
          merchant: resolvedMerchant,
          total: resolvedTotal,
          category: resolvedCategory,
          recordedTxId: recordedTx.id,
        },
      },
      { reason: 'Gasto vinculado a Finanzas desde bóveda de tickets' }
    );

    return {
      receiptId,
      recordedTx,
      actionId: actionRecord?.actionId ?? null,
      undoSupported: Boolean(actionRecord?.undoSupported),
    };
  }

  const PURGE_TABLE_GROUPS = [
    ['conversaciones_ia', ['ai_authorizations', 'ai_operation_proposals', 'ai_tool_requests', 'ai_contexts', 'ai_messages', 'ai_conversations']],
    ['agenda_y_perfil', ['specialized_baseline_revisions', 'specialized_baseline_executions', 'specialized_weekly_baselines', 'specialized_commitment_payments', 'specialized_spaces_profile', 'planning_conflicts', 'planning_proposals', 'plan_items', 'plan_versions', 'plans', 'daily_reviews', 'observations', 'outcomes', 'work_sessions', 'executions', 'time_blocks', 'availability_windows', 'commitments', 'calendar_events']],
    ['habitos_y_rutinas', ['nl_routine_step_executions', 'nl_routine_executions', 'nl_routine_revisions', 'nl_routine_steps', 'nl_routines', 'nl_habit_occurrences', 'nl_habit_revisions', 'nl_habits']],
    ['metas_y_tareas', ['entity_dependencies', 'goal_activities', 'goal_tasks', 'goal_projects', 'goal_outcomes', 'activities', 'personal_tasks', 'personal_projects', 'goals']],
    ['finanzas', ['financial_commitments', 'reserves', 'budgets', 'financial_transactions', 'financial_accounts', 'replenishment_cycles', 'consumptions', 'inventory_movements', 'inventories', 'payments', 'purchase_items', 'purchases']],
    ['bienestar_y_memoria', ['mood_entries', 'important_dates', 'memory_revisions', 'memory_relations', 'memory_evidences', 'memory_records', 'evidences', 'adaptation_suggestions', 'adaptation_observations', 'proactive_interventions', 'domain_relations']],
    ['espacios_adicionales', ['space_entity_links', 'space_events', 'space_items']],
    ['sistema_y_auditoria', ['audit_records', 'system_events', 'stored_files', 'idempotency_keys', 'import_jobs', 'export_jobs', 'information_sources']],
    ['datos_heredados', ['routine_step_entries', 'routine_runs', 'routine_step_effects', 'routine_steps', 'routines', 'habit_entries', 'habits', 'events', 'tasks', 'projects', 'records']],
  ];

  function getPurgePreview() {
    const db = persistenceService?.getReadDatabase?.();
    if (!db) {
      throw new NexusError(ERROR_CODES.SERVICE_UNAVAILABLE, 'Base de datos no disponible para previsualizar limpieza.');
    }
    const existingTables = new Set(
      db
        .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
        .all()
        .map((r) => r.name)
    );
    const byCategory = {};
    let totalRows = 0;
    for (const [groupName, tables] of PURGE_TABLE_GROUPS) {
      let count = 0;
      for (const tbl of tables) {
        if (!existingTables.has(tbl)) continue;
        const row = db.prepare(`SELECT COUNT(*) AS cnt FROM ${tbl}`).get();
        count += Number(row?.cnt || 0);
      }
      byCategory[groupName] = count;
      totalRows += count;
    }
    return {
      totalRows,
      byCategory,
      preserved: ['ollama_config', 'ai_permissions', 'model_router', 'knowledge_libraries', 'products', 'backups'],
    };
  }

  function purgeTestData({ confirm = false, confirmationPhrase = '', confirmPhrase = '' } = {}) {
    if (confirm !== true) {
      throw new NexusError(
        ERROR_CODES.VALIDATION_ERROR,
        'Para borrar datos de prueba debes confirmar explícitamente (confirm: true).',
        { field: 'confirm' }
      );
    }
    const effectivePhrase = String(confirmationPhrase || confirmPhrase || '').trim();
    const prod = getProductionMode();
    if (prod.productionDataStarted && effectivePhrase !== 'BORRAR DATOS REALES') {
      throw new NexusError(
        ERROR_CODES.PERMISSION_DENIED,
        'Los datos reales están protegidos. Para vaciar todo debes escribir exactamente BORRAR DATOS REALES.',
        { statusCode: 403, field: 'confirmationPhrase' }
      );
    }

    let preBackup = null;
    if (backupService?.createBackup) {
      preBackup = backupService.createBackup({ reason: 'pre-purge-test-data' });
    }

    const db = persistenceService?.getDatabase?.();
    if (!db) {
      throw new NexusError(ERROR_CODES.SERVICE_UNAVAILABLE, 'Base de datos no disponible para limpiar datos de prueba.');
    }

    const existingTables = new Set(
      db
        .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
        .all()
        .map((r) => r.name)
    );

    const tablesToClear = PURGE_TABLE_GROUPS.flatMap(([, tbls]) => tbls);

    let clearedRows = 0;
    db.exec('BEGIN IMMEDIATE');
    try {
      for (const tbl of tablesToClear) {
        if (!existingTables.has(tbl)) continue;
        const info = db.prepare(`DELETE FROM ${tbl}`).run();
        clearedRows += Number(info?.changes || 0);
      }
      db.exec('COMMIT');
    } catch (err) {
      try {
        db.exec('ROLLBACK');
      } catch {
        // Ignorar si ya cerró
      }
      throw new NexusError(ERROR_CODES.PERSISTENCE_ERROR, `No se pudieron vaciar los datos de prueba: ${err.message}`);
    }

    let deletedVaultFiles = 0;
    if (resolvedFilesDir) {
      const vaultDir = path.join(resolvedFilesDir, 'vault');
      if (fs.existsSync(vaultDir)) {
        const countFiles = (dir) => {
          let n = 0;
          for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
            const p = path.join(dir, entry.name);
            n += entry.isDirectory() ? countFiles(p) : 1;
          }
          return n;
        };
        deletedVaultFiles = countFiles(vaultDir);
        fs.rmSync(vaultDir, { recursive: true, force: true });
      }
    }

    return {
      purged: true,
      clearedRows,
      deletedVaultFiles,
      backupCreated: preBackup ? { id: preBackup.id, created_at: preBackup.created_at } : null,
      preserved: ['ollama_config', 'ai_permissions', 'model_router', 'knowledge_libraries', 'products', 'backups'],
    };
  }

  return {
    getAiPermissions,
    updateAiPermissions,
    getModelRouter,
    updateModelRouter,
    listMorningReview,
    resolveMorningReview,
    globalSearch,
    listReceipts,
    saveReceipt,
    recordExpenseFromReceipt,
    getProductionMode,
    setProductionMode,
    getPurgePreview,
    purgeTestData,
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
