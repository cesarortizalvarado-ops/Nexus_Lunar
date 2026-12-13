// Tipo de trabajo que se usa si no dices otro (opcional)
import { ERROR_CODES, NexusError } from '../../shared/errors.js';

export const WORK_TYPES = Object.freeze(['empresa', 'independiente', 'creador', 'app']);

export function createWorkDefaultService({ systemRepository }) {
  const mod = () => systemRepository.findModuleById('finance');
  return {
    get: () => ({ tipo: mod()?.configuration?.workDefault ?? null, tipos: WORK_TYPES }),
    set(tipo) {
      if (tipo !== null && !WORK_TYPES.includes(tipo)) {
        throw new NexusError(ERROR_CODES.VALIDATION_ERROR, `El tipo de trabajo debe ser uno de: ${WORK_TYPES.join(', ')}.`, { field: 'tipo' });
      }
      const current = mod();
      if (!current) throw new NexusError(ERROR_CODES.SERVICE_UNAVAILABLE, 'Módulo de finanzas no registrado.');
      systemRepository.saveModule({ ...current, configuration: { ...(current.configuration ?? {}), workDefault: tipo } });
      return { tipo, tipos: WORK_TYPES };
    },
  };
}
