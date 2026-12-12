// F-1 (C-1, C-2): comidas del día a partir del menú sellado, y lo que pasó con
// cada una. Pura: sin base de datos.
export const MEAL_STATES = Object.freeze(['comi', 'no_comi', 'cambie']);
export const MEAL_STATE_LABELS = Object.freeze({ comi: 'Comí', no_comi: 'No comí', cambie: 'Cambié por otra' });
export const MEAL_ORDER = Object.freeze(['desayuno', 'colacion_manana', 'comida', 'colacion_tarde', 'cena']);

// menuDay: { fecha, comidas: [{ momento, receta, nombre, porcion }] }
// realities: realidades del día con details.comida
export function mealsOfDay(menuDay, realities = []) {
  const byMoment = new Map(realities.filter((r) => r.details?.comida?.momento).map((r) => [r.details.comida.momento, r]));
  return (menuDay?.comidas ?? [])
    .slice()
    .sort((a, b) => MEAL_ORDER.indexOf(a.momento) - MEAL_ORDER.indexOf(b.momento))
    .map((c) => {
      const r = byMoment.get(c.momento);
      return {
        momento: c.momento,
        receta: c.receta,
        nombre: c.nombre ?? c.receta,
        porcion: c.porcion ?? 1,
        real: r ? { reality_id: r.id, estado: r.details.comida.estado, receta_real: r.details.comida.receta_real ?? null, porcion_real: r.details.comida.porcion_real ?? null, motivo: r.reason ?? null } : null,
      };
    });
}

// Normaliza lo que dice el usuario de una comida → lo que se guarda en la realidad
export function mealRealityFields(meal, input = {}) {
  const estado = input.estado;
  if (!MEAL_STATES.includes(estado)) {
    return { error: `Estado de comida desconocido: ${estado}. Usa: ${MEAL_STATES.join(', ')}.` };
  }
  if (estado === 'cambie' && !input.receta_real && !input.descripcion) {
    return { error: `Para "${meal.nombre}" cambiada, di qué comiste (receta o descripción).` };
  }
  const noGusta = input.motivo === 'no_le_gusta';
  const comida = {
    momento: meal.momento,
    estado,
    receta_plan: meal.receta,
    porcion_plan: meal.porcion,
    receta_real: estado === 'comi' ? meal.receta : estado === 'cambie' ? input.receta_real ?? null : null,
    porcion_real: estado === 'no_comi' ? 0 : input.porcion ?? (input.parcial ? meal.porcion / 2 : meal.porcion),
    descripcion: input.descripcion ?? null,
  };
  return {
    status: estado === 'no_comi' ? 'missed_with_reason' : 'completed',
    reason: input.motivo_texto ?? (noGusta ? 'No me gusta' : estado === 'no_comi' ? input.motivo ?? null : null),
    details: {
      comida,
      // C-2 (H-2): "no me gusta" cuenta para la regla de los 3 rechazos (N-5)
      ...(noGusta && estado !== 'comi' ? { rechazo: { receta: meal.receta, motivo: 'no_le_gusta' } } : {}),
      ...(comida.receta_real && comida.receta_real !== meal.receta ? { receta_real: comida.receta_real } : {}),
    },
  };
}
