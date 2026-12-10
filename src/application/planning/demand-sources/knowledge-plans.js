// Convierte los planes deterministas de entrenamiento y nutrición (bibliotecas
// de conocimiento, paso 5b de PRUEBA_PUNTA_A_PUNTA.md) en demandas para el
// armado de la semana.
//
// - Cada sesión de entrenamiento es una demanda con etiquetas por músculo
//   principal: el armado no pone dos sesiones que comparten músculo a menos
//   del descanso mínimo (48 h), pero sí puede poner torso y pierna en días
//   seguidos. Nunca dos sesiones el mismo día (etiqueta "entrenamiento", 20 h),
//   y prefiere el día que sugiere la rutina.
// - La cocina del domingo junta el tiempo activo de las recetas del menú que
//   se pueden preparar con anticipación, en un solo bloque el domingo, solo
//   para los días que la receta aguanta en el refrigerador.

import { makeDemand } from '../../../domain/planning/demand-contract.js';

const DAY_INDEX = Object.freeze({ domingo: 0, lunes: 1, martes: 2, miercoles: 3, jueves: 4, viernes: 5, sabado: 6 });
// Separación entre cualquier par de sesiones: impide dos el mismo día.
export const TRAINING_SAME_DAY_GAP_HOURS = 20;

export function collectTrainingDemands({ training, weekStart } = {}) {
  if (!training?.ok) return [];
  const parte = training.preferencia_horario?.parte ?? null;
  return training.sesiones
    .filter((s) => typeof s.minutos === 'number' && s.minutos > 0)
    .map((s, index) => makeDemand({
      id: `training:${weekStart}:${index + 1}`,
      kind: 'exercise',
      title: s.nombre,
      source: { area: 'exercise', entityType: 'knowledge_rutina', entityId: s.rutina },
      minutesPerWeek: s.minutos,
      session: { min: s.minutos, ideal: s.minutos, max: s.minutos },
      preferredParts: parte ? [parte] : [],
      preferredDays: DAY_INDEX[s.dia_sugerido] === undefined ? [] : [DAY_INDEX[s.dia_sugerido]],
      energy: 'high',
      priorityTier: 'IMPORTANT',
      minGapHours: training.descanso_minimo_h ?? 0,
      tags: ['entrenamiento', ...s.musculos_principales],
      tagGapHours: { entrenamiento: TRAINING_SAME_DAY_GAP_HOURS },
      explanation: [
        `Rutina ${s.nombre} (${s.minutos} min).`,
        training.descanso_minimo_h ? `Al menos ${training.descanso_minimo_h} h entre sesiones del mismo músculo.` : '',
        training.preferencia_horario?.parte ? training.preferencia_horario.motivo : '',
        s.ajustada_por_dolor ? 'Ajustada por molestia.' : '',
        s.ajustada_por_alivio ? 'Menos series por semana de alivio.' : '',
      ].filter(Boolean).join(' '),
      details: {
        rutina: s.rutina,
        // H-20: la sesión nocturna la necesita para cambiar la rutina por una molestia
        rutina_semanal: training.rutina_semanal ?? null,
        dia_sugerido: s.dia_sugerido,
        met: s.met,
        ajustada_por_dolor: s.ajustada_por_dolor,
        intensidad: training.intensidad ?? null,
      },
    }));
}

export function mealPrepSummary({ nutrition, getPiece } = {}) {
  if (!nutrition?.ok) return null;
  const recetas = new Map();
  const cocinarElDia = [];
  nutrition.dias.forEach((dia, offset) => {
    for (const comida of dia.comidas) {
      if (!comida.receta) continue;
      const receta = getPiece(comida.receta);
      if (!receta?.apta_preparar_domingo) continue;
      // Seguridad: solo se cocina el domingo lo que aguanta en el refrigerador
      // hasta el día en que se come; lo demás se cocina ese mismo día.
      if (typeof receta.dias_refrigerador !== 'number' || offset > receta.dias_refrigerador) {
        cocinarElDia.push({ receta: receta.id, dia: dia.dia, dias_refrigerador: receta.dias_refrigerador ?? null });
        continue;
      }
      const item = recetas.get(receta.id) ?? { receta: receta.id, nombre: receta.nombre, veces: 0, minutos_activo: receta.consume?.tiempo_min?.activo ?? null };
      item.veces += 1;
      recetas.set(receta.id, item);
    }
  });
  const lista = [...recetas.values()].sort((a, b) => a.receta.localeCompare(b.receta));
  const sinTiempo = lista.filter((r) => r.minutos_activo === null).map((r) => r.receta);
  const minutos = lista.reduce((sum, r) => sum + (r.minutos_activo ?? 0), 0);
  return { recetas: lista, minutos_activo: minutos, cocinar_el_dia: cocinarElDia, sin_datos: sinTiempo };
}

export function collectMealPrepDemands({ nutrition, getPiece, weekStart } = {}) {
  const resumen = mealPrepSummary({ nutrition, getPiece });
  if (!resumen || resumen.minutos_activo <= 0) return [];
  const minutos = Math.ceil(resumen.minutos_activo / 30) * 30;
  return [makeDemand({
    id: `meal_prep:${weekStart}`,
    kind: 'meal_prep',
    title: 'Cocina del domingo',
    source: { area: 'nutrition', entityType: 'knowledge_semana', entityId: nutrition.perfil },
    minutesPerWeek: minutos,
    session: { min: minutos, ideal: minutos, max: minutos },
    dueDate: weekStart, // solo el domingo de la semana
    preferredParts: ['morning'],
    energy: 'medium',
    priorityTier: 'IMPORTANT',
    explanation: `Preparar ${resumen.recetas.map((r) => `${r.nombre} (×${r.veces})`).join(', ')}: ${resumen.minutos_activo} min activos.`,
    details: resumen,
  })];
}
