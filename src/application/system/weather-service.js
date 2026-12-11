// Fase E: clima (Open-Meteo, sin cuenta ni llave). Solo sugerencias.
// Sale de la computadora únicamente la ubicación redondeada, y solo si el
// usuario activó el destino "clima" con el dato "ubicacion.ciudad" en
// "Qué sale de tu computadora". Si no hay internet o el servicio falla, Nexus
// sigue igual y usa el último pronóstico guardado (si lo hay).

import { ERROR_CODES, NexusError } from '../../shared/errors.js';
import { openMeteoUrl, parseForecast, roundCoord, validateLocation, weatherSuggestions } from '../../domain/integration/weather.js';

const MODULE_ID = 'ai_prepared';

export function createWeatherService({ systemRepository, exportPolicyService, nightSessionService, clock, fetchFn = globalThis.fetch, timeoutMs = 8000 }) {
  const conf = () => systemRepository.findModuleById(MODULE_ID)?.configuration?.weather ?? {};
  function save(patch) {
    const mod = systemRepository.findModuleById(MODULE_ID);
    systemRepository.saveModule({ ...mod, configuration: { ...(mod.configuration ?? {}), weather: { ...conf(), ...patch } } });
  }

  async function refresh() {
    const c = conf();
    if (!c.ubicacion) return { actualizado: false, motivo: 'Sin ubicación configurada.' };
    if (!exportPolicyService.allows('clima', 'ubicacion.ciudad')) return { actualizado: false, motivo: 'El clima está apagado en "Qué sale de tu computadora".' };
    try {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), timeoutMs);
      const res = await fetchFn(openMeteoUrl(c.ubicacion), { signal: ctrl.signal }).finally(() => clearTimeout(t));
      if (!res.ok) throw new Error(`el servicio respondió ${res.status}`);
      const pronostico = parseForecast(await res.json());
      if (!pronostico) throw new Error('respuesta sin pronóstico');
      save({ pronostico, actualizado_en: clock.nowIso(), ultimo_error: null });
      return { actualizado: true, dias: pronostico.length };
    } catch (err) {
      save({ ultimo_error: `${clock.nowIso()}: ${err.message}` });
      return { actualizado: false, motivo: `No se pudo consultar el clima (${err.message}). Se usa el último pronóstico guardado.` };
    }
  }

  return {
    setLocation(loc) {
      const errs = validateLocation(loc);
      if (errs.length) throw new NexusError(ERROR_CODES.VALIDATION_ERROR, errs.join(' '), { field: 'ubicacion' });
      save({ ubicacion: { ciudad: loc.ciudad.trim(), latitud: roundCoord(loc.latitud), longitud: roundCoord(loc.longitud) }, pronostico: null });
      return conf().ubicacion;
    },
    refresh,
    // Avisos para los próximos días según el plan del día (con sus ajustes)
    forecast({ dias = 7 } = {}) {
      const c = conf();
      const pronostico = c.pronostico ?? [];
      const hoy = clock.todayDate();
      const bloques = [];
      for (const p of pronostico.filter((x) => x.fecha >= hoy).slice(0, dias)) {
        bloques.push(...(nightSessionService.planForDate(p.fecha).items ?? []).map((it) => ({ ...it, details: typeof it.details_json === 'string' ? it.details_json : '' })));
      }
      return {
        ubicacion: c.ubicacion ? { ciudad: c.ubicacion.ciudad } : null,
        activo: exportPolicyService.allows('clima', 'ubicacion.ciudad'),
        actualizado_en: c.actualizado_en ?? null,
        ultimo_error: c.ultimo_error ?? null,
        pronostico: pronostico.filter((x) => x.fecha >= hoy).slice(0, dias),
        avisos: weatherSuggestions(pronostico, bloques),
      };
    },
  };
}
