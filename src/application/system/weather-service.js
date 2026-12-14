// Fase E: clima (Open-Meteo, sin cuenta ni llave). Solo sugerencias.
// La ciudad se detecta sola por la IP (una vez al día) salvo que la hayas
// corregido escribiendo su nombre. Cada salida depende de su casilla en "Qué
// sale de tu computadora". Si no hay internet o el servicio falla, Nexus sigue
// igual y usa lo último guardado.

import { ERROR_CODES, NexusError } from '../../shared/errors.js';
import { IP_LOCATION_URL, geocodeUrl, openMeteoUrl, parseForecast, parseGeocode, parseIpLocation, roundCoord, validateLocation, weatherSuggestions } from '../../domain/integration/weather.js';

const MODULE_ID = 'ai_prepared';

export function createWeatherService({ systemRepository, exportPolicyService, nightSessionService, clock, fetchFn = globalThis.fetch, timeoutMs = 8000 }) {
  const conf = () => systemRepository.findModuleById(MODULE_ID)?.configuration?.weather ?? {};
  function save(patch) {
    const mod = systemRepository.findModuleById(MODULE_ID);
    systemRepository.saveModule({ ...mod, configuration: { ...(mod.configuration ?? {}), weather: { ...conf(), ...patch } } });
  }

  async function getJson(url) {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), timeoutMs);
    const res = await fetchFn(url, { signal: ctrl.signal, headers: { 'User-Agent': 'nexus-lunar' } }).finally(() => clearTimeout(t));
    if (!res.ok) throw new Error(`el servicio respondió ${res.status}`);
    return res.json();
  }

  // Sin ciudad, o detectada hace más de un día. Lo que escribiste tú no se toca.
  async function detect() {
    const actual = conf().ubicacion;
    if (actual && actual.origen !== 'ip') return;
    if (actual && Date.parse(clock.nowIso()) - Date.parse(actual.detectada_en) < 24 * 60 * 60 * 1000) return;
    if (!exportPolicyService.allows('clima', 'ubicacion.ip')) return;
    try {
      const loc = parseIpLocation(await getJson(IP_LOCATION_URL));
      if (!loc) throw new Error('respuesta sin ciudad');
      const igual = actual && actual.latitud === loc.latitud && actual.longitud === loc.longitud;
      save({ ubicacion: { ...loc, origen: 'ip', detectada_en: clock.nowIso() }, ...(igual ? {} : { pronostico: null, actualizado_en: null }), ultimo_error: null });
    } catch (err) {
      save({ ultimo_error: `${clock.nowIso()}: no se detectó la ciudad (${err.message})` });
    }
  }

  async function refresh() {
    if (!exportPolicyService.allows('clima', 'ubicacion.ciudad')) return { actualizado: false, motivo: 'El clima está apagado en "Qué sale de tu computadora".' };
    await detect();
    const c = conf();
    if (!c.ubicacion) return { actualizado: false, motivo: 'Todavía no sé en qué ciudad estás; escríbela en Ajustes.' };
    try {
      const pronostico = parseForecast(await getJson(openMeteoUrl(c.ubicacion)));
      if (!pronostico) throw new Error('respuesta sin pronóstico');
      save({ pronostico, actualizado_en: clock.nowIso(), ultimo_error: null });
      return { actualizado: true, dias: pronostico.length };
    } catch (err) {
      save({ ultimo_error: `${clock.nowIso()}: ${err.message}` });
      return { actualizado: false, motivo: `No se pudo consultar el clima (${err.message}). Se usa el último pronóstico guardado.` };
    }
  }

  const store = (loc) => {
    save({ ubicacion: { ...loc, origen: 'manual' }, pronostico: null, actualizado_en: null });
    return conf().ubicacion;
  };

  return {
    location: () => conf().ubicacion ?? null,
    setLocation(loc) {
      const errs = validateLocation(loc);
      if (errs.length) throw new NexusError(ERROR_CODES.VALIDATION_ERROR, errs.join(' '), { field: 'ubicacion' });
      return store({ ciudad: loc.ciudad.trim(), latitud: roundCoord(loc.latitud), longitud: roundCoord(loc.longitud) });
    },
    // Corregir solo con el nombre. Vacío = volver a detectar.
    async setCity(ciudad) {
      const nombre = String(ciudad ?? '').trim();
      if (!nombre) {
        save({ ubicacion: null, pronostico: null, actualizado_en: null });
        await detect();
        return conf().ubicacion ?? null;
      }
      if (nombre.length > 80) throw new NexusError(ERROR_CODES.VALIDATION_ERROR, 'El nombre de la ciudad es demasiado largo.', { field: 'ciudad' });
      if (!exportPolicyService.allows('clima', 'ubicacion.ciudad')) throw new NexusError(ERROR_CODES.VALIDATION_ERROR, 'El clima está apagado en "Qué sale de tu computadora".', { field: 'ciudad' });
      let loc = null;
      try { loc = parseGeocode(await getJson(geocodeUrl(nombre))); } catch (err) {
        throw new NexusError(ERROR_CODES.SERVICE_UNAVAILABLE, `No se pudo buscar la ciudad (${err.message}).`);
      }
      if (!loc) throw new NexusError(ERROR_CODES.NOT_FOUND, `No encontré la ciudad "${nombre}".`, { field: 'ciudad' });
      return store(loc);
    },
    refresh,
    // El clima que manda un agente (Muse) por Drive; para ese día manda sobre Open-Meteo
    receive({ fecha, lluvia_pct = null, max_c = null, min_c = null, ciudad = null }, fuente = 'Muse') {
      const hoy = clock.todayDate();
      const dias = Object.fromEntries(Object.entries(conf().del_agente ?? {}).filter(([f]) => f >= hoy));
      dias[fecha] = { fecha, lluvia_pct, max_c, min_c, fuente };
      save({ del_agente: dias, agente_en: clock.nowIso(), ...(ciudad ? { ciudad_agente: ciudad } : {}) });
    },
    // Avisos para los próximos días según el plan del día (con sus ajustes)
    forecast({ dias = 7 } = {}) {
      const c = conf();
      const porDia = new Map((c.pronostico ?? []).map((x) => [x.fecha, x]));
      for (const x of Object.values(c.del_agente ?? {})) porDia.set(x.fecha, x);
      const pronostico = [...porDia.values()].sort((a, b) => a.fecha.localeCompare(b.fecha));
      const hoy = clock.todayDate();
      const bloques = [];
      for (const p of pronostico.filter((x) => x.fecha >= hoy).slice(0, dias)) {
        bloques.push(...(nightSessionService.planForDate(p.fecha).items ?? []).map((it) => ({ ...it, details: typeof it.details_json === 'string' ? it.details_json : '' })));
      }
      return {
        ubicacion: c.ubicacion ? { ciudad: c.ubicacion.ciudad, origen: c.ubicacion.origen ?? 'manual' } : null,
        activo: exportPolicyService.allows('clima', 'ubicacion.ciudad') || Object.keys(c.del_agente ?? {}).some((f) => f >= hoy),
        actualizado_en: [c.actualizado_en, c.agente_en].filter(Boolean).sort().at(-1) ?? null,
        ultimo_error: c.ultimo_error ?? null,
        pronostico: pronostico.filter((x) => x.fecha >= hoy).slice(0, dias),
        avisos: weatherSuggestions(pronostico, bloques),
      };
    },
  };
}
