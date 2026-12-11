// Escala las demandas antes de colocarlas (etapa 3 del armado, paso 7).
//
// 1. Duración aprendida (K-4): si una tarea o un tipo de actividad suele tomar
//    más o menos de lo planeado, la sesión se ajusta y se redondea hacia
//    arriba al bloque de la cuadrícula (Mezcla 60 → 96 → 120 min).
// 2. Semana de alivio (K-2): lo COMPLEMENTARY y OPTIONAL se reduce según el
//    factor de carga; lo ESSENTIAL e IMPORTANT no cambia. El tiempo liberado
//    queda para descanso (lo llena la etapa de relleno).

import { makeDemand } from './demand-contract.js';
import { durationMultiplierFor } from './learning.js';

const RELIEF_TIERS = new Set(['COMPLEMENTARY', 'OPTIONAL']);
const ceilTo = (value, step) => Math.ceil(value / step) * step;
const floorTo = (value, step) => Math.floor(value / step) * step;

export function scaleDemands(demands = [], { load = null, learning = null, slotMinutes = 30 } = {}) {
  const cambios = [];
  const out = [];
  for (const demand of demands) {
    if (demand.fixedAt) {
      out.push(demand);
      continue;
    }
    let minutesPerWeek = demand.minutesPerWeek;
    let session = { ...demand.session };
    let sessionsPerWeek = demand.sessionsPerWeek;
    const notas = [];

    const mult = durationMultiplierFor(learning, { entityId: demand.source.entityId, kind: demand.kind });
    if (mult) {
      const antes = session.ideal;
      session = {
        min: ceilTo(session.min * mult.valor, slotMinutes),
        ideal: ceilTo(session.ideal * mult.valor, slotMinutes),
        max: ceilTo(session.max * mult.valor, slotMinutes),
      };
      minutesPerWeek = ceilTo(minutesPerWeek * mult.valor, slotMinutes);
      const texto = `${demand.title}: sesión de ${antes} → ${session.ideal} min porque sueles tardar ${mult.valor}× lo planeado (${mult.muestras} registros${mult.origen === 'tipo' ? ' de este tipo de actividad' : ''}).`;
      notas.push(texto);
      cambios.push({ demandId: demand.id, tipo: 'duracion_aprendida', multiplicador: mult.valor, origen: mult.origen, de: antes, a: session.ideal, texto });
    }

    if (load?.isRelief && RELIEF_TIERS.has(demand.priorityTier)) {
      const antes = minutesPerWeek;
      if (sessionsPerWeek) {
        const n = Math.max(1, Math.round(sessionsPerWeek * load.factor));
        if (n < sessionsPerWeek) {
          minutesPerWeek = Math.round((minutesPerWeek / sessionsPerWeek) * n);
          sessionsPerWeek = n;
        }
      } else {
        // Auditoría de perfiles: nunca baja de un bloque; un pendiente de 30 min no desaparece
        minutesPerWeek = Math.max(Math.min(antes, slotMinutes), floorTo(minutesPerWeek * load.factor, slotMinutes));
      }
      if (minutesPerWeek < antes) {
        const texto = `${demand.title}: ${antes} → ${minutesPerWeek} min esta semana por ser de alivio (carga ${Math.round(load.factor * 100)} %).`;
        notas.push(texto);
        cambios.push({ demandId: demand.id, tipo: 'alivio', de: antes, a: minutesPerWeek, texto });
      }
    }

    if (notas.length === 0) {
      out.push(demand);
      continue;
    }
    if (minutesPerWeek <= 0) continue; // se quita esta semana; queda en cambios
    out.push(makeDemand({
      ...demand,
      minutesPerWeek,
      sessionsPerWeek,
      session,
      explanation: [demand.explanation, ...notas].filter(Boolean).join(' '),
    }));
  }
  return { demands: out, cambios };
}
