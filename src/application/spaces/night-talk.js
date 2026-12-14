// Charla de actualización: a qué hora se repasa el día y cuánto dura.
import { ERROR_CODES, NexusError } from '../../shared/errors.js';
import { validatePlanningFields } from '../../domain/personal/planning-profile-fields.js';

export const DEFAULT_NIGHT_TALK = Object.freeze({ start: '22:00', minutes: 15 });
const fail = (field, msg) => { throw new NexusError(ERROR_CODES.VALIDATION_ERROR, msg, { field }); };
const toMin = (hhmm) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

export const nightTalkOf = (profile) => profile?.charla ?? DEFAULT_NIGHT_TALK;

export function createNightTalkService({ nightRepository, actionLogService, clock }) {
  const get = () => {
    const t = nightTalkOf(nightRepository.readProfile());
    return { hora: t.start, minutos: t.minutes };
  };
  return {
    get,
    set({ hora, minutos } = {}) {
      const actual = get();
      const start = String(hora ?? actual.hora);
      const minutes = Number(minutos ?? actual.minutos);
      if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(start)) fail('hora', 'Escribe la hora de la charla como HH:MM.');
      if (!Number.isInteger(minutes) || minutes < 5 || minutes > 120) fail('minutos', 'La charla dura de 5 a 120 minutos.');
      if (toMin(start) + minutes > 24 * 60) fail('minutos', 'La charla debe terminar antes de la medianoche.');
      const rec = actionLogService.record({
        operation_type: 'nighttalk.set',
        entity_type: 'personal_profile',
        entity_id: 'default',
        summary: `Charla de actualización: ${start}, ${minutes} min`,
      }, () => {
        const next = { ...(nightRepository.readProfile() ?? {}), charla: { start, minutes } };
        validatePlanningFields(next);
        nightRepository.writeProfile(next, clock.nowIso());
      });
      return { ...get(), action_id: rec.action_id };
    },
  };
}
