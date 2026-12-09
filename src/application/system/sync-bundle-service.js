import { ERROR_CODES, NexusError } from '../../shared/errors.js';

export function createSyncBundleService({
  specializedSpacesService,
  dashboardAggregatorService,
  proactiveReadinessService,
  wellbeingService,
  cioBridge,
  clock,
}) {
  const todayDate = () => (clock ? clock.todayDate() : new Date().toISOString().slice(0, 10));
  const nowIso = () => (clock ? clock.nowIso() : new Date().toISOString());

  function buildMobileBundle({ referenceDate = null } = {}) {
    const refDate = referenceDate || todayDate();
    const snapshot = specializedSpacesService.getSnapshot();
    const baselines = Object.values(snapshot?.baselines || {}).sort((a, b) =>
      String(b.plan?.weekStartDate || '').localeCompare(String(a.plan?.weekStartDate || ''))
    );
    const activeBaseline = baselines[0] ?? null;
    const [year, month] = refDate.split('-').map(Number);

    const projectsGoals = dashboardAggregatorService.getProjectsAndGoalsDashboard({ referenceDate: refDate });
    const calendar = dashboardAggregatorService.getMasterCalendar({ year, month });
    const readiness = proactiveReadinessService.evaluateReadiness({ referenceDate: refDate });

    return {
      schemaVersion: '1.0',
      generatedAt: nowIso(),
      referenceDate: refDate,
      syncTransports: ['wifi_local', 'bluetooth_pan', 'tailscale'],
      profileSummary: snapshot?.profile
        ? {
            currentWeightKg: snapshot.profile.biometrics?.currentWeightKg ?? null,
            unpaidCommitmentsCount: readiness.recommendedMissing.some((r) => r.id === 'unpaid_commitments')
              ? specializedSpacesService.detectUnpaidCommitments(refDate).length
              : 0,
          }
        : null,
      activeWeeklyPlan: activeBaseline
        ? {
            baselineId: activeBaseline.baselineId,
            weekStartDate: activeBaseline.plan?.weekStartDate,
            integrityHash: activeBaseline.integrityHash,
            dailySchedules: activeBaseline.plan?.dailySchedules ?? [],
            sundayPrep: activeBaseline.plan?.sundayPrep ?? null,
          }
        : null,
      goalsSummary: projectsGoals.summary,
      financeSummary: projectsGoals.financeSummary,
      upcomingCalendarItems: (calendar.items || []).slice(0, 30),
      readiness,
    };
  }

  function ingestMobileUpdates({ deviceId = 'android-companion', updates = [] } = {}) {
    if (!Array.isArray(updates)) {
      throw new NexusError(ERROR_CODES.VALIDATION_ERROR, 'updates debe ser un arreglo.', { field: 'updates' });
    }

    const applied = [];
    const errors = [];

    for (const [idx, item] of updates.entries()) {
      try {
        if (!item || typeof item !== 'object') {
          throw new NexusError(ERROR_CODES.VALIDATION_ERROR, `updates[${idx}] inválido.`);
        }
        if (item.type === 'mood_checkin') {
          const saved = wellbeingService.recordMoodEntry(item.payload || {});
          applied.push({ index: idx, type: item.type, id: saved.id });
        } else if (item.type === 'update_weight') {
          const bio = specializedSpacesService.updateBiometricsSpace(
            { currentWeightKg: Number(item.payload?.currentWeightKg) },
            { recordedAt: item.recordedAt || nowIso() }
          );
          applied.push({ index: idx, type: item.type, currentWeightKg: bio.currentWeightKg });
        } else if (item.type === 'ecosystem_signal') {
          const sig = cioBridge.receiveExternalSignal({
            external_reference: item.payload?.external_reference || `android://${deviceId}`,
            summary: item.payload?.summary || 'Actualización desde Android',
            content: item.payload?.content || JSON.stringify(item.payload || {}),
            metadata: { deviceId, ...(item.payload?.metadata || {}) },
          });
          applied.push({ index: idx, type: item.type, id: sig.id });
        } else {
          throw new NexusError(ERROR_CODES.VALIDATION_ERROR, `Tipo de actualización móvil no soportado: ${item.type}`);
        }
      } catch (err) {
        errors.push({ index: idx, type: item?.type ?? 'unknown', error: err.message });
      }
    }

    return {
      deviceId,
      receivedAt: nowIso(),
      appliedCount: applied.length,
      errorCount: errors.length,
      applied,
      errors,
    };
  }

  return {
    buildMobileBundle,
    ingestMobileUpdates,
  };
}
