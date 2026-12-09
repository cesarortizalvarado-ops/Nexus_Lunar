import { addDays, getZonedParts } from '../../shared/clock.js';

const MIN_SAMPLES = 3;

const SLOTS = [
  { id: 'morning', label: 'Mañana (06:00–12:00)', startHour: 6, endHour: 12 },
  { id: 'afternoon', label: 'Tarde (12:00–18:00)', startHour: 12, endHour: 18 },
  { id: 'night', label: 'Noche (18:00–24:00)', startHour: 18, endHour: 24 },
];

function classifyHourToSlot(hour) {
  if (!Number.isFinite(hour)) return 'afternoon';
  if (hour >= 6 && hour < 12) return 'morning';
  if (hour >= 12 && hour < 18) return 'afternoon';
  return 'night';
}

function parseIsoHour(isoStr, timezone = 'UTC') {
  if (typeof isoStr !== 'string') return null;
  if (/(?:Z|[+-]\d{2}:\d{2})$/.test(isoStr)) {
    try {
      const p = getZonedParts(isoStr, timezone);
      return p.hour + p.minute / 60;
    } catch {
      // Fallback al parser textual
    }
  }
  const m = isoStr.match(/T(\d{2}):(\d{2})/);
  if (!m) return null;
  return Number(m[1]) + Number(m[2]) / 60;
}

export function createProductivityLearner({
  executionService,
  memoryService,
  specializedSpacesService,
  clock,
}) {
  const todayDate = () => (clock ? clock.todayDate() : new Date().toISOString().slice(0, 10));

  function analyzeProductivity({ days = 30 } = {}) {
    const refDate = todayDate();
    const cutoffDate = addDays(refDate, -Math.max(1, Number(days) || 30));

    const slotStats = new Map(
      SLOTS.map((s) => [s.id, { ...s, completedCount: 0, missedCount: 0, totalMinutes: 0, timedSamples: 0 }])
    );

    const domainDurations = new Map();

    // 1. Analizar ejecuciones de bloques de baselines semanales
    const snapshot = specializedSpacesService.getSnapshot();
    const baselines = snapshot?.baselines || {};
    const executionLogs = snapshot?.executionLogs || {};

    for (const [baselineId, entries] of Object.entries(executionLogs)) {
      const baseline = baselines[baselineId];
      const blockMap = new Map();
      for (const day of baseline?.plan?.dailySchedules || []) {
        for (const blk of day.blocks || []) {
          blockMap.set(blk.id, blk);
        }
      }

      for (const entry of entries || []) {
        const blk = blockMap.get(entry.blockId);
        if (!blk || blk.category === 'sleep') continue;
        const slotId = classifyHourToSlot(blk.startHour);
        const bucket = slotStats.get(slotId);
        if (!bucket) continue;

        const durationMinutes = Number.isFinite(entry.actualDurationMinutes)
          ? Number(entry.actualDurationMinutes)
          : Math.round((Number(blk.endHour || 0) - Number(blk.startHour || 0)) * 60);

        const hasJustification = typeof entry.reason === 'string' && entry.reason.trim().length > 0;
        if (entry.status === 'completed' || entry.status === 'off_schedule') {
          bucket.completedCount += 1;
          if (durationMinutes > 0) {
            bucket.totalMinutes += durationMinutes;
            bucket.timedSamples += 1;
          }
        } else if (
          entry.status === 'cancelled' ||
          entry.status === 'postponed' ||
          ((entry.status === 'interrupted' || entry.status === 'missed_with_reason') && !hasJustification)
        ) {
          bucket.missedCount += 1;
        }

        if (durationMinutes > 0) {
          const cat = blk.category || 'general';
          const dRec = domainDurations.get(cat) ?? { domain: cat, samples: 0, totalMinutes: 0 };
          dRec.samples += 1;
          dRec.totalMinutes += durationMinutes;
          domainDurations.set(cat, dRec);
        }
      }
    }

    // 2. Analizar ejecuciones directas del núcleo (tasks, projects, etc.)
    const execs = executionService.listExecutions({}) || [];
    for (const ex of execs) {
      const dateStr = String(ex.started_at || ex.created_at || '').slice(0, 10);
      if (dateStr && dateStr < cutoffDate) continue;
      const hour = parseIsoHour(ex.started_at || ex.created_at, clock?.timezone || 'UTC');
      const slotId = classifyHourToSlot(hour);
      const bucket = slotStats.get(slotId);
      if (!bucket) continue;

      if (ex.execution_status === 'COMPLETED') {
        bucket.completedCount += 1;
        if (ex.started_at && ex.completed_at) {
          const mins = Math.round((Date.parse(ex.completed_at) - Date.parse(ex.started_at)) / 60000);
          if (Number.isFinite(mins) && mins > 0 && mins <= 720) {
            bucket.totalMinutes += mins;
            bucket.timedSamples += 1;
          }
        }
      } else if (['INTERRUPTED', 'CANCELLED'].includes(ex.execution_status)) {
        bucket.missedCount += 1;
      }
    }

    // 3. Analizar señales externas del ecosistema (Efecto Luna Music, Owl Study, etc.)
    const ecosystemSignals = (memoryService.searchMemory({ origin: 'CIO', limit: 200 }) || []).filter(
      (m) => m.context?.origin === 'CIO' || m.context?.source_app
    );
    for (const sig of ecosystemSignals) {
      const meta = sig.context || {};
      const sourceApp = meta.source_app || 'ecosystem';
      const mins = Number(meta.minutesSpent);
      if (Number.isFinite(mins) && mins > 0) {
        const dRec = domainDurations.get(sourceApp) ?? { domain: sourceApp, samples: 0, totalMinutes: 0 };
        dRec.samples += 1;
        dRec.totalMinutes += mins;
        domainDurations.set(sourceApp, dRec);
      }

      const win = typeof meta.productiveWindow === 'string' ? meta.productiveWindow : null;
      if (win) {
        const startHourMatch = win.match(/^(\d{1,2})/);
        if (startHourMatch) {
          const slotId = classifyHourToSlot(Number(startHourMatch[1]));
          const bucket = slotStats.get(slotId);
          if (bucket) {
            bucket.completedCount += 1;
            if (Number.isFinite(mins) && mins > 0) {
              bucket.totalMinutes += mins;
              bucket.timedSamples += 1;
            }
          }
        }
      }
    }

    const slots = [...slotStats.values()].map((s) => {
      const totalObservations = s.completedCount + s.missedCount;
      const completionRate = totalObservations > 0 ? Number((s.completedCount / totalObservations).toFixed(2)) : null;
      const avgDurationMinutes = s.timedSamples > 0 ? Math.round(s.totalMinutes / s.timedSamples) : null;
      return {
        id: s.id,
        label: s.label,
        startHour: s.startHour,
        endHour: s.endHour,
        completedCount: s.completedCount,
        missedCount: s.missedCount,
        totalObservations,
        completionRate,
        avgDurationMinutes,
      };
    });

    const totalSamples = slots.reduce((acc, s) => acc + s.totalObservations, 0);
    const rankedSlots = slots
      .filter((s) => s.totalObservations > 0)
      .sort((a, b) => {
        const scoreA = (a.completedCount + 1) / (a.totalObservations + 2);
        const scoreB = (b.completedCount + 1) / (b.totalObservations + 2);
        return scoreB - scoreA || b.completedCount - a.completedCount;
      });

    const bestSlot = rankedSlots[0] ?? null;
    const domainAverages = [...domainDurations.values()].map((d) => ({
      domain: d.domain,
      samples: d.samples,
      avgDurationMinutes: Math.round(d.totalMinutes / d.samples),
    }));

    return {
      referenceDate: refDate,
      hasEnoughData: totalSamples >= MIN_SAMPLES,
      minSamplesRequired: MIN_SAMPLES,
      totalSamples,
      recommendedSlot: bestSlot,
      slots,
      domainAverages,
      ecosystemSignalsCount: ecosystemSignals.length,
      summary: bestSlot
        ? `Tu franja más productiva registrada es ${bestSlot.label} (${Math.round((bestSlot.completionRate ?? 0) * 100)}% de cumplimiento en ${bestSlot.totalObservations} bloque(s)).`
        : 'Aún no hay suficientes bloques ejecutados o señales de apps externas para determinar tu horario más productivo.',
    };
  }

  return {
    analyzeProductivity,
  };
}
