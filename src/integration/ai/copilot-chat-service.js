import { randomUUID } from 'node:crypto';
import { addDays } from '../../shared/clock.js';
import { detectCrisisSignal } from '../../shared/crisis-guard.js';
import { ERROR_CODES, NexusError } from '../../shared/errors.js';
import { deterministicFallbackExtract, validateAiProposal } from './copilot-proposal-bridge.js';

const COMPACT_TRANSLATOR_TOOL_NAMES = Object.freeze([
  'nexus_get_finance_summary',
  'nexus_get_dashboard_projects_goals',
  'nexus_get_dashboard_habits_mood',
  'nexus_get_master_calendar',
  'nexus_get_spaces_snapshot',
  'nexus_get_readiness_and_alerts',
  'nexus_get_productivity_profile',
  'nexus_list_tasks',
  'nexus_list_habits',
  'nexus_search_knowledge',
  'nexus_space_query',
  'nexus_space_summary',
]);

const AGENTIC_CHAT_TOOL_NAMES = Object.freeze([
  ...COMPACT_TRANSLATOR_TOOL_NAMES,
  'nexus_create_task',
  'nexus_toggle_task_status',
  'nexus_create_goal',
  'nexus_log_habit',
  'nexus_record_finance_transaction',
  'nexus_log_mood',
  'nexus_update_weight',
  'nexus_add_knowledge_entry',
  'nexus_capture_inbox',
  'nexus_add_space_record',
  'nexus_toggle_space_record',
  'nexus_add_important_date',
  'nexus_space_save',
  'nexus_space_log_event',
  'nexus_space_link',
  'nexus_morning_brief',
  'nexus_night_context',
  'nexus_night_record_reality',
  'nexus_night_record_checkin',
  'nexus_infer',
  'nexus_night_close',
  'nexus_mention_resolve',
  'nexus_night_record_meals',
  'nexus_week_draft',
  'nexus_week_draft_edit',
  'nexus_week_draft_constraint',
  'nexus_week_approve',
]);

const SATURDAY_PLAN_INTENT_RE = /\b(plan\s+semanal|planear\s+la\s+semana|revisi[oó]n\s+del\s+s[aá]bado|borrador\s+semanal|organizar\s+mi\s+semana)\b/i;

const TOOLS_BY_VIEW = Object.freeze({
  finance: ['nexus_get_finance_summary', 'nexus_get_unpaid_commitments', 'nexus_record_finance_transaction', 'nexus_create_goal', 'nexus_capture_inbox'],
  health: ['nexus_get_spaces_snapshot', 'nexus_get_readiness_and_alerts', 'nexus_update_weight', 'nexus_log_habit', 'nexus_create_task', 'nexus_add_knowledge_entry', 'nexus_space_query', 'nexus_space_save'],
  nutrition: ['nexus_get_spaces_snapshot', 'nexus_list_inventory_stock', 'nexus_search_knowledge', 'nexus_add_knowledge_entry', 'nexus_record_finance_transaction', 'nexus_capture_inbox'],
  mental: ['nexus_get_dashboard_habits_mood', 'nexus_log_mood', 'nexus_log_habit', 'nexus_add_knowledge_entry', 'nexus_capture_inbox'],
  growth: ['nexus_get_dashboard_projects_goals', 'nexus_get_productivity_profile', 'nexus_list_tasks', 'nexus_list_habits', 'nexus_create_task', 'nexus_toggle_task_status', 'nexus_create_goal', 'nexus_log_habit'],
  plan: ['nexus_get_master_calendar', 'nexus_get_spaces_snapshot', 'nexus_list_tasks', 'nexus_create_task', 'nexus_toggle_task_status', 'nexus_add_important_date'],
  learning: ['nexus_space_query', 'nexus_space_summary', 'nexus_space_save', 'nexus_space_log_event', 'nexus_space_link', 'nexus_add_space_record', 'nexus_search_knowledge', 'nexus_get_productivity_profile', 'nexus_add_knowledge_entry'],
  creative: ['nexus_space_query', 'nexus_space_summary', 'nexus_space_save', 'nexus_space_log_event', 'nexus_space_link', 'nexus_get_productivity_profile', 'nexus_list_tasks', 'nexus_create_task', 'nexus_capture_inbox'],
  home_logistics: ['nexus_space_query', 'nexus_space_summary', 'nexus_space_save', 'nexus_space_log_event', 'nexus_get_master_calendar', 'nexus_add_important_date', 'nexus_record_finance_transaction'],
  career: ['nexus_space_query', 'nexus_space_summary', 'nexus_space_save', 'nexus_space_log_event', 'nexus_get_dashboard_projects_goals', 'nexus_create_task'],
  social: ['nexus_space_query', 'nexus_space_summary', 'nexus_space_save', 'nexus_space_log_event', 'nexus_get_master_calendar', 'nexus_add_important_date', 'nexus_capture_inbox'],
  // Sesión nocturna (paso 9): contexto, registrar, inferir y cerrar
  morning: ['nexus_morning_brief', 'nexus_get_master_calendar'],
  week: ['nexus_week_draft', 'nexus_week_draft_edit', 'nexus_week_draft_constraint', 'nexus_week_approve'],
  night: ['nexus_night_context', 'nexus_night_record_reality', 'nexus_night_record_checkin', 'nexus_night_record_meals', 'nexus_infer', 'nexus_mention_resolve', 'nexus_night_close'],
  dashboard: ['nexus_get_finance_summary', 'nexus_get_dashboard_projects_goals', 'nexus_get_dashboard_habits_mood', 'nexus_get_master_calendar', 'nexus_create_task', 'nexus_log_habit', 'nexus_log_mood', 'nexus_record_finance_transaction', 'nexus_capture_inbox'],
});

function selectContextualToolNames(message = '', activeView = null) {
  const lower = String(message || '').toLowerCase();
  const chosen = new Set(['nexus_capture_inbox', 'nexus_create_task']);

  const addList = (arr) => {
    for (const item of arr || []) chosen.add(item);
  };

  if (activeView === 'morning' || /\b(buenos d[ií]as|resumen de (la|hoy)|qu[eé] tengo hoy|mi d[ií]a)\b/i.test(lower)) {
    addList(TOOLS_BY_VIEW.morning);
  }
  // Borrador semanal (paso 11a): revisar, mover, restringir y aprobar
  if (activeView === 'week' || /\b(borrador|semana|agenda|mueve|mu[eé]vel[ao]|apruebo|s[eé]llal[ao])\b/i.test(lower)) {
    addList(TOOLS_BY_VIEW.week);
  }
  // La noche va primero: si no, el recorte a 12 herramientas la dejaría fuera
  if (activeView === 'night' || /\b(noche|hoy|no fui|s[ií] fui|me doli|cerrar el d[ií]a|c[oó]mo me fue)\b/i.test(lower)) {
    addList(TOOLS_BY_VIEW.night);
  }
  if (activeView && TOOLS_BY_VIEW[activeView]) {
    addList(TOOLS_BY_VIEW[activeView]);
  }
  if (/\b(gast|pagu|dinero|saldo|ingreso|cobr|pesos|suscrip|finanz)\b/i.test(lower)) addList(TOOLS_BY_VIEW.finance);
  if (/\b(peso|kg|kilos|ejercic|entren|salud|sue[nñ]o)\b/i.test(lower)) addList(TOOLS_BY_VIEW.health);
  if (/\b(comid|receta|despensa|nutri|alimento|calor)\b/i.test(lower)) addList(TOOLS_BY_VIEW.nutrition);
  if (/\b(anim|ánim|estr[eé]s|ansied|mental|emoci)\b/i.test(lower)) addList(TOOLS_BY_VIEW.mental);
  if (/(?:\b(aprender|aprendizaje|curso|libro|temario|bibliotec|estudio)\b|\bc\+\+)/i.test(lower)) addList(TOOLS_BY_VIEW.learning);
  if (/\b(canci|m[uú]sica|video|idea|creativ|guion|contenido)\b/i.test(lower)) addList(TOOLS_BY_VIEW.creative);
  if (/\b(hogar|casa|p[oó]liza|veh[ií]culo|tr[aá]mite)\b/i.test(lower)) addList(TOOLS_BY_VIEW.home_logistics);
  if (/\b(trabajo|empleo|junta|minuta|cliente|vacante)\b/i.test(lower)) addList(TOOLS_BY_VIEW.career);
  if (/\b(amigo|familia|pel[ií]cula|serie|viaje|ocio)\b/i.test(lower)) addList(TOOLS_BY_VIEW.social);
  if (/\b(meta|objetiv|tarea|h[aá]bito|proyect)\b/i.test(lower)) addList(TOOLS_BY_VIEW.growth);
  if (/\b(cumplea|fecha|calendario|aniversario|renova)\b/i.test(lower)) addList(TOOLS_BY_VIEW.plan);

  if (chosen.size <= 3) {
    addList(TOOLS_BY_VIEW.dashboard);
  }
  return [...chosen].slice(0, 12);
}

const FAST_PARSER_AMBIGUOUS_RE =
  /(?:^\s*(?:[¿]|si\b|no\b|creo\b|crees\b|cu[aá]nto\b|tal\s+vez\b|quiz[aá]s?\b)|[?]\s*$|\b(?:si\s+no\s+me\s+equivoco|creo\s+que|tal\s+vez|quiz[aá]s?|supongo|ayer|anoche|antier|anteayer|mes\s+pasado|semana\s+pasada|lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bado|domingo|usd|d[oó]lares|eur|euros|gbp|libras)\b|\b\d+\.\d{3}\b)/i;

async function tryFastDeterministicCommand({ message, mcpServer, conversationId }) {
  if (!mcpServer) return null;
  const trimmed = String(message || '').trim();
  if (!trimmed || trimmed.length > 140) return null;
  if (FAST_PARSER_AMBIGUOUS_RE.test(trimmed)) return null;

  // 1. Peso rápido: "peso 78.5" o "mi peso es 78.5 kg"
  const weightMatch = trimmed.match(/^(?:peso|mi\s+peso\s+es(?:\s+de)?|peso\s+actual)\s+(\d+(?:\.\d+)?)\s*(?:kg|kilos?)?\.?$/i);
  if (weightMatch) {
    const kg = Number(weightMatch[1]);
    if (kg >= 30 && kg <= 300) {
      const res = await mcpServer.callTool('nexus_update_weight', { currentWeightKg: kg }, { conversationId, origin: 'fast_parser', model: 'deterministic' });
      return {
        reply: `Peso registrado al instante (${kg} kg) sin necesidad de cargar el modelo de IA.`,
        action: { actionId: res.actionId, toolName: res.toolName, summary: res.summary, undoSupported: res.undoSupported },
      };
    }
  }

  // 2. Gasto rápido: "gasté 180 en comida" / "pagué $1,250 en renta"
  const expMatch = trimmed.match(/^(gast[eé]|pagu[eé]|compr[eé])\s+(\$)?(\d{1,3}(?:,\d{3})+|\d+(?:\.\d{1,2})?)\s+(pesos\s+|mxn\s+)?en\s+([^,.;\n]{2,50})\.?$/i);
  if (expMatch && !/\by\b/i.test(expMatch[5])) {
    const verb = expMatch[1].toLowerCase();
    const hasCurrencyMarker = Boolean(expMatch[2] || expMatch[4]);
    const amount = Number(String(expMatch[3]).replace(/,/g, ''));
    const item = expMatch[5].trim();
    if (verb.startsWith('compr') && !hasCurrencyMarker && Number.isInteger(amount) && amount < 10) {
      return null;
    }
    if (amount > 0) {
      const res = await mcpServer.callTool(
        'nexus_record_finance_transaction',
        { kind: 'expense', amount, category: item.toLowerCase(), description: item },
        { conversationId, origin: 'fast_parser', model: 'deterministic' }
      );
      return {
        reply: `Gasto registrado al instante ($${amount} en ${item}).`,
        action: { actionId: res.actionId, toolName: res.toolName, summary: res.summary, undoSupported: res.undoSupported },
      };
    }
  }

  // 3. Ingreso rápido: "recibí 2500 de nómina"
  const incMatch = trimmed.match(/^(?:recib[ií]|cobr[eé]|ingres[eé])\s+\$?(\d{1,3}(?:,\d{3})+|\d+(?:\.\d{1,2})?)\s+(?:pesos\s+|mxn\s+)?(?:de|por|en)\s+([^,.;\n]{2,50})\.?$/i);
  if (incMatch && !/\by\b/i.test(incMatch[2])) {
    const amount = Number(String(incMatch[1]).replace(/,/g, ''));
    const item = incMatch[2].trim();
    if (amount > 0) {
      const res = await mcpServer.callTool(
        'nexus_record_finance_transaction',
        { kind: 'income', amount, category: 'ingreso', description: item },
        { conversationId, origin: 'fast_parser', model: 'deterministic' }
      );
      return {
        reply: `Ingreso registrado al instante ($${amount} por ${item}).`,
        action: { actionId: res.actionId, toolName: res.toolName, summary: res.summary, undoSupported: res.undoSupported },
      };
    }
  }

  // 4. Captura explícita en Inbox: "captura en inbox: comprar filtros"
  const inboxMatch = trimmed.match(/^(?:captura(?:\s+en\s+inbox)?|anota(?:\s+en\s+inbox)?|inbox)\s*:\s*(.+)$/i);
  if (inboxMatch) {
    const res = await mcpServer.callTool('nexus_capture_inbox', { content: inboxMatch[1].trim() }, { conversationId, origin: 'fast_parser', model: 'deterministic' });
    return {
      reply: `Capturado al instante en tu Bandeja de Entrada: "${inboxMatch[1].trim()}".`,
      action: { actionId: res.actionId, toolName: res.toolName, summary: res.summary, undoSupported: res.undoSupported },
    };
  }

  // 5. Tarea explícita con prefijo: "crea tarea: revisar aceite"
  const taskMatch = trimmed.match(/^(?:crea(?:r)?\s+tarea|nueva\s+tarea|agrega(?:r)?\s+tarea)\s*:\s*(.+)$/i);
  if (taskMatch) {
    const res = await mcpServer.callTool('nexus_create_task', { title: taskMatch[1].trim() }, { conversationId, origin: 'fast_parser', model: 'deterministic' });
    return {
      reply: `Tarea creada al instante: "${taskMatch[1].trim()}".`,
      action: { actionId: res.actionId, toolName: res.toolName, summary: res.summary, undoSupported: res.undoSupported },
    };
  }

  return null;
}

function buildDeterministicReply({
  message,
  snapshot,
  unpaidCommitments,
  projectsGoals,
  habitsMood,
  calendar,
  acceptedProposals,
  saturdayReview,
}) {
  const parts = [];
  const lower = message.toLowerCase();

  if (saturdayReview) {
    parts.push(
      'Generé un borrador determinista para la revisión semanal. **Requiere tu aprobación humana explícita** antes de sellarse como baseline inmutable.'
    );
    if (saturdayReview.briefingMarkdown) {
      parts.push(saturdayReview.briefingMarkdown);
    }
  }

  if (acceptedProposals.length > 0) {
    const summaryList = acceptedProposals.map((p) => `- \`${p.type}\`: ${JSON.stringify(p.payload)}`).join('\n');
    parts.push(
      `Detecté ${acceptedProposals.length} propuesta(s) estructurada(s) pendientes de tu confirmación humana (no se ha modificado SQLite automáticamente):\n${summaryList}`
    );
  }

  const asksFinance = /\b(finanz|dinero|saldo|cuenta|pago|pagos|suscrip|gasto|ingreso|presupuesto)\b/i.test(lower);
  const asksProjects = /\b(proyecto|proyectos|meta|metas|tarea|tareas|avance|pendiente|factib)\b/i.test(lower);
  const asksHabitsMood = /\b(h[aá]bito|habito|emoci|ánimo|animo|racha|fallo|estr[eé]s|energ[ií]a)\b/i.test(lower);
  const asksCalendar = /\b(calendario|cumplea[nñ]o|fecha|evento|agenda|mes|aniversario)\b/i.test(lower);
  const asksWeek = /\b(semana\s+actual|baseline|plan\s+activo)\b/i.test(lower);

  if (asksFinance) {
    const currencies = Object.values(projectsGoals.financeSummary?.currencies || {});
    const balText =
      currencies.length > 0
        ? currencies
            .map(
              (c) =>
                `${c.currency}: saldo calculado $${c.calculated_balance}, disponible $${c.available_money} (ingresos $${c.total_income} / gastos $${c.total_expense})`
            )
            .join('; ')
        : 'Sin cuentas financieras registradas en Finanzas.';
    const unpaidText =
      unpaidCommitments.length > 0
        ? `Pagos recurrentes pendientes (${unpaidCommitments.length}): ${unpaidCommitments.map((u) => `${u.commitmentName} ($${u.expectedAmount})`).join(', ')}.`
        : 'Sin pagos recurrentes vencidos pendientes en el periodo actual.';
    parts.push(`**Finanzas y Compromisos:** ${balText} ${unpaidText}`);
  }

  if (asksProjects) {
    const s = projectsGoals.summary;
    const projLines = projectsGoals.projects
      .slice(0, 5)
      .map(
        (p) =>
          `- ${p.name}: ${p.completed_tasks}/${p.total_active_tasks} tareas (${p.task_completion_ratio !== null ? Math.round(p.task_completion_ratio * 100) : 0}%)`
      )
      .join('\n');
    const feasNote = projectsGoals.feasibility
      ? (projectsGoals.feasibility.feasible
          ? 'Factibilidad de metas: sin colisiones.'
          : `Conflictos de factibilidad detectados: ${projectsGoals.feasibility.conflicts.length}.`)
      : '';
    parts.push(
      `**Proyectos y Metas:** ${s.activeGoals} metas activas, ${s.activeProjects} proyectos activos, ${s.pendingTasks} tareas pendientes, ${s.completedTasks} completadas. ${feasNote}${projLines ? `\n${projLines}` : ''}`
    );
  }

  if (asksHabitsMood) {
    const ms = habitsMood.moodSummary;
    const avgText = ms.entriesCount > 0
      ? `Promedio emocional (7d): ánimo ${ms.averageMood}/5, energía ${ms.averageEnergy}/5, estrés ${ms.averageStress}/5 (${ms.entriesCount} registros).`
      : 'Sin registros emocionales en los últimos 7 días.';
    const habText = habitsMood.habitsSummary.length > 0
      ? habitsMood.habitsSummary
          .slice(0, 5)
          .map(
            (h) =>
              `- ${h.name}: racha actual ${h.currentStreak}d, mejor ${h.bestStreak}d, fallos recientes ${h.recentFailures.length}`
          )
          .join('\n')
      : 'Sin hábitos activos registrados.';
    parts.push(`**Hábitos y Bienestar:** ${avgText}\n${habText}`);
  }

  if (asksCalendar) {
    const impDates = calendar.items.filter((i) => i.type === 'important_date');
    const events = calendar.items.filter((i) => i.type === 'calendar_event');
    const impText =
      impDates.length > 0
        ? impDates
            .map(
              (d) =>
                `${d.date}: ${d.title}${d.metadata?.turnsAge !== undefined ? ` (${d.metadata.turnsAge} años)` : ''}`
            )
            .join('; ')
        : 'Sin fechas importantes este mes.';
    const evText =
      events.length > 0
        ? events.map((e) => `${e.date} ${e.metadata?.startTime ?? ''}: ${e.title}`).join('; ')
        : 'Sin eventos de calendario este mes.';
    parts.push(`**Calendario Maestro (${calendar.year}-${String(calendar.month).padStart(2, '0')}):** Fechas importantes: ${impText} Eventos: ${evText}`);
  }

  if (asksWeek) {
    const latestBaseline = Object.values(snapshot.baselines || {})
      .sort((a, b) => String(b.plan?.weekStartDate || '').localeCompare(String(a.plan?.weekStartDate || '')))[0];
    if (latestBaseline) {
      parts.push(
        `**Semana Activa:** Baseline \`${latestBaseline.baselineId}\` (inicio ${latestBaseline.plan?.weekStartDate}, hash \`${String(latestBaseline.integrityHash || '').slice(0, 12)}...\`).`
      );
    } else {
      parts.push('**Semana Activa:** No hay ninguna baseline semanal sellada todavía.');
    }
  }

  if (parts.length === 0) {
    const s = projectsGoals.summary;
    const profileMsg = snapshot.profile
      ? `Perfil activo (${snapshot.profile.biometrics.currentWeightKg} kg).`
      : 'Perfil personal aún sin inicializar en Espacios.';
    parts.push(
      `Pulso local: ${profileMsg} ${s.pendingTasks} tareas pendientes, ${unpaidCommitments.length} pago(s) pendiente(s), ${calendar.totalItems} elementos en el calendario del mes. Puedes consultar finanzas, proyectos/metas, hábitos/emociones, calendario o pedir "planear la semana".`
    );
  }

  return parts.join('\n\n');
}

async function tryLegacyOllamaReply({ endpoint, model, message, recentMessages, contextSummary }) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: model || 'qwen2.5:7b',
        stream: false,
        format: 'json',
        prompt: JSON.stringify({
          instruction: 'Eres el traductor de Nexus Lunar. Responde en español de forma breve, precisa y sin inventar datos. Devuelve JSON {"reply": "..."}.',
          contextSummary,
          recentMessages: recentMessages.slice(-6).map((m) => ({ role: m.role, content: m.content })),
          userMessage: message,
        }),
      }),
      signal: controller.signal,
    });
    if (!response.ok) return null;
    const data = await response.json();
    const parsed = typeof data?.response === 'string' ? JSON.parse(data.response) : data;
    if (typeof parsed?.reply === 'string' && parsed.reply.trim()) {
      return parsed.reply.trim();
    }
    return null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function serializeProposalRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    conversationId: row.conversation_id ?? null,
    requestId: row.request_id ?? null,
    type: row.operation_type,
    payload: row.proposed_changes,
    rationale: row.explanation || null,
    authorizationStatus: row.authorization_status,
    status: row.authorization_status === 'PROPOSED' ? 'pending_human_approval' : row.authorization_status.toLowerCase(),
    requiresHumanConfirmation: true,
    canAutoExecute: false,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function createCopilotChatService({
  aiConversationService,
  copilotBridge,
  dashboardAggregatorService,
  specializedSpacesService,
  prepareSaturdayReviewFn = null,
  clock,
  ollamaConfig = null,
  ollamaRuntimeService = null,
  aiRepository = null,
  executeOperationAsync = null,
  getMcpServer = null,
}) {
  const todayDate = () => (clock ? clock.todayDate() : new Date().toISOString().slice(0, 10));
  const nowIso = () => (clock ? clock.nowIso() : new Date().toISOString());

  async function runDispatch(operationType, payload = {}, actor = { actor_type: 'USER', actor_id: 'user' }) {
    if (typeof executeOperationAsync !== 'function') {
      throw new NexusError(ERROR_CODES.SERVICE_UNAVAILABLE, 'Dispatcher de operaciones no conectado en CopilotChatService.');
    }
    const resp = await executeOperationAsync({
      operation_type: operationType,
      payload,
      source: actor,
    });
    if (!resp.success) {
      const err = resp.errors?.[0];
      throw new NexusError(
        err?.code ?? ERROR_CODES.OPERATION_FAILED,
        err?.description ?? `Fallo al ejecutar ${operationType}.`,
        { statusCode: resp.metadata?.status_code ?? 400, details: err }
      );
    }
    return resp.result;
  }

  function persistProposal(proposal, conversationId = null) {
    if (!aiRepository?.insertProposal) {
      return { ...proposal, id: proposal.id ?? randomUUID(), conversationId };
    }
    const now = nowIso();
    let requestId = null;
    if (conversationId && aiRepository.insertToolRequest) {
      const reqRow = aiRepository.insertToolRequest({
        id: randomUUID(),
        conversation_id: conversationId,
        tool_name: 'copilot.proposals.draft',
        input: { type: proposal.type },
        requested_at: now,
        status: 'EXECUTED',
      });
      requestId = reqRow.id;
    }
    const row = aiRepository.insertProposal({
      id: randomUUID(),
      request_id: requestId,
      operation_type: proposal.type,
      target_entity: 'copilot_proposal',
      proposed_changes: proposal.payload,
      explanation: proposal.rationale ?? '',
      authorization_status: 'PROPOSED',
      created_at: now,
      updated_at: now,
    });
    return {
      ...serializeProposalRow({ ...row, conversation_id: conversationId }),
      confidence: proposal.confidence ?? null,
    };
  }

  async function tryRuntimeTranslatorReply({
    message,
    recentMessages,
    contextSummary,
    deterministicReply,
    conversationId = null,
    activeView = null,
  }) {
    if (!ollamaRuntimeService) return null;
    const cfg = ollamaRuntimeService.getConfig();
    if (!cfg.endpoint) return null;

    const mcpServer = typeof getMcpServer === 'function' ? getMcpServer() : null;
    const filteredToolNames = selectContextualToolNames(message, activeView);
    const availableTools = mcpServer
      ? typeof mcpServer.listAgenticToolsForOllama === 'function'
        ? mcpServer.listAgenticToolsForOllama({ names: filteredToolNames })
        : mcpServer.listReadOnlyToolsForOllama({ names: COMPACT_TRANSLATOR_TOOL_NAMES })
      : [];
    const allowedToolNames = new Set(availableTools.map((t) => t.function.name));

    const systemPrompt = [
      'Eres el Asistente Agéntico local de Nexus Lunar, un segundo cerebro y centro operativo personal.',
      'Tu rol es conversar de forma natural con el usuario y ejecutar acciones reales sobre sus Espacios de Vida usando herramientas MCP.',
      'Reglas estrictas:',
      '1. Responde en español, claro, humano y conciso.',
      '2. Nunca inventes cifras, fechas, pagos ni estados: consúltalos con herramientas cuando los necesites.',
      '3. Cuando el usuario pida crear o marcar tareas, hábitos, gastos/ingresos, estado emocional, peso, fechas importantes, registros en espacios, Inbox o fichas en bibliotecas, INVOCA la herramienta de escritura correspondiente directamente (todas quedan auditadas con opción de Deshacer para el usuario).',
      '4. Acciones destructivas (borrar registros permanentemente o sellar la agenda semanal) siguen requiriendo confirmación explícita humana.',
      '5. Bibliotecas de Conocimiento: distingue Catálogos Grandes (libraryKind: "catalog_large" para alimentos, recetas o ejercicios) y Guías Cortas (libraryKind: "guide_short" para reglas y recomendaciones) mediante nexus_add_knowledge_entry.',
    ].join('\n');

    const baseMessages = [
      { role: 'system', content: systemPrompt },
      ...recentMessages.slice(-6).map((m) => ({
        role: m.role === 'USER' ? 'user' : 'assistant',
        content: m.content,
      })),
      {
        role: 'user',
        content: JSON.stringify({
          userMessage: message,
          contextSummary,
          deterministicSynthesis: deterministicReply,
        }),
      },
    ];

    let lastError = null;
    const messages = [...baseMessages];
    const executedActions = [];

    try {
      for (let round = 0; round < 4; round += 1) {
        const chatRes = await ollamaRuntimeService.chat({
          messages,
          tools: availableTools,
        });
        const assistantMsg = chatRes?.message;
        const toolCalls = Array.isArray(assistantMsg?.tool_calls) ? assistantMsg.tool_calls : [];

        if (toolCalls.length > 0 && mcpServer) {
          messages.push({
            role: 'assistant',
            content: assistantMsg.content ?? '',
            tool_calls: toolCalls,
          });
          for (const call of toolCalls) {
            const toolName = call?.function?.name;
            const rawArgs = call?.function?.arguments;
            const parsedArgs =
              typeof rawArgs === 'string'
                ? JSON.parse(rawArgs || '{}')
                : (rawArgs && typeof rawArgs === 'object' ? rawArgs : {});

            if (!allowedToolNames.has(toolName)) {
              messages.push({
                role: 'tool',
                content: JSON.stringify({ error: `Herramienta '${toolName}' no autorizada en el asistente.` }),
              });
              continue;
            }
            try {
              const toolResult = await mcpServer.callTool(toolName, parsedArgs, {
                conversationId,
                // S-4: la frase de aprobación se busca en el mensaje real del usuario
                userMessage: message,
                origin: 'ollama',
                model: cfg.model || null,
              });
              if (toolResult?.executed === true) {
                executedActions.push({
                  actionId: toolResult.actionId ?? null,
                  toolName,
                  summary: toolResult.summary || `Acción ejecutada: ${toolName}`,
                  undoSupported: Boolean(toolResult.undoSupported),
                });
              }
              messages.push({
                role: 'tool',
                content: JSON.stringify(toolResult),
              });
            } catch (toolErr) {
              messages.push({
                role: 'tool',
                content: JSON.stringify({ error: toolErr?.message || `Error al ejecutar ${toolName}` }),
              });
            }
          }
          continue;
        }

        if (typeof assistantMsg?.content === 'string' && assistantMsg.content.trim()) {
          return { reply: assistantMsg.content.trim(), model: cfg.model, error: null, executedActions };
        }
        break;
      }
    } catch (err) {
      lastError = err?.message || 'Error en /api/chat con herramientas';
      // Reintento directo sin herramientas cuando el modelo no soporta tool-calling o falló la llamada con tools
      if (/OLLAMA_HTTP_400|does not support tools|tool/i.test(lastError)) {
        try {
          const directRes = await ollamaRuntimeService.chat({
            messages: baseMessages,
            tools: [],
          });
          const directText = directRes?.message?.content;
          if (typeof directText === 'string' && directText.trim()) {
            return { reply: directText.trim(), model: cfg.model, error: null, executedActions };
          }
        } catch (retryErr) {
          lastError = retryErr?.message || lastError;
        }
      }
    }

    // Fallback final a /api/generate solo si el error no fue un abort por timeout ya agotado
    if (!lastError || !/abort/i.test(lastError)) {
      try {
        const jsonOut = await ollamaRuntimeService.generateJson({
          prompt: JSON.stringify({
            instruction: 'Eres el traductor de Nexus Lunar. Responde en español de forma breve, precisa y sin inventar datos. Devuelve JSON {"reply": "..."}.',
            contextSummary,
            deterministicSynthesis: deterministicReply,
            recentMessages: recentMessages.slice(-6).map((m) => ({ role: m.role, content: m.content })),
            userMessage: message,
          }),
        });
        if (typeof jsonOut?.reply === 'string' && jsonOut.reply.trim()) {
          return { reply: jsonOut.reply.trim(), model: cfg.model, error: null, executedActions };
        }
      } catch (genErr) {
        lastError = genErr?.message || lastError;
      }
    }

    return {
      reply: executedActions.length > 0
        ? `Acciones realizadas:\n${executedActions.map((a) => `- ${a.summary}`).join('\n')}`
        : null,
      model: cfg.model,
      error: lastError || 'El modelo no devolvió respuesta.',
      executedActions,
    };
  }

  return {
    listConversations(filters = {}) {
      return aiConversationService.listConversations(filters);
    },

    getConversationMessages(conversationId) {
      return aiConversationService.getConversationMessages(conversationId);
    },

    getOrCreateDailyConversation({ referenceDate = null } = {}) {
      const refDate = referenceDate || todayDate();
      const contextRef = `daily:${refDate}`;
      const existing = aiConversationService
        .listConversations({})
        .find((c) => c.conversation_type === 'COPILOT_DAILY' && c.context_reference === contextRef);
      if (existing) {
        return {
          created: false,
          referenceDate: refDate,
          conversation: existing,
          messages: aiConversationService.getConversationMessages(existing.id),
        };
      }
      const createdConv = aiConversationService.createConversation({
        conversation_type: 'COPILOT_DAILY',
        context_reference: contextRef,
      });
      return {
        created: true,
        referenceDate: refDate,
        conversation: createdConv,
        messages: [],
      };
    },

    async summarizeDailyConversation({ conversationId = null, referenceDate = null } = {}) {
      const refDate = referenceDate || todayDate();
      let conv = null;
      if (conversationId) {
        conv = aiConversationService.getConversation(conversationId);
      } else {
        conv = this.getOrCreateDailyConversation({ referenceDate: refDate }).conversation;
      }

      const messages = aiConversationService.getConversationMessages(conv.id) || [];
      const userMsgs = messages.filter((m) => m.role === 'USER');
      const assistantMsgs = messages.filter((m) => m.role === 'ASSISTANT');
      const habitsMood = dashboardAggregatorService.getHabitsAndMoodDashboard({
        from: refDate,
        to: refDate,
      });
      const projectsGoals = dashboardAggregatorService.getProjectsAndGoalsDashboard({
        referenceDate: refDate,
      });

      const topics = userMsgs
        .slice(-6)
        .map((m) => String(m.content || '').trim().replace(/\s+/g, ' ').slice(0, 120));
      const moodSum = habitsMood?.moodSummary || {};
      const moodNote =
        moodSum.averageMood !== null && moodSum.averageMood !== undefined
          ? `Ánimo ${moodSum.averageMood}/5 · Energía ${moodSum.averageEnergy}/5 · Estrés ${moodSum.averageStress}/5`
          : 'Sin check-in emocional registrado hoy';
      const pendingTasks = projectsGoals?.summary?.pendingTasks ?? 0;

      const summaryLines = [
        `Cierre diario ${refDate}`,
        `Interacciones: ${userMsgs.length} mensaje(s) del usuario y ${assistantMsgs.length} respuesta(s).`,
        `Estado emocional: ${moodNote}. Tareas pendientes: ${pendingTasks}.`,
        topics.length > 0 ? `Temas tratados: ${topics.map((t) => `"${t}"`).join(' | ')}` : 'Sin notas de chat capturadas en el hilo.',
      ];
      const summaryText = summaryLines.join('\n');

      const memoryRecord = await runDispatch('memory.create', {
        information_type: 'INFERENCE',
        source_type: 'SYSTEM',
        summary: `Cierre diario ${refDate}`,
        content: summaryText,
        sensitivity: 'PERSONAL',
        context: {
          origin: 'DAILY_CLOSE',
          referenceDate: refDate,
          conversationId: conv.id,
          userMessagesCount: userMsgs.length,
        },
      });

      const assistantMessage = aiConversationService.appendMessage(conv.id, {
        role: 'ASSISTANT',
        content: `🌙 **Cierre del día (${refDate}) guardado en Memoria.**\n${summaryLines.slice(1).join('\n')}`,
        metadata: {
          mode: 'deterministic_local',
          dailyClose: true,
          memoryId: memoryRecord?.id ?? null,
        },
      });

      return {
        referenceDate: refDate,
        conversationId: conv.id,
        memoryRecord,
        summary: summaryText,
        assistantMessage,
      };
    },

    createProposal({ proposal, conversationId = null } = {}) {
      const validated = validateAiProposal(proposal);
      if (!validated.valid) {
        throw new NexusError(ERROR_CODES.VALIDATION_ERROR, validated.reason, { field: 'proposal' });
      }
      return persistProposal(validated.proposal, conversationId);
    },

    listPendingProposals({ conversationId = null, status = 'PROPOSED' } = {}) {
      if (!aiRepository?.listProposals) return [];
      return aiRepository
        .listProposals({ status, conversationId: conversationId || null, limit: 100 })
        .map(serializeProposalRow);
    },

    async applyProposal(proposalId, { authorizedBy = 'user', baselineId = null } = {}) {
      if (!aiRepository?.findProposalById) {
        throw new NexusError(ERROR_CODES.SERVICE_UNAVAILABLE, 'Repositorio de propuestas no disponible.');
      }
      const row = aiRepository.findProposalById(proposalId);
      if (!row) {
        throw new NexusError(ERROR_CODES.NOT_FOUND, `Propuesta no encontrada: ${proposalId}`, { entity: 'AIProposal' });
      }
      if (row.authorization_status !== 'PROPOSED') {
        throw new NexusError(
          ERROR_CODES.CONFLICT,
          `La propuesta ${proposalId} ya está en estado ${row.authorization_status}.`,
          { entity: 'AIProposal' }
        );
      }

      const type = row.operation_type;
      const payload = row.proposed_changes ?? {};
      let executionResult = null;

      if (type === 'update_weight') {
        executionResult = await runDispatch('spaces.biometrics.update', {
          currentWeightKg: payload.currentWeightKg,
        });
      } else if (type === 'record_payment') {
        executionResult = await runDispatch('spaces.commitments.pay', payload);
      } else if (type === 'log_execution') {
        const targetBaselineId = payload.baselineId || baselineId;
        if (!targetBaselineId) {
          throw new NexusError(
            ERROR_CODES.VALIDATION_ERROR,
            'Se requiere baselineId para aplicar log_execution.',
            { field: 'baselineId' }
          );
        }
        executionResult = await runDispatch('week.execution.record', {
          ...payload,
          baselineId: targetBaselineId,
        });
      } else if (type === 'add_commitment') {
        const snapshot = specializedSpacesService.getSnapshot();
        if (!snapshot?.profile) {
          throw new NexusError(
            ERROR_CODES.CONFLICT,
            'Inicializa primero tu Perfil Personal en Espacios antes de agregar compromisos recurrentes.'
          );
        }
        const existing = Array.isArray(snapshot.profile.recurringCommitments)
          ? snapshot.profile.recurringCommitments
          : [];
        const dueDay = payload.dueDayOfMonth ?? payload.dueDay;
        const newCommitment = {
          name: payload.name.trim(),
          amount: Number(payload.amount),
          frequency: payload.frequency ?? 'monthly',
          ...(Number.isInteger(dueDay) ? { dueDayOfMonth: dueDay } : {}),
          ...(Number.isInteger(payload.dueMonth) ? { dueMonth: payload.dueMonth } : {}),
        };
        executionResult = await runDispatch('spaces.commitments.update', {
          recurringCommitments: [...existing, newCommitment],
        });
      } else if (type === 'propose_goal_adjustment') {
        const goals = await runDispatch('goals.list', {});
        const targetGoal = goals.find((g) => {
          if (payload.goalId && g.id === payload.goalId) return true;
          if (payload.goalTitle && g.name.trim().toLowerCase() === String(payload.goalTitle).trim().toLowerCase()) {
            return true;
          }
          return false;
        });
        if (!targetGoal) {
          throw new NexusError(
            ERROR_CODES.NOT_FOUND,
            `No se encontró la meta para ajustar (${payload.goalId || payload.goalTitle}).`,
            { entity: 'Goal' }
          );
        }

        const patch = { id: targetGoal.id };
        if (payload.targetDate) patch.target_date = payload.targetDate;
        if (payload.priority_id || payload.priority) patch.priority_id = payload.priority_id ?? payload.priority;
        if (typeof payload.description === 'string' && payload.description.trim()) {
          patch.description = payload.description.trim();
        } else if (typeof payload.notes === 'string' && payload.notes.trim()) {
          patch.description = targetGoal.description
            ? `${targetGoal.description} | Ajuste: ${payload.notes.trim()}`
            : payload.notes.trim();
        }

        const currentImpact = targetGoal.resourceImpact ?? { financial: null, time: null, health: null };
        const hasFinancialAdj = payload.periodicContribution !== undefined || payload.monthlySavingsTarget !== undefined;
        const hasTimeAdj = payload.weeklyHoursRequired !== undefined || payload.weeklyHours !== undefined;
        if (hasFinancialAdj || hasTimeAdj) {
          const nextImpact = {
            financial: currentImpact.financial ? { ...currentImpact.financial } : null,
            time: currentImpact.time ? { ...currentImpact.time } : null,
            health: currentImpact.health ? { ...currentImpact.health } : null,
          };
          if (hasFinancialAdj) {
            const biweeklyAmt =
              payload.periodicContribution !== undefined
                ? Number(payload.periodicContribution)
                : Number((Number(payload.monthlySavingsTarget) / 2).toFixed(2));
            nextImpact.financial = {
              ...(nextImpact.financial ?? { targetAmount: null, targetDate: null, currency: 'MXN', frequency: 'biweekly' }),
              periodicContribution: biweeklyAmt,
            };
          }
          if (hasTimeAdj) {
            nextImpact.time = {
              ...(nextImpact.time ?? { preferredWindows: [] }),
              weeklyHoursRequired: Number(payload.weeklyHoursRequired ?? payload.weeklyHours),
            };
          }
          patch.resourceImpact = nextImpact;
        }

        executionResult = await runDispatch('goals.update', patch);
      } else if (type === 'add_knowledge_entry') {
        const libs = await runDispatch('knowledge.libraries.list', {});
        const targetName = payload.libraryName.trim();
        let lib = (libs || []).find((l) => l.name.trim().toLowerCase() === targetName.toLowerCase());
        const libKind = payload.libraryKind === 'catalog_large' ? 'catalog_large' : 'guide_short';
        const libCategory = typeof payload.category === 'string' && payload.category.trim() ? payload.category.trim() : 'general';
        if (!lib) {
          lib = await runDispatch('knowledge.libraries.create', {
            name: targetName,
            category: `${libKind}:${libCategory}`,
            description:
              libKind === 'catalog_large'
                ? `Catálogo estructurado (${libCategory}) creado vía Copiloto`
                : `Biblioteca corta de guías (${libCategory}) creada vía Copiloto`,
          });
        }
        const docContent =
          typeof payload.content === 'string' && payload.content.trim()
            ? payload.content.trim()
            : JSON.stringify(payload.structuredData || {}, null, 2);
        executionResult = await runDispatch('knowledge.documents.create', {
          library_id: lib.id,
          title: payload.title.trim(),
          description: payload.rationale || `${libKind} (${libCategory})`,
          document_type: payload.structuredData ? 'JSON' : 'MARKDOWN',
          content: docContent,
          metadata: {
            libraryKind: libKind,
            category: libCategory,
            structuredData: payload.structuredData ?? null,
          },
        });
      } else {
        throw new NexusError(ERROR_CODES.VALIDATION_ERROR, `Tipo de propuesta no soportado: ${type}`);
      }

      const now = nowIso();
      aiRepository.insertAuthorization({
        id: randomUUID(),
        proposal_id: proposalId,
        authorization_type: 'EXPLICIT_USER',
        authorized_at: now,
        authorized_by: authorizedBy,
        expiration: null,
        scope: type,
      });
      aiRepository.updateProposalStatus(proposalId, 'EXECUTED', now);

      return {
        proposal: serializeProposalRow(aiRepository.findProposalById(proposalId)),
        result: executionResult,
      };
    },

    rejectProposal(proposalId) {
      if (!aiRepository?.findProposalById) {
        throw new NexusError(ERROR_CODES.SERVICE_UNAVAILABLE, 'Repositorio de propuestas no disponible.');
      }
      const row = aiRepository.findProposalById(proposalId);
      if (!row) {
        throw new NexusError(ERROR_CODES.NOT_FOUND, `Propuesta no encontrada: ${proposalId}`, { entity: 'AIProposal' });
      }
      if (row.authorization_status !== 'PROPOSED') {
        throw new NexusError(
          ERROR_CODES.CONFLICT,
          `La propuesta ${proposalId} ya está en estado ${row.authorization_status}.`,
          { entity: 'AIProposal' }
        );
      }
      aiRepository.updateProposalStatus(proposalId, 'REJECTED', nowIso());
      return serializeProposalRow(aiRepository.findProposalById(proposalId));
    },

    async sendMessage({
      conversationId = null,
      message,
      referenceDate = null,
      activeView = null,
      weeklyGroceryBudget = 1200,
      exerciseScheduleRequests = [],
    } = {}) {
      if (typeof message !== 'string' || !message.trim()) {
        throw new NexusError(ERROR_CODES.VALIDATION_ERROR, 'message es obligatorio en copilot.chat.send.', {
          field: 'message',
        });
      }

      const refDate = referenceDate || todayDate();
      const conv = conversationId
        ? aiConversationService.getConversation(conversationId)
        : aiConversationService.createConversation({ conversation_type: 'COPILOT_PERSISTENT' });

      const userMessage = aiConversationService.appendMessage(conv.id, {
        role: 'USER',
        content: message,
        metadata: { referenceDate: refDate, activeView },
      });

      // Guardia determinista prioritaria ante señales de crisis (P0-8: nunca delegar a LLM pequeño)
      const crisisAlert = detectCrisisSignal(message);
      if (crisisAlert) {
        const crisisMsg = aiConversationService.appendMessage(conv.id, {
          role: 'ASSISTANT',
          content: crisisAlert.message,
          metadata: {
            mode: 'deterministic_crisis_guard',
            crisisGuardTriggered: true,
            crisisAlert,
            aiAvailable: false,
            executedActions: [],
          },
        });
        return {
          conversationId: conv.id,
          mode: 'deterministic_crisis_guard',
          crisisGuardTriggered: true,
          crisisAlert,
          aiAvailable: false,
          model: null,
          aiError: null,
          durationMs: 0,
          executedActions: [],
          userMessage,
          assistantMessage: crisisMsg,
          acceptedProposals: [],
          rejectedProposals: [],
          saturdayReview: null,
        };
      }

      // Parser determinista rápido primero (resuelve acciones directas en milisegundos sin usar VRAM)
      const mcpServer = typeof getMcpServer === 'function' ? getMcpServer() : null;
      try {
        const fastRes = await tryFastDeterministicCommand({
          message,
          mcpServer,
          conversationId: conv.id,
        });
        if (fastRes) {
          const fastActions = fastRes.action ? [fastRes.action] : [];
          const fastAssistant = aiConversationService.appendMessage(conv.id, {
            role: 'ASSISTANT',
            content: fastRes.reply,
            metadata: {
              mode: 'deterministic_fast_parser',
              aiAvailable: false,
              model: null,
              durationMs: 1,
              executedActions: fastActions,
            },
          });
          return {
            conversationId: conv.id,
            mode: 'deterministic_fast_parser',
            aiAvailable: false,
            model: null,
            aiError: null,
            durationMs: 1,
            executedActions: fastActions,
            userMessage,
            assistantMessage: fastAssistant,
            acceptedProposals: [],
            rejectedProposals: [],
            saturdayReview: null,
          };
        }
      } catch {
        // Si falló el permiso o faltan cuentas (ej. read_only), continúa al flujo normal que lo explica al usuario
      }

      const snapshot = specializedSpacesService.getSnapshot();
      const unpaidCommitments = specializedSpacesService.detectUnpaidCommitments(refDate);
      const projectsGoals = dashboardAggregatorService.getProjectsAndGoalsDashboard({
        referenceDate: refDate,
      });
      const habitsMood = dashboardAggregatorService.getHabitsAndMoodDashboard({
        from: addDays(refDate, -6),
        to: refDate,
      });
      const [refYear, refMonth] = refDate.split('-').map(Number);
      const calendar = dashboardAggregatorService.getMasterCalendar({
        year: refYear,
        month: refMonth,
      });

      const compactContext = {
        referenceDate: refDate,
        activeView: activeView || null,
        hasProfile: Boolean(snapshot.profile),
        currentWeightKg: snapshot.profile?.biometrics?.currentWeightKg ?? null,
        unpaidCommitmentsCount: unpaidCommitments.length,
        projectsGoalsSummary: projectsGoals.summary,
        financeSummary: projectsGoals.financeSummary,
        moodSummary: habitsMood.moodSummary,
        calendarTotalItems: calendar.totalItems,
      };

      // Paso A — Propuestas estructuradas seguras (instantáneo en chat; /api/copilot/proposals usa copilotBridge completo)
      let acceptedProposals = [];
      let rejectedProposals = [];
      if (ollamaRuntimeService?.getConfig()?.endpoint) {
        acceptedProposals = deterministicFallbackExtract(message).map((p) => persistProposal(p, conv.id));
      } else {
        const proposalDraft = await copilotBridge.draftProposalsFromText({
          text: message,
          context: compactContext,
        });
        acceptedProposals = (proposalDraft.acceptedProposals ?? []).map((p) => persistProposal(p, conv.id));
        rejectedProposals = proposalDraft.rejectedProposals ?? [];
      }

      // Paso B — Detección de intención de Planificación Semanal / Sábado (nunca sella automáticamente)
      let saturdayReview = null;
      if (SATURDAY_PLAN_INTENT_RE.test(message) && snapshot.profile && typeof prepareSaturdayReviewFn === 'function') {
        saturdayReview = prepareSaturdayReviewFn({
          referenceDate: refDate,
          weeklyGroceryBudget,
          exerciseScheduleRequests,
        });
      }

      // Paso C — Respuesta determinista fundamentada + traductor Ollama/MCP opcional
      const deterministicReply = buildDeterministicReply({
        message,
        snapshot,
        unpaidCommitments,
        projectsGoals,
        habitsMood,
        calendar,
        acceptedProposals,
        saturdayReview,
      });

      let finalReply = deterministicReply;
      let mode = 'deterministic_local';
      let aiAvailable = false;
      let activeModel = null;
      let aiError = null;
      let durationMs = null;
      let executedActions = [];

      const recentMessages = aiConversationService.getConversationMessages(conv.id);
      const aiStartedAt = Date.now();
      const runtimeRes = await tryRuntimeTranslatorReply({
        message,
        recentMessages,
        contextSummary: compactContext,
        deterministicReply,
        conversationId: conv.id,
        activeView,
      });

      if (runtimeRes?.executedActions?.length) {
        executedActions = runtimeRes.executedActions;
      }

      if (runtimeRes?.reply) {
        finalReply = runtimeRes.reply;
        mode = 'ai_assisted';
        aiAvailable = true;
        activeModel = runtimeRes.model;
        durationMs = Date.now() - aiStartedAt;
      } else if (runtimeRes?.error) {
        aiError = runtimeRes.error;
        durationMs = Date.now() - aiStartedAt;
      } else if (ollamaConfig?.endpoint) {
        const legacyReply = await tryLegacyOllamaReply({
          endpoint: ollamaConfig.endpoint,
          model: ollamaConfig.model,
          message,
          recentMessages,
          contextSummary: compactContext,
        });
        if (legacyReply) {
          finalReply = legacyReply;
          mode = 'ai_assisted';
          aiAvailable = true;
          activeModel = ollamaConfig.model || 'qwen2.5:7b';
          durationMs = Date.now() - aiStartedAt;
        }
      }

      const assistantMessage = aiConversationService.appendMessage(conv.id, {
        role: 'ASSISTANT',
        content: finalReply,
        metadata: {
          mode,
          aiAvailable,
          model: activeModel,
          aiError,
          durationMs,
          executedActions,
          acceptedProposals,
          rejectedProposals,
          hasSaturdayReview: Boolean(saturdayReview),
        },
      });

      return {
        conversationId: conv.id,
        mode,
        aiAvailable,
        model: activeModel,
        aiError,
        durationMs,
        executedActions,
        userMessage,
        assistantMessage,
        acceptedProposals,
        rejectedProposals,
        saturdayReview,
      };
    },
  };
}
