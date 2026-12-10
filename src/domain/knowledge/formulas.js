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

export const FORMULA_REGISTRY = Object.freeze({
  'formula.tmb_mifflin_st_jeor_v1': tmbMifflinStJeor,
  'formula.gasto_base_diario_v1': gastoBaseDiario,
  'formula.kcal_sesion_met_v1': kcalSesionMet,
  'formula.balance_semanal_energia_v1': metaEnergiaDiaria,
  'formula.suma_composicion_v1': sumaComposicion,
  'formula.series_por_grupo_v1': seriesPorGrupo,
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
