// Carga de la semana y semana de alivio (R-09, F1.8, paso 7).
//
// Función pura. Los umbrales llegan desde una tabla de la biblioteca
// (tabla.reglas_alivio), no viven en el código (decisión K-1).
// Principio: no registrar no es lo mismo que no cumplir. Sin datos
// suficientes, una señal no penaliza; se dice "sin datos".

export const DEFAULT_RELIEF_RULES = Object.freeze({
  sueno_min_h: 6,
  penal_sueno: 0.15,
  animo_max: 2,
  penal_animo: 0.15,
  adherencia_ejercicio_min: 0.5,
  caida_adherencia_min: 0.25,
  penal_adherencia: 0.1,
  factor_min: 0.6,
  dias_minimos_datos: 3,
});

const avg = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
const round1 = (n) => Math.round(n * 10) / 10;
const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

// checkins: registros diarios de los 7 días anteriores ({ date, sleep_hours, mood }).
// adherencia_ejercicio: [{ semana_inicio, cumplidas, total }] de las semanas
// anteriores, la más reciente al final.
export function computeLoadFactor({ checkins = [], adherencia_ejercicio: adherence = [], reglas = {} } = {}) {
  const r = { ...DEFAULT_RELIEF_RULES, ...reglas };
  const reasons = [];
  const sinDatos = [];
  const senales = {};
  let factor = 1;

  const sleeps = checkins.map((c) => c.sleep_hours).filter((v) => typeof v === 'number');
  if (sleeps.length >= r.dias_minimos_datos) {
    senales.sueno_promedio_h = round1(avg(sleeps));
    if (senales.sueno_promedio_h < r.sueno_min_h) {
      factor -= r.penal_sueno;
      reasons.push(`Dormiste ${senales.sueno_promedio_h} h en promedio la semana pasada (menos de ${r.sueno_min_h} h).`);
    }
  } else {
    sinDatos.push(`Sueño: solo ${sleeps.length} días registrados; no se toma en cuenta.`);
  }

  const moods = checkins.map((c) => c.mood).filter((v) => typeof v === 'number');
  if (moods.length >= r.dias_minimos_datos) {
    senales.animo_promedio = round1(avg(moods));
    if (senales.animo_promedio <= r.animo_max) {
      factor -= r.penal_animo;
      reasons.push(`Tu ánimo promedio fue ${senales.animo_promedio}/5 la semana pasada.`);
    }
  } else {
    sinDatos.push(`Ánimo: solo ${moods.length} días registrados; no se toma en cuenta.`);
  }

  // Ejercicio: penaliza una CAÍDA respecto a lo habitual, no un mal horario
  // constante (eso lo corrige el aprendizaje moviendo el bloque; hallazgo H-13).
  const conDatos = adherence.filter((a) => a.total > 0);
  const last = conDatos[conDatos.length - 1];
  if (last) {
    const tasa = last.cumplidas / last.total;
    senales.ejercicio_cumplido = round1(tasa * 100) / 100;
    const previas = conDatos.slice(-5, -1).map((a) => a.cumplidas / a.total);
    const habitual = previas.length > 0 ? median(previas) : null;
    if (habitual !== null) senales.ejercicio_habitual = round1(habitual * 100) / 100;
    // Solo cuenta si lo habitual era cumplir (≥ mínimo) y hubo una caída clara.
    // Sin semanas previas no hay con qué comparar: no penaliza (H-13).
    if (habitual === null) {
      sinDatos.push('Ejercicio: sin semanas previas para comparar; no se toma en cuenta.');
    } else if (habitual >= r.adherencia_ejercicio_min && tasa < r.adherencia_ejercicio_min && habitual - tasa >= r.caida_adherencia_min) {
      factor -= r.penal_adherencia;
      reasons.push(`Cumpliste ${Math.round(tasa * 100)} % del ejercicio la semana pasada; lo habitual es ${Math.round(habitual * 100)} %.`);
    }
  } else {
    sinDatos.push('Ejercicio: sin sesiones registradas la semana pasada; no se toma en cuenta.');
  }

  const final = Math.max(r.factor_min, Number(factor.toFixed(2)));
  return { factor: final, isRelief: final < 1, reasons, senales, sin_datos: sinDatos };
}
