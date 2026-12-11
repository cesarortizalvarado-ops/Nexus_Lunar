import { ERROR_CODES, NexusError } from '../../shared/errors.js';
import { eventIdFor, sha256, stableJson } from '../../domain/integration/external-events.js';

export function createSyncBundleService({
  specializedSpacesService,
  // O-28: la semana activa sale del motor nuevo (semanas aprobadas y selladas)
  getActiveWeek = () => null,
  dashboardAggregatorService,
  proactiveReadinessService,
  wellbeingService,
  cioBridge,
  // Idempotencia por evento (v30): un evento repetido no se aplica dos veces
  externalEventsRepository = null,
  clock,
}) {
  const todayDate = () => (clock ? clock.todayDate() : new Date().toISOString().slice(0, 10));
  const nowIso = () => (clock ? clock.nowIso() : new Date().toISOString());

  function buildMobileBundle({ referenceDate = null } = {}) {
    const refDate = referenceDate || todayDate();
    const snapshot = specializedSpacesService.getSnapshot();
    const activeWeek = getActiveWeek(refDate);
    const [year, month] = refDate.split('-').map(Number);

    const projectsGoals = dashboardAggregatorService.getProjectsAndGoalsDashboard({ referenceDate: refDate });
    const calendar = dashboardAggregatorService.getMasterCalendar({ year, month });
    const readiness = proactiveReadinessService.evaluateReadiness({ referenceDate: refDate });

    return {
      schemaVersion: '1.0',
      generatedAt: nowIso(),
      referenceDate: refDate,
      // Fase B: solo el transporte que existe de verdad (HTTP local); los demás
      // (wifi, bluetooth, tailscale) se anunciaban sin estar construidos
      syncTransports: ['http_local'],
      profileSummary: snapshot?.profile
        ? {
            currentWeightKg: snapshot.profile.biometrics?.currentWeightKg ?? null,
            unpaidCommitmentsCount: readiness.recommendedMissing.some((r) => r.id === 'unpaid_commitments')
              ? specializedSpacesService.detectUnpaidCommitments(refDate).length
              : 0,
          }
        : null,
      activeWeeklyPlan: activeWeek
        ? {
            weekStartDate: activeWeek.week_start,
            approvedVersion: activeWeek.approved_version,
            integrityHash: activeWeek.sealed_hash,
            items: activeWeek.items ?? [],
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

    const duplicates = [];
    for (const [idx, item] of updates.entries()) {
      let eventId = null;
      try {
        if (!item || typeof item !== 'object') {
          throw new NexusError(ERROR_CODES.VALIDATION_ERROR, `updates[${idx}] inválido.`);
        }
        eventId = eventIdFor(`movil:${deviceId}`, item);
        const seen = externalEventsRepository?.find(eventId);
        if (seen && seen.status === 'APPLIED') {
          duplicates.push({ index: idx, type: item.type, event_id: eventId, applied_at: seen.received_at });
          continue;
        }
        const before = applied.length;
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
        if (externalEventsRepository && applied.length > before) {
          applied[applied.length - 1].event_id = eventId;
          externalEventsRepository.insert({
            event_id: eventId, source: `movil:${deviceId}`, event_type: item.type, status: 'APPLIED',
            payload_sha256: sha256(stableJson(item.payload ?? null)), occurred_at: item.recordedAt ?? null,
            result_json: JSON.stringify(applied[applied.length - 1]), received_at: nowIso(),
          });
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
      duplicateCount: duplicates.length,
      applied,
      errors,
      duplicates,
    };
  }

  return {
    buildMobileBundle,
    ingestMobileUpdates,
  };
}
