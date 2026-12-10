// Paso 13 (T-6): arma solo el borrador del sábado por la noche, si aún no existe.
import { autoBuildTarget } from '../../domain/planning/auto-build.js';

export function createWeekAutoBuildService({ clock, weekPlanRepository, weekDraftService, getRules = () => null }) {
  return {
    // Revisa la hora y, si toca, arma. Nunca rehace un borrador ni toca una semana aprobada.
    tick() {
      const now = clock.now();
      const local = {
        date: clock.formatDate(now),
        time: clock.formatTime(now).slice(0, 5),
        dow: clock.dayOfWeek(now),
      };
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
