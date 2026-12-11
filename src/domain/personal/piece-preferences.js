// R4: preferencia personal por pieza de biblioteca. Pura: sin base de datos.
//
// Las preferencias son de la persona, no de la biblioteca: viven en el perfil
// (`piecePreferences: { "<id de pieza>": "favorita" | "evitar" | "nunca" }`).
// Lo que no se marca cuenta como "neutral" sin guardarse.
//
//   favorita      gana siempre que haya que reemplazar algo (sin tope de repeticiones)
//   neutral       normal
//   evitar        solo se usa si no hay otra opción o si hace falta para una meta
//                 (por ejemplo, llegar a la proteína); Nexus dice cuándo la usó
//   nunca         no se usa jamás; no necesita motivo (alergia, malestar, disgusto…)
//
// Las listas viejas del perfil (dislikedFoods, dislikedRecipes) y las alergias
// (allergies) cuentan como "nunca", que no se relaja.

export const PREFERENCE_LEVELS = Object.freeze({
  favorita: 'Favorita',
  neutral: 'Neutral',
  evitar: 'Mejor evitar',
  nunca: 'Nunca',
});

const PIECE_ID = /^[a-z_]+\.[a-z0-9_.-]+$/;

export function validatePreferences(map) {
  const errores = [];
  if (map === null || map === undefined) return errores;
  if (typeof map !== 'object' || Array.isArray(map)) return ['piecePreferences debe ser un objeto { id: nivel }.'];
  for (const [id, nivel] of Object.entries(map)) {
    if (!PIECE_ID.test(id)) errores.push(`"${id}" no es un id de pieza (tipo.nombre).`);
    if (!Object.hasOwn(PREFERENCE_LEVELS, nivel)) errores.push(`"${id}": nivel "${nivel}" desconocido. Usa: ${Object.keys(PREFERENCE_LEVELS).join(', ')}.`);
  }
  return errores;
}

/** Mapa efectivo id → nivel (sin neutrales), uniendo las listas viejas como "nunca". */
export function effectivePreferences(profile = {}) {
  const out = new Map();
  for (const id of profile.dislikedFoods ?? []) out.set(id, 'nunca');
  for (const id of profile.dislikedRecipes ?? []) out.set(id, 'nunca');
  // Auditoría P-5: una alergia nunca entra al menú
  for (const id of profile.allergies ?? []) out.set(id, 'nunca');
  for (const [id, nivel] of Object.entries(profile.piecePreferences ?? {})) {
    if (nivel === 'neutral') continue;
    if (out.get(id) === 'nunca') continue; // "nunca" no se relaja
    out.set(id, nivel);
  }
  return out;
}

/**
 * Nivel de una receta: lo más restrictivo entre la receta y sus ingredientes.
 * nunca > evitar > favorita (de la receta o de un ingrediente) > neutral.
 */
export function recipePreference(receta, prefs) {
  const niveles = [prefs.get(receta.id), ...(receta.ingredientes ?? []).map((i) => prefs.get(i.alimento))];
  if (niveles.includes('nunca')) return 'nunca';
  if (niveles.includes('evitar')) return 'evitar';
  if (niveles.includes('favorita')) return 'favorita';
  return 'neutral';
}

/** Nivel de un ejercicio (o de cualquier pieza simple). */
export function piecePreference(id, prefs) {
  return prefs.get(id) ?? 'neutral';
}
