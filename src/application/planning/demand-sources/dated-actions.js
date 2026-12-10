// Convierte las acciones con fecha (pagos y ahorro, R-08) en demandas cortas
// para el armado de la semana. Las fechas importantes y los avisos no ocupan
// horario: van en la lista de acciones del día del borrador.

import { makeDemand } from '../../../domain/planning/demand-contract.js';

// Un bloque de la cuadrícula (30 min): el armado no coloca menos que eso.
export const DATED_ACTION_MINUTES = 30;
const PLACED_TYPES = new Set(['pago', 'pago_vencido', 'ahorro']);

export function collectDatedActionDemands({ datedActions } = {}) {
  const acciones = Array.isArray(datedActions?.acciones) ? datedActions.acciones : [];
  return acciones
    .filter((a) => PLACED_TYPES.has(a.tipo))
    .map((a) => makeDemand({
      id: `dated:${a.tipo}:${a.origen?.id ?? a.origen?.nombre}:${a.periodo ?? a.vence}`,
      kind: 'finance_action',
      title: a.titulo,
      source: {
        area: 'finance',
        entityType: a.origen?.tipo ?? 'accion_con_fecha',
        entityId: String(a.origen?.id ?? a.origen?.nombre ?? a.titulo),
      },
      minutesPerWeek: DATED_ACTION_MINUTES,
      session: { min: DATED_ACTION_MINUTES, ideal: DATED_ACTION_MINUTES, max: DATED_ACTION_MINUTES },
      // Pago: entre el aviso y el vencimiento. Ahorro: exactamente su día.
      notBefore: a.desde ?? a.fecha,
      dueDate: a.tipo === 'pago_vencido' ? datedActions.semana_inicio : a.vence,
      preferredParts: ['evening'],
      energy: 'low',
      priorityTier: 'ESSENTIAL',
      explanation: `${a.explicacion} Nexus solo lo recuerda; el pago lo haces tú.`,
      details: { tipo: a.tipo, monto_centavos: a.monto_centavos ?? null, vence: a.vence ?? null, periodo: a.periodo ?? null },
    }));
}
