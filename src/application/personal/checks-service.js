// Bloque D: checks diarios propios y cuestionarios (PHQ-9, GAD-7, WHO-5).
// Todo pasa por la bitácora y se puede deshacer. No cuentan en las 8 preguntas
// de la noche: son una lista para palomear.

import { randomUUID } from 'node:crypto';
import { QUESTIONNAIRES, questionnaireDue, validateQuestionnaireAnswers } from '../../domain/personal/questionnaires.js';
import { helpResources } from '../../shared/crisis-guard.js';
import { addDays } from '../../shared/clock.js';
import { ERROR_CODES, NexusError } from '../../shared/errors.js';

const invalid = (msg, field) => new NexusError(ERROR_CODES.VALIDATION_ERROR, msg, { field });
const assertDate = (date) => { if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date ?? ''))) throw invalid('La fecha debe tener formato AAAA-MM-DD.', 'date'); };
const clean = (s, max) => String(s ?? '').trim().slice(0, max);

export function createChecksService({ repository, actionLogService, clock }) {
  const helpText = () => `Contestaste que has pensado en lastimarte o en que estarías mejor muerto. No tienes que pasarlo solo: ${helpResources(clock.timezone).join(' · ')}. Nexus no diagnostica; habla con un profesional.`;
  const options = (list) => {
    const out = [...new Set((Array.isArray(list) ? list : []).map((x) => clean(x, 60)).filter(Boolean))];
    if (out.length < 2 || out.length > 12) throw invalid('Un check necesita de 2 a 12 respuestas distintas para elegir.', 'opciones');
    return out;
  };
  const result = (q, row) => {
    const r = q.puntuar(row.respuestas);
    return {
      cuestionario: q.id,
      nombre: q.nombre,
      fecha: row.fecha,
      puntos: r.puntos,
      de: r.de,
      nivel: r.nivel,
      ...(r.atender ? { sugerencia: 'Conviene comentarlo con un profesional de la salud. Nexus no diagnostica.' } : {}),
      ...(r.ayuda ? { ayuda: helpText() } : {}),
    };
  };

  function saveCheck({ id = null, nombre, opciones, activo } = {}, opts = {}) {
    const current = id ? repository.findCheck(id) : null;
    if (id && !current) throw new NexusError(ERROR_CODES.NOT_FOUND, 'No existe ese check.', { entity: 'DailyCheck' });
    const next = {
      id: current?.id ?? randomUUID(),
      nombre: nombre !== undefined ? clean(nombre, 120) : current?.nombre,
      opciones: opciones !== undefined ? options(opciones) : current?.opciones ?? options([]),
      activo: activo !== undefined ? activo === true : current?.activo ?? true,
    };
    if (!next.nombre) throw invalid('El check necesita un nombre.', 'nombre');
    const rec = actionLogService.record({
      ...opts,
      operation_type: current ? 'check.update' : 'check.create',
      entity_type: 'daily_check',
      entity_id: current?.id ?? null,
      summary: `Check "${next.nombre}"${current ? ' actualizado' : ' creado'}`,
    }, () => { repository.saveCheck(next, clock.nowIso()); return { entity_id: next.id }; });
    return { ...next, action_id: rec.action_id };
  }

  function answerCheck(date, { check_id: checkId, valor, nueva_opcion: nueva = false } = {}, opts = {}) {
    assertDate(date);
    const c = repository.findCheck(checkId);
    if (!c) throw new NexusError(ERROR_CODES.NOT_FOUND, 'No existe ese check.', { entity: 'DailyCheck' });
    const value = clean(valor, 60);
    if (!c.opciones.includes(value)) {
      if (!nueva || !value) throw invalid(`"${value}" no es una respuesta de "${c.nombre}". Opciones: ${c.opciones.join(', ')}.`, 'valor');
      saveCheck({ id: c.id, opciones: [...c.opciones, value] }, opts);
    }
    const current = repository.findCheckAnswer(c.id, date);
    const rec = actionLogService.record({
      ...opts,
      operation_type: 'check.answer',
      entity_type: 'check_answer',
      entity_id: current?.id ?? null,
      summary: `${c.nombre} (${date}): ${value}`,
    }, () => {
      const id = current?.id ?? randomUUID();
      repository.saveCheckAnswer({ id, check_id: c.id, date, value, origin: actionLogService.resolveOrigin(opts), now: clock.nowIso() });
      return { entity_id: id };
    });
    return { check_id: c.id, nombre: c.nombre, fecha: date, valor: value, action_id: rec.action_id };
  }

  function answerQuestionnaire(date, { cuestionario, respuestas, dificultad = null } = {}, opts = {}) {
    assertDate(date);
    if (date > clock.todayDate()) throw invalid('No se contestan cuestionarios de días futuros.', 'date');
    const errores = validateQuestionnaireAnswers(cuestionario, respuestas, dificultad);
    if (errores.length) throw invalid(errores.join(' '), 'respuestas');
    const q = QUESTIONNAIRES[cuestionario];
    const current = repository.findQuestionnaire(q.id, date);
    const puntos = q.puntuar(respuestas).puntos;
    const rec = actionLogService.record({
      ...opts,
      operation_type: 'questionnaire.answer',
      entity_type: 'questionnaire_answer',
      entity_id: current?.id ?? null,
      summary: `${q.nombre} (${date}): ${puntos} puntos`,
    }, () => {
      const id = current?.id ?? randomUUID();
      repository.saveQuestionnaire({ id, instrument: q.id, date, respuestas, dificultad, puntos, origin: actionLogService.resolveOrigin(opts), now: clock.nowIso() });
      return { entity_id: id };
    });
    return { ...result(q, { fecha: date, respuestas }), action_id: rec.action_id };
  }

  // Lo de una noche: checks con su respuesta de ese día y cuestionarios que tocan
  function forDate(date) {
    assertDate(date);
    return {
      checks: repository.listChecks().map((c) => ({ id: c.id, nombre: c.nombre, opciones: c.opciones, respuesta: repository.findCheckAnswer(c.id, date)?.value ?? null })),
      cuestionarios: Object.values(QUESTIONNAIRES)
        .filter((q) => questionnaireDue(date, repository.lastQuestionnaire(q.id, date)?.fecha))
        .map(({ puntuar, ...q }) => q),
    };
  }

  function history(from = null, to = null) {
    const hasta = to || clock.todayDate();
    const desde = from || addDays(hasta, -90);
    assertDate(desde);
    assertDate(hasta);
    return {
      checks: repository.listCheckAnswers(desde, hasta),
      cuestionarios: repository.listQuestionnaires(desde, hasta).map((a) => result(QUESTIONNAIRES[a.cuestionario], a)),
    };
  }

  // Aviso mientras el último PHQ-9 (de 14 días o menos) marque la pregunta 9
  function helpAlert(date) {
    const last = repository.lastQuestionnaire('phq9', date);
    return last && last.fecha >= addDays(date, -14) && last.respuestas[8] > 0 ? helpText() : null;
  }

  return { listChecks: ({ todos = false } = {}) => repository.listChecks(todos), saveCheck, answerCheck, answerQuestionnaire, forDate, history, helpAlert };
}
