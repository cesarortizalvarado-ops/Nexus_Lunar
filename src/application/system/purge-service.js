import fs from 'node:fs';
import path from 'node:path';
import { ERROR_CODES, NexusError } from '../../shared/errors.js';

/**
 * Purga total de datos de usuario (R-19).
 * Servicio AISLADO: solo lo invoca la ruta dedicada de la UI propia. No se inyecta en MCP,
 * chat, inteligencia determinista ni en el registro genérico de operaciones.
 */

export const PURGE_PHRASE = 'BORRAR TODO';
export const PURGE_PHRASE_PRODUCTION = 'BORRAR DATOS REALES';

export const PURGE_TABLE_GROUPS = Object.freeze([
  ['conversaciones_ia', ['ai_authorizations', 'ai_operation_proposals', 'ai_tool_requests', 'ai_contexts', 'ai_messages', 'ai_conversations']],
  ['agenda_y_perfil', ['reality_entries', 'day_adjustments', 'week_plan_versions', 'week_items', 'week_plans', 'seal_maintenance', 'specialized_baseline_revisions', 'specialized_baseline_executions', 'specialized_weekly_baselines', 'specialized_commitment_payments', 'specialized_spaces_profile', 'planning_conflicts', 'planning_proposals', 'plan_items', 'plan_versions', 'plans', 'daily_reviews', 'observations', 'outcomes', 'work_sessions', 'executions', 'time_blocks', 'availability_windows', 'commitments', 'calendar_events']],
  ['habitos_y_rutinas', ['nl_routine_step_executions', 'nl_routine_executions', 'nl_routine_revisions', 'nl_routine_steps', 'nl_routines', 'nl_habit_occurrences', 'nl_habit_revisions', 'nl_habits']],
  ['metas_y_tareas', ['entity_dependencies', 'goal_activities', 'goal_tasks', 'goal_projects', 'goal_outcomes', 'activities', 'personal_tasks', 'personal_projects', 'goals']],
  ['finanzas', ['financial_commitments', 'reserves', 'budgets', 'financial_transactions', 'financial_accounts', 'replenishment_cycles', 'consumptions', 'inventory_movements', 'inventories', 'payments', 'purchase_items', 'purchases']],
  ['bienestar_y_memoria', ['daily_checkins', 'mood_entries', 'important_dates', 'memory_revisions', 'memory_relations', 'memory_evidences', 'memory_records', 'evidences', 'adaptation_suggestions', 'adaptation_observations', 'proactive_interventions', 'domain_relations']],
  ['espacios_adicionales', ['space_entity_links', 'space_events', 'space_items']],
  ['sistema_y_auditoria', ['action_log', 'trash_items', 'audit_records', 'system_events', 'stored_files', 'idempotency_keys', 'import_jobs', 'export_jobs', 'information_sources']],
  ['datos_heredados', ['routine_step_entries', 'routine_runs', 'routine_step_effects', 'routine_steps', 'routines', 'habit_entries', 'habits', 'events', 'tasks', 'projects', 'records']],
]);

export function createPurgeService({
  persistenceService,
  backupService = null,
  filesDir = null,
  getProductionMode = () => ({ productionDataStarted: false }),
}) {
  function listExistingTables(db) {
    return new Set(
      db
        .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
        .all()
        .map((r) => r.name)
    );
  }

  function getPurgePreview() {
    const db = persistenceService?.getReadDatabase?.();
    if (!db) {
      throw new NexusError(ERROR_CODES.SERVICE_UNAVAILABLE, 'Base de datos no disponible para previsualizar limpieza.');
    }
    const existingTables = listExistingTables(db);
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

  function purgeAll({ confirm = false, phrase = '' } = {}) {
    if (confirm !== true) {
      throw new NexusError(
        ERROR_CODES.VALIDATION_ERROR,
        'Para borrar los datos debes confirmar explícitamente (confirm: true).',
        { field: 'confirm' }
      );
    }
    const typed = String(phrase || '').trim();
    const production = Boolean(getProductionMode()?.productionDataStarted);
    const accepted = production ? [PURGE_PHRASE_PRODUCTION] : [PURGE_PHRASE, PURGE_PHRASE_PRODUCTION];
    if (!accepted.includes(typed)) {
      throw new NexusError(
        ERROR_CODES.PERMISSION_DENIED,
        production
          ? `Los datos reales están protegidos. Escribe exactamente ${PURGE_PHRASE_PRODUCTION}.`
          : `Escribe exactamente ${PURGE_PHRASE} para vaciar los datos.`,
        { statusCode: 403, field: 'phrase' }
      );
    }

    // Respaldo previo inmutable (nunca rota): contiene incluso la bitácora que se va a limpiar
    const preBackup = backupService?.createBackup
      ? backupService.createBackup({ reason: 'pre-purge', retention: Infinity })
      : null;

    const db = persistenceService?.getDatabase?.();
    if (!db) {
      throw new NexusError(ERROR_CODES.SERVICE_UNAVAILABLE, 'Base de datos no disponible para limpiar datos.');
    }
    const existingTables = listExistingTables(db);
    const tablesToClear = PURGE_TABLE_GROUPS.flatMap(([, tbls]) => tbls);

    let clearedRows = 0;
    db.exec('BEGIN IMMEDIATE');
    try {
      // Los planes sellados están protegidos (v25); solo la purga del usuario
      // abre esa protección, dentro de esta misma transacción.
      if (existingTables.has('seal_maintenance')) {
        db.prepare('INSERT INTO seal_maintenance (reason, started_at) VALUES (?, ?)').run('purga total del usuario', new Date().toISOString());
      }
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
        // Ya cerrada
      }
      throw new NexusError(ERROR_CODES.PERSISTENCE_ERROR, `No se pudieron vaciar los datos: ${err.message}`);
    }

    let deletedVaultFiles = 0;
    if (filesDir) {
      const vaultDir = path.join(filesDir, 'vault');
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

  return { getPurgePreview, purgeAll };
}
