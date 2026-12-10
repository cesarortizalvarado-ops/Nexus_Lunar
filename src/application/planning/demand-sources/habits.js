import { makeDemand } from '../../../domain/planning/demand-contract.js';

function inferPartFromReminder(reminderTime) {
  if (!reminderTime || typeof reminderTime !== 'string') return ['evening'];
  const hh = Number(reminderTime.split(':')[0]);
  if (!Number.isFinite(hh)) return ['evening'];
  if (hh < 12) return ['morning'];
  if (hh < 18) return ['afternoon'];
  return ['evening'];
}

export function collectHabitDemands({ habits = [] } = {}) {
  const demands = [];
  const active = habits.filter((h) => !h.status || h.status === 'active');

  for (const h of active) {
    const freqType = String(h.frequency?.type || h.frequency || 'DAILY').toUpperCase();
    const daysCount = freqType === 'DAILY'
      ? 7
      : Array.isArray(h.weekdays) && h.weekdays.length > 0
        ? h.weekdays.length
        : 3;
    const sessionMin = Math.max(15, Number(h.target_minutes ?? 30));
    demands.push(
      makeDemand({
        id: `habit:${h.id}`,
        kind: 'habit',
        title: h.name || h.title || 'Hábito',
        source: { area: 'habits', entityType: 'nl_habit', entityId: String(h.id) },
        minutesPerWeek: daysCount * sessionMin,
        sessionsPerWeek: daysCount, // H-9: una sesión por día
        session: { min: sessionMin, ideal: sessionMin, max: Math.max(sessionMin, 60) },
        preferredParts: inferPartFromReminder(h.reminder_time),
        energy: 'low',
        priorityTier: 'IMPORTANT',
        minGapHours: 18,
        explanation: `Hábito ${freqType === 'DAILY' ? 'diario' : 'semanal'} (${sessionMin} min/sesión)`,
      })
    );
  }

  return demands;
}
