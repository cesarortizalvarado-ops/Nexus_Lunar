import { createDriveBackupService } from '../application/system/drive-backup-service.js';
import { createPlanArchiveService } from '../application/system/plan-archive-service.js';
import { syncIgnoresDriveOnlyFolders } from '../application/system/drive-sync-guard.js';
import { createPiecePreferencesService } from '../application/personal/piece-preferences-service.js';
import { createWeekAutoBuildService } from '../application/planning/week-auto-build-service.js';
import { createConfig } from '../config.js';
import { addDays, createClock, dayOfWeekUtc } from '../shared/clock.js';
import { ERROR_CODES, NexusError } from '../shared/errors.js';
import { createEventService } from './event-service.js';
import { createAuditService } from './audit-service.js';
import { createModuleRegistryService } from './module-registry-service.js';
import { createSystemService } from './system-service.js';
import { createOperationDispatcher } from './operation-contract.js';
import { createOperationRegistry } from './operation-registry.js';

import { createPersistenceService } from '../infrastructure/persistence/persistence-service.js';
import { createTransactionService } from '../infrastructure/persistence/transaction-service.js';
import { createBackupService } from '../infrastructure/persistence/backup-service.js';
import { createMigrationService } from '../infrastructure/persistence/migration-service.js';
import { createRestoreService } from '../infrastructure/persistence/restore-service.js';
import { createStorageHealthService } from '../infrastructure/persistence/storage-health-service.js';
import { createFileStorageService } from '../infrastructure/persistence/file-storage-service.js';
import { createPreparedSecretStore } from '../infrastructure/security/secret-store-contract.js';
import { createSecurityPolicyService } from '../infrastructure/security/security-policy-service.js';

import { createSystemRepository } from '../infrastructure/repositories/system-repository.js';
import { createMemoryRepository } from '../infrastructure/repositories/memory-repository.js';
import { createPersonalRepository } from '../infrastructure/repositories/personal-repository.js';
import { createTimeRepository } from '../infrastructure/repositories/time-repository.js';
import { createExecutionRepository } from '../infrastructure/repositories/execution-repository.js';
import { createFinanceRepository } from '../infrastructure/repositories/finance-repository.js';
import { createInventoryRepository } from '../infrastructure/repositories/inventory-repository.js';
import { createKnowledgeRepository } from '../infrastructure/repositories/knowledge-repository.js';
import { createHabitRoutineRepository } from '../infrastructure/repositories/habit-routine-repository.js';
import { createPlanningRepository } from '../infrastructure/repositories/planning-repository.js';
import { createAdaptationRepository } from '../infrastructure/repositories/adaptation-repository.js';
import { createAIRepository } from '../infrastructure/repositories/ai-repository.js';
import { createSpecializedSpacesRepository } from '../infrastructure/repositories/specialized-spaces-repository.js';
import { createWellbeingRepository } from '../infrastructure/repositories/wellbeing-repository.js';
import { createStructuredSpacesRepository } from '../infrastructure/repositories/structured-spaces-repository.js';

import { createEntityReferenceResolver } from '../application/shared/entity-reference-resolver.js';
import { createRelationService } from '../application/shared/relation-service.js';
import { createSourceService } from '../application/memory/source-service.js';
import { createMemoryService } from '../application/memory/memory-service.js';
import { createMemoryContextService } from '../application/memory/memory-context-service.js';
import { createGoalService } from '../application/personal/goal-service.js';
import { createProjectService } from '../application/personal/project-service.js';
import { createTaskService } from '../application/personal/task-service.js';
import { createActivityService } from '../application/personal/activity-service.js';
import { createCalendarService, createCommitmentService, createAvailabilityService, createTimeBlockService } from '../application/time/time-services.js';
import { createExecutionService, createWorkSessionService, createOutcomeService, createObservationService } from '../application/execution/execution-services.js';
import { createFinancialAccountService, createFinancialTransactionService, createBudgetService, createReserveService, createFinancialCommitmentService } from '../application/finance/finance-services.js';
import { createProductService, createInventoryService, createPurchaseService, createPaymentService, createConsumptionService, createReplenishmentService } from '../application/inventory/inventory-services.js';
import { createLibraryService, createKnowledgeDocumentService, createImportService, createExportService } from '../application/knowledge/knowledge-services.js';
import { createKnowledgeLibraryService } from '../application/knowledge/knowledge-library-service.js';
import { createLibraryCatalogService } from '../application/knowledge/library-catalog-service.js';
import * as nexuslibFiles from '../infrastructure/knowledge/nexuslib-files.js';
import { createLibraryAuthoringService } from '../application/knowledge/library-authoring-service.js';
import { createKnowledgePiecesRepository } from '../infrastructure/repositories/knowledge-pieces-repository.js';
import { createDoctorService } from '../application/system/doctor-service.js';
import { createProactiveReadinessService } from '../application/system/proactive-readiness-service.js';
import { createSyncBundleService } from '../application/system/sync-bundle-service.js';
import { createEcosystemHubService } from '../application/system/ecosystem-hub-service.js';
import { createPendingConfirmationService } from '../application/system/pending-confirmation-service.js';
import { createPurgeService } from '../application/system/purge-service.js';
import { createStructuredSpacesService } from '../application/spaces/structured-spaces-service.js';
import { createHabitService } from '../application/habits/habit-service.js';
import { createRoutineService } from '../application/routines/routine-service.js';
import { createSpecializedSpacesService } from '../application/planning/specialized-spaces-service.js';
import { createWorkDefaultService } from '../application/spaces/work-default.js';
import { createSleepScheduleService } from '../application/spaces/sleep-schedule.js';
import { createNightTalkService } from '../application/spaces/night-talk.js';
import { createWellbeingService } from '../application/personal/wellbeing-service.js';
import { createDashboardAggregatorService } from '../application/dashboard/dashboard-aggregator-service.js';
import { createAdaptiveAnalysisService, createProactivityService } from '../application/adaptation/adaptation-services.js';
import { createAIProviderRegistry, createAIConversationService, createAIContextService, createAIToolService, createAIOperationService, createAIInteractionService } from '../integration/ai/ai-services.js';
import { createOllamaRuntimeService } from '../integration/ai/ollama-runtime-service.js';
import { createOllamaProcessManager } from '../integration/ai/ollama-process-manager.js';
import { createCopilotProposalBridge, formatWeekDraftBriefing } from '../integration/ai/copilot-proposal-bridge.js';
import { createCopilotChatService } from '../integration/ai/copilot-chat-service.js';
import { createLocalVoiceService } from '../integration/voice/local-voice-service.js';
import { createNexusMcpServer } from '../integration/mcp/nexus-mcp-server.js';
import { createCIOContractBridge } from '../integration/cio/cio-contract.js';
import { markdownAdapter, csvAdapter, jsonAdapter } from '../integration/importers/text-adapters.js';
import { xlsxAdapter } from '../integration/importers/xlsx-adapter.js';
import { createDatedActionsService } from '../application/planning/dated-actions-service.js';
import { periodBounds } from '../domain/planning/periods.js';
import { upcomingPayments } from '../domain/finance/upcoming-payments.js';
import { addDaysIso } from '../domain/planning/dated-actions.js';
import { createWeekSignalsService } from '../application/planning/week-signals-service.js';
import { createWeeklyHistoryRepository } from '../infrastructure/repositories/weekly-history-repository.js';
import { createFoodProductLinksRepository } from '../infrastructure/repositories/food-product-links-repository.js';
import { createExternalEventsRepository } from '../infrastructure/repositories/external-events-repository.js';
import { createFoodPriceService } from '../application/knowledge/food-price-service.js';
import { createLegacyNotesMigrationService } from '../application/system/legacy-notes-migration-service.js';
import { createExportPolicyService } from '../application/system/export-policy-service.js';
import { createBridgeService } from '../application/system/bridge-service.js';
import { createPayDue } from '../application/finance/pay-due.js';
import { createPanelsService } from '../application/system/panels-service.js';
import { createPeriodViewService } from '../application/planning/period-view-service.js';
import { createTicketPurchaseService } from '../application/inventory/ticket-purchase-service.js';
import { createPendingExpiryService } from '../application/system/pending-expiry-service.js';
import { createPlanScheduleService } from '../application/system/plan-schedule-service.js';
import { createPlanPublicationService } from '../application/system/plan-publication-service.js';
import { createPublishedPlansRepository } from '../infrastructure/repositories/published-plans-repository.js';
import { createBankImportService } from '../application/finance/bank-import-service.js';
import { createActivityImportService } from '../application/personal/activity-import-service.js';
import { createChecksService } from '../application/personal/checks-service.js';
import { createChecksRepository } from '../infrastructure/repositories/checks-repository.js';
import { createWeatherService } from '../application/system/weather-service.js';
import { createActionLogRepository } from '../infrastructure/repositories/action-log-repository.js';
import { createActionLogService } from '../application/system/action-log-service.js';
import { createNightSessionService } from '../application/planning/night-session-service.js';
import { createNightRepository } from '../infrastructure/repositories/night-repository.js';
import { createMorningBriefService } from '../application/planning/morning-brief-service.js';
import { createWeekInputsService } from '../application/planning/week-inputs-service.js';
import { createWeekDraftService } from '../application/planning/week-draft-service.js';
import { createWeekPlanRepository } from '../infrastructure/repositories/week-plan-repository.js';
import { currentOperationContext, runWithOperationContext } from './operation-context.js';

const MODULE_DEFS = Object.freeze([
  { id: 'persistence', name: 'Persistencia y Seguridad', dependencies: [], capabilities: ['sqlite', 'migrations', 'backups', 'audit', 'security_policy'] },
  { id: 'memory', name: 'Memoria Personal', dependencies: ['persistence'], capabilities: ['records', 'sources', 'evidences', 'revisions', 'context'] },
  { id: 'personal', name: 'Gestión Personal', dependencies: ['persistence', 'memory'], capabilities: ['goals', 'projects', 'tasks', 'activities', 'dependencies', 'relations'] },
  { id: 'time', name: 'Tiempo y Disponibilidad', dependencies: ['persistence', 'personal'], capabilities: ['events', 'commitments', 'availability', 'time_blocks'] },
  { id: 'execution', name: 'Ejecución y Seguimiento', dependencies: ['persistence', 'personal', 'time'], capabilities: ['executions', 'sessions', 'outcomes', 'observations'] },
  { id: 'finance', name: 'Finanzas Personales', dependencies: ['persistence', 'personal'], capabilities: ['accounts', 'transactions', 'budgets', 'reserves', 'commitments'] },
  { id: 'inventory', name: 'Compras e Inventario', dependencies: ['persistence', 'finance'], capabilities: ['products', 'purchases', 'payments', 'inventory', 'consumption', 'replenishment'] },
  { id: 'knowledge', name: 'Bibliotecas de Conocimiento', dependencies: ['persistence', 'memory'], capabilities: ['libraries', 'documents', 'import_md_csv_json', 'xlsx_contract'] },
  { id: 'habits', name: 'Hábitos', dependencies: ['persistence', 'personal'], capabilities: ['habits', 'occurrences', 'revisions', 'statistics'] },
  { id: 'routines', name: 'Rutinas', dependencies: ['persistence', 'personal', 'habits'], capabilities: ['routines', 'steps', 'executions', 'revisions'] },
  { id: 'planning', name: 'Planificación Determinista', dependencies: ['personal', 'time', 'execution', 'habits', 'routines'], capabilities: ['week_builder', 'week_draft', 'seal', 'night_session', 'morning_brief'] },
  { id: 'adaptation', name: 'Adaptación y Proactividad', dependencies: ['planning', 'execution', 'habits'], capabilities: ['patterns', 'suggestions', 'proactivity'] },
  { id: 'ai_prepared', name: 'Infraestructura IA Preparada', dependencies: ['persistence', 'memory', 'knowledge', 'planning'], optional: true, capabilities: ['contracts_only_no_llm'] },
]);

export function createNexusCore(configOverrides = {}) {
  const { autoInit = true, nowFn, fetchFn = null, runRclone = undefined, syncReady = syncIgnoresDriveOnlyFolders, ...rawConfig } = configOverrides;
  const cfg = createConfig(rawConfig);
  const clock = createClock({ timezone: cfg.timezone, nowFn });

  const persistenceService = createPersistenceService(cfg);
  const backupService = createBackupService({ config: cfg, persistenceService });
  const migrationService = createMigrationService({ persistenceService, backupService });
  const transactionService = createTransactionService(persistenceService);
  const systemRepository = createSystemRepository(persistenceService);
  const eventService = createEventService({ repository: systemRepository, clock });
  const auditService = createAuditService({ persistenceService, clock });
  const secretStore = createPreparedSecretStore();
  const securityPolicyService = createSecurityPolicyService({ config: cfg, auditService });
  const restoreService = createRestoreService({ config: cfg, persistenceService, backupService, migrationService, auditService });
  const storageHealthService = createStorageHealthService({ config: cfg, persistenceService, migrationService, backupService });
  const fileStorageService = createFileStorageService({ config: cfg, persistenceService });

  const moduleRegistry = createModuleRegistryService({ repository: systemRepository, eventService, clock });
  const systemService = createSystemService({ config: cfg, moduleRegistry, eventService, persistenceService, clock });
  // Bitácora con origen, deshacer y papelera (paso 8, F1.9)
  const actionLogService = createActionLogService({
    actionLogRepository: createActionLogRepository(persistenceService),
    auditService,
    transactionService,
    clock,
    currentOperationContext,
    // Paso 12: se leen al momento (los servicios se crean más abajo)
    getPolicyRules: () => {
      try {
        return knowledgeLibraryService?.getPiece?.('tabla.reglas_inferencia')?.filas?.[0] ?? null;
      } catch {
        return null;
      }
    },
  });
  auditService.addChangeObserver(actionLogService.onAuditChange);
  const dispatcher = createOperationDispatcher({
    actionLogger: actionLogService,
    securityPolicyService,
    idempotencyStore: systemRepository,
    auditService,
    eventService,
    moduleRegistry,
    transactionService,
    clock,
  });

  // Repositorios por dominio
  const memoryRepo = createMemoryRepository(persistenceService);
  const personalRepo = createPersonalRepository(persistenceService);
  const timeRepo = createTimeRepository(persistenceService);
  const execRepo = createExecutionRepository(persistenceService);
  const financeRepo = createFinanceRepository(persistenceService);
  const inventoryRepo = createInventoryRepository(persistenceService);
  const knowledgeRepo = createKnowledgeRepository(persistenceService);
  const habitRoutineRepo = createHabitRoutineRepository(persistenceService);
  const planningRepo = createPlanningRepository(persistenceService);
  const adaptationRepo = createAdaptationRepository(persistenceService);
  const aiRepo = createAIRepository(persistenceService);
  const specializedSpacesRepo = createSpecializedSpacesRepository({ persistenceService });
  const wellbeingRepo = createWellbeingRepository(persistenceService);
  const structuredSpacesRepository = createStructuredSpacesRepository(persistenceService);

  const referenceResolver = createEntityReferenceResolver({
    memoryRepository: memoryRepo,
    personalRepository: personalRepo,
    timeRepository: timeRepo,
    executionRepository: execRepo,
    financeRepository: financeRepo,
    inventoryRepository: inventoryRepo,
    knowledgeRepository: knowledgeRepo,
    habitRoutineRepository: habitRoutineRepo,
    planningRepository: planningRepo,
    aiRepository: aiRepo,
  });

  const relationService = createRelationService({
    systemRepository,
    referenceResolver,
    transactionService,
    auditService,
  });

  // Servicios de dominio
  const sourceService = createSourceService({ memoryRepository: memoryRepo, clock });
  const memoryService = createMemoryService({ memoryRepository: memoryRepo, sourceService, transactionService, auditService, clock });
  const memoryContextService = createMemoryContextService({ memoryRepository: memoryRepo, sourceService, securityPolicyService, clock });

  const taskService = createTaskService({ personalRepository: personalRepo, auditService, clock });
  const goalService = createGoalService({ personalRepository: personalRepo, auditService, clock });
  const projectService = createProjectService({ personalRepository: personalRepo, taskService, auditService, clock });
  const activityService = createActivityService({ personalRepository: personalRepo, auditService, clock });

  const calendarService = createCalendarService({ timeRepository: timeRepo, referenceResolver, auditService, clock });
  const commitmentService = createCommitmentService({ timeRepository: timeRepo, referenceResolver, auditService, clock });
  const availabilityService = createAvailabilityService({ timeRepository: timeRepo, clock });
  const timeBlockService = createTimeBlockService({ timeRepository: timeRepo, referenceResolver, clock });

  const executionService = createExecutionService({ executionRepository: execRepo, referenceResolver, auditService, clock });
  const workSessionService = createWorkSessionService({ executionRepository: execRepo, taskService, transactionService, clock });
  const outcomeService = createOutcomeService({ executionRepository: execRepo, clock });
  const observationService = createObservationService({ executionRepository: execRepo, referenceResolver, clock });

  const financialAccountService = createFinancialAccountService({ financeRepository: financeRepo, clock });
  const financialTransactionService = createFinancialTransactionService({ financeRepository: financeRepo, referenceResolver, transactionService, auditService, clock, upcoming: () => upcomingDue() });
  const budgetService = createBudgetService({ financeRepository: financeRepo, clock });
  const reserveService = createReserveService({ financeRepository: financeRepo, referenceResolver, clock });
  const financialCommitmentService = createFinancialCommitmentService({ financeRepository: financeRepo, referenceResolver, clock });

  const productService = createProductService({ inventoryRepository: inventoryRepo, transactionService, clock });
  const inventoryService = createInventoryService({ inventoryRepository: inventoryRepo, transactionService, clock });
  const purchaseService = createPurchaseService({ inventoryRepository: inventoryRepo, inventoryService, transactionService, clock });
  const paymentService = createPaymentService({ inventoryRepository: inventoryRepo, transactionService, clock });
  const consumptionService = createConsumptionService({ inventoryRepository: inventoryRepo, inventoryService, transactionService, clock });
  const replenishmentService = createReplenishmentService({ inventoryRepository: inventoryRepo, inventoryService, transactionService, clock });

  const defaultFormatAdapters = [markdownAdapter, csvAdapter, jsonAdapter, xlsxAdapter];
  const libraryService = createLibraryService({ knowledgeRepository: knowledgeRepo, clock });
  const knowledgePiecesRepository = createKnowledgePiecesRepository(persistenceService);
  const knowledgeLibraryService = createKnowledgeLibraryService({
    knowledgePiecesRepository,
    transactionService,
    clock,
  });
  // L-1: catálogo único de bibliotecas (exportar, importar, borrar, etiqueta)
  const libraryCatalogService = createLibraryCatalogService({
    persistenceService,
    knowledgeLibraryService,
    knowledgePiecesRepository,
    transactionService,
    clock,
    config: cfg,
    nexuslibFiles,
    fileStorageService,
    auditService,
  });
  const libraryAuthoringService = createLibraryAuthoringService({
    persistenceService,
    libraryCatalogService,
    knowledgeLibraryService,
    knowledgePiecesRepository,
    transactionService,
    fileStorageService,
    clock,
    baseDictionary: nexuslibFiles.BASE_MAGNITUDES,
    auditService,
  });
  const knowledgeDocumentService = createKnowledgeDocumentService({ knowledgeRepository: knowledgeRepo, clock });
  const importService = createImportService({
    knowledgeRepository: knowledgeRepo,
    documentService: knowledgeDocumentService,
    sourceService,
    transactionService,
    adapters: defaultFormatAdapters,
    clock,
  });
  const exportService = createExportService({
    knowledgeRepository: knowledgeRepo,
    adapters: defaultFormatAdapters,
    clock,
  });

  const habitService = createHabitService({ habitRoutineRepository: habitRoutineRepo, transactionService, auditService, clock });
  const routineService = createRoutineService({ habitRoutineRepository: habitRoutineRepo, habitService, transactionService, auditService, clock });

  // H-49: la preagenda anterior (planning-engine y planning-services) se retiró; la agenda la arma week-builder
  const specializedSpacesService = createSpecializedSpacesService({
    repository: specializedSpacesRepo,
    today: () => clock.todayDate(),
    // H-32: el peso del registro del día también cuenta como actualización
    latestWeighIn: (referenceDate) => {
      try {
        return persistenceService.getDatabase()
          .prepare('SELECT date, body_weight_kg AS kg FROM daily_checkins WHERE body_weight_kg IS NOT NULL AND date <= ? ORDER BY date DESC LIMIT 1')
          .get(String(referenceDate).slice(0, 10)) ?? null;
      } catch {
        return null;
      }
    },
  });

  const adaptiveAnalysisService = createAdaptiveAnalysisService({
    adaptationRepository: adaptationRepo,
    projectService,
    taskService,
    executionService,
    workSessionService,
    observationService,
    habitService,
    replenishmentService,
    transactionService,
    auditService,
    clock,
  });
  const proactivityService = createProactivityService({ adaptationRepository: adaptationRepo, calendarService, taskService, clock });

  const ollamaRuntimeService = createOllamaRuntimeService({
    config: cfg,
    systemRepository,
    moduleRegistry,
    clock,
    fetchFn: configOverrides.fetchFn,
  });
  const ollamaProcessManager = createOllamaProcessManager({
    ollamaRuntimeService,
    config: cfg,
    spawnFn: configOverrides.spawnFn,
    pollIntervalMs: configOverrides.ollamaPollIntervalMs,
    startTimeoutMs: configOverrides.ollamaStartTimeoutMs,
  });

  const aiProviderRegistry = createAIProviderRegistry({ aiRepository: aiRepo, secretStore, clock });
  const aiConversationService = createAIConversationService({ aiRepository: aiRepo, clock });
  const aiContextService = createAIContextService({
    aiRepository: aiRepo,
    memoryContextService,
    documentService: knowledgeDocumentService,
    securityPolicyService,
    clock,
  });
  const aiToolService = createAIToolService({ aiRepository: aiRepo, clock });
  const aiOperationService = createAIOperationService({ aiRepository: aiRepo, transactionService, auditService, clock });
  const aiInteractionService = createAIInteractionService({
    providerRegistry: aiProviderRegistry,
    conversationService: aiConversationService,
    contextService: aiContextService,
    ollamaRuntimeService,
  });
  const cioBridge = createCIOContractBridge({ memoryService, sourceService, transactionService });
  const copilotBridge = createCopilotProposalBridge({
    getTransport: () => {
      const runtimeCfg = ollamaRuntimeService.getConfig();
      if (!runtimeCfg.endpoint) return null;
      return ({ prompt }) => ollamaRuntimeService.generateJson({ prompt });
    },
  });
  const wellbeingService = createWellbeingService({
    wellbeingRepository: wellbeingRepo,
    auditService,
    clock,
  });
  const weeklyHistoryRepository = createWeeklyHistoryRepository(persistenceService);
  const weekSignalsService = createWeekSignalsService({
    weeklyHistoryRepository,
    knowledgeLibraryService,
  });
  const nightRepository = createNightRepository(persistenceService);
  const checksService = createChecksService({ repository: createChecksRepository(persistenceService), actionLogService, clock });
  const nightSessionService = createNightSessionService({
    afterMeals: () => ticketPurchaseService.syncPantry(),
    checksService,
    habitService,
    nightRepository,
    actionLogService,
    knowledgeLibraryService,
    clock,
  });
  // Pagos entre hoy y el próximo ingreso (el día de pago siguiente)
  function upcomingDue() {
    try {
      const hoy = clock.todayDate();
      const paydays = systemRepository.findModuleById('finance')?.configuration?.paydays ?? undefined;
      const hasta = periodBounds('quincena', addDaysIso(hoy, 1), paydays).hasta;
      // Los pagos sin fecha también están comprometidos
      const pagos_unicos = financialCommitmentService.listPendingCommitments();
      return { hasta, pagos: upcomingPayments({ hoy, hasta, ...datedActionsService.readInputs(hoy), pagos_unicos }) };
    } catch {
      return null; // sin fecha de pago clara, se cuentan todos los pendientes
    }
  }
  const datedActionsService = createDatedActionsService({
    specializedSpacesService,
    financialCommitmentService,
    wellbeingService,
  });
  const weekPlanRepository = createWeekPlanRepository(persistenceService);
  // H-5: precios reales de lo comprado para los alimentos enlazados
  const foodPriceService = createFoodPriceService({
    repository: createFoodProductLinksRepository(persistenceService),
    knowledgeLibraryService,
    actionLogService,
  });
  const weekInputsService = createWeekInputsService({
    foodPriceService,
    nightRepository,
    weeklyHistoryRepository,
    personalRepository: personalRepo,
    habitRoutineRepository: habitRoutineRepo,
    knowledgeLibraryService,
    datedActionsService,
    weekSignalsService,
    calendarService,
    commitmentService,
    // Fase F (H-48): los espacios se leen al armar; el servicio se crea más abajo
    listSpaceItems: () => structuredSpacesService.queryItems({ limit: 300 }).items.map((it) => {
      const last = structuredSpacesRepository.listEvents({ item_id: it.id, limit: 1 })[0];
      return last ? { ...it, ultimo_evento: String(last.event_date).slice(0, 10) } : it;
    }),
    paydays: () => systemRepository.findModuleById('finance')?.configuration?.paydays ?? undefined,
    clock,
  });
  const weekDraftService = createWeekDraftService({
    weekPlanRepository,
    weekInputsService,
    nightRepository,
    actionLogService,
    clock,
  });
  // Paso 13 (T-6): el borrador se arma solo el sábado por la noche
  const weekAutoBuildService = createWeekAutoBuildService({
    getSchedule: () => systemRepository.findModuleById('planning')?.configuration?.planSchedule ?? null,
    clock,
    weekPlanRepository,
    weekDraftService,
    getRules: () => {
      try {
        return knowledgeLibraryService.getPiece('tabla.reglas_armado')?.filas?.[0] ?? null;
      } catch {
        return null;
      }
    },
  });
  const morningBriefService = createMorningBriefService({
    weekPlanRepository,
    nightSessionService,
    nightRepository,
    datedActionsService,
    weekSignalsService,
    ollamaRuntimeService,
    actionLogService,
    clock,
  });
  const dashboardAggregatorService = createDashboardAggregatorService({
    habitService,
    wellbeingService,
    goalService,
    projectService,
    taskService,
    financialTransactionService,
    financialCommitmentService,
    calendarService,
    commitmentService,
    specializedSpacesService,
    listApprovedWeeks: () => weekPlanRepository.listApproved(),
    clock,
  });
  let mcpServer = null;
  // O-28: la "semana actual" del chat sale del motor nuevo
  const currentWeek = (referenceDate = clock.todayDate()) => {
    const ws = addDays(referenceDate, -dayOfWeekUtc(referenceDate));
    const plan = weekPlanRepository.findByWeekStart(ws);
    return plan
      ? { semana_inicio: plan.week_start, estado: plan.status, version: plan.current_version, version_aprobada: plan.approved_version }
      : null;
  };
  // H-72: la agenda de un día ya resuelta (plan aprobado con ajustes; si no hay, el borrador)
  const dayAgenda = (fecha) => {
    const visible = (it) => it.kind !== 'sleep' && !it.cancelado;
    const day = nightSessionService.planForDate(fecha);
    if (day?.plan) return { fuente: 'aprobado', items: (day.items ?? []).filter(visible) };
    const ws = addDays(fecha, -dayOfWeekUtc(fecha));
    if (!weekPlanRepository.findByWeekStart(ws)) return { fuente: 'sin_plan', items: [] };
    const draft = weekDraftService.getDraft(ws);
    return { fuente: 'borrador', version: draft.version, items: (draft.bloques ?? []).filter((b) => String(b.starts_at).slice(0, 10) === fecha).filter(visible) };
  };
  // H-70: pagos, ahorro y avisos con fecha en un rango (las mismas reglas que la agenda y la quincena)
  const datedActions = (desde, hasta) => {
    const vistos = new Set();
    const out = [];
    for (let ws = addDays(desde, -dayOfWeekUtc(desde)); ws <= hasta; ws = addDays(ws, 7)) {
      for (const a of datedActionsService.planWeek(ws).acciones ?? []) {
        const clave = `${a.fecha}|${a.titulo}`;
        if (a.fecha < desde || a.fecha > hasta || vistos.has(clave)) continue;
        vistos.add(clave);
        out.push(a);
      }
    }
    return out.sort((x, y) => x.fecha.localeCompare(y.fecha));
  };
  const copilotChatService = createCopilotChatService({
    aiConversationService,
    copilotBridge,
    dashboardAggregatorService,
    specializedSpacesService,
    // H-30: "plan semanal" en el chat usa el borrador nuevo (antes, el motor anterior)
    prepareWeekDraftFn: ({ referenceDate = clock.todayDate() } = {}) => {
      const dow = dayOfWeekUtc(referenceDate);
      const weekStart = dow === 0 ? referenceDate : addDays(referenceDate, 7 - dow);
      const existing = weekPlanRepository.findByWeekStart(weekStart);
      const draft = existing ? weekDraftService.getDraft(weekStart) : weekDraftService.buildDraft(weekStart);
      return { ...draft, armado_ahora: !existing, briefingMarkdown: formatWeekDraftBriefing(draft, { armadoAhora: !existing }) };
    },
    currentWeekFn: currentWeek,
    dayAgendaFn: dayAgenda,
    datedActionsFn: datedActions,
    clock,
    ollamaRuntimeService,
    aiRepository: aiRepo,
    executeOperationAsync: (req) => core.executeOperationAsync(req),
    getMcpServer: () => mcpServer,
  });
  // O-28: conteos de la biblioteca que usa el motor nuevo (piezas de conocimiento)
  const libraryStats = () => {
    const pieces = knowledgeLibraryService?.listPieces ? knowledgeLibraryService.listPieces() : [];
    return {
      recipesCount: pieces.filter((p) => p.tipo === 'receta').length,
      inventoryProductsCount: (productService.listProducts({}) ?? []).length,
      activeGoalsCount: (goalService.listGoals({ status: 'ACTIVE' }) ?? []).length,
    };
  };
  const doctorService = createDoctorService({
    storageHealthService,
    backupService,
    specializedSpacesService,
    listApprovedWeeks: () => weekPlanRepository.listApproved(),
    verifyWeekSeal: (weekStart) => weekDraftService.verifySeal(weekStart),
    libraryStats,
    clock,
    ollamaProbe: () => ollamaRuntimeService.probeConfigured(),
  });
  const proactiveReadinessService = createProactiveReadinessService({
    specializedSpacesService,
    libraryStats,
    goalService,
    financialAccountService,
    financialTransactionService,
    wellbeingService,
    knowledgeDocumentService,
    habitService,
    checksService,
    memoryService,
    persistenceService,
    clock,
  });
  // v30: eventos que llegan de fuera (móvil, agentes, bandeja de entrada)
  const externalEventsRepository = createExternalEventsRepository(persistenceService);
  const syncBundleService = createSyncBundleService({
    specializedSpacesService,
    getActiveWeek: (refDate) => {
      const week = weekPlanRepository.listApproved().find((w) => w.week_start <= refDate) ?? null;
      return week ? { ...week, items: weekPlanRepository.listItems(week.id, week.approved_version) } : null;
    },
    dashboardAggregatorService,
    proactiveReadinessService,
    wellbeingService,
    cioBridge,
    externalEventsRepository,
    clock,
  });
  const pendingConfirmationService = createPendingConfirmationService({ persistenceService, clock, getMcpServer: () => mcpServer });
  const ecosystemHubService = createEcosystemHubService({
    recordPurchase: (ticket) => ticketPurchaseService.record(ticket),
    memoryService,
    systemRepository,
    moduleRegistry,
    goalService,
    projectService,
    taskService,
    habitService,
    specializedSpacesService,
    dashboardAggregatorService,
    financialAccountService,
    financialTransactionService,
    knowledgeDocumentService,
    wellbeingService,
    backupService,
    persistenceService,
    dataDir: cfg.dataDir,
    filesDir: cfg.filesDir,
    ollamaRuntimeService,
    actionLogService,
    externalEventsRepository,
    getStructuredSpacesService: () => structuredSpacesService,
    clock,
  });
  // Purga aislada (R-19): solo accesible desde core.purgeService por la ruta dedicada de la UI
  const purgeService = createPurgeService({
    persistenceService,
    backupService,
    filesDir: cfg.filesDir,
  });
  const structuredSpacesService = createStructuredSpacesService({
    structuredSpacesRepository,
    financialAccountService,
    financialTransactionService,
    specializedSpacesService,
    auditService,
    clock,
  });
  const localVoiceService = createLocalVoiceService({
    config: cfg,
    fetchFn: configOverrides.fetchFn,
  });

  let initialized = false;

  // Fase B: qué puede salir de la computadora, por destino y por campo
  const exportPolicyService = createExportPolicyService({ systemRepository, auditService });
  // Fase D: mes y quincena calculados desde las semanas
  // R4: preferencias personales por pieza
  const piecePreferencesService = createPiecePreferencesService({ nightRepository, actionLogService, knowledgeLibraryService, clock });
  const ticketPurchaseService = createTicketPurchaseService({
    inventoryRepository: inventoryRepo, productService, purchaseService, inventoryService,
    foodPriceService, pantryRepository: createFoodProductLinksRepository(persistenceService), knowledgeLibraryService, actionLogService, transactionService,
  });
  const workDefaultService = createWorkDefaultService({ systemRepository });
  const sleepScheduleService = createSleepScheduleService({ nightRepository, actionLogService, clock });
  const nightTalkService = createNightTalkService({ nightRepository, actionLogService, clock });
  const periodViewService = createPeriodViewService({ persistenceService, systemRepository, weeklyHistoryRepository, nightSessionService, datedActionsService, specializedSpacesService, clock });
  const panelsService = createPanelsService({ persistenceService, financialAccountService, periodViewService, clock });
  // Fase E: integraciones (todas opcionales; nada sale sin permiso)
  const bankImportService = createBankImportService({ financialTransactionService, financialAccountService, externalEventsRepository, actionLogService, clock });
  const activityImportService = createActivityImportService({ persistenceService, actionLogService, clock });
  // Respaldo semanal a Drive (decisión del 2026-12-11)
  const driveBackupService = createDriveBackupService({ systemRepository, backupService, weekPlanRepository, clock, dataDir: cfg.dataDir, syncReady, runRclone });
  const weatherService = createWeatherService({ systemRepository, exportPolicyService, nightSessionService, clock, fetchFn: fetchFn ?? globalThis.fetch });
  const publishedPlansRepository = createPublishedPlansRepository(persistenceService);
  const planPublicationService = createPlanPublicationService({
    publishedPlansRepository,
    weekPlanRepository,
    nightSessionService,
    periodViewService,
    workDefaultService,
    sleepScheduleService,
    exportPolicyService,
    knowledgeLibraryService,
    persistenceService,
    getSchedule: () => systemRepository.findModuleById('planning')?.configuration?.planSchedule ?? null,
    clock,
  });
  // Fase C: puente por carpetas con agentes externos
  const payDue = createPayDue({ financialTransactionService, financialCommitmentService, specializedSpacesService, clock });
  const bridgeService = createBridgeService({
    payDue,
    attachTicketPhoto: (args) => ecosystemHubService.attachReceiptImage(args),
    systemRepository,
    externalEventsRepository,
    exportPolicyService,
    actionLogService,
    nightSessionService,
    taskService,
    captureInbox: (input) => ecosystemHubService.captureInbox(input),
    clock,
    weekDraftService,
    projectService,
    financialTransactionService,
    financialAccountService,
    activityImportService,
    specializedSpacesService,
    habitService,
    goalService,
    calendarService,
    wellbeingService,
    structuredSpacesService,
    weatherService,
    // Bloque C: cada plan se publica una sola vez
    planPublisher: planPublicationService,
    ticketPurchaseService,
    runAsAgent: (origen, fn) => runWithOperationContext({ source: { actor_type: 'EXTERNAL_AGENT', actor_id: `agente:${origen}` }, origin: 'EXTERNAL_AGENT' }, fn),
  });
  const pendingExpiryService = createPendingExpiryService({ actionLogService, aiRepository: aiRepo, memoryService, clock });
  // Bloque C: el reloj de Nexus, en orden: lo que llegó → borrador → aprobación
  // vencida → publicación → lo real. Sirve igual a las 23:00 que al encender.
  // La aprobación automática no es una operación: solo vive aquí.
  async function runScheduledTick({ log = () => {} } = {}) {
    const run = async (operation_type, source) => {
      const res = await core.executeOperationAsync({ operation_type, payload: {}, source });
      if (!res.success) log(`${operation_type}: ${JSON.stringify(res.errors)}`);
      return res.success ? res.result : null;
    };
    const step = async (nombre, fn) => {
      try { return await fn(); } catch (err) { log(`${nombre}: ${err.message}`); return null; }
    };
    const puente = () => {
      const st = bridgeService.status();
      return Boolean(st.carpeta && st.disponible);
    };
    const salida = () => Boolean(exportPolicyService.get().politica.destinos.bandeja_salida?.activo);
    const agente = { actor_type: 'SYSTEM', source_id: 'bridge-ticker' };
    const out = {};
    await step('puente', async () => { if (puente()) out.entrada = await run('bridge.process', agente); });
    await step('borrador', async () => { out.borrador = await run('week.draft.auto', { actor_type: 'ENGINE' }); });
    await step('aprobación automática', () => {
      out.aprobadas = runWithOperationContext({ source: { actor_type: 'ENGINE', actor_id: 'reloj' }, origin: 'ENGINE' }, () => weekAutoBuildService.autoApproveDue().aprobadas);
    });
    await step('vencimientos', () => {
      out.vencidos = runWithOperationContext({ source: { actor_type: 'SYSTEM', actor_id: 'reloj' }, origin: 'SYSTEM' }, () => pendingExpiryService.run());
    });
    // Deshacer una comida se refleja aquí en la despensa
    await step('despensa', () => runWithOperationContext({ source: { actor_type: 'SYSTEM', actor_id: 'reloj' }, origin: 'SYSTEM' }, () => ticketPurchaseService.syncPantry()));
    await step('periodos fijos', () => {
      out.periodosFijos = runWithOperationContext({ source: { actor_type: 'SYSTEM', actor_id: 'reloj' }, origin: 'SYSTEM' }, () => planPublicationService.freezeDue());
    });
    await step('publicación', async () => {
      if (!puente() || !salida()) return;
      out.publicado = await run('bridge.publish', agente);
      bridgeService.writeReality();
    });
    return out;
  }
  const planArchiveService = createPlanArchiveService({ publishedPlansRepository, systemRepository, bridgeStatus: () => bridgeService.status(), clock, syncReady, runRclone });

  const core = {
    config: cfg,
    planArchiveService,
    publishedPlansRepository,
    agendaViews: { dayAgenda, datedActions, currentWeek },
    ticketPurchaseService,
    pendingExpiryService,
    planScheduleService: createPlanScheduleService({ systemRepository }),
    planPublicationService,
    runScheduledTick,
    driveBackupService,
    piecePreferencesService,
    clock,
    pendingConfirmationService,
    dispatcher,
    systemRepository,
    referenceResolver,
    relationService,
    // Transversales
    systemService,
    moduleRegistry,
    eventService,
    auditService,
    persistenceService,
    transactionService,
    migrationService,
    backupService,
    restoreService,
    storageHealthService,
    fileStorageService,
    securityPolicyService,
    secretStore,
    // Dominios
    sourceService,
    memoryService,
    memoryContextService,
    goalService,
    projectService,
    taskService,
    activityService,
    calendarService,
    commitmentService,
    availabilityService,
    timeBlockService,
    executionService,
    workSessionService,
    outcomeService,
    observationService,
    financialAccountService,
    financialTransactionService,
    budgetService,
    reserveService,
    financialCommitmentService,
    productService,
    inventoryService,
    purchaseService,
    paymentService,
    consumptionService,
    replenishmentService,
    libraryService,
    knowledgeLibraryService,
    libraryCatalogService,
    libraryAuthoringService,
    datedActionsService,
    weekSignalsService,
    actionLogService,
    nightSessionService,
    morningBriefService,
    weekDraftService,
    weekPlanRepository,
    weekAutoBuildService,
    weekInputsService,
    foodPriceService,
    // Notas viejas de sueño, comida y ánimo → registro del día (comando aparte)
    legacyNotesMigrationService: createLegacyNotesMigrationService({ persistenceService, nightSessionService }),
    knowledgeDocumentService,
    importService,
    exportService,
    doctorService,
    proactiveReadinessService,
    syncBundleService,
    externalEventsRepository,
    exportPolicyService,
    bridgeService,
    periodViewService,
    panelsService,
    payDue,
    workDefaultService,
    sleepScheduleService,
    nightTalkService,
    bankImportService,
    activityImportService,
    weatherService,
    checksService,
    ecosystemHubService,
    structuredSpacesService,
    purgeService,
    localVoiceService,
    habitService,
    routineService,
    specializedSpacesService,
    wellbeingService,
    dashboardAggregatorService,
    adaptiveAnalysisService,
    proactivityService,
    // Integraciones preparadas
    ollamaRuntimeService,
    ollamaProcessManager,
    aiProviderRegistry,
    aiConversationService,
    aiContextService,
    aiToolService,
    aiOperationService,
    aiInteractionService,
    cioBridge,
    copilotBridge,
    copilotChatService,

    initialize() {
      if (initialized) return systemService.getSystemStatus();
      persistenceService.initializeStorage();
      migrationService.executeMigration();
      try {
        persistenceService.getDatabase().exec(`
          CREATE INDEX IF NOT EXISTS idx_memory_records_origin ON memory_records(json_extract(context_json, '$.origin'));
          CREATE INDEX IF NOT EXISTS idx_memory_records_sha256 ON memory_records(json_extract(context_json, '$.sha256'));
          CREATE UNIQUE INDEX IF NOT EXISTS idx_space_links_primary ON space_entity_links(source_type, source_id, relation) WHERE is_primary = 1;
        `);
      } catch {
        // Índices opcionales en tablas ya migradas
      }
      for (const m of MODULE_DEFS) moduleRegistry.registerModule(m);
      const status = systemService.initialize();
      initialized = true;
      return status;
    },

    isInitialized() {
      return initialized;
    },

    shutdown() {
      ollamaProcessManager.cleanup();
      initialized = false;
      return systemService.shutdown();
    },
  };

  const operations = createOperationRegistry(core);
  core.operations = operations;
  core.executeOperation = rawRequest => operations.dispatch(rawRequest);
  core.executeOperationAsync = rawRequest => operations.dispatchAsync(rawRequest);

  mcpServer = createNexusMcpServer({ core });
  core.mcpServer = mcpServer;

  // Conectar herramientas de solo lectura y ejecutores de propuestas autorizadas de IA al catálogo común
  aiToolService.registerTool({ name: 'tasks.list', description: 'Consulta tareas', mode: 'READ_ONLY', handler: i => taskService.listTasks(i) });
  aiToolService.registerTool({ name: 'habits.list', description: 'Consulta hábitos', mode: 'READ_ONLY', handler: i => habitService.listHabits(i) });
  aiToolService.registerTool({ name: 'memory.search', description: 'Consulta memoria autorizada', mode: 'READ_ONLY', handler: i => aiContextService.retrieveRelevantMemory(i) });

  for (const opMeta of operations.listOperations({ kind: 'MUTATION' })) {
    if (opMeta.module_id === 'ai_prepared' || opMeta.async) continue;
    aiOperationService.registerOperationExecutor(opMeta.operation_type, (proposedChanges, { authorization, proposal }) => {
      const resp = operations.dispatch({
        operation_type: opMeta.operation_type,
        payload: proposedChanges,
        source: { actor_type: 'AI_ASSISTANT', actor_id: `ai_proposal:${proposal.id}` },
        authorization: {
          approved: true,
          authorized_by: authorization.authorized_by,
          expires_at: authorization.expiration,
          scope: opMeta.operation_type,
        },
      });
      if (!resp.success) {
        const firstErr = resp.errors?.[0];
        throw new NexusError(firstErr?.code ?? ERROR_CODES.OPERATION_FAILED, firstErr?.description ?? 'Fallo al ejecutar propuesta de IA.');
      }
      return resp.result;
    });
  }

  if (autoInit) {
    core.initialize();
  }

  return core;
}
