// Registro único de fórmulas del protocolo de bibliotecas
// (docs/conocimiento/PROTOCOLO_BIBLIOTECAS.md, regla 3).
//
// Cada fórmula se ESCRIBE una sola vez aquí y se EJECUTA cada vez que cambian
// los datos personales (por ejemplo, cada semana con el peso y la edad actuales).
// Las bibliotecas solo nombran la fórmula por su id (`formula.*_v1`); nunca se
// evalúa texto. Funciones puras: sin base de datos, sin reloj, sin IA, y sin
// redondeo (el redondeo es decisión de quien presenta el resultado).

import { ERROR_CODES, NexusError } from '../../shared/errors.js';

export const FORMULA_ERROR_REASONS = Object.freeze({
  SIN_DATOS: 'SIN_DATOS',
  VALOR_INVALIDO: 'VALOR_INVALIDO',
  REFERENCIA_INEXISTENTE: 'REFERENCIA_INEXISTENTE',
  FORMULA_DESCONOCIDA: 'FORMULA_DESCONOCIDA',
});

export const MET_MODES = Object.freeze(['bruto', 'neto']);
export const DEFAULT_MET_MODE = 'neto'; // Decisión D-1 del protocolo.
export const DEFAULT_STIMULUS_COUNT = Object.freeze({ principal: 1, complementario: 0.5 });
export const COMPOSITION_MAGNITUDES = Object.freeze([
  'energia_kcal',
  'proteina_g',
  'carbohidratos_g',
  'grasa_g',
  'fibra_g',
]);

function formulaError(reason, message, field) {
  return new NexusError(ERROR_CODES.VALIDATION_ERROR, message, {
    field: field ?? null,
    details: { reason },
  });
}

function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function requireInputs(inputs, formulaName) {
  if (!isPlainObject(inputs)) {
    throw formulaError(FORMULA_ERROR_REASONS.SIN_DATOS, `${formulaName}: faltan las entradas.`);
  }
  return inputs;
}

function requireNumber(inputs, field, { min = Number.NEGATIVE_INFINITY, allowZero = true } = {}) {
  const value = inputs[field];
  if (value === undefined || value === null || value === '') {
    throw formulaError(FORMULA_ERROR_REASONS.SIN_DATOS, `Sin datos: falta ${field}.`, field);
  }
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || (!allowZero && value === 0)) {
    throw formulaError(FORMULA_ERROR_REASONS.VALOR_INVALIDO, `${field} debe ser un número válido.`, field);
  }
  return value;
}

function requireOneOf(inputs, field, values) {
  const value = inputs[field];
  if (value === undefined || value === null || value === '') {
    throw formulaError(FORMULA_ERROR_REASONS.SIN_DATOS, `Sin datos: falta ${field}.`, field);
  }
  if (!values.includes(value)) {
    throw formulaError(
      FORMULA_ERROR_REASONS.VALOR_INVALIDO,
      `${field} debe ser uno de: ${values.join(', ')}.`,
      field
    );
  }
  return value;
}

function lookup(collection, id, field) {
  const item = collection instanceof Map ? collection.get(id) : collection?.[id];
  if (!item) {
    throw formulaError(
      FORMULA_ERROR_REASONS.REFERENCIA_INEXISTENTE,
      `No existe la pieza ${id}.`,
      field
    );
  }
  return item;
}

// formula.tmb_mifflin_st_jeor_v1 — gasto basal en kcal/día.
export function tmbMifflinStJeor(inputs) {
  const data = requireInputs(inputs, 'tmbMifflinStJeor');
  const peso = requireNumber(data, 'peso_kg', { min: 0, allowZero: false });
  const estatura = requireNumber(data, 'estatura_cm', { min: 0, allowZero: false });
  const edad = requireNumber(data, 'edad_anios', { min: 0 });
  const sexo = requireOneOf(data, 'sexo', ['hombre', 'mujer']);
  return 10 * peso + 6.25 * estatura - 5 * edad + (sexo === 'hombre' ? 5 : -161);
}

// formula.gasto_base_diario_v1 — gasto diario sin ejercicio. El factor viene de
// tabla.factor_vida_diaria y cubre solo vida diaria y trabajo (regla 6).
export function gastoBaseDiario(inputs) {
  const data = requireInputs(inputs, 'gastoBaseDiario');
  const tmb = requireNumber(data, 'tmb_kcal', { min: 0, allowZero: false });
  const factor = requireNumber(data, 'factor_vida_diaria', { min: 1 });
  return tmb * factor;
}

// formula.kcal_sesion_met_v1 — energía de una sesión. Neto = (MET − 1), para no
// contar dos veces el gasto en reposo que ya está en la TMB (decisión D-1).
export function kcalSesionMet(inputs) {
  const data = requireInputs(inputs, 'kcalSesionMet');
  const met = requireNumber(data, 'met', { min: 0, allowZero: false });
  const peso = requireNumber(data, 'peso_kg', { min: 0, allowZero: false });
  const minutos = requireNumber(data, 'minutos', { min: 0 });
  const modo = data.modo === undefined ? DEFAULT_MET_MODE : requireOneOf(data, 'modo', MET_MODES);
  const metEfectivo = modo === 'neto' ? Math.max(0, met - 1) : met;
  return ((metEfectivo * 3.5 * peso) / 200) * minutos;
}

// formula.balance_semanal_energia_v1 — meta de energía diaria a partir del
// gasto de la semana y el balance que pide el perfil de meta.
export function metaEnergiaDiaria(inputs) {
  const data = requireInputs(inputs, 'metaEnergiaDiaria');
  const gastoBase = requireNumber(data, 'gasto_base_kcal', { min: 0, allowZero: false });
  const sesiones = requireNumber(data, 'kcal_sesiones_semana', { min: 0 });
  const balance = requireNumber(data, 'balance_diario');
  return (gastoBase * 7 + sesiones + balance * 7) / 7;
}

// formula.suma_composicion_v1 — totales de una receta a partir de sus
// ingredientes. Si a un alimento le falta un dato, esa magnitud queda en null y
// se lista en `sin_datos` (regla 5: nunca se supone un valor).
export function sumaComposicion(inputs) {
  const data = requireInputs(inputs, 'sumaComposicion');
  if (!Array.isArray(data.ingredientes) || data.ingredientes.length === 0) {
    throw formulaError(FORMULA_ERROR_REASONS.SIN_DATOS, 'Sin datos: la receta no tiene ingredientes.', 'ingredientes');
  }

  const totals = Object.fromEntries(COMPOSITION_MAGNITUDES.map((m) => [m, 0]));
  totals.dinero_centavos = 0;
  const sinDatos = [];

  data.ingredientes.forEach((ingrediente, index) => {
    const field = `ingredientes[${index}]`;
    const gramos = requireNumber(ingrediente ?? {}, 'g', { min: 0, allowZero: false });
    const alimento = lookup(data.alimentos, ingrediente.alimento, `${field}.alimento`);
    if (alimento.por !== undefined && alimento.por !== '100_g' && alimento.por !== '100_ml') {
      throw formulaError(
        FORMULA_ERROR_REASONS.VALOR_INVALIDO,
        `${alimento.id ?? ingrediente.alimento}: los alimentos se describen por 100_g o 100_ml.`,
        `${field}.alimento`
      );
    }

    for (const magnitud of COMPOSITION_MAGNITUDES) {
      const valor = alimento.aporta?.[magnitud];
      if (typeof valor !== 'number' || !Number.isFinite(valor)) {
        sinDatos.push({ alimento: ingrediente.alimento, magnitud });
        totals[magnitud] = null;
      } else if (totals[magnitud] !== null) {
        totals[magnitud] += (valor * gramos) / 100;
      }
    }

    const precio = alimento.precio_referencia?.dinero_centavos_por_kg;
    if (typeof precio !== 'number' || !Number.isFinite(precio)) {
      sinDatos.push({ alimento: ingrediente.alimento, magnitud: 'dinero_centavos' });
      totals.dinero_centavos = null;
    } else if (totals.dinero_centavos !== null) {
      totals.dinero_centavos += (precio * gramos) / 1000;
    }
  });

  return { ...totals, sin_datos: sinDatos };
}

// formula.series_por_grupo_v1 — series efectivas por músculo en la semana.
// Cada serie cuenta 1 para músculos principales y 0.5 para complementarios.
export function seriesPorGrupo(inputs) {
  const data = requireInputs(inputs, 'seriesPorGrupo');
  if (!Array.isArray(data.sesiones)) {
    throw formulaError(FORMULA_ERROR_REASONS.SIN_DATOS, 'Sin datos: faltan las sesiones de la semana.', 'sesiones');
  }
  const conteo = { ...DEFAULT_STIMULUS_COUNT, ...(data.conteo ?? {}) };
  const result = {};
  const add = (musculo, cantidad) => {
    result[musculo] = (result[musculo] ?? 0) + cantidad;
  };

  data.sesiones.forEach((sesion, s) => {
    const bloques = Array.isArray(sesion?.bloques) ? sesion.bloques : [];
    bloques.forEach((bloque, b) => {
      const field = `sesiones[${s}].bloques[${b}]`;
      const series = requireNumber(bloque ?? {}, 'series', { min: 0 });
      const ejercicio = lookup(data.ejercicios, bloque.ejercicio, `${field}.ejercicio`);
      for (const musculo of ejercicio.musculos_principales ?? []) add(musculo, series * conteo.principal);
      for (const musculo of ejercicio.musculos_complementarios ?? []) add(musculo, series * conteo.complementario);
    });
  });

  return result;
}

// formula.repeticion_maxima_estimada_v1 — peso máximo para 1 repetición (1RM)
// estimado con Epley a partir de una serie real. Solo es fiable con pocas
// repeticiones, por eso acepta de 1 a 12.
export const EPLEY_MAX_REPS = 12;
export function repeticionMaximaEstimada(inputs) {
  const data = requireInputs(inputs, 'repeticionMaximaEstimada');
  const carga = requireNumber(data, 'carga_kg', { min: 0, allowZero: false });
  const reps = requireNumber(data, 'repeticiones', { min: 1 });
  if (!Number.isInteger(reps) || reps > EPLEY_MAX_REPS) {
    throw formulaError(
      FORMULA_ERROR_REASONS.VALOR_INVALIDO,
      `repeticiones debe ser un entero de 1 a ${EPLEY_MAX_REPS}: con más repeticiones la estimación no es fiable.`,
      'repeticiones'
    );
  }
  return reps === 1 ? carga : carga * (1 + reps / 30);
}

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
function dayNumber(value, field) {
  const m = typeof value === 'string' ? ISO_DATE.exec(value) : null;
  if (!m) throw formulaError(FORMULA_ERROR_REASONS.VALOR_INVALIDO, `${field} debe ser una fecha AAAA-MM-DD.`, field);
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / 86400000;
}

// formula.tendencia_peso_v1 — promedio del peso en los últimos `ventana_dias`
// días hasta `fecha_referencia` (incluida). Suaviza las variaciones de agua.
// Si no hay registros en la ventana devuelve tendencia_kg null (regla 5).
export function tendenciaPeso(inputs) {
  const data = requireInputs(inputs, 'tendenciaPeso');
  if (!Array.isArray(data.registros)) {
    throw formulaError(FORMULA_ERROR_REASONS.SIN_DATOS, 'Sin datos: faltan los registros de peso.', 'registros');
  }
  const fin = dayNumber(data.fecha_referencia, 'fecha_referencia');
  const ventana = data.ventana_dias === undefined ? 7 : requireNumber(data, 'ventana_dias', { min: 1 });
  const usados = data.registros.filter((r, i) => {
    const dia = dayNumber(r?.fecha, `registros[${i}].fecha`);
    return dia <= fin && dia > fin - ventana && typeof r.peso_kg === 'number' && Number.isFinite(r.peso_kg);
  });
  const tendencia = usados.length === 0 ? null : usados.reduce((sum, r) => sum + r.peso_kg, 0) / usados.length;
  return { tendencia_kg: tendencia, registros_usados: usados.length, ventana_dias: ventana };
}

// formula.calibracion_gasto_v1 — gasto diario real estimado a partir de lo que
// se comió y del cambio de la tendencia de peso: si comiste C kcal al día y tu
// peso no cambió, tu gasto real es C. `kcal_por_kg` sale de una tabla, no del código.
export function calibracionGasto(inputs) {
  const data = requireInputs(inputs, 'calibracionGasto');
  const consumo = requireNumber(data, 'consumo_promedio_kcal_dia', { min: 0, allowZero: false });
  const cambio = requireNumber(data, 'cambio_tendencia_kg');
  const dias = requireNumber(data, 'dias', { min: 0, allowZero: false });
  const kcalPorKg = requireNumber(data, 'kcal_por_kg', { min: 0, allowZero: false });
  return consumo - (cambio * kcalPorKg) / dias;
}

// formula.met_sesion_v1 — MET promedio de una sesión: el MET de cada ejercicio
// ponderado por sus series. Se usa con kcal_sesion_met_v1 para el gasto de la sesión.
export function metSesion(inputs) {
  const data = requireInputs(inputs, 'metSesion');
  const bloques = Array.isArray(data.bloques) ? data.bloques : [];
  let series = 0;
  let suma = 0;
  bloques.forEach((bloque, b) => {
    const field = `bloques[${b}]`;
    const n = requireNumber(bloque ?? {}, 'series', { min: 0 });
    const ejercicio = lookup(data.ejercicios, bloque.ejercicio, `${field}.ejercicio`);
    const met = ejercicio.met?.valor;
    if (typeof met !== 'number' || !Number.isFinite(met) || met <= 0) {
      throw formulaError(FORMULA_ERROR_REASONS.SIN_DATOS, `Sin datos: ${bloque.ejercicio} no tiene MET.`, `${field}.ejercicio`);
    }
    series += n;
    suma += n * met;
  });
  if (series === 0) {
    throw formulaError(FORMULA_ERROR_REASONS.SIN_DATOS, 'Sin datos: la sesión no tiene series.', 'bloques');
  }
  return suma / series;
}

export const FORMULA_REGISTRY = Object.freeze({
  'formula.tmb_mifflin_st_jeor_v1': tmbMifflinStJeor,
  'formula.gasto_base_diario_v1': gastoBaseDiario,
  'formula.kcal_sesion_met_v1': kcalSesionMet,
  'formula.balance_semanal_energia_v1': metaEnergiaDiaria,
  'formula.suma_composicion_v1': sumaComposicion,
  'formula.series_por_grupo_v1': seriesPorGrupo,
  'formula.repeticion_maxima_estimada_v1': repeticionMaximaEstimada,
  'formula.tendencia_peso_v1': tendenciaPeso,
  'formula.calibracion_gasto_v1': calibracionGasto,
  'formula.met_sesion_v1': metSesion,
});

export function getFormula(id) {
  const formula = FORMULA_REGISTRY[id];
  if (!formula) {
    throw formulaError(FORMULA_ERROR_REASONS.FORMULA_DESCONOCIDA, `La fórmula ${id} no está en el registro.`, 'formula');
  }
  return formula;
}

export function runFormula(id, inputs) {
  return getFormula(id)(inputs);
}
