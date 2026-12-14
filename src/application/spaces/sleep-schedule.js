// Tu horario de sueño: el de entre semana y, si quieres, otro para sábado y domingo
import { ERROR_CODES, NexusError } from '../../shared/errors.js';
import { validatePlanningFields } from '../../domain/personal/planning-profile-fields.js';
import { sleepWindowMinutes } from '../../domain/planning/agenda-rules.js';

const HM = /^([01]\d|2[0-3]):[0-5]\d$/;
const MAX_HORAS = 16;
const fail = (field, msg) => { throw new NexusError(ERROR_CODES.VALIDATION_ERROR, msg, { field }); };

function horario(value, field) {
  const dormir = String(value?.dormir ?? '');
  const despertar = String(value?.despertar ?? '');
  if (!HM.test(dormir) || !HM.test(despertar)) fail(field, `${field}: escribe la hora de dormir y la de despertar como HH:MM.`);
  if (dormir === despertar) fail(field, `${field}: la hora de dormir y la de despertar no pueden ser la misma.`);
  if (sleepWindowMinutes({ start: dormir, end: despertar }) > MAX_HORAS * 60) fail(field, `${field}: serían más de ${MAX_HORAS} horas de sueño. Revisa que no estén invertidas.`);
  return { start: dormir, end: despertar };
}

const visible = (s) => (s?.start && s?.end ? { dormir: s.start, despertar: s.end } : null);

export function createSleepScheduleService({ nightRepository, actionLogService, clock }) {
  const get = () => {
    const p = nightRepository.readProfile() ?? {};
    return { entre_semana: visible(p.sleep), fin_de_semana: visible(p.sleepWeekend) };
  };
  return {
    get,
    /** `fin_de_semana: null` deja el mismo horario todos los días; si no se manda, no cambia. */
    set({ entre_semana: entre, fin_de_semana: fin } = {}) {
      if (entre === undefined && fin === undefined) fail('entre_semana', 'Di qué horario cambiar: entre_semana o fin_de_semana.');
      const sleep = entre === undefined ? undefined : horario(entre, 'entre_semana');
      const sleepWeekend = fin === undefined || fin === null ? fin : horario(fin, 'fin_de_semana');
      const texto = (s) => `${s.start} a ${s.end}`;
      const rec = actionLogService.record({
        operation_type: 'sleep.schedule.set',
        entity_type: 'personal_profile',
        entity_id: 'default',
        summary: [
          sleep ? `Sueño entre semana: ${texto(sleep)}` : null,
          sleepWeekend ? `Sueño de fin de semana: ${texto(sleepWeekend)}` : sleepWeekend === null ? 'El fin de semana usa el mismo horario' : null,
        ].filter(Boolean).join(' · '),
      }, () => {
        const next = { ...(nightRepository.readProfile() ?? {}) };
        if (sleep) next.sleep = sleep;
        if (sleepWeekend) next.sleepWeekend = sleepWeekend;
        else if (sleepWeekend === null) delete next.sleepWeekend;
        validatePlanningFields(next);
        nightRepository.writeProfile(next, clock.nowIso());
      });
      return { ...get(), action_id: rec.action_id };
    },
  };
}
