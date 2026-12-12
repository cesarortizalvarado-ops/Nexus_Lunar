// Bloque C: horas de aprobación y publicación (Ajustes).

import { DEFAULT_PLAN_SCHEDULE, validatePlanSchedule } from '../../domain/planning/plan-slots.js';
import { ERROR_CODES, NexusError } from '../../shared/errors.js';

const MODULE_ID = 'planning';

export function createPlanScheduleService({ systemRepository }) {
  const get = () => ({ ...DEFAULT_PLAN_SCHEDULE, ...(systemRepository.findModuleById(MODULE_ID)?.configuration?.planSchedule ?? {}) });
  return {
    get,
    set(patch = {}) {
      const errs = validatePlanSchedule(patch);
      if (errs.length) throw new NexusError(ERROR_CODES.VALIDATION_ERROR, errs.join(' '), { field: 'hora' });
      const next = { ...get() };
      for (const k of Object.keys(DEFAULT_PLAN_SCHEDULE)) if (patch[k]) next[k] = patch[k];
      const mod = systemRepository.findModuleById(MODULE_ID);
      if (!mod) throw new NexusError(ERROR_CODES.SERVICE_UNAVAILABLE, 'Módulo de planificación no registrado.');
      systemRepository.saveModule({ ...mod, configuration: { ...(mod.configuration ?? {}), planSchedule: next } });
      return next;
    },
  };
}
