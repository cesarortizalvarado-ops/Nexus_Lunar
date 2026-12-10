// F-2, F-3 y H-28 (decisiones C-3 a C-5): lo comido de verdad.
// Pura: recibe realidades ya leídas y una función que da los totales de una
// receta; nunca inventa cifras (lo que no se sabe queda "sin datos").
import { sumaComposicion, tendenciaPeso } from './formulas.js';

const MAGS = ['energia_kcal', 'proteina_g', 'fibra_g'];
const round = (n) => (n === null ? null : Math.round(n * 10) / 10);

// Totales de una receta con las piezas cargadas (null si falta la receta)
export function recipeTotalsFrom(piezas) {
  const alimentos = new Map([...piezas.values()].filter((p) => p.tipo === 'alimento').map((p) => [p.id, p]));
  const cache = new Map();
  return (id) => {
    if (!id) return null;
    if (!cache.has(id)) {
      const receta = piezas.get(id);
      let t = null;
      try {
        t = receta?.ingredientes ? sumaComposicion({ ingredientes: receta.ingredientes, alimentos }) : null;
      } catch {
        t = null;
      }
      cache.set(id, t);
    }
    return cache.get(id);
  };
}

// Energía estimada de algo fuera del menú (C-3: solo estimaciones marcadas)
function offMenuEstimate(details = {}) {
  const kcal = details.energia_kcal_estimada ?? details.kcal_estimadas ?? details.kcal_extra ?? null;
  return typeof kcal === 'number' ? kcal : null;
}
const isOffMenuFood = (d = {}) =>
  d.comida_fuera === true || d.tipo === 'comida_fuera_de_plan' || offMenuEstimate(d) !== null;

// realities: realidades de un día; cada una puede traer item_kind e item_details
// (si venía de un bloque del plan) o details.comida (comidas del menú sellado)
export function dayIntake(realities = [], totalsOf = () => null) {
  const sum = { energia_kcal: 0, proteina_g: 0, fibra_g: 0 };
  const sinDatos = [];
  let comidas = 0;
  let estimada = false;
  const add = (t, porcion, quien) => {
    for (const m of MAGS) {
      const v = t?.[m];
      if (typeof v !== 'number') {
        if (sum[m] !== null) sinDatos.push({ dato: m, de: quien });
        sum[m] = null;
      } else if (sum[m] !== null) sum[m] += v * porcion;
    }
  };
  for (const r of realities) {
    const d = r.details ?? {};
    if (d.comida?.momento) {
      comidas += 1;
      const c = d.comida;
      if (c.estado === 'no_comi' || !c.porcion_real) continue;
      const receta = c.receta_real ?? null;
      if (!receta) {
        sinDatos.push({ dato: 'energia_kcal', de: c.descripcion ?? c.momento });
        for (const m of MAGS) sum[m] = null;
        continue;
      }
      add(totalsOf(receta), c.porcion_real, receta);
    } else if (r.item_kind === 'meal') {
      // Historia: comida como bloque del plan
      comidas += 1;
      const receta = d.receta_real !== undefined ? d.receta_real : r.item_details?.receta ?? null;
      const comio = ['completed', 'partial', 'done', 'rescheduled'].includes(r.status) || (d.receta_real ?? null) !== null;
      if (!comio || !receta) continue;
      add(totalsOf(receta), d.porcion ?? 1, receta);
    } else if (!r.item_id && isOffMenuFood(d)) {
      const kcal = offMenuEstimate(d);
      if (kcal === null) {
        sinDatos.push({ dato: 'energia_kcal', de: d.titulo ?? 'comida fuera del menú' });
        sum.energia_kcal = null;
      } else {
        estimada = true;
        if (sum.energia_kcal !== null) sum.energia_kcal += kcal;
      }
    }
  }
  // Un día sin nada registrado de comida no es "comió 0": es sin datos
  if (comidas === 0 && !estimada && sinDatos.length === 0) for (const m of MAGS) sum[m] = null;
  return { ...Object.fromEntries(MAGS.map((m) => [m, round(sum[m])])), comidas_registradas: comidas, estimada, sin_datos: sinDatos };
}

// F-2: el libro real del día contra sus metas (±tolerancia en energía; mínimos de proteína y fibra)
export function realDayLedger(intake, metas = {}, { comidasDelMenu = 5 } = {}) {
  const tol = (metas.tolerancia_pct ?? 5) / 100;
  const rango = (valor, meta) => {
    if (valor === null || meta == null) return { valor, meta: meta ?? null, estado: 'sin_datos' };
    const dif = (valor - meta) / meta;
    return { valor, meta: Math.round(meta), diferencia_pct: Math.round(dif * 100), estado: Math.abs(dif) <= tol ? 'ok' : dif < 0 ? 'falta' : 'sobra' };
  };
  const minimo = (valor, meta) => (valor === null || meta == null ? { valor, meta: meta ?? null, estado: 'sin_datos' } : { valor, meta: Math.round(meta), estado: valor >= meta ? 'ok' : 'falta' });
  return {
    energia_kcal: rango(intake.energia_kcal, metas.energia_kcal_dia),
    proteina_g: minimo(intake.proteina_g, metas.proteina_g_dia),
    fibra_g: minimo(intake.fibra_g, metas.fibra_g_dia),
    completo: intake.comidas_registradas >= comidasDelMenu && intake.sin_datos.length === 0,
    estimada: intake.estimada,
    sin_datos: intake.sin_datos,
    comidas_registradas: intake.comidas_registradas,
  };
}

const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const diaDe = (fecha) => `${DIAS[new Date(`${fecha}T12:00:00Z`).getUTCDay()]} ${Number(fecha.slice(8, 10))}`;

// F-3 (C-5, D-3): días fuera de tolerancia y total de la semana, sin castigar el resto
export function realWeekLedger(days = [], metas = {}) {
  const tol = (metas.tolerancia_pct ?? 5) / 100;
  const conDato = days.filter((d) => d.libro.energia_kcal.valor !== null && d.libro.energia_kcal.meta !== null);
  const fuera = conDato.filter((d) => d.libro.energia_kcal.estado !== 'ok');
  const total = conDato.reduce((s, d) => s + d.libro.energia_kcal.valor, 0);
  const meta = conDato.reduce((s, d) => s + d.libro.energia_kcal.meta, 0);
  const dif = meta > 0 ? (total - meta) / meta : null;
  const estado = dif === null ? 'sin_datos' : Math.abs(dif) <= tol ? 'ok' : dif < 0 ? 'falta' : 'sobra';
  const partes = fuera.map((d) => {
    const e = d.libro.energia_kcal;
    const kcal = Math.round(e.valor - e.meta);
    return `el ${diaDe(d.fecha)} ${kcal > 0 ? 'te pasaste' : 'te faltaron'} ${Math.abs(kcal).toLocaleString('es-MX')} kcal (${e.diferencia_pct > 0 ? '+' : ''}${e.diferencia_pct} %)${d.libro.estimada ? ', con una parte estimada' : ''}`;
  });
  const texto = dif === null
    ? 'Sin datos suficientes de lo comido esta semana.'
    : `${partes.length ? `${partes.join('; ')}. ` : ''}En los ${conDato.length} día(s) con registro la semana va ${Math.round(dif * 100) > 0 ? '+' : ''}${Math.round(dif * 100)} % frente a la meta: ${estado === 'ok' ? 'dentro de lo normal' : 'fuera de la tolerancia'}. No se recortan los días siguientes.`;
  return {
    dias_con_registro: conDato.length,
    dias_fuera_de_tolerancia: fuera.map((d) => d.fecha),
    total_kcal: Math.round(total),
    meta_kcal: Math.round(meta),
    diferencia_pct: dif === null ? null : Math.round(dif * 100),
    estado,
    texto: texto.charAt(0).toUpperCase() + texto.slice(1),
  };
}

// H-28: entrada de la calibración (P4) con días de comida completos y la tendencia del peso
export function calibrationInput({ intakes = [], pesos = [], desde, hasta, sesionesCompletadas = 0, minComidas = 4 } = {}) {
  const dias = intakes.filter((d) => d.energia_kcal !== null && d.comidas_registradas >= minComidas && d.sin_datos.length === 0);
  if (dias.length === 0) return null;
  const consumo = dias.reduce((s, d) => s + d.energia_kcal, 0) / dias.length;
  const inicio = tendenciaPeso({ registros: pesos, fecha_referencia: desde }).tendencia_kg
    ?? tendenciaPeso({ registros: pesos, fecha_referencia: desde, ventana_dias: 14 }).tendencia_kg;
  const fin = tendenciaPeso({ registros: pesos, fecha_referencia: hasta }).tendencia_kg;
  if (inicio === null || fin === null) return null;
  return {
    consumo_promedio_kcal_dia: Math.round(consumo),
    cambio_tendencia_kg: Math.round((fin - inicio) * 100) / 100,
    dias: dias.length,
    sesiones_ejercicio_completadas: sesionesCompletadas,
  };
}
