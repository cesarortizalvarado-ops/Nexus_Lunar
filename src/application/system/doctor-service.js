export function createDoctorService({
  storageHealthService,
  backupService,
  specializedSpacesService,
  // O-28: verifica las semanas aprobadas del motor nuevo y cuenta la biblioteca sin el ensamblador anterior
  listApprovedWeeks = () => [],
  verifyWeekSeal = () => ({ ok: true }),
  libraryStats = () => ({ recipesCount: 0, inventoryProductsCount: 0, activeGoalsCount: 0 }),
  clock,
  ollamaProbe = null,
}) {
  async function runDiagnostics({ referenceDate = null } = {}) {
    const refDate = referenceDate || clock.todayDate();

    const rawStorage = storageHealthService.inspectStorage();
    const storageOk = Boolean(
      rawStorage?.integrity?.ok &&
      rawStorage?.files_integrity?.ok &&
      !rawStorage?.recovery?.recovery_mode
    );
    const storage = {
      ...rawStorage,
      ok: storageOk,
      schema_version: rawStorage?.metadata?.schema_version ?? rawStorage?.migrations?.current_version ?? null,
    };
    const backupsList = backupService.listBackups() || [];
    const backups = {
      count: backupsList.length,
      latestBackupId: backupsList[0]?.id ?? null,
      latestBackupAt: backupsList[0]?.created_at ?? null,
    };

    const snapshot = specializedSpacesService.getSnapshot();
    const profileInitialized = Boolean(snapshot.profile);
    const biometricFreshness = specializedSpacesService.checkBiometricFreshness(refDate);
    const unpaidCommitments = specializedSpacesService.detectUnpaidCommitments(refDate);

    const spaces = {
      profileInitialized,
      biometricFreshness,
      unpaidCommitmentsCount: unpaidCommitments.length,
      unpaidCommitments,
    };

    const weeks = listApprovedWeeks();
    let validCount = 0;
    const corruptedIds = [];
    for (const w of weeks) {
      let ok = false;
      try {
        ok = verifyWeekSeal(w.week_start).ok === true;
      } catch {
        ok = false;
      }
      if (ok) validCount += 1;
      else corruptedIds.push(w.week_start);
    }
    const sealedWeeks = {
      total: weeks.length,
      validCount,
      corruptedIds,
    };

    const libraries = libraryStats();

    const ai = ollamaProbe
      ? await ollamaProbe()
      : { configured: false, available: false, mode: 'deterministic_only', models: [] };

    const recommendations = [];
    if (!storage.ok) {
      recommendations.push('El almacenamiento SQLite reporta problemas de integridad; inspecciona storageHealthService y restaura un respaldo.');
    }
    if (corruptedIds.length > 0) {
      recommendations.push(`Se detectaron semanas aprobadas con sello SHA-256 inválido: ${corruptedIds.join(', ')}.`);
    }
    if (!profileInitialized) {
      recommendations.push('Inicializa tu Perfil Personal en Espacios Especializados para habilitar el planificador semanal.');
    }
    if (libraries.recipesCount === 0) {
      recommendations.push('Carga la biblioteca de conocimiento (npm run conocimiento:cargar) para contar con recetas e ingredientes en el menú semanal.');
    }
    if (backups.count === 0) {
      recommendations.push('Crea un primer respaldo local (backup.create) antes de iniciar tu semana.');
    }
    if (profileInitialized && biometricFreshness.isStale) {
      recommendations.push(biometricFreshness.message || 'Actualiza tu peso biométrico.');
    }
    if (unpaidCommitments.length > 0) {
      recommendations.push(`Hay ${unpaidCommitments.length} compromiso(s) recurrente(s) pendiente(s) de pago en el periodo actual.`);
    }

    let status = 'OK';
    if (!storage.ok || corruptedIds.length > 0) {
      status = 'ERROR';
    } else if (
      !profileInitialized ||
      libraries.recipesCount === 0 ||
      backups.count === 0 ||
      unpaidCommitments.length > 0 ||
      biometricFreshness.isStale
    ) {
      status = 'WARN';
    }

    return {
      status,
      checkedAt: clock.nowIso(),
      referenceDate: refDate,
      checks: {
        storage,
        backups,
        spaces,
        sealedWeeks,
        libraries,
        ai,
      },
      recommendations,
    };
  }

  return {
    runDiagnostics,
  };
}
