import { makeDemand } from '../../../domain/planning/demand-contract.js';

export function collectRestDemands({ rules = {} } = {}) {
  const eveningRestMinutes = Number(rules.eveningRestMinutes ?? 210);
  const sundayLeisureMinutes = Number(rules.sundayLeisureMinutes ?? 120);
  const demands = [];

  if (eveningRestMinutes > 0) {
    demands.push(
      makeDemand({
        id: 'rest:evening-disconnect',
        kind: 'rest',
        title: 'Desconexión y descanso vespertino',
        source: { area: 'wellbeing', entityType: 'wellbeing_rule', entityId: 'evening_disconnect' },
        minutesPerWeek: eveningRestMinutes,
        session: { min: 30, ideal: 30, max: 60 },
        preferredParts: ['evening'],
        energy: 'low',
        priorityTier: 'COMPLEMENTARY',
        minGapHours: 18,
        explanation: 'Espacio diario protegido para bajar activación antes de dormir',
      })
    );
  }

  if (sundayLeisureMinutes > 0) {
    demands.push(
      makeDemand({
        id: 'leisure:sunday-recharge',
        kind: 'leisure',
        title: 'Ocio y recarga de domingo',
        source: { area: 'wellbeing', entityType: 'wellbeing_rule', entityId: 'sunday_recharge' },
        minutesPerWeek: sundayLeisureMinutes,
        session: { min: 60, ideal: 120, max: 180 },
        preferredParts: ['afternoon'],
        energy: 'low',
        priorityTier: 'OPTIONAL',
        explanation: 'Tiempo de descanso intencional de fin de semana',
      })
    );
  }

  return demands;
}
