// R4: preferencias personales por pieza (favorita, neutral, mejor evitar, nunca).
// Viven en el perfil, no en la biblioteca: cada persona marca las suyas.
// Cada cambio queda en la bitácora y se puede deshacer.

import { ERROR_CODES, NexusError } from '../../shared/errors.js';
import { PREFERENCE_LEVELS, effectivePreferences, validatePreferences } from '../../domain/personal/piece-preferences.js';
import { validatePlanningFields } from '../../domain/personal/planning-profile-fields.js';

const PREFERABLE_TYPES = new Set(['alimento', 'receta', 'ejercicio', 'rutina']);

export function createPiecePreferencesService({ nightRepository, actionLogService, knowledgeLibraryService, clock }) {
  const nameOf = new Map();
  function pieceInfo(id) {
    if (!nameOf.has(id)) {
      const p = knowledgeLibraryService.listPieces({}).find((x) => x.id === id) ?? null;
      nameOf.set(id, p ? { nombre: p.nombre ?? id, tipo: p.tipo } : null);
    }
    return nameOf.get(id);
  }

  return {
    levels() {
      return Object.entries(PREFERENCE_LEVELS).map(([codigo, texto]) => ({ codigo, texto }));
    },

    // Mapa efectivo { id: nivel } (sin neutrales; lo viejo de "no me gusta" cuenta como "nunca")
    list() {
      nameOf.clear();
      const prefs = effectivePreferences(nightRepository.readProfile() ?? {});
      return {
        niveles: this.levels(),
        preferencias: Object.fromEntries(prefs),
        detalle: [...prefs].map(([id, nivel]) => ({ id, nivel, nivel_texto: PREFERENCE_LEVELS[nivel], ...(pieceInfo(id) ?? { nombre: id, tipo: null }) })),
      };
    },

    set(id, nivel, options = {}) {
      const errs = validatePreferences({ [id]: nivel });
      if (errs.length) throw new NexusError(ERROR_CODES.VALIDATION_ERROR, errs.join(' '), { field: 'nivel' });
      nameOf.clear();
      const info = pieceInfo(id);
      if (!info) throw new NexusError(ERROR_CODES.NOT_FOUND, `No existe la pieza ${id} en tus bibliotecas.`, { field: 'id' });
      if (!PREFERABLE_TYPES.has(info.tipo)) {
        throw new NexusError(ERROR_CODES.VALIDATION_ERROR, `Solo se marcan alimentos, recetas, ejercicios y rutinas (esta pieza es ${info.tipo}).`, { field: 'id' });
      }
      const rec = actionLogService.record({
        ...options,
        operation_type: 'profile.preference',
        entity_type: 'personal_profile',
        entity_id: 'default',
        summary: `${info.nombre}: ${PREFERENCE_LEVELS[nivel]}`,
        replay: { metodo: 'setPreference', id, nivel },
      }, () => {
        const p = nightRepository.readProfile() ?? {};
        const piecePreferences = { ...(p.piecePreferences ?? {}) };
        if (nivel === 'neutral') delete piecePreferences[id];
        else piecePreferences[id] = nivel;
        // Quitar de las listas viejas para que "neutral", "favorita" o "evitar" valgan de verdad
        const dislikedFoods = (p.dislikedFoods ?? []).filter((x) => x !== id || nivel === 'nunca');
        const dislikedRecipes = (p.dislikedRecipes ?? []).filter((x) => x !== id || nivel === 'nunca');
        const next = { ...p, piecePreferences, dislikedFoods, dislikedRecipes };
        validatePlanningFields(next);
        nightRepository.writeProfile(next, clock.nowIso());
      });
      if (rec.mentioned) return { id, nivel, aplicado: false, mencion: rec };
      return { id, nivel, nivel_texto: PREFERENCE_LEVELS[nivel], nombre: info.nombre, action_id: rec.action_id };
    },
  };
}
