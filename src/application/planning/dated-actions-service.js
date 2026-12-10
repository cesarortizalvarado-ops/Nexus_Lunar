// Lee de la base lo que necesitan las acciones con fecha de la semana (R-08,
// F1.7) y llama a la función pura del dominio. No escribe nada.
//
// Fuentes:
//   - perfil: recurringCommitments (pagos fijos), savingsRules (G-2),
//     employments (días hábiles) y los pagos registrados de cada compromiso;
//   - finanzas: compromisos económicos pendientes con fecha (pagos únicos);
//   - bienestar: fechas importantes activas.

import { datedActionsForWeek } from '../../domain/planning/dated-actions.js';
import { planningProfile } from '../../domain/personal/planning-profile.js';

export function createDatedActionsService({ specializedSpacesService, financialCommitmentService = null, wellbeingService = null }) {
  function readInputs(weekStart) {
    const state = specializedSpacesService.getSnapshot() ?? {};
    const profile = state.profile ?? {};
    // H-21: acepta los empleos del contrato (workingHoursWindows) y el formato plano
    const workDays = planningProfile(profile).workDays.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6);
    return {
      semana_inicio: weekStart,
      pagos_fijos: Array.isArray(profile.recurringCommitments) ? profile.recurringCommitments : [],
      pagos_registrados: Array.isArray(state.commitmentPayments) ? state.commitmentPayments : [],
      reglas_ahorro: Array.isArray(profile.savingsRules) ? profile.savingsRules : [],
      pagos_unicos: financialCommitmentService?.listPendingCommitments
        ? financialCommitmentService.listPendingCommitments().filter((c) => c.due_date)
        : [],
      fechas_importantes: wellbeingService?.listImportantDates ? wellbeingService.listImportantDates({ status: 'ACTIVE' }) : [],
      dias_habiles: workDays.length > 0 ? workDays : null,
    };
  }

  return {
    readInputs,
    planWeek(weekStart) {
      return datedActionsForWeek(readInputs(weekStart));
    },
  };
}
