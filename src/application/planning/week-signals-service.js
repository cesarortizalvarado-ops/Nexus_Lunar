// Señales para armar la semana (paso 7): carga de la semana (alivio, R-09) y
// aprendizaje plan → realidad (R-10). Lee la base y las reglas de la
// biblioteca cargada; llama a las funciones puras del dominio. No escribe.

import { computeLoadFactor } from '../../domain/planning/load-factor.js';
import { deriveLearning } from '../../domain/planning/learning.js';

const DEFAULT_HISTORY_WEEKS = 8;
const ADHERENCE_WEEKS = 5;

function addDaysIso(iso, days) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

function minutesBetween(startsAt, endsAt) {
  const toMin = (iso) => {
    const [date, time] = String(iso).split('T');
    const [y, m, d] = date.split('-').map(Number);
    const [hh, mm] = time.split(':').map(Number);
    return Date.UTC(y, m - 1, d) / 60000 + hh * 60 + mm;
  };
  return toMin(endsAt) - toMin(startsAt);
}

export function createWeekSignalsService({ weeklyHistoryRepository, knowledgeLibraryService = null }) {
  const ruleRow = (id) => {
    const piece = knowledgeLibraryService?.getPiece ? knowledgeLibraryService.getPiece(id) : null;
    const fila = piece?.filas?.[0] ?? piece?.content?.filas?.[0] ?? null;
    return { fila, origen: fila ? id : null };
  };

  function readHistory(weekStart, weeks) {
    const rows = weeklyHistoryRepository.listPlannedWithReality(addDaysIso(weekStart, -7 * weeks), addDaysIso(weekStart, -7));
    return rows.map((r) => ({
      week_start: r.week_start,
      kind: r.kind,
      entity_id: r.source_entity_id,
      title: r.title,
      starts_at: r.starts_at,
      planned_minutes: minutesBetween(r.starts_at, r.ends_at),
      status: r.status ?? 'unconfirmed',
      actual_minutes: r.actual_minutes,
      // H-34: una ausencia por algo externo (emergencia, clima, otra persona) no
      // dice nada de tu horario: no cuenta para el aprendizaje ni para el alivio.
      causa_externa: Boolean(r.causa_externa),
    }));
  }

  function loadForWeek(weekStart) {
    const reglas = ruleRow('tabla.reglas_alivio');
    const checkins = weeklyHistoryRepository.listCheckins(addDaysIso(weekStart, -7), addDaysIso(weekStart, -1));
    const history = readHistory(weekStart, ADHERENCE_WEEKS);
    const DONE = new Set(['completed', 'partial', 'off_schedule']);
    const KNOWN = new Set([...DONE, 'missed', 'missed_with_reason', 'postponed', 'interrupted', 'blocked', 'cancelled']);
    const adherence = [];
    for (let i = ADHERENCE_WEEKS; i >= 1; i -= 1) {
      const ws = addDaysIso(weekStart, -7 * i);
      const ex = history.filter((h) => h.week_start === ws && h.kind === 'exercise' && KNOWN.has(h.status) && !h.causa_externa);
      adherence.push({ semana_inicio: ws, cumplidas: ex.filter((h) => DONE.has(h.status)).length, total: ex.length });
    }
    const result = computeLoadFactor({ checkins, adherencia_ejercicio: adherence, reglas: reglas.fila ?? {} });
    return { ...result, reglas: reglas.origen ?? 'reglas por defecto' };
  }

  function learningForWeek(weekStart) {
    const reglas = ruleRow('tabla.reglas_aprendizaje');
    const weeks = reglas.fila?.semanas_historial ?? DEFAULT_HISTORY_WEEKS;
    const learning = deriveLearning({ historial: readHistory(weekStart, weeks), reglas: reglas.fila ?? {} });
    return { ...learning, reglas: reglas.origen ?? 'reglas por defecto', semanas: weeks };
  }

  return { loadForWeek, learningForWeek, readHistory };
}
