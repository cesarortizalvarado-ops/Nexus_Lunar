// Política de salida por destino y por campo (fase B). Se guarda en la
// configuración del módulo de IA, junto a los permisos.

import { ERROR_CODES, NexusError } from '../../shared/errors.js';
import { EXPORT_DESTINATIONS, EXPORT_FIELDS, NEVER_EXPORT, allows, defaultExportPolicy, filterExport, validateExportPolicy } from '../../domain/integration/export-policy.js';

const MODULE_ID = 'ai_prepared';

export function createExportPolicyService({ systemRepository, auditService = null }) {
  function read() {
    const saved = systemRepository.findModuleById(MODULE_ID)?.configuration?.exportPolicy;
    const base = defaultExportPolicy();
    if (!saved?.destinos) return base;
    return { destinos: { ...base.destinos, ...saved.destinos } };
  }

  return {
    get() {
      return {
        politica: read(),
        destinos: EXPORT_DESTINATIONS,
        campos: EXPORT_FIELDS,
        nunca: NEVER_EXPORT,
      };
    },
    set(policy = {}) {
      const errors = validateExportPolicy(policy);
      if (errors.length) throw new NexusError(ERROR_CODES.VALIDATION_ERROR, errors.join(' '), { field: 'destinos' });
      const mod = systemRepository.findModuleById(MODULE_ID);
      if (!mod) throw new NexusError(ERROR_CODES.SERVICE_UNAVAILABLE, 'Módulo de IA no registrado.');
      const next = { destinos: { ...read().destinos, ...policy.destinos } };
      systemRepository.saveModule({ ...mod, configuration: { ...(mod.configuration ?? {}), exportPolicy: next } });
      auditService?.recordOperation?.({ operation_type: 'export.policy.set', entity_type: 'ExportPolicy', entity_id: 'default', source_id: 'USER_UI', outcome: 'SUCCESS', reason: 'Política de salida actualizada' });
      return next;
    },
    allows: (destino, campo) => allows(read(), destino, campo),
    filter: (destino, paquete) => filterExport(read(), destino, paquete),
  };
}
