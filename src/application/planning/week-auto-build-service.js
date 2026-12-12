// Paso 13 (T-6): arma solo el borrador del sábado por la noche, si aún no existe.
import { autoBuildTarget } from '../../domain/planning/auto-build.js';
import { dueWeeks } from '../../domain/planning/plan-slots.js';

export function createWeekAutoBuildService({ clock, weekPlanRepository, weekDraftService, getRules = () => null, getSchedule = () => null }) {
  const localNow = () => {
    const now = clock.now();
    return { date: clock.formatDate(now), time: clock.formatTime(now).slice(0, 5), dow: clock.dayOfWeek(now) };
  };

  return {
    // Bloque C: aprueba lo que ya venció (a las 23:00 del sábado o al encender).
    autoApproveDue() {
      const aprobadas = [];
      for (const { weekStart, atrasada } of dueWeeks(localNow(), getSchedule())) {
        let plan = weekPlanRepository.findByWeekStart(weekStart);
        // La semana que ya corre solo se completa si el ciclo ya empezó (hay semanas aprobadas antes)
        if (atrasada && !weekPlanRepository.listApproved().length) continue;
        if (!plan) {
          weekDraftService.buildDraft(weekStart);
          plan = weekPlanRepository.findByWeekStart(weekStart);
        }
        if (plan?.status !== 'DRAFT') continue;
        const r = weekDraftService.autoApprove(weekStart);
        if (r) aprobadas.push(r);
      }
      return { aprobadas };
    },

    // Revisa la hora y, si toca, arma. Nunca rehace un borrador ni toca una semana aprobada.
    tick() {
      const local = localNow();
      const target = autoBuildTarget(local, getRules());
      if (!target) return { armado: false, motivo: 'Todavía no toca armar.', local };
      const existing = weekPlanRepository.findByWeekStart(target.weekStart);
      if (existing) {
        return { armado: false, weekStart: target.weekStart, motivo: `La semana ${target.weekStart} ya tiene ${existing.status === 'DRAFT' ? 'borrador' : 'plan aprobado'}.`, local };
      }
      const draft = weekDraftService.buildDraft(target.weekStart);
      return { armado: true, weekStart: target.weekStart, motivo: target.motivo, version: draft?.version ?? draft?.plan?.current_version ?? 1, local };
    },
  };
}
