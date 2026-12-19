import { INFERENCE_TYPES } from '../domain/actions/action-log-rules.js';
import { ERROR_CODES, NexusError, normalizeError } from '../shared/errors.js';
import { errorResponse, createOperationRequest } from './operation-contract.js';
import { CLINICAL_RANGES } from '../domain/personal/clinical-reference-library.js';
import { STANDARD_EXERCISES } from '../domain/knowledge/exercise-library-contract.js';

export function createOperationRegistry(core) {
  const specs = new Map();

  function register(spec) {
    if (!spec?.operation_type || typeof spec.operation_type !== 'string') {
      throw new NexusError(ERROR_CODES.VALIDATION_ERROR, 'operation_type requerido al registrar operación.');
    }
    if (typeof spec.handler !== 'function') {
      throw new NexusError(ERROR_CODES.VALIDATION_ERROR, `handler requerido para ${spec.operation_type}.`);
    }
    const kind = spec.kind ?? (spec.action === 'READ' ? 'QUERY' : 'MUTATION');
    const action = spec.action ?? (kind === 'QUERY' ? 'READ' : 'EXECUTE');
    const normalized = Object.freeze({
      operation_type: spec.operation_type,
      kind,
      module_id: spec.module_id ?? 'system',
      action,
      sensitivity: spec.sensitivity ?? 'PERSONAL',
      sensitiveOperation: Boolean(spec.sensitiveOperation ?? false),
      atomic: spec.atomic !== undefined ? Boolean(spec.atomic) : kind === 'MUTATION',
      async: Boolean(spec.async ?? false),
      bypassModuleCheck: Boolean(spec.bypassModuleCheck ?? false),
      event_type: spec.event_type ?? (kind === 'MUTATION' ? `operation.${spec.operation_type}` : null),
      description: spec.description ?? '',
      // O-53: si devuelve true con el resultado, la operación no se anota en la bitácora
      quietWhen: typeof spec.quietWhen === 'function' ? spec.quietWhen : null,
      handler: spec.handler,
    });
    specs.set(normalized.operation_type, normalized);
    return normalized;
  }

  const q = (operation_type, module_id, handler, extra = {}) =>
    register({ operation_type, kind: 'QUERY', action: 'READ', module_id, handler, ...extra });

  const m = (operation_type, module_id, action, handler, extra = {}) =>
    register({ operation_type, kind: 'MUTATION', action, module_id, handler, ...extra });

  // === SYSTEM & MODULES ===
  q('system.status', 'system', () => core.systemService.getSystemStatus(), { sensitivity: 'INTERNAL', description: 'Estado general del núcleo y módulos.' });
  q('system.doctor', 'system', async req => core.doctorService.runDiagnostics({ referenceDate: req.payload?.referenceDate ?? null }), { async: true, sensitivity: 'INTERNAL', bypassModuleCheck: true, description: 'Diagnóstico operativo integral de almacenamiento, sellos SHA-256 de las semanas aprobadas, espacios, bibliotecas y sonda de IA.' });
  q('system.readiness', 'system', req => core.proactiveReadinessService.evaluateReadiness({ referenceDate: req.payload?.referenceDate ?? null }), { sensitivity: 'SENSITIVE', bypassModuleCheck: true, description: 'Evalúa datos obligatorios/recomendados faltantes y detectores proactivos de estrés y gastos hormiga.' });
  q('system.version', 'system', () => core.systemService.getVersion(), { sensitivity: 'PUBLIC' });
  q('system.config.get', 'system', () => core.systemService.getConfiguration(), { sensitivity: 'INTERNAL' });
  m('system.config.update', 'system', 'UPDATE', req => core.systemService.updateConfiguration(req.payload), { sensitivity: 'INTERNAL' });
  q('modules.list', 'system', req => core.moduleRegistry.listModules(req.payload), { sensitivity: 'INTERNAL', bypassModuleCheck: true });
  q('modules.get', 'system', req => core.moduleRegistry.getModule(req.payload.id), { sensitivity: 'INTERNAL', bypassModuleCheck: true });
  m('modules.enable', 'system', 'UPDATE', req => core.moduleRegistry.enableModule(req.payload.id), { bypassModuleCheck: true });
  m('modules.disable', 'system', 'UPDATE', req => core.moduleRegistry.disableModule(req.payload.id), { bypassModuleCheck: true });
  q('events.list', 'system', req => core.eventService.listEvents(req.payload), { sensitivity: 'INTERNAL' });
  q('audit.history', 'persistence', req => core.auditService.getOperationHistory(req.payload), { sensitivity: 'SENSITIVE' });
  q('audit.entity', 'persistence', req => core.auditService.getEntityHistory(req.payload.entity_type, req.payload.entity_id, req.payload), { sensitivity: 'SENSITIVE' });
  q('audit.security', 'persistence', req => core.auditService.getSecurityEvents(req.payload), { sensitivity: 'SENSITIVE' });
  q('relations.list', 'personal', req => core.relationService.listRelations(req.payload));
  m('relations.create', 'personal', 'CREATE', req => core.relationService.createRelation(req.payload));
  m('relations.retire', 'personal', 'ARCHIVE', req => core.relationService.retireRelation(req.payload.id, req.payload));

  // === PERSISTENCE, MIGRATIONS, BACKUP, RESTORE, FILES & SECURITY ===
  q('persistence.health', 'persistence', () => core.storageHealthService.inspectStorage(), { sensitivity: 'INTERNAL', bypassModuleCheck: true });
  m('persistence.cleanTemp', 'persistence', 'EXECUTE', () => core.storageHealthService.cleanTemporaryFiles(), { atomic: false, bypassModuleCheck: true });
  q('migrations.status', 'persistence', () => core.migrationService.getMigrationStatus(), { sensitivity: 'INTERNAL', bypassModuleCheck: true });
  q('migrations.history', 'persistence', () => core.migrationService.getMigrationHistory(), { sensitivity: 'INTERNAL', bypassModuleCheck: true });
  q('migrations.legacyReports', 'persistence', () => core.migrationService.getLegacyMigrationReports(), { sensitivity: 'INTERNAL', bypassModuleCheck: true });
  m('migrations.execute', 'persistence', 'EXECUTE', req => core.migrationService.executeMigration(req.payload), { atomic: false, bypassModuleCheck: true });
  // Respaldos (R-1 a R-6): Nexus no guarda copias; arma un archivo y lo entrega al usuario
  m('backup.archive.create', 'persistence', 'EXPORT', req => core.backupService.createArchive({ reason: req.payload?.reason ?? 'manual', passphrase: req.payload?.passphrase ?? null }), { atomic: false, bypassModuleCheck: true });
  m('backup.archive.discard', 'persistence', 'EXECUTE', req => core.backupService.discardArchive(req.payload.workId), { atomic: false, bypassModuleCheck: true });
  q('backup.archive.inspect', 'persistence', req => {
    const opened = core.backupService.openArchive(req.payload ?? {});
    core.backupService.discardArchive(opened.workId);
    return { backup: { id: opened.backup.id, created_at: opened.backup.created_at, schema_version: opened.backup.schema_version, app_version: opened.backup.app_version, files: (opened.backup.files ?? []).length }, verification: opened.verification };
  }, { sensitivity: 'SENSITIVE', bypassModuleCheck: true });
  // Respaldos antiguos que quedaron en la carpeta interna antes de R-1: llevarlos a donde decida el usuario o borrarlos
  q('backup.list', 'persistence', () => core.backupService.listBackups(), { sensitivity: 'INTERNAL', bypassModuleCheck: true });
  q('backup.get', 'persistence', req => core.backupService.getBackup(req.payload.id), { sensitivity: 'INTERNAL', bypassModuleCheck: true });
  q('backup.verify', 'persistence', req => core.backupService.verifyBackup(req.payload.id), { sensitivity: 'INTERNAL', bypassModuleCheck: true });
  m('backup.legacy.archive', 'persistence', 'EXPORT', req => core.backupService.archiveLegacyBackup(req.payload.id, { passphrase: req.payload?.passphrase ?? null }), { atomic: false, bypassModuleCheck: true });
  m('backup.delete', 'persistence', 'DELETE', req => core.backupService.deleteBackup(req.payload.id), { sensitiveOperation: true, atomic: false, bypassModuleCheck: true });
  q('restore.inspect', 'persistence', req => core.restoreService.inspectBackup(req.payload.id), { sensitivity: 'SENSITIVE', bypassModuleCheck: true });
  q('restore.validate', 'persistence', req => core.restoreService.validateRestore(req.payload.id), { sensitivity: 'SENSITIVE', bypassModuleCheck: true });
  q('restore.history', 'persistence', () => core.restoreService.getRestoreHistory(), { sensitivity: 'SENSITIVE', bypassModuleCheck: true });
  m('restore.authorize', 'persistence', 'APPROVE', req => core.restoreService.requestRestoreAuthorization(req.payload.id, req.payload), { bypassModuleCheck: true });
  m('restore.execute', 'persistence', 'RESTORE', req => core.restoreService.restoreBackup(req.payload.id, { authorization: req.authorization ?? req.payload.authorization }), {
    sensitiveOperation: true,
    atomic: false,
    bypassModuleCheck: true,
  });
  m('restore.fromArchive', 'persistence', 'RESTORE', req => core.restoreService.restoreFromArchive({ ...req.payload, authorization: req.authorization ?? req.payload?.authorization }), {
    sensitiveOperation: true,
    atomic: false,
    bypassModuleCheck: true,
  });
  q('files.list', 'persistence', req => core.fileStorageService.listFiles(req.payload));
  q('files.get', 'persistence', req => core.fileStorageService.getFileMetadata(req.payload.id));
  m('files.store', 'persistence', 'CREATE', req => core.fileStorageService.storeFile(req.payload), { atomic: false });
  q('security.policy', 'persistence', () => core.securityPolicyService.getSecurityPolicy(), { sensitivity: 'INTERNAL', bypassModuleCheck: true });

  // === MEMORY ===
  q('sources.list', 'memory', req => core.sourceService.listSources(req.payload));
  m('sources.register', 'memory', 'CREATE', req => core.sourceService.registerSource(req.payload));
  m('sources.attachEvidence', 'memory', 'CREATE', req => core.sourceService.attachEvidence(req.payload.memory_id, req.payload));
  q('memory.search', 'memory', req => core.memoryService.searchMemory(req.payload));
  q('memory.get', 'memory', req => core.memoryService.getMemory(req.payload.id));
  q('memory.history', 'memory', req => core.memoryService.getMemoryHistory(req.payload.id));
  q('memory.context', 'memory', req => core.memoryContextService.buildContext(req.payload));
  m('memory.create', 'memory', 'CREATE', req => core.memoryService.createMemory(req.payload));
  m('memory.update', 'memory', 'UPDATE', req => core.memoryService.updateMemory(req.payload.id, req.payload));
  m('memory.correct', 'memory', 'CORRECT', req => core.memoryService.correctMemory(req.payload.id, req.payload));
  m('memory.relate', 'memory', 'CREATE', req => core.memoryService.relateMemory(req.payload));
  m('memory.retire', 'memory', 'ARCHIVE', req => core.memoryService.retireMemory(req.payload.id, req.payload));
  m('memory.archive', 'memory', 'ARCHIVE', req => core.memoryService.archiveMemory(req.payload.id, req.payload));

  // === PERSONAL (GOALS, PROJECTS, TASKS, ACTIVITIES, PRIORITIES) ===
  q('priorities.list', 'personal', () => core.activityService.listPriorities());
  m('priorities.upsert', 'personal', 'UPDATE', req => core.activityService.upsertPriority(req.payload));
  q('goals.list', 'personal', req => core.goalService.listGoals(req.payload));
  q('goals.get', 'personal', req => core.goalService.getGoal(req.payload.id));
  m('goals.create', 'personal', 'CREATE', req => core.goalService.createGoal(req.payload));
  m('goals.update', 'personal', 'UPDATE', req => core.goalService.updateGoal(req.payload.id, req.payload));
  m('goals.restoreStatus', 'personal', 'EXECUTE', req => core.goalService.restoreGoalStatus(req.payload.id, req.payload.status, req.payload.desde));
  m('projects.restoreStatus', 'personal', 'EXECUTE', req => core.projectService.restoreProjectStatus(req.payload.id, req.payload.status, req.payload.desde));
  m('tasks.restoreStatus', 'personal', 'EXECUTE', req => core.taskService.restoreTaskStatus(req.payload.id, req.payload.status, req.payload.desde));
  m('goals.changeStatus', 'personal', 'UPDATE', req => core.goalService.changeGoalStatus(req.payload.id, req.payload.status, req.payload));
  m('goals.relateProject', 'personal', 'UPDATE', req => core.goalService.relateProject(req.payload.goal_id, req.payload.project_id));
  m('goals.relateTask', 'personal', 'UPDATE', req => core.goalService.relateTask(req.payload.goal_id, req.payload.task_id));
  m('goals.recordOutcome', 'personal', 'CREATE', req => core.goalService.recordGoalOutcome(req.payload.goal_id, req.payload));
  m('goals.archive', 'personal', 'ARCHIVE', req => core.goalService.archiveGoal(req.payload.id));

  q('projects.list', 'personal', req => core.projectService.listProjects(req.payload));
  q('projects.get', 'personal', req => core.projectService.getProject(req.payload.id));
  q('projects.progress', 'personal', req => core.projectService.getProjectProgress(req.payload.id));
  m('projects.create', 'personal', 'CREATE', req => core.projectService.createProject(req.payload));
  m('projects.update', 'personal', 'UPDATE', req => core.projectService.updateProject(req.payload.id, req.payload));
  m('projects.stage', 'personal', 'UPDATE', req => core.projectService.setProjectStage(req.payload.id, req.payload.etapa));
  m('projects.changeStatus', 'personal', 'UPDATE', req => core.projectService.changeProjectStatus(req.payload.id, req.payload.status, req.payload));
  m('projects.relateGoal', 'personal', 'UPDATE', req => core.projectService.relateGoal(req.payload.project_id, req.payload.goal_id));
  m('projects.relateTask', 'personal', 'UPDATE', req => core.projectService.relateTask(req.payload.project_id, req.payload.task_id));
  m('projects.archive', 'personal', 'ARCHIVE', req => core.projectService.archiveProject(req.payload.id));

  q('tasks.list', 'personal', req => core.taskService.listTasks(req.payload));
  q('tasks.get', 'personal', req => core.taskService.getTask(req.payload.id));
  q('tasks.dependencies', 'personal', req => core.taskService.getTaskDependencies(req.payload.id));
  q('tasks.history', 'personal', req => core.taskService.getTaskHistory(req.payload.id));
  m('tasks.create', 'personal', 'CREATE', req => core.taskService.createTask(req.payload));
  m('tasks.update', 'personal', 'UPDATE', req => core.taskService.updateTask(req.payload.id, req.payload));
  m('tasks.changeStatus', 'personal', 'UPDATE', req => core.taskService.changeTaskStatus(req.payload.id, req.payload.status, req.payload));
  m('tasks.addDependency', 'personal', 'CREATE', req => core.taskService.addDependency(req.payload.task_id, req.payload.depends_on_task_id, req.payload));
  m('tasks.removeDependency', 'personal', 'UPDATE', req => core.taskService.removeDependency(req.payload.task_id, req.payload.depends_on_task_id));
  m('tasks.archive', 'personal', 'ARCHIVE', req => core.taskService.archiveTask(req.payload.id));

  q('activities.list', 'personal', req => core.activityService.listActivities(req.payload));
  q('activities.get', 'personal', req => core.activityService.getActivity(req.payload.id));
  m('activities.create', 'personal', 'CREATE', req => core.activityService.createActivity(req.payload));
  m('activities.update', 'personal', 'UPDATE', req => core.activityService.updateActivity(req.payload.id, req.payload));
  m('activities.archive', 'personal', 'ARCHIVE', req => core.activityService.archiveActivity(req.payload.id));

  // === TIME & AVAILABILITY ===
  q('calendar.listEvents', 'time', req => core.calendarService.listEvents(req.payload));
  q('calendar.getEvent', 'time', req => core.calendarService.getEvent(req.payload.id));
  q('calendar.conflicts', 'time', req => core.calendarService.detectEventConflicts(req.payload));
  m('calendar.createEvent', 'time', 'CREATE', req => core.calendarService.createEvent(req.payload));
  m('calendar.updateEvent', 'time', 'UPDATE', req => core.calendarService.updateEvent(req.payload.id, req.payload));
  m('calendar.rescheduleEvent', 'time', 'UPDATE', req =>
    core.calendarService.rescheduleEvent
      ? core.calendarService.rescheduleEvent(req.payload.id, req.payload)
      : core.calendarService.updateEvent(req.payload.id, req.payload)
  );
  m('calendar.confirmEvent', 'time', 'UPDATE', req => core.calendarService.confirmEvent(req.payload.id));
  m('calendar.cancelEvent', 'time', 'UPDATE', req => core.calendarService.cancelEvent(req.payload.id, req.payload));

  q('commitments.list', 'time', req => core.commitmentService.listCommitments(req.payload));
  q('commitments.get', 'time', req => core.commitmentService.getCommitment(req.payload.id));
  m('commitments.create', 'time', 'CREATE', req => core.commitmentService.createCommitment(req.payload));
  m('commitments.update', 'time', 'UPDATE', req => core.commitmentService.updateCommitment(req.payload.id, req.payload));
  m('commitments.complete', 'time', 'UPDATE', req => core.commitmentService.completeCommitment(req.payload.id));
  m('commitments.cancel', 'time', 'UPDATE', req => core.commitmentService.cancelCommitment(req.payload.id));

  q('availability.list', 'time', req => core.availabilityService.getAvailability(req.payload));
  q('availability.freeWindows', 'time', req => core.availabilityService.calculateFreeWindows(req.payload));
  m('availability.createWindow', 'time', 'CREATE', req => core.availabilityService.createAvailabilityWindow(req.payload));
  m('availability.updateWindow', 'time', 'UPDATE', req => core.availabilityService.updateAvailabilityWindow(req.payload.id, req.payload));

  q('timeBlocks.list', 'time', req => core.timeBlockService.getTimeBlocksByPeriod(req.payload));
  q('timeBlocks.conflicts', 'time', req => core.timeBlockService.detectTimeBlockConflicts(req.payload));
  m('timeBlocks.create', 'time', 'CREATE', req => core.timeBlockService.createTimeBlock(req.payload));
  m('timeBlocks.move', 'time', 'UPDATE', req => core.timeBlockService.moveTimeBlock(req.payload.id, req.payload));
  m('timeBlocks.remove', 'time', 'ARCHIVE', req => core.timeBlockService.removeTimeBlock(req.payload.id));
  m('timeBlocks.update', 'time', 'UPDATE', req => core.timeBlockService.updateTimeBlock(req.payload.id, req.payload));

  // === EXECUTION & TRACKING ===
  q('executions.list', 'execution', req => core.executionService.listExecutions(req.payload));
  q('executions.get', 'execution', req => core.executionService.getExecution(req.payload.id));
  m('executions.start', 'execution', 'CREATE', req => core.executionService.startExecution(req.payload));
  m('executions.pause', 'execution', 'UPDATE', req => core.executionService.pauseExecution(req.payload.id, req.payload));
  m('executions.resume', 'execution', 'UPDATE', req => core.executionService.resumeExecution(req.payload.id));
  m('executions.complete', 'execution', 'UPDATE', req => core.executionService.completeExecution(req.payload.id, req.payload));
  m('executions.interrupt', 'execution', 'UPDATE', req => core.executionService.interruptExecution(req.payload.id, req.payload));
  m('executions.cancel', 'execution', 'UPDATE', req => core.executionService.cancelExecution(req.payload.id, req.payload));

  q('sessions.list', 'execution', req => core.workSessionService.listSessionsByExecution(req.payload.execution_id));
  m('sessions.start', 'execution', 'CREATE', req => core.workSessionService.startSession(req.payload));
  m('sessions.pause', 'execution', 'UPDATE', req => core.workSessionService.pauseSession(req.payload.id));
  m('sessions.resume', 'execution', 'UPDATE', req => core.workSessionService.resumeSession(req.payload.id));
  m('sessions.end', 'execution', 'UPDATE', req => core.workSessionService.endSession(req.payload.id, req.payload));

  q('outcomes.list', 'execution', req => core.outcomeService.listOutcomesByExecution(req.payload.execution_id));
  m('outcomes.record', 'execution', 'CREATE', req => core.outcomeService.recordOutcome(req.payload));
  m('outcomes.update', 'execution', 'UPDATE', req => core.outcomeService.updateOutcome(req.payload.id, req.payload));

  q('observations.list', 'execution', req => core.observationService.listObservations(req.payload));
  m('observations.create', 'execution', 'CREATE', req => core.observationService.createObservation(req.payload));

  // === FINANCE ===
  q('finance.accounts.list', 'finance', req => core.financialAccountService.listAccounts(req.payload), { sensitivity: 'SENSITIVE' });
  q('finance.accounts.balance', 'finance', req => core.financialAccountService.getAccountBalance(req.payload.id), { sensitivity: 'SENSITIVE' });
  m('finance.accounts.create', 'finance', 'CREATE', req => core.financialAccountService.createAccount(req.payload), { sensitivity: 'SENSITIVE' });
  m('finance.accounts.update', 'finance', 'UPDATE', req => core.financialAccountService.updateAccount(req.payload.id, req.payload), { sensitivity: 'SENSITIVE' });

  q('finance.transactions.list', 'finance', req => core.financialTransactionService.listTransactions(req.payload), { sensitivity: 'SENSITIVE' });
  q('finance.summary', 'finance', req => core.financialTransactionService.getFinancialSummary(req.payload), { sensitivity: 'SENSITIVE' });
  m('finance.recordIncome', 'finance', 'CREATE', req => core.financialTransactionService.recordIncome(req.payload), { sensitivity: 'SENSITIVE' });
  m('finance.recordExpense', 'finance', 'CREATE', req => core.financialTransactionService.recordExpense(req.payload), { sensitivity: 'SENSITIVE' });
  m('finance.recordTransfer', 'finance', 'CREATE', req => core.financialTransactionService.recordTransfer(req.payload), { sensitivity: 'SENSITIVE' });
  m('finance.recordRefund', 'finance', 'CREATE', req => core.financialTransactionService.recordRefund(req.payload), { sensitivity: 'SENSITIVE' });
  m('finance.recordAdjustment', 'finance', 'CORRECT', req => core.financialTransactionService.recordAdjustment(req.payload), { sensitivity: 'SENSITIVE' });
  m('finance.correctTransaction', 'finance', 'CORRECT', req => core.financialTransactionService.correctTransaction(req.payload.id, req.payload), { sensitivity: 'SENSITIVE' });

  q('finance.budgets.execution', 'finance', req => core.budgetService.getBudgetExecution(req.payload.id), { sensitivity: 'SENSITIVE' });
  m('finance.budgets.create', 'finance', 'CREATE', req => core.budgetService.createBudget(req.payload), { sensitivity: 'SENSITIVE' });
  q('finance.reserves.list', 'finance', req => core.reserveService.listReserves(req.payload), { sensitivity: 'SENSITIVE' });
  m('finance.reserves.create', 'finance', 'CREATE', req => core.reserveService.createReserve(req.payload), { sensitivity: 'SENSITIVE' });
  m('finance.reserves.release', 'finance', 'UPDATE', req => core.reserveService.releaseReserve(req.payload.id), { sensitivity: 'SENSITIVE' });
  m('finance.reserves.update', 'finance', 'UPDATE', req => core.reserveService.updateReserve(req.payload.id, req.payload), { sensitivity: 'SENSITIVE' });
  q('finance.commitments.list', 'finance', req => core.financialCommitmentService.listPendingCommitments(req.payload), { sensitivity: 'SENSITIVE' });
  m('finance.commitments.create', 'finance', 'CREATE', req => core.financialCommitmentService.createFinancialCommitment(req.payload), { sensitivity: 'SENSITIVE' });
  m('finance.commitments.settle', 'finance', 'UPDATE', req => core.financialCommitmentService.settleFinancialCommitment(req.payload.id, req.payload), { sensitivity: 'SENSITIVE' });

  // === INVENTORY & PURCHASES ===
  q('inventory.products.list', 'inventory', req => core.productService.listProducts(req.payload));
  m('inventory.products.create', 'inventory', 'CREATE', req => core.productService.createProduct(req.payload));
  m('inventory.products.update', 'inventory', 'UPDATE', req => core.productService.updateProduct(req.payload.id, req.payload));
  q('inventory.stock.list', 'inventory', req => {
    const { product_id = null, id = null, location } = req.payload ?? {};
    const targetProductId = product_id ?? id ?? null;
    return core.inventoryService.getInventory(targetProductId, location);
  });
  q('inventory.stock.history', 'inventory', req => {
    const payload = req.payload ?? {};
    return core.inventoryService.getInventoryHistory(payload.product_id ?? payload.id ?? null, payload);
  });
  m('inventory.stock.register', 'inventory', 'CREATE', req => core.inventoryService.registerInventory(req.payload));
  m('inventory.stock.adjust', 'inventory', 'CORRECT', req => core.inventoryService.adjustInventory(req.payload));
  q('inventory.purchases.list', 'inventory', req => core.purchaseService.listPurchases(req.payload));
  q('inventory.purchases.get', 'inventory', req => core.purchaseService.getPurchase(req.payload.id));
  m('inventory.purchases.create', 'inventory', 'CREATE', req => core.purchaseService.createPurchase(req.payload));
  m('inventory.purchases.receive', 'inventory', 'UPDATE', req => core.purchaseService.receivePurchaseItems(req.payload.id, req.payload));
  m('inventory.payments.record', 'inventory', 'CREATE', req => core.paymentService.recordPayment(req.payload), { sensitivity: 'SENSITIVE' });
  m('inventory.payments.correct', 'inventory', 'CORRECT', req => core.paymentService.correctPayment(req.payload.id, req.payload), { sensitivity: 'SENSITIVE' });
  q('inventory.consumption.list', 'inventory', req => core.consumptionService.getConsumptionHistory(req.payload));
  m('inventory.consumption.record', 'inventory', 'CREATE', req => core.consumptionService.recordConsumption(req.payload));
  m('inventory.consumption.cancel', 'inventory', 'CORRECT', req => core.consumptionService.cancelConsumption(req.payload.id, req.payload));
  m('inventory.consumption.correct', 'inventory', 'CORRECT', req => core.consumptionService.correctConsumption(req.payload.id, req.payload));
  q('inventory.replenishment.status', 'inventory', req => core.replenishmentService.getReplenishmentStatus(req.payload));
  q('inventory.replenishment.calculate', 'inventory', req => {
    const payload = req.payload ?? {};
    if (payload.product && typeof payload.product === 'object') {
      return core.replenishmentService.evaluateReplenishmentNeed(payload);
    }
    return core.replenishmentService.calculateReplenishmentNeed(payload.product_id ?? payload.id, payload);
  });

  // === KNOWLEDGE LIBRARIES ===
  q('knowledge.libraries.list', 'knowledge', req => core.libraryService.listLibraries(req.payload), { sensitivity: 'INTERNAL' });
  q('knowledge.libraries.get', 'knowledge', req => core.libraryService.getLibrary(req.payload.id), { sensitivity: 'INTERNAL' });
  m('knowledge.libraries.create', 'knowledge', 'CREATE', req => core.libraryService.createLibrary(req.payload), { sensitivity: 'INTERNAL' });
  m('knowledge.libraries.disable', 'knowledge', 'UPDATE', req => core.libraryService.disableLibrary(req.payload.id), { sensitivity: 'INTERNAL' });
  m('knowledge.libraries.enable', 'knowledge', 'UPDATE', req => core.libraryService.enableLibrary(req.payload.id), { sensitivity: 'INTERNAL' });
  q('knowledge.documents.search', 'knowledge', req => core.knowledgeDocumentService.searchDocuments(req.payload), { sensitivity: 'INTERNAL' });
  q('knowledge.documents.get', 'knowledge', req => core.knowledgeDocumentService.getDocument(req.payload.id), { sensitivity: 'INTERNAL' });
  m('knowledge.documents.create', 'knowledge', 'CREATE', req => core.knowledgeDocumentService.createDocument(req.payload), { sensitivity: 'INTERNAL' });
  m('knowledge.documents.update', 'knowledge', 'UPDATE', req => core.knowledgeDocumentService.updateDocument(req.payload.id, req.payload), { sensitivity: 'INTERNAL' });
  // Catálogo único de bibliotecas (L-1 a L-6). Borrar es acceso exclusivo del usuario (ventana con token).
  q('knowledge.catalog.list', 'knowledge', req => core.libraryCatalogService.catalog({ space: req.payload?.space ?? null }), { sensitivity: 'INTERNAL' });
  q('knowledge.catalog.areas', 'knowledge', () => core.libraryCatalogService.areas(), { sensitivity: 'INTERNAL' });
  m('knowledge.catalog.area.set', 'knowledge', 'UPDATE', req => core.libraryCatalogService.setArea(req.payload.id, req.payload.area), { atomic: false, sensitivity: 'INTERNAL' });
  q('knowledge.catalog.get', 'knowledge', req => core.libraryCatalogService.describe(req.payload.id), { sensitivity: 'INTERNAL' });
  q('knowledge.catalog.inspect', 'knowledge', req => core.libraryCatalogService.inspectImport(req.payload.source, req.payload.overrides ?? {}), { sensitivity: 'INTERNAL' });
  m('knowledge.catalog.import', 'knowledge', 'CREATE', req => core.libraryCatalogService.importLibrary(req.payload.source, req.payload.overrides ?? {}), { atomic: false, sensitivity: 'INTERNAL' });
  m('knowledge.catalog.export', 'knowledge', 'EXPORT', req => core.libraryCatalogService.exportLibrary(req.payload.id), { atomic: false, sensitivity: 'INTERNAL' });
  m('knowledge.catalog.discardExport', 'knowledge', 'EXECUTE', req => core.libraryCatalogService.discardExport(req.payload.workId), { atomic: false, sensitivity: 'INTERNAL' });
  // Crear bibliotecas y su contenido desde la app (L-2, L-3)
  q('knowledge.authoring.rules', 'knowledge', () => core.libraryAuthoringService.rules(), { sensitivity: 'INTERNAL' });
  q('knowledge.authoring.choices', 'knowledge', req => core.libraryAuthoringService.choices(req.payload.tipo), { sensitivity: 'INTERNAL' });
  m('knowledge.authoring.create', 'knowledge', 'CREATE', req => core.libraryAuthoringService.createLibrary(req.payload), { atomic: false, sensitivity: 'INTERNAL' });
  m('knowledge.authoring.addPiece', 'knowledge', 'CREATE', req => core.libraryAuthoringService.addPiece(req.payload.id, req.payload), { atomic: false, sensitivity: 'INTERNAL' });
  // O-41: ver y editar un dato completo (misma id, versión siguiente)
  q('knowledge.authoring.getPiece', 'knowledge', req => core.libraryAuthoringService.getPiece(req.payload.id, req.payload.pieceId), { sensitivity: 'INTERNAL' });
  m('knowledge.authoring.updatePiece', 'knowledge', 'UPDATE', req => core.libraryAuthoringService.updatePiece(req.payload.id, req.payload.pieceId, req.payload), { atomic: false, sensitivity: 'INTERNAL' });
  m('knowledge.authoring.removePiece', 'knowledge', 'DELETE', req => core.libraryAuthoringService.removePiece(req.payload.id, req.payload.pieceId), { atomic: false, sensitivity: 'INTERNAL' });
  m('knowledge.authoring.addContent', 'knowledge', 'CREATE', req => core.libraryAuthoringService.addContent(req.payload.id, req.payload), { atomic: false, sensitivity: 'INTERNAL' });
  m('knowledge.authoring.removeContent', 'knowledge', 'DELETE', req => core.libraryAuthoringService.removeContent(req.payload.docId), { atomic: false, sensitivity: 'INTERNAL' });
  q('knowledge.authoring.media', 'knowledge', req => core.libraryAuthoringService.media(req.payload.docId), { sensitivity: 'INTERNAL' });
  m('knowledge.catalog.delete', 'knowledge', 'DELETE', req => core.libraryCatalogService.deleteLibrary(req.payload.id, { confirmName: req.payload.confirmName }), { sensitiveOperation: true, atomic: false, sensitivity: 'INTERNAL' });
  q('knowledge.formats', 'knowledge', () => core.importService.listSupportedFormats(), { sensitivity: 'PUBLIC' });
  m('knowledge.import', 'knowledge', 'CREATE', async req => {
    const job = core.importService.createImportJob(req.payload);
    return core.importService.executeImport(job.id, req.payload);
  }, { async: true, atomic: false, sensitivity: 'INTERNAL' });
  m('knowledge.importContent', 'knowledge', 'CREATE', async req => core.importService.importContent(req.payload), { async: true, atomic: false, sensitivity: 'INTERNAL' });
  m('knowledge.export', 'knowledge', 'EXPORT', async req => {
    const job = core.exportService.createExportJob(req.payload);
    return core.exportService.executeExport(job.id);
  }, { async: true, atomic: false, sensitivity: 'INTERNAL' });

  // === HABITS & ROUTINES ===
  q('habits.list', 'habits', req => core.habitService.listHabits(req.payload));
  q('habits.get', 'habits', req => core.habitService.getHabit(req.payload.id));
  q('habits.occurrences', 'habits', req => core.habitService.getHabitOccurrences(req.payload.id, req.payload));
  q('habits.history', 'habits', req => core.habitService.getHabitHistory(req.payload.id));
  q('habits.stats', 'habits', req => core.habitService.calculateHabitStatistics(req.payload.id, req.payload));
  m('habits.create', 'habits', 'CREATE', req => core.habitService.createHabit(req.payload));
  m('habits.update', 'habits', 'UPDATE', req => core.habitService.updateHabit(req.payload.id, req.payload));
  // El usuario acepta una sugerencia: queda en la bitácora y se puede deshacer
  m('habits.adjust', 'habits', 'UPDATE', req => {
    const { id, frequency, hora } = req.payload ?? {};
    const habit = core.habitService.getHabit(id);
    return core.actionLogService.record({ operation_type: 'habits.adjust', entity_type: 'habit', entity_id: habit.id, summary: `Ajuste de ${habit.name}${hora ? `: a las ${hora}` : ': cambia sus días'}` }, () => {
      if (hora) core.habitService.updateHabit(habit.id, { preferred_time_window: { ...(habit.preferred_time_window ?? {}), start: hora, end: null } });
      else core.habitService.updateHabitFrequency(habit.id, { frequency, authorized_by: 'USER' });
      return { entity_id: habit.id };
    }).result;
  }, { atomic: false });
  m('habits.updateFrequency', 'habits', 'UPDATE', req => core.habitService.updateHabitFrequency(req.payload.id, req.payload));
  m('habits.pause', 'habits', 'UPDATE', req => core.habitService.pauseHabit(req.payload.id));
  m('habits.resume', 'habits', 'UPDATE', req => core.habitService.resumeHabit(req.payload.id));
  m('habits.archive', 'habits', 'ARCHIVE', req => core.habitService.archiveHabit(req.payload.id));
  m('habits.recordOccurrence', 'habits', 'CREATE', req => core.habitService.recordHabitOccurrence(req.payload.id ?? req.payload.habit_id, req.payload));
  m('habits.correctOccurrence', 'habits', 'CORRECT', req => core.habitService.correctHabitOccurrence(req.payload.id ?? req.payload.habit_id, req.payload));

  q('routines.list', 'routines', req => core.routineService.listRoutines(req.payload));
  q('routines.get', 'routines', req => core.routineService.getRoutine(req.payload.id));
  q('routines.executions', 'routines', req => core.routineService.listRoutineExecutions(req.payload));
  q('routines.history', 'routines', req => core.routineService.getRoutineHistory(req.payload.id));
  m('routines.create', 'routines', 'CREATE', req => core.routineService.createRoutine(req.payload));
  m('routines.update', 'routines', 'UPDATE', req => core.routineService.updateRoutine(req.payload.id, req.payload));
  m('routines.archive', 'routines', 'ARCHIVE', req => core.routineService.archiveRoutine(req.payload.id));
  m('routines.addStep', 'routines', 'CREATE', req => core.routineService.addRoutineStep(req.payload.routine_id ?? req.payload.id, req.payload));
  m('routines.reorderSteps', 'routines', 'UPDATE', req => core.routineService.reorderRoutineSteps(req.payload.routine_id ?? req.payload.id, req.payload.ordered_step_ids));
  m('routines.startExecution', 'routines', 'CREATE', req => core.routineService.startRoutineExecution(req.payload.routine_id ?? req.payload.id, req.payload));
  m('routines.updateStepExecution', 'routines', 'UPDATE', req => core.routineService.updateRoutineStepExecution(req.payload.execution_id, req.payload.step_execution_id, req.payload));
  m('routines.completeExecution', 'routines', 'UPDATE', req => core.routineService.completeRoutineExecution(req.payload.execution_id, req.payload));
  m('routines.interruptExecution', 'routines', 'UPDATE', req => core.routineService.interruptRoutineExecution(req.payload.execution_id, req.payload));

  // === SESIÓN NOCTURNA (paso 9, F1.10; R-12, R-14) ===
  q('night.context', 'planning', req => core.nightSessionService.nightContext(req.payload.date), { sensitivity: 'SENSITIVE', description: 'Plan del día con ajustes, lo que falta registrar e inferencias sin revisar.' });
  m('night.recordReality', 'planning', 'UPDATE', req => core.nightSessionService.recordReality(req.payload.date, req.payload));
  m('night.recordCheckin', 'planning', 'UPDATE', req => core.nightSessionService.recordCheckin(req.payload.date, req.payload));
  q('night.checkins', 'planning', req => core.nightSessionService.listCheckins(req.payload.from, req.payload.to), { sensitivity: 'SENSITIVE', description: 'Registros del día (sueño, ánimo, peso) entre dos fechas.' });
  // H-5: alimento de biblioteca ↔ producto comprado (precio real en la lista de compras)
  // Fase B: política de salida por destino y por campo (lo de NUNCA no se puede activar)
  q('export.policy.get', 'system', () => core.exportPolicyService.get(), { bypassModuleCheck: true, description: 'Qué puede salir de la computadora, por destino y por campo.' });
  m('export.policy.set', 'system', 'UPDATE', req => core.exportPolicyService.set(req.payload ?? {}), { atomic: false, bypassModuleCheck: true });
  // Fase E: integraciones
  m('bank.csv.preview', 'finance', 'EXECUTE', req => core.bankImportService.preview(req.payload ?? {}), { atomic: false, bypassModuleCheck: true, sensitivity: 'SENSITIVE' });
  m('bank.csv.import', 'finance', 'CREATE', req => core.bankImportService.import(req.payload ?? {}), { atomic: true, bypassModuleCheck: true, sensitivity: 'SENSITIVE' });
  q('activity.list', 'personal', req => core.activityImportService.list(req.payload ?? {}), { bypassModuleCheck: true });
  m('activity.import.fit', 'personal', 'CREATE', req => core.activityImportService.importFit(req.payload ?? {}), { atomic: true, bypassModuleCheck: true });
  m('activity.import.activitywatch', 'personal', 'CREATE', req => core.activityImportService.importActivityWatch(req.payload ?? {}), { atomic: true, bypassModuleCheck: true });
  q('backup.drive.status', 'system', () => core.driveBackupService.status(), { bypassModuleCheck: true, description: 'Estado del respaldo semanal a Drive.' });
  m('backup.drive.configure', 'system', 'UPDATE', req => core.driveBackupService.configure(req.payload ?? {}), { atomic: false, bypassModuleCheck: true, description: 'Activa o apaga el respaldo semanal a Drive y su destino.' });
  m('backup.drive.run', 'system', 'EXECUTE', req => core.driveBackupService.tick({ forzar: req.payload?.forzar === true }), { async: true, atomic: false, bypassModuleCheck: true, description: 'Arma y sube ahora el respaldo a Drive.' });
  q('weather.get', 'system', () => core.weatherService.forecast({}), { bypassModuleCheck: true, description: 'Pronóstico guardado y avisos para actividades al aire libre.' });
  m('weather.location.set', 'system', 'UPDATE', req => (req.payload?.latitud === undefined ? core.weatherService.setCity(req.payload?.ciudad) : core.weatherService.setLocation(req.payload)), { async: true, atomic: false, bypassModuleCheck: true });
  m('weather.refresh', 'system', 'EXECUTE', () => core.weatherService.refresh(), { async: true, atomic: false, bypassModuleCheck: true });
  // Fase D: mes y quincena
  q('knowledge.library.search', 'knowledge', req => core.knowledgeLibraryService.search({ q: req.payload?.q ?? '', tipo: req.payload?.tipo ?? null, library: req.payload?.library ?? null, limit: req.payload?.limit ?? 8 }), { bypassModuleCheck: true, sensitivity: 'PUBLIC', description: 'Busca en las bibliotecas y devuelve cada dato con su cita (biblioteca, versión y fuente).' });
  q('preferences.list', 'knowledge', () => core.piecePreferencesService.list(), { bypassModuleCheck: true, sensitivity: 'INTERNAL', description: 'Tus preferencias por pieza: favorita, mejor evitar, nunca.' });
  m('preferences.set', 'knowledge', 'UPDATE', req => core.piecePreferencesService.set(req.payload.id, req.payload.nivel), { atomic: false, bypassModuleCheck: true, sensitivity: 'INTERNAL', description: 'Marca una pieza como favorita, neutral, mejor evitar o nunca.' });
  q('panels.get', 'finance', req => core.panelsService.get(req.payload?.id, { fecha: req.payload?.fecha ?? null }), { bypassModuleCheck: true, sensitivity: 'SENSITIVE', description: 'Paneles calculados: dinero, cuidado, fiscal, desperdicio, ayuda, aciertos, proyectos_quincena.' });
  q('period.outlook', 'planning', req => core.periodViewService.outlook({ tipo: req.payload?.tipo ?? 'mes', fecha: req.payload?.fecha ?? null }), { bypassModuleCheck: true, description: 'Lo que viene en el mes (pagos, ahorro, fechas) o la quincena (cobro, apartados, margen libre).' });
  q('period.get', 'planning', req => core.periodViewService.getPeriod({ tipo: req.payload?.tipo ?? 'mes', fecha: req.payload?.fecha ?? null }), { bypassModuleCheck: true, description: 'Resumen del mes o la quincena (se archiva al cerrar).' });
  q('period.paydays.get', 'finance', () => ({ paydays: core.periodViewService.paydays() }), { bypassModuleCheck: true });
  m('period.paydays.set', 'finance', 'UPDATE', req => core.periodViewService.setPaydays(req.payload?.paydays), { atomic: false, bypassModuleCheck: true });
  q('nighttalk.get', 'personal', () => core.nightTalkService.get(), { bypassModuleCheck: true, sensitivity: 'INTERNAL', description: 'A qué hora es la charla de actualización y cuánto dura.' });
  m('nighttalk.set', 'personal', 'UPDATE', req => core.nightTalkService.set(req.payload ?? {}), { atomic: false, bypassModuleCheck: true, description: 'Cambia la hora o la duración de la charla de actualización.' });
  q('sleep.schedule.get', 'personal', () => core.sleepScheduleService.get(), { bypassModuleCheck: true, sensitivity: 'INTERNAL', description: 'Tu horario de sueño: entre semana y fin de semana.' });
  m('sleep.schedule.set', 'personal', 'UPDATE', req => core.sleepScheduleService.set(req.payload ?? {}), { atomic: false, bypassModuleCheck: true, description: 'Cambia tu horario de sueño entre semana o de fin de semana.' });
  q('spaces.work.default.get', 'personal', () => core.workDefaultService.get(), { bypassModuleCheck: true });
  m('spaces.work.default.set', 'personal', 'UPDATE', req => core.workDefaultService.set(req.payload?.tipo ?? null), { atomic: false, bypassModuleCheck: true });
  // Fase C: puente por carpetas con agentes externos
  q('bridge.status', 'system', () => core.bridgeService.status(), { bypassModuleCheck: true, description: 'Carpeta del puente, pendientes y formato.' });
  m('bridge.folder.set', 'system', 'UPDATE', req => {
    const res = core.bridgeService.setFolder(req.payload?.carpeta ?? null);
    // Al elegir carpeta, los planes se entregan en ese momento
    return res.carpeta ? { ...res, entrega: core.bridgeService.deliverPlans() } : res;
  }, { atomic: false, bypassModuleCheck: true });
  m('bridge.process', 'system', 'EXECUTE', () => core.bridgeService.processInbox(), { atomic: false, bypassModuleCheck: true, quietWhen: (r) => !r?.archivos });
  m('bridge.publish', 'system', 'EXECUTE', () => core.bridgeService.publishPlans(), { atomic: false, bypassModuleCheck: true, quietWhen: (r) => !r?.publicado || (r.escritos ?? []).length === 0, description: 'Puente v2: publica los planes diario, semanal, quincenal y mensual en NexusLunar/planes/' });
  m('bridge.export.v1', 'system', 'EXECUTE', req => core.bridgeService.exportPlanV1(req.payload ?? {}), { atomic: false, bypassModuleCheck: true, quietWhen: (r) => Boolean(r?.omitido) });
  m('bridge.export', 'system', 'EXECUTE', req => core.bridgeService.exportPlan(req.payload ?? {}), { atomic: false, bypassModuleCheck: true });
  q('bridge.quarantine.list', 'system', () => core.bridgeService.listQuarantine(), { bypassModuleCheck: true });
  m('bridge.quarantine.resolve', 'system', 'UPDATE', req => core.bridgeService.resolveQuarantine(req.payload?.event_id, req.payload?.accion), { atomic: false, bypassModuleCheck: true });
  // Bloque D: deshacer un ticket en un paso (gasto, compra, despensa e imagen)
  m('tickets.undoExpense', 'finance', 'CORRECT', req => core.transactionService.executeAtomicOperation(() => {
    const { transaction_id: id, account_id, amount, description, purchase_id } = req.payload ?? {};
    core.financialTransactionService.recordAdjustment({ account_id, amount, category: 'reversion_ia', description, reason: 'Usuario deshizo el gasto de un ticket' });
    if (purchase_id) core.ticketPurchaseService.undo({ purchase_id });
    core.ecosystemHubService.unlinkReceipts(id);
    return { transaction_id: id, purchase_id: purchase_id ?? null, deshecho: true };
  }), { atomic: false, bypassModuleCheck: true });
  m('tickets.undo', 'finance', 'UPDATE', req => core.ticketPurchaseService.undo(req.payload ?? {}), { atomic: false, bypassModuleCheck: true });
  q('food.links.list', 'knowledge', () => core.foodPriceService.listLinks(), { description: 'Enlaces alimento de biblioteca ↔ producto comprado.' });
  q('food.prices.real', 'knowledge', req => core.foodPriceService.realPrices(req.payload.date || core.clock.todayDate()), { description: 'Precio real por kg de los alimentos enlazados (compras de los últimos 90 días).' });
  m('food.links.set', 'knowledge', 'CREATE', req => core.foodPriceService.setLink(req.payload));
  m('food.links.remove', 'knowledge', 'ARCHIVE', req => core.foodPriceService.removeLink(req.payload));
  q('night.foodLog', 'planning', req => core.nightSessionService.foodLog(req.payload.from, req.payload.to), { sensitivity: 'SENSITIVE', description: 'Comidas registradas entre dos fechas.' });
  q('night.meals', 'planning', req => core.nightSessionService.mealsOfDay(req.payload.date), { sensitivity: 'SENSITIVE', description: 'Las 5 comidas del menú sellado y lo que se registró' });
  q('night.realDay', 'planning', req => core.nightSessionService.realDay(req.payload.date), { sensitivity: 'SENSITIVE', description: 'Lo comido de verdad en un día contra su meta (F-2).' });
  q('night.realWeek', 'planning', req => core.nightSessionService.realWeek(req.payload.date), { sensitivity: 'SENSITIVE', description: 'Total real de la semana y días fuera de tolerancia (F-3, D-3).' });
  m('night.recordMeals', 'planning', 'UPDATE', req => core.nightSessionService.recordMeals(req.payload.date, { todas: req.payload.todas ?? null, comidas: req.payload.comidas ?? [] }));
  q('checks.list', 'planning', req => core.checksService.listChecks(req.payload), { sensitivity: 'SENSITIVE', description: 'Tus checks diarios.' });
  q('checks.day', 'planning', req => core.checksService.forDate(req.payload.date), { sensitivity: 'SENSITIVE', description: 'Checks de un día y cuestionarios que tocan.' });
  q('checks.history', 'planning', req => core.checksService.history(req.payload.from, req.payload.to), { sensitivity: 'SENSITIVE', description: 'Respuestas de checks y cuestionarios entre dos fechas.' });
  m('checks.save', 'planning', 'UPDATE', req => core.checksService.saveCheck(req.payload));
  m('checks.answer', 'planning', 'UPDATE', req => core.checksService.answerCheck(req.payload.date, req.payload));
  m('questionnaires.answer', 'planning', 'UPDATE', req => core.checksService.answerQuestionnaire(req.payload.date, req.payload));
  m('night.markHabit', 'planning', 'UPDATE', req => core.nightSessionService.markHabit(req.payload.date, req.payload));
  m('night.setHabitMomentary', 'planning', 'UPDATE', req => core.nightSessionService.setHabitMomentary(req.payload.id, req.payload.momentary === true));
  m('night.addMolestia', 'planning', 'UPDATE', req => core.nightSessionService.addMolestia(req.payload.date, req.payload));
  m('night.answerMolestia', 'planning', 'UPDATE', req => core.nightSessionService.answerMolestia(req.payload.date, req.payload.zona, req.payload.sigue === true));
  m('night.confirmAdjustment', 'planning', 'UPDATE', req => core.nightSessionService.confirmAdjustment(req.payload.id, Boolean(req.payload.happened)));
  m('night.close', 'planning', 'EXECUTE', req => core.nightSessionService.closeNight(req.payload.date, { answers: req.payload.answers ?? {} }));
  // F-5 (C-7): bitácora nueva y papelera desde la app
  q('actionlog.list', 'planning', req => core.actionLogService.list({
    inferredOnly: Boolean(req.payload.inferredOnly),
    origin: req.payload.origin || null,
    reviewStatus: req.payload.reviewStatus || null,
    from: req.payload.from || null,
    limit: Math.min(Number(req.payload.limit) || 60, 300),
  }), { sensitivity: 'SENSITIVE', description: 'Bitácora de cambios con su origen y estado de revisión (R-15).' });
  // O-13: deshacer también lo que solo se revierte con su operación inversa (gastos, enlaces)
  m('actionlog.undo', 'planning', 'EXECUTE', async req => core.actionLogService.undoAny(req.payload.id, { origin: 'USER_DIRECT', executeOperationAsync: (opReq) => core.executeOperationAsync(opReq) }), { async: true, atomic: false, bypassModuleCheck: true });
  m('actionlog.review', 'planning', 'UPDATE', req => core.actionLogService.review(req.payload.id, req.payload.status), { atomic: false, bypassModuleCheck: true });
  q('trash.list', 'planning', () => core.actionLogService.listTrash({}).map(({ row, row_json, ...t }) => t), { sensitivity: 'SENSITIVE', description: 'Lo que está en la papelera y se puede recuperar.' });
  m('trash.restore', 'planning', 'EXECUTE', req => core.actionLogService.restoreFromTrash(req.payload.id, { origin: 'USER_DIRECT' }), { atomic: false, bypassModuleCheck: true });

  // Paso 12 (F1.13): política de inferencias y menciones. Decisión 2026-12-12: sin
  // modos forzados en Ajustes; Nexus aprende solo de lo que conservas o deshaces.
  q('inference.policy', 'planning', () => core.actionLogService.inferencePolicy(), { description: 'Modo de cada tipo de inferencia (aplica, destaca o solo menciona)' });
  q('night.mentions', 'planning', req => core.actionLogService.listMentions({ state: req.payload.state ?? 'PENDING' }), { sensitivity: 'SENSITIVE' });
  m('night.mention.confirm', 'planning', 'UPDATE', req => core.nightSessionService.confirmMention(req.payload.id));
  m('night.mention.dismiss', 'planning', 'UPDATE', req => core.nightSessionService.dismissMention(req.payload.id));
  q('planning.schedule.get', 'planning', () => core.planScheduleService.get(), { bypassModuleCheck: true, description: 'Hora en que se aprueba y publica la semana, y en que se publican quincena y mes.' });
  m('planning.schedule.set', 'planning', 'UPDATE', req => core.planScheduleService.set(req.payload ?? {}), { atomic: false, bypassModuleCheck: true });
  m('week.draft.auto', 'planning', 'EXECUTE', () => core.weekAutoBuildService.tick(), { quietWhen: (r) => !r?.armado });
  m('night.form', 'planning', 'EXECUTE', req => core.nightSessionService.closeNightForm(req.payload.date, req.payload.form ?? {}));

  // === BORRADOR SEMANAL: armar, editar, aprobar y sellar (paso 11a, F1.12; R-01 a R-04) ===
  q('week.draft.get', 'planning', req => core.weekDraftService.getDraft(req.payload.weekStart, { version: req.payload.version ?? null }), { sensitivity: 'SENSITIVE', description: 'Borrador de la semana: bloques, entregables, sin espacio, versiones y diferencias.' });
  q('day.layers', 'planning', req => core.nightSessionService.dayLayers(req.payload.date), { sensitivity: 'SENSITIVE', description: 'Plan aprobado, plan del día y lo real de una fecha (3 capas).' });
  q('week.approved.list', 'planning', () => core.weekPlanRepository.listApproved().map((w) => ({ week_start: w.week_start, status: w.status, approved_version: w.approved_version, approved_at: w.approved_at, sealed_hash: w.sealed_hash })), { sensitivity: 'INTERNAL', description: 'Semanas aprobadas y selladas (reemplaza a las baselines del motor anterior, O-28).' });
  q('week.seal.verify', 'planning', req => core.weekDraftService.verifySeal(req.payload.weekStart), { sensitivity: 'INTERNAL' });
  m('week.draft.build', 'planning', 'CREATE', req => core.weekDraftService.buildDraft(req.payload.weekStart));
  m('week.draft.move', 'planning', 'UPDATE', req => core.weekDraftService.moveItem(req.payload.weekStart, req.payload));
  m('week.draft.resize', 'planning', 'UPDATE', req => core.weekDraftService.resizeItem(req.payload.weekStart, req.payload));
  m('week.draft.remove', 'planning', 'UPDATE', req => core.weekDraftService.removeItem(req.payload.weekStart, req.payload));
  m('week.draft.add', 'planning', 'UPDATE', req => core.weekDraftService.addItem(req.payload.weekStart, req.payload));
  m('week.draft.constraint', 'planning', 'UPDATE', req => core.weekDraftService.setConstraint(req.payload.weekStart, req.payload));
  m('week.draft.approve', 'planning', 'APPROVE', req => {
    const res = core.weekDraftService.approve(req.payload.weekStart);
    // H-68: entrega inmediata de los planes y, si está activo, respaldo a Drive
    const entrega = core.bridgeService?.deliverPlans?.() ?? null;
    if (core.driveBackupService?.status?.().activo) setTimeout(() => { core.driveBackupService.tick().catch(() => {}); }, 0).unref?.();
    return { ...res, entrega };
  });

  // === RESUMEN MATUTINO (paso 10, F1.11; R-13) ===
  q('morning.brief.preview', 'planning', req => core.morningBriefService.morningBrief(req.payload.date, { useAi: req.payload.useAi === true, store: false }), { async: true, sensitivity: 'SENSITIVE', description: 'Resumen matutino calculado por reglas, sin guardar (con useAi: true lo redacta la IA).' });
  m('morning.brief', 'planning', 'EXECUTE', req => core.morningBriefService.morningBrief(req.payload.date, { useAi: req.payload.useAi !== false, store: true }), { async: true, atomic: false });

  // === ADAPTATION & PROACTIVITY ===
  q('adaptation.observations.list', 'adaptation', req => core.adaptiveAnalysisService.listObservations(req.payload));
  q('adaptation.suggestions.list', 'adaptation', req => core.adaptiveAnalysisService.listSuggestions(req.payload));
  q('adaptation.analyzeHistory', 'adaptation', req => core.adaptiveAnalysisService.analyzeExecutionHistory(req.payload));
  q('adaptation.interventions.list', 'adaptation', req => core.proactivityService.listInterventions(req.payload));
  m('adaptation.interventions.evaluate', 'adaptation', 'EXECUTE', req => core.proactivityService.evaluateInterventionConditions(req.payload));
  m('adaptation.identifyPatterns', 'adaptation', 'CREATE', req => core.adaptiveAnalysisService.identifyPatterns(req.payload));
  m('adaptation.generateSuggestions', 'adaptation', 'CREATE', () => core.adaptiveAnalysisService.generateAdaptationSuggestions());
  m('adaptation.respondSuggestion', 'adaptation', 'APPROVE', req => core.adaptiveAnalysisService.respondToSuggestion(req.payload.id, req.payload));
  m('adaptation.applySuggestion', 'adaptation', 'EXECUTE', req => {
    if (typeof core.adaptiveAnalysisService.applySuggestion !== 'function') {
      throw new NexusError(ERROR_CODES.SERVICE_UNAVAILABLE, 'applySuggestion aún no está disponible.');
    }
    const authorizedBy = req.authorization?.authorized_by ?? req.payload?.authorized_by ?? req.payload?.authorizedBy;
    return core.adaptiveAnalysisService.applySuggestion(req.payload.id, { authorizedBy });
  }, { sensitiveOperation: true });
  m('adaptation.interventions.dismiss', 'adaptation', 'UPDATE', req => core.proactivityService.dismissIntervention(req.payload.id));

  // === AI PREPARED & CIO ===
  q('ai.status', 'ai_prepared', () => core.aiInteractionService.getAvailabilityStatus(), { sensitivity: 'INTERNAL' });
  q('ai.providers.list', 'ai_prepared', () => core.aiProviderRegistry.listProviders(), { sensitivity: 'INTERNAL' });
  q('ai.tools.list', 'ai_prepared', () => core.aiToolService.listAvailableTools(), { sensitivity: 'INTERNAL' });
  m('ai.providers.register', 'ai_prepared', 'CREATE', req => core.aiProviderRegistry.registerProvider(req.payload), { sensitivity: 'SENSITIVE' });
  m('ai.conversations.create', 'ai_prepared', 'CREATE', req => core.aiConversationService.createConversation(req.payload));
  m('ai.proposals.create', 'ai_prepared', 'CREATE', req => core.aiOperationService.createOperationProposal(req.payload));
  m('ai.proposals.validate', 'ai_prepared', 'UPDATE', req => core.aiOperationService.validateOperation(req.payload.id));
  m('ai.proposals.authorize', 'ai_prepared', 'APPROVE', req => core.aiOperationService.requestAuthorization(req.payload.id, req.payload), { sensitivity: 'SENSITIVE' });
  m('ai.proposals.execute', 'ai_prepared', 'EXECUTE', req => core.aiOperationService.executeOperation(req.payload.id), { sensitiveOperation: true, sensitivity: 'SENSITIVE' });
  q('cio.contract', 'ai_prepared', () => core.cioBridge.getContractInfo(), { sensitivity: 'PUBLIC' });
  m('cio.receiveSignal', 'ai_prepared', 'CREATE', req => core.cioBridge.receiveExternalSignal(req.payload));

  // === SPECIALIZED SPACES & COPILOT BRIDGE (el motor anterior se retiró en O-28) ===
  q('spaces.snapshot', 'personal', req => {
    const referenceDate = req.payload?.referenceDate ?? core.clock.todayDate();
    const snap = core.specializedSpacesService.getSnapshot();
    return {
      profile: snap.profile,
      biometricsUpdatedAt: snap.biometricsUpdatedAt,
      latestWeight: snap.latestWeight ?? null,
      latestClinicalPanel: core.specializedSpacesService.getLatestClinicalPanel(),
      unpaidCommitments: core.specializedSpacesService.detectUnpaidCommitments(referenceDate),
      biometricFreshness: core.specializedSpacesService.checkBiometricFreshness(referenceDate),
    };
  });
  q('spaces.commitments.unpaid', 'finance', req =>
    core.specializedSpacesService.detectUnpaidCommitments(req.payload?.referenceDate ?? core.clock.todayDate()),
    { sensitivity: 'SENSITIVE' }
  );
  q('spaces.catalog', 'personal', () => ({
    clinicalRanges: CLINICAL_RANGES,
    standardExercises: STANDARD_EXERCISES,
  }), { sensitivity: 'PUBLIC', description: 'Catálogo canónico de rangos clínicos y ejercicios estándar.' });

  // El perfil guarda también empleos y análisis: cada cambio se puede deshacer
  const logged = (operation_type, summary, mutate) => core.actionLogService.record({ operation_type, entity_type: 'personal_profile', entity_id: 'default', summary }, mutate).result;

  m('spaces.profile.save', 'personal', 'CREATE', req =>
    logged('spaces.profile.save', 'Perfil guardado', () => core.specializedSpacesService.saveProfile(req.payload?.profile ?? req.payload, {
      recordedAt: req.payload?.recordedAt ?? core.clock.nowIso(),
    })),
    { atomic: false }
  );
  m('spaces.biometrics.update', 'personal', 'UPDATE', req =>
    core.specializedSpacesService.updateBiometricsSpace(req.payload?.biometrics ?? req.payload, {
      recordedAt: req.payload?.recordedAt ?? core.clock.nowIso(),
    })
  );
  m('spaces.clinical.record', 'personal', 'CREATE', req =>
    logged('spaces.clinical.record', 'Análisis clínico guardado', () => core.specializedSpacesService.recordClinicalLabPanel(req.payload?.panel ?? req.payload, {
      recordedAt: req.payload?.recordedAt ?? core.clock.nowIso(),
    })),
    { atomic: false, sensitivity: 'SENSITIVE' }
  );
  m('spaces.employments.update', 'personal', 'UPDATE', req =>
    logged('spaces.employments.update', 'Empleos actualizados', () => core.specializedSpacesService.updateEmploymentsSpace(req.payload?.employments, {
      recordedAt: req.payload?.recordedAt ?? core.clock.nowIso(),
    })),
    { atomic: false, sensitivity: 'SENSITIVE' }
  );
  m('spaces.commitments.update', 'finance', 'UPDATE', req =>
    core.specializedSpacesService.updateRecurringCommitmentsSpace(
      req.payload?.recurringCommitments ?? req.payload?.commitments,
      { recordedAt: req.payload?.recordedAt ?? core.clock.nowIso() }
    ),
    { sensitivity: 'SENSITIVE' }
  );
  m('spaces.commitments.pay', 'finance', 'CREATE', req => {
    const paidAt = req.payload?.paidAt ?? core.clock.nowIso();
    let financeTransaction = null;
    if (req.payload?.account_id) {
      financeTransaction = core.financialTransactionService.recordExpense({
        account_id: req.payload.account_id,
        amount: req.payload.amount,
        category: req.payload.category ?? 'recurring_commitment',
        description: `Pago compromiso: ${req.payload.commitmentName}`,
        occurred_at: paidAt,
      });
    }
    const payment = core.specializedSpacesService.recordCommitmentPayment({
      ...req.payload,
      paidAt,
      notes: [req.payload?.notes, financeTransaction && `tx:${financeTransaction.id}`].filter(Boolean).join(' ') || null,
    });
    if (financeTransaction) return { ...payment, financeTransaction };
    return payment;
  }, { sensitivity: 'SENSITIVE' });
  // Un toque en «Pagado»: anota el gasto y marca el pago en el mismo paso
  m('finance.payDue', 'finance', 'CREATE', req => core.payDue.payDue(req.payload ?? {}), { sensitivity: 'SENSITIVE' });
  // Quitar un movimiento; si era un pago, el pago vuelve a quedar pendiente
  const quitarMovimiento = id => {
    const out = core.financialTransactionService.voidTransaction(id);
    const compromiso = core.financialCommitmentService.reopenByTransaction(id);
    const pago = (core.specializedSpacesService.getSnapshot()?.commitmentPayments ?? []).find(p => p.notes?.includes(`tx:${id}`));
    if (pago) core.specializedSpacesService.removeCommitmentPayment(pago.id);
    // Lo necesario para volver a ponerlo igual si se deshace
    return { ...out, restaurar: { id, compromiso_id: compromiso, pago: pago ? { commitmentName: pago.commitmentName, amount: pago.amount, paidAt: pago.paidAt, periodKey: pago.periodKey ?? null, notes: pago.notes ?? null } : null } };
  };
  m('finance.voidTransaction', 'finance', 'EXECUTE', req => quitarMovimiento(req.payload?.id), { sensitivity: 'SENSITIVE' });
  // Deshacer de «quitar un movimiento»: vuelve a contar, y el pago vuelve a quedar pagado
  m('finance.restoreTransaction', 'finance', 'EXECUTE', req => {
    const { id, compromiso_id: compromiso, pago } = req.payload ?? {};
    const out = core.financialTransactionService.restoreTransaction(id);
    if (compromiso) core.financialCommitmentService.updateFinancialCommitment(compromiso, { status: 'SETTLED', settled_transaction_id: id });
    if (pago) core.specializedSpacesService.recordCommitmentPayment(pago);
    return out;
  }, { sensitivity: 'SENSITIVE' });
  // Deshacer de Atrium: quitar el pago recurrente o la marca de pagado que acaba de poner
  m('spaces.commitments.remove', 'finance', 'UPDATE', req => {
    const list = core.specializedSpacesService.getSnapshot().profile?.recurringCommitments ?? [];
    const i = list.map((c) => c.name).lastIndexOf(req.payload?.name);
    if (i < 0) return { quitado: false };
    core.specializedSpacesService.updateRecurringCommitmentsSpace(list.filter((_, j) => j !== i), { recordedAt: core.clock.nowIso() });
    return { quitado: true };
  }, { sensitivity: 'SENSITIVE' });
  m('spaces.commitments.unpay', 'finance', 'UPDATE', req => {
    const { id, account_id: account, amount } = req.payload ?? {};
    const removed = core.specializedSpacesService.removeCommitmentPayment(id);
    const ligado = removed?.notes?.match(/tx:(\S+)/)?.[1];
    if (ligado) core.financialTransactionService.voidTransaction(ligado);
    else if (removed && account) core.financialTransactionService.recordAdjustment({ account_id: account, amount: Number(amount), category: 'reversion_ia', description: `Reversión de pago: ${removed.commitmentName}`, reason: 'Deshiciste el pago de un compromiso' });
    return { quitado: Boolean(removed) };
  }, { sensitivity: 'SENSITIVE' });
  m('copilot.proposals.draft', 'ai_prepared', 'EXECUTE', async req =>
    core.copilotBridge.draftProposalsFromText({
      text: req.payload?.text ?? '',
      context: req.payload?.context ?? {},
    }),
    { async: true, atomic: false }
  );

  // === WELLBEING, DASHBOARDS, MASTER CALENDAR & COPILOT CHAT ===
  q('wellbeing.mood.list', 'personal', req => core.wellbeingService.listMoodEntries(req.payload ?? {}), { sensitivity: 'SENSITIVE' });
  // H-47: el ánimo también va al registro del día, que es lo que lee la agenda (semana de alivio)
  m('wellbeing.mood.record', 'personal', 'CREATE', req => {
    const saved = core.wellbeingService.recordMoodEntry(req.payload);
    core.nightSessionService.recordCheckin(saved.entry_date, { mood: saved.mood_score, energy: saved.energy_level, stress: saved.stress_level });
    return saved;
  }, { sensitivity: 'SENSITIVE' });
  q('wellbeing.dates.list', 'time', req => core.wellbeingService.listImportantDates(req.payload ?? {}));
  m('wellbeing.dates.create', 'time', 'CREATE', req => core.wellbeingService.createImportantDate(req.payload));
  m('wellbeing.dates.update', 'time', 'UPDATE', req => core.wellbeingService.updateImportantDate(req.payload.id, req.payload));
  m('wellbeing.dates.archive', 'time', 'ARCHIVE', req => core.wellbeingService.archiveImportantDate(req.payload.id));

  q('dashboard.habitsMood', 'personal', req => core.dashboardAggregatorService.getHabitsAndMoodDashboard(req.payload ?? {}), { sensitivity: 'SENSITIVE' });
  q('dashboard.projectsGoals', 'personal', req => core.dashboardAggregatorService.getProjectsAndGoalsDashboard(req.payload ?? {}), { sensitivity: 'SENSITIVE' });
  q('dashboard.masterCalendar', 'time', req => core.dashboardAggregatorService.getMasterCalendar(req.payload ?? {}), { sensitivity: 'SENSITIVE' });

  q('copilot.chat.list', 'ai_prepared', req => core.copilotChatService.listConversations(req.payload ?? {}), { sensitivity: 'INTERNAL' });
  q('copilot.chat.messages', 'ai_prepared', req => core.copilotChatService.getConversationMessages(req.payload.id ?? req.payload.conversationId), { sensitivity: 'SENSITIVE' });
  m('copilot.chat.daily', 'ai_prepared', 'CREATE', req => core.copilotChatService.getOrCreateDailyConversation(req.payload ?? {}), { atomic: false, sensitivity: 'INTERNAL' });
  m('copilot.chat.dailyClose', 'ai_prepared', 'EXECUTE', req => core.copilotChatService.summarizeDailyConversation(req.payload ?? {}), { async: true, atomic: false, sensitivity: 'SENSITIVE' });
  m('copilot.chat.send', 'ai_prepared', 'EXECUTE', req => core.copilotChatService.sendMessage(req.payload ?? {}), { async: true, atomic: false, sensitivity: 'SENSITIVE' });

  // === IA LOCAL DINÁMICA (OLLAMA), PROPUESTAS PERSISTENTES Y CAPA MCP ===
  q('ai.config.get', 'ai_prepared', () => core.ollamaRuntimeService.getConfig(), { sensitivity: 'INTERNAL', bypassModuleCheck: true });
  m('ai.config.update', 'ai_prepared', 'UPDATE', req => core.ollamaRuntimeService.updateConfig(req.payload ?? {}), { sensitivity: 'INTERNAL', bypassModuleCheck: true });
  q('ai.ollama.models', 'ai_prepared', async req => core.ollamaRuntimeService.listModels({ endpoint: req.payload?.endpoint ?? null }), { async: true, sensitivity: 'INTERNAL', bypassModuleCheck: true });
  q('ai.ollama.loaded', 'ai_prepared', async req => core.ollamaRuntimeService.listLoadedModels({ endpoint: req.payload?.endpoint ?? null }), { async: true, sensitivity: 'INTERNAL', bypassModuleCheck: true });
  m('ai.ollama.unload', 'ai_prepared', 'EXECUTE', async req => core.ollamaRuntimeService.unloadLoadedModels({ keepModel: req.payload?.keepModel ?? null, endpoint: req.payload?.endpoint ?? null }), { async: true, atomic: false, sensitivity: 'INTERNAL', bypassModuleCheck: true });
  q('ai.ollama.processStatus', 'ai_prepared', async req => core.ollamaProcessManager.getStatus({ endpoint: req.payload?.endpoint ?? null }), { async: true, sensitivity: 'INTERNAL', bypassModuleCheck: true });
  m('ai.ollama.start', 'ai_prepared', 'EXECUTE', async req => core.ollamaProcessManager.start({ endpoint: req.payload?.endpoint ?? null }), { async: true, atomic: false, sensitivity: 'INTERNAL', bypassModuleCheck: true });
  m('ai.ollama.stop', 'ai_prepared', 'EXECUTE', async () => core.ollamaProcessManager.stop(), { async: true, atomic: false, sensitivity: 'INTERNAL', bypassModuleCheck: true });

  // Avisos de la IA que esperan al usuario (confirmaciones y dudas)
  q('ai.confirmations.list', 'ai_prepared', req => core.pendingConfirmationService.list(req.payload ?? {}), { sensitivity: 'SENSITIVE', bypassModuleCheck: true });
  m('ai.confirmations.confirm', 'ai_prepared', 'EXECUTE', async req => core.pendingConfirmationService.confirm(req.payload?.id), { async: true, atomic: false, sensitivity: 'SENSITIVE', bypassModuleCheck: true });
  m('ai.confirmations.cancel', 'ai_prepared', 'EXECUTE', req => core.pendingConfirmationService.cancel(req.payload?.id), { sensitivity: 'SENSITIVE', bypassModuleCheck: true });
  q('copilot.proposals.list', 'ai_prepared', req => core.copilotChatService.listPendingProposals(req.payload ?? {}), { sensitivity: 'SENSITIVE' });
  m('copilot.proposals.create', 'ai_prepared', 'CREATE', req => core.copilotChatService.createProposal(req.payload ?? {}), { sensitivity: 'SENSITIVE' });
  m('copilot.proposals.apply', 'ai_prepared', 'EXECUTE', async req =>
    core.copilotChatService.applyProposal(req.payload?.id, {
      authorizedBy: req.source?.actor_id ?? 'user',
    }),
    { async: true, atomic: false, sensitivity: 'SENSITIVE' }
  );
  m('copilot.proposals.reject', 'ai_prepared', 'EXECUTE', req => core.copilotChatService.rejectProposal(req.payload?.id), { sensitivity: 'SENSITIVE' });

  q('mcp.tools.list', 'ai_prepared', req => core.mcpServer.listTools(req.payload ?? {}), { sensitivity: 'INTERNAL', bypassModuleCheck: true });
  m('mcp.rpc', 'ai_prepared', 'EXECUTE', async req => core.mcpServer.handleJsonRpc(req.payload), { async: true, atomic: false, sensitivity: 'INTERNAL', bypassModuleCheck: true });

  // === PRODUCTIVIDAD, SINCRONIZACIÓN ANDROID Y VOZ LOCAL ===
  q('sync.bundle.get', 'system', req => core.syncBundleService.buildMobileBundle(req.payload ?? {}), { sensitivity: 'SENSITIVE', bypassModuleCheck: true });
  m('sync.mobile.push', 'system', 'CREATE', req => core.syncBundleService.ingestMobileUpdates(req.payload ?? {}), { async: true, atomic: false, sensitivity: 'SENSITIVE', bypassModuleCheck: true });
  q('voice.capabilities', 'system', () => core.localVoiceService.getVoiceCapabilities(), { sensitivity: 'PUBLIC', bypassModuleCheck: true });
  m('voice.speak', 'system', 'EXECUTE', async req => core.localVoiceService.synthesizeSpeech(req.payload ?? {}), { async: true, atomic: false, sensitivity: 'INTERNAL', bypassModuleCheck: true });

  // === ECOSISTEMA BIDIRECCIONAL, INBOX, DOMINIOS EXTENDIDOS, PERMISOS Y COLA IA ===
  q('inbox.list', 'memory', req => core.ecosystemHubService.listInbox(req.payload ?? {}), { sensitivity: 'SENSITIVE' });
  m('inbox.capture', 'memory', 'CREATE', req => core.ecosystemHubService.captureInbox(req.payload ?? {}), { atomic: false, sensitivity: 'SENSITIVE' });
  m('inbox.resolve', 'memory', 'EXECUTE', req => core.ecosystemHubService.resolveInboxItem(req.payload?.id, req.payload ?? {}), { atomic: false, sensitivity: 'SENSITIVE' });

  q('ai.permissions.get', 'ai_prepared', () => core.ecosystemHubService.getAiPermissions(), { sensitivity: 'INTERNAL', bypassModuleCheck: true });
  m('ai.permissions.update', 'ai_prepared', 'UPDATE', req => core.ecosystemHubService.updateAiPermissions(req.payload ?? {}), { atomic: false, sensitivity: 'INTERNAL', bypassModuleCheck: true });

  q('ai.queue.list', 'ai_prepared', req => core.ecosystemHubService.listAiQueue(req.payload ?? {}), { sensitivity: 'SENSITIVE', bypassModuleCheck: true });
  m('ai.queue.enqueue', 'ai_prepared', 'CREATE', req => core.ecosystemHubService.enqueueAiJob(req.payload ?? {}), { atomic: false, sensitivity: 'SENSITIVE', bypassModuleCheck: true });
  m('ai.queue.run', 'ai_prepared', 'EXECUTE', async req => core.ecosystemHubService.runAiJob(req.payload?.id), { async: true, atomic: false, sensitivity: 'SENSITIVE', bypassModuleCheck: true });

  q('domains.records.list', 'memory', req => core.ecosystemHubService.listDomainRecords(req.payload ?? {}), { sensitivity: 'SENSITIVE' });
  m('domains.records.create', 'memory', 'CREATE', req => core.ecosystemHubService.createDomainRecord(req.payload ?? {}), { atomic: false, sensitivity: 'SENSITIVE' });
  m('domains.records.update', 'memory', 'UPDATE', req => core.ecosystemHubService.updateDomainRecord(req.payload?.id, req.payload ?? {}), { atomic: false, sensitivity: 'SENSITIVE' });
  m('domains.records.toggle', 'memory', 'UPDATE', req => core.ecosystemHubService.toggleDomainRecordStatus(req.payload?.id, req.payload ?? {}), { atomic: false, sensitivity: 'SENSITIVE' });

  q('ai.actions.list', 'ai_prepared', req => core.ecosystemHubService.listAiActions(req.payload ?? {}), { sensitivity: 'SENSITIVE', bypassModuleCheck: true });
  m('ai.actions.undo', 'ai_prepared', 'EXECUTE', async req =>
    core.ecosystemHubService.undoAiAction(req.payload?.id, {
      executeOperationAsync: (opReq) => core.executeOperationAsync(opReq),
    }),
    { async: true, atomic: false, sensitivity: 'SENSITIVE', bypassModuleCheck: true }
  );

  q('ecosystem.feed', 'system', req => core.ecosystemHubService.getEcosystemFeed(req.payload ?? {}), { sensitivity: 'SENSITIVE', bypassModuleCheck: true });
  m('ecosystem.push', 'system', 'CREATE', req => core.ecosystemHubService.pushEcosystemUpdate(req.payload ?? {}), { atomic: false, sensitivity: 'SENSITIVE', bypassModuleCheck: true });

  q('system.search', 'system', req => core.ecosystemHubService.globalSearch(req.payload ?? {}), { sensitivity: 'SENSITIVE', bypassModuleCheck: true });
  q('ai.morningReview.list', 'ai_prepared', () => core.ecosystemHubService.listMorningReview(), { sensitivity: 'SENSITIVE', bypassModuleCheck: true });
  m('ai.morningReview.resolve', 'ai_prepared', 'EXECUTE', req => core.ecosystemHubService.resolveMorningReview(req.payload?.id, req.payload ?? {}), { atomic: false, sensitivity: 'SENSITIVE', bypassModuleCheck: true });
  q('vault.receipts.list', 'finance', req => core.ecosystemHubService.listReceipts(req.payload ?? {}), { sensitivity: 'SENSITIVE', bypassModuleCheck: true });
  m('vault.receipts.save', 'finance', 'CREATE', async req => core.ecosystemHubService.saveReceipt(req.payload ?? {}), { async: true, atomic: false, sensitivity: 'SENSITIVE', bypassModuleCheck: true });
  m('vault.receipts.recordExpense', 'finance', 'EXECUTE', req => core.ecosystemHubService.recordExpenseFromReceipt(req.payload?.id, req.payload ?? {}), { atomic: false, sensitivity: 'SENSITIVE', bypassModuleCheck: true });
  q('system.purgePreview', 'system', () => core.purgeService.getPurgePreview(), { sensitivity: 'SENSITIVE', bypassModuleCheck: true });
  q('spacesV2.catalog', 'memory', req => core.structuredSpacesService.getCatalog(req.payload ?? {}), { sensitivity: 'INTERNAL', bypassModuleCheck: true });
  q('spacesV2.items.query', 'memory', req => core.structuredSpacesService.queryItems(req.payload ?? {}), { sensitivity: 'SENSITIVE', bypassModuleCheck: true });
  q('spacesV2.items.get', 'memory', req => core.structuredSpacesService.getItem(req.payload?.id, req.payload ?? {}), { sensitivity: 'SENSITIVE', bypassModuleCheck: true });
  m('spacesV2.items.save', 'memory', 'CREATE', req => core.structuredSpacesService.saveItem(req.payload ?? {}), { atomic: false, sensitivity: 'SENSITIVE', bypassModuleCheck: true });
  m('spacesV2.items.update', 'memory', 'UPDATE', req => core.structuredSpacesService.saveItem(req.payload ?? {}), { atomic: false, sensitivity: 'SENSITIVE', bypassModuleCheck: true });
  m('spacesV2.events.log', 'memory', 'CREATE', req => core.structuredSpacesService.logEvent(req.payload ?? {}), { atomic: false, sensitivity: 'SENSITIVE', bypassModuleCheck: true });
  m('spacesV2.events.undo', 'memory', 'EXECUTE', req => core.structuredSpacesService.undoEvent(req.payload?.id), { sensitivity: 'SENSITIVE', bypassModuleCheck: true });
  m('spacesV2.events.restore', 'memory', 'EXECUTE', req => core.structuredSpacesService.restoreEvent(req.payload ?? {}), { sensitivity: 'SENSITIVE', bypassModuleCheck: true });
  m('spacesV2.links.create', 'memory', 'CREATE', req => core.structuredSpacesService.linkEntity(req.payload ?? {}), { atomic: false, sensitivity: 'SENSITIVE', bypassModuleCheck: true });
  q('spacesV2.summary', 'memory', req => core.structuredSpacesService.getAreaSummary(req.payload ?? {}), { sensitivity: 'SENSITIVE', bypassModuleCheck: true });

  return {
    registerOperation: register,

    getOperationSpec(operationType) {
      return specs.get(operationType) ?? null;
    },

    listOperations({ module_id = null, kind = null } = {}) {
      const list = [...specs.values()];
      return list
        .filter(s => (!module_id || s.module_id === module_id) && (!kind || s.kind === kind))
        .map(({ handler: _h, ...meta }) => ({ ...meta }));
    },

    dispatch(rawRequest = {}) {
      const req = createOperationRequest(rawRequest, core.clock);
      const spec = specs.get(req.operation_type);
      if (!spec) {
        return errorResponse(
          req.operation_id,
          new NexusError(ERROR_CODES.NOT_FOUND, `Operación no registrada en el catálogo: ${req.operation_type}`, {
            field: 'operation_type',
            remediation: 'Consulta operations.listOperations() para conocer los tipos de operación válidos.',
          }),
          { metadata: { operation_type: req.operation_type ?? 'UNKNOWN', correlation_id: req.correlation_id } }
        );
      }
      if (spec.async) {
        return errorResponse(
          req.operation_id,
          new NexusError(
            ERROR_CODES.VALIDATION_ERROR,
            `La operación '${spec.operation_type}' es asíncrona y debe invocarse mediante executeOperationAsync / dispatchAsync.`,
            { remediation: 'Utiliza core.executeOperationAsync(request).' }
          ),
          { metadata: { operation_type: spec.operation_type, correlation_id: req.correlation_id } }
        );
      }
      return core.dispatcher.execute(req, spec.handler, spec);
    },

    async dispatchAsync(rawRequest = {}) {
      const req = createOperationRequest(rawRequest, core.clock);
      const spec = specs.get(req.operation_type);
      if (!spec) {
        return errorResponse(
          req.operation_id,
          new NexusError(ERROR_CODES.NOT_FOUND, `Operación no registrada en el catálogo: ${req.operation_type}`, {
            field: 'operation_type',
            remediation: 'Consulta operations.listOperations() para conocer los tipos de operación válidos.',
          }),
          { metadata: { operation_type: req.operation_type ?? 'UNKNOWN', correlation_id: req.correlation_id } }
        );
      }
      try {
        return await core.dispatcher.executeAsync(req, spec.handler, spec);
      } catch (err) {
        return errorResponse(req.operation_id, normalizeError(err), {
          metadata: { operation_type: spec.operation_type, correlation_id: req.correlation_id },
        });
      }
    },
  };
}
