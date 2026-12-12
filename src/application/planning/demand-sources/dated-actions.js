// Pagos y ahorro con fecha (R-08) → AVISOS PUNTUALES (B3, 2026-12-12).
//
// Un pago o un ahorro no requiere tiempo: es un recordatorio a una hora, como
// una alarma ("10:00 · Ahorro CETES"). Por eso ya no son demandas que ocupan
// un bloque de 30 minutos: el armado los pone como avisos de duración cero
// (inicia y termina a la misma hora) que no ocupan la cuadrícula ni restan
// tiempo a nada. Las fechas importantes y los avisos de pago siguen en la
// lista de acciones del día, sin hora.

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
    .filter((a) => PUNTUAL_TYPES.has(a.tipo))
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

export const isPuntual = (item) => Boolean(item?.details?.puntual) || (item?.startsAt && item.startsAt === item.endsAt) || (item?.starts_at && item.starts_at === item.ends_at);
