// Pagos y ahorro con fecha (R-08) → AVISOS PUNTUALES (B3, 2026-12-12).
//
// Un pago o un ahorro no requiere tiempo: es un recordatorio a una hora, como
// una alarma ("10:00 · Ahorro CETES"). Por eso ya no son demandas que ocupan
// un bloque de 30 minutos: el armado los pone como avisos de duración cero
// (inicia y termina a la misma hora) que no ocupan la cuadrícula ni restan
// tiempo a nada. Las fechas importantes y los avisos de pago siguen en la
// lista de acciones del día, sin hora.

import { makeDemand } from '../../../domain/planning/demand-contract.js';

export const PUNTUAL_TYPES = Object.freeze(new Set(['pago', 'pago_vencido', 'ahorro']));


function clampDay(day, weekStart, weekEnd) {
  if (!day || day < weekStart) return weekStart;
  if (day > weekEnd) return weekEnd;
  return day;
}

/**
 * Avisos puntuales de la semana.
 * - Ahorro: su día exacto.
 * - Pago: el primer día en que ya se puede pagar (desde), dentro de la semana.
 * - Pago vencido: el domingo de la semana.
 * horaAvisos: "HH:MM" (regla de agenda; 10:00 por omisión).
 */
export function datedActionPoints({ datedActions, weekStart, weekEnd, horaAvisos = '10:00' } = {}) {
  const acciones = Array.isArray(datedActions?.acciones) ? datedActions.acciones : [];
  const hora = /^\d{2}:\d{2}$/.test(horaAvisos) ? horaAvisos : '10:00';
  return acciones
    .filter((a) => PUNTUAL_TYPES.has(a.tipo) && !a.origen?.requiere_ir)
    .map((a) => {
      const dia = a.tipo === 'pago_vencido' ? weekStart : clampDay(a.tipo === 'ahorro' ? a.fecha : (a.desde ?? a.fecha), weekStart, weekEnd);
      const at = `${dia}T${hora}:00`;
      const id = `dated:${a.tipo}:${a.origen?.id ?? a.origen?.nombre}:${a.periodo ?? a.vence}`;
      return {
        id: `${id}#0`,
        demandId: id,
        kind: 'finance_action',
        title: a.titulo,
        startsAt: at,
        endsAt: at,
        priorityTier: 'ESSENTIAL',
        flexibility: 'FLEXIBLE',
        sourceArea: 'finance',
        sourceEntityType: a.origen?.tipo ?? 'accion_con_fecha',
        sourceEntityId: String(a.origen?.id ?? a.origen?.nombre ?? a.titulo),
        explanation: `${a.explicacion} Nexus solo lo recuerda; el pago lo haces tú.`,
        details: { puntual: true, tipo: a.tipo, monto_centavos: a.monto_centavos ?? null, vence: a.vence ?? null, periodo: a.periodo ?? null },
      };
    });
}

// Pagar en ventanilla (banco, Oxxo) sí toma tiempo: media hora entre que ya se
// puede pagar y el día en que vence
export const TRIP_MINUTES = 30;
export function collectTripDemands({ datedActions, weekStart } = {}) {
  const dia = (iso) => new Date(`${iso}T12:00:00Z`).getUTCDay();
  const seen = new Set();
  return (datedActions?.acciones ?? [])
    .filter((a) => a.tipo === 'pago' && a.origen?.requiere_ir)
    .filter((a) => { const k = `${a.origen.nombre}|${a.periodo}`; if (seen.has(k)) return false; seen.add(k); return true; })
    .map((a) => {
      const desde = a.desde && a.desde >= weekStart ? a.desde : weekStart;
      const dias = [];
      for (let d = dia(desde); d <= dia(a.vence ?? a.fecha); d += 1) dias.push(d);
      return makeDemand({
        id: `trip:${a.origen.nombre}:${a.periodo}`,
        kind: 'admin',
        title: `Ir a pagar ${a.origen.nombre}`,
        source: { area: 'finance', entityType: 'pago_fijo', entityId: a.origen.nombre },
        minutesPerWeek: TRIP_MINUTES,
        sessionsPerWeek: 1,
        session: { min: TRIP_MINUTES, ideal: TRIP_MINUTES, max: TRIP_MINUTES },
        onlyDays: dias,
        dueDate: a.vence ?? a.fecha,
        priorityTier: 'ESSENTIAL',
        explanation: a.explicacion,
      });
    });
}

export const isPuntual = (item) => Boolean(item?.details?.puntual) || (item?.startsAt && item.startsAt === item.endsAt) || (item?.starts_at && item.starts_at === item.ends_at);
