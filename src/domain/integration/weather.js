// Fase E: clima como sugerencia. Puro. Nunca cambia el plan aprobado: solo
// produce avisos ("mañana hay 80 % de lluvia; tu caminata podría ir bajo techo").
// Salen de la computadora las coordenadas redondeadas de la ciudad (unos 10 km)
// y, para saber cuál es, la IP o el nombre que escribas. Todo se puede apagar.

export const WEATHER_RULES = Object.freeze({ lluvia_pct: 60, calor_c: 33, frio_c: 5 });
const OUTDOOR = /caminata|correr|carrera|trote|bici|ciclismo|parque|exterior|al aire libre|nadar al aire/i;

export const roundCoord = (x) => Math.round(Number(x) * 10) / 10;

export function validateLocation({ ciudad, latitud, longitud } = {}) {
  const errs = [];
  if (typeof ciudad !== 'string' || !ciudad.trim() || ciudad.length > 80) errs.push('Escribe el nombre de tu ciudad.');
  if (!(Number(latitud) >= -90 && Number(latitud) <= 90)) errs.push('Latitud entre -90 y 90.');
  if (!(Number(longitud) >= -180 && Number(longitud) <= 180)) errs.push('Longitud entre -180 y 180.');
  return errs;
}

export function openMeteoUrl({ latitud, longitud }) {
  const q = new URLSearchParams({
    latitude: String(roundCoord(latitud)),
    longitude: String(roundCoord(longitud)),
    daily: 'precipitation_probability_max,temperature_2m_max,temperature_2m_min',
    timezone: 'auto',
    forecast_days: '7',
  });
  return `https://api.open-meteo.com/v1/forecast?${q}`;
}

// Respuesta de Open-Meteo → [{ fecha, lluvia_pct, max_c, min_c }]
export function parseForecast(body) {
  const d = body?.daily;
  if (!d || !Array.isArray(d.time)) return null;
  return d.time.map((fecha, i) => ({
    fecha,
    lluvia_pct: d.precipitation_probability_max?.[i] ?? null,
    max_c: d.temperature_2m_max?.[i] ?? null,
    min_c: d.temperature_2m_min?.[i] ?? null,
  }));
}

// Ubicación por internet (ipapi.co). La IP la ve el servicio; Nexus no la guarda.
export const IP_LOCATION_URL = 'https://ipapi.co/json/';
export const geocodeUrl = (ciudad) =>
  `https://geocoding-api.open-meteo.com/v1/search?${new URLSearchParams({ name: String(ciudad).trim(), count: '1', language: 'es' })}`;

const place = (ciudad, latitud, longitud) => {
  const loc = { ciudad: String(ciudad ?? '').trim().slice(0, 80), latitud: Number(latitud), longitud: Number(longitud) };
  if (typeof latitud !== 'number' || typeof longitud !== 'number' || validateLocation(loc).length) return null;
  return { ...loc, latitud: roundCoord(loc.latitud), longitud: roundCoord(loc.longitud) };
};
export const parseIpLocation = (body) => (body?.error ? null : place(body?.city, body?.latitude, body?.longitude));
export const parseGeocode = (body) => {
  const r = body?.results?.[0];
  return r ? place(r.name, r.latitude, r.longitude) : null;
};

// Pronóstico + bloques del plan → avisos (solo para actividades al aire libre)
export function weatherSuggestions(pronostico = [], bloques = [], reglas = WEATHER_RULES) {
  const porFecha = new Map(pronostico.map((p) => [p.fecha, p]));
  const out = [];
  for (const b of bloques) {
    if (!OUTDOOR.test(`${b.title ?? ''} ${b.details ?? ''}`)) continue;
    const fecha = String(b.starts_at).slice(0, 10);
    const p = porFecha.get(fecha);
    if (!p) continue;
    if (p.lluvia_pct !== null && p.lluvia_pct >= reglas.lluvia_pct) out.push({ fecha, bloque: b.id, titulo: b.title, motivo: 'lluvia', texto: `El ${fecha} hay ${p.lluvia_pct} % de probabilidad de lluvia. "${b.title}" podría hacerse bajo techo.` });
    else if (p.max_c !== null && p.max_c >= reglas.calor_c) out.push({ fecha, bloque: b.id, titulo: b.title, motivo: 'calor', texto: `El ${fecha} llega a ${p.max_c} °C. Si puedes, haz "${b.title}" temprano o en la tarde-noche.` });
    else if (p.min_c !== null && p.min_c <= reglas.frio_c) out.push({ fecha, bloque: b.id, titulo: b.title, motivo: 'frio', texto: `El ${fecha} baja a ${p.min_c} °C. Abrígate para "${b.title}".` });
  }
  return out;
}
