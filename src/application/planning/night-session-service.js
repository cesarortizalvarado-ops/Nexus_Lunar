// Sesión nocturna (paso 9, F1.10; R-12, R-14; decisiones N-1 a N-6).
//
// Funciona igual conversando (las herramientas del asistente llaman a estas
// funciones) o como formulario (closeNightForm). Todo lo que escribe pasa por
// la bitácora con su origen y se puede deshacer. El plan aprobado nunca se
// toca: lo real va a reality_entries y los cambios a day_adjustments.

import { validatePlanningFields } from '../../domain/personal/planning-profile-fields.js';
import { isHabitScheduledOnDate } from '../../domain/habits/habit-validators.js';
import { CAUSAS_NO_HECHO, nightQuestions } from '../../domain/planning/agenda-rules.js';
import { MISSED_STATUSES } from '../../domain/planning/night-rules.js';
import { dayIntake, realDayLedger, realWeekLedger, recipeTotalsFrom } from '../../domain/knowledge/real-intake.js';
import { MEAL_STATE_LABELS, mealRealityFields, mealsOfDay } from '../../domain/planning/meals.js';
import { randomUUID } from 'node:crypto';
import { ERROR_CODES, NexusError } from '../../shared/errors.js';
import {
  DEFAULT_NIGHT_RULES,
  REALITY_STATUSES,
  addDaysIso,
  applyDayAdjustments,
  activeMolestias,
  parseMolestias,
  rejectedRecipes,
  resolveTodayAdjustments,
  tomorrowAdjustments,
} from '../../domain/planning/night-rules.js';
import { planTrainingWeek } from '../../domain/knowledge/training-plan.js';
import { WEEK_DAY_NAMES } from '../../domain/knowledge/nutrition-plan.js';

// H-22: lo que no hace falta registrar (sueño, trabajo, descansos y tiempo libre del relleno)
const NOT_TRACKED_KINDS = new Set(['sleep', 'work', 'rest', 'leisure', 'blocked', 'review']);
const needsRecord = (i) => !NOT_TRACKED_KINDS.has(i.kind) && !i.cancelado && !i.agregado_por_ajuste;

const HABIT_MARKS = ['COMPLETED', 'PARTIAL', 'MISSED', 'SKIPPED'];
const HABIT_MARK_TEXT = { COMPLETED: 'cumplido', PARTIAL: 'a medias', MISSED: 'no cumplido', SKIPPED: 'se omitió' };
const MARK_FROM_REALITY = { completed: 'COMPLETED', partial: 'PARTIAL', missed_with_reason: 'MISSED', cancelled: 'SKIPPED' };
const REALITY_FROM_MARK = { COMPLETED: 'completed', PARTIAL: 'partial', MISSED: 'missed_with_reason', SKIPPED: 'cancelled' };

const CHECKIN_FIELDS = ['sleep_hours', 'sleep_quality', 'mood', 'energy', 'stress', 'body_weight_kg', 'night_summary'];

function assertDate(date) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date ?? ''))) {
    throw new NexusError(ERROR_CODES.VALIDATION_ERROR, 'La fecha debe tener formato AAAA-MM-DD.', { field: 'date' });
  }
}

function weekdayName(date) {
  const [y, m, d] = date.split('-').map(Number);
  return WEEK_DAY_NAMES[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
}

export function createNightSessionService({ nightRepository, actionLogService, knowledgeLibraryService = null, habitService = null, checksService = null, afterMeals = null, clock = null }) {
  const repo = nightRepository;
  const nowIso = () => (clock ? clock.nowIso() : new Date().toISOString());

  function rules() {
    const piece = knowledgeLibraryService?.getPiece ? knowledgeLibraryService.getPiece('tabla.reglas_noche') : null;
    return { ...DEFAULT_NIGHT_RULES, ...(piece?.filas?.[0] ?? {}) };
  }

  function planOrFail(date) {
    const plan = repo.findApprovedPlanForDate(date);
    if (!plan) {
      throw new NexusError(ERROR_CODES.NOT_FOUND, `No hay un plan aprobado que cubra el ${date}.`, { entity: 'WeekPlan' });
    }
    return plan;
  }

  function dayPlan(date) {
    const plan = repo.findApprovedPlanForDate(date);
    if (!plan) return { plan: null, items: [], adjustments: [] };
    const approved = repo.listApprovedItemsForDate(plan, date);
    const adjustments = repo.listAdjustmentsForDate(plan, date);
    return { plan, approved, adjustments, items: applyDayAdjustments(approved, adjustments) };
  }

  // Cambio de rutina por molestia: reutiliza las reglas del plan de entrenamiento
  function replacementFor(date) {
    const profile = repo.readProfile() ?? {};
    const history = (profile.bodyGoalHistory ?? []).filter((h) => h.from <= date).sort((a, b) => a.from.localeCompare(b.from));
    const perfil = history.at(-1)?.profile ?? profile.bodyGoalProfile ?? null;
    const pieces = knowledgeLibraryService?.listPieces ? knowledgeLibraryService.listPieces() : [];
    if (!perfil || pieces.length === 0) return () => null;
    const piezas = new Map(pieces.map((p) => [p.id, p]));
    return (item, zonas) => {
      const tomorrowName = weekdayName(item.starts_at.slice(0, 10)); // el día de la sesión (H-24)
      const rutinaSemanal = item.details?.rutina_semanal;
      if (!rutinaSemanal) return null;
      const plan = planTrainingWeek({
        piezas,
        perfil,
        persona: { nivel_entrenamiento: profile.trainingLevel ?? 'principiante' },
        molestias: zonas.map((zona) => ({ zona })),
        rutina_semanal: rutinaSemanal,
      });
      if (!plan.ok) return null;
      const porDolor = plan.ajustes.filter((a) => a.tipo === 'rutina_por_dolor' || a.tipo === 'ejercicio_por_dolor');
      if (porDolor.length === 0) return null; // la sesión no carga esa zona
      const sesion = plan.sesiones.find((s) => s.dia_sugerido === tomorrowName)
        ?? plan.sesiones.find((s) => s.rutina === item.details?.rutina)
        ?? plan.sesiones[0];
      if (!sesion) return null;
      return {
        title: sesion.nombre,
        details: { rutina: sesion.rutina, rutina_semanal: plan.rutina_semanal, ajustada_por_dolor: true, bloques: sesion.bloques },
        explicacion: porDolor.filter((a) => !a.dia || a.dia === tomorrowName).map((a) => a.texto).join(' '),
      };
    };
  }

  // H-23: la bitácora guarda la hora en UTC; el "día" es el día local del usuario
  const dayBounds = (date) => {
    if (clock?.dateBoundsUtc) {
      const b = clock.dateBoundsUtc(date);
      return { from: b.startUtc, to: b.endUtc };
    }
    return { from: `${date}T00:00:00`, to: `${date}T23:59:59.999Z` };
  };
  let totalsCache = null;
  const totalsOf = () => {
    if (!totalsCache) {
      const pieces = knowledgeLibraryService?.listPieces ? knowledgeLibraryService.listPieces() : [];
      totalsCache = recipeTotalsFrom(new Map(pieces.map((p) => [p.id, p])));
    }
    return totalsCache;
  };
  const MEAL_LABEL = { desayuno: 'Desayuno', colacion_manana: 'Colación de la mañana', comida: 'Comida', colacion_tarde: 'Colación de la tarde', cena: 'Cena' };
  const recipeOptions = () =>
    (knowledgeLibraryService?.listPieces ? knowledgeLibraryService.listPieces() : [])
      .filter((p) => p.tipo === 'receta')
      .map((p) => ({ id: p.id, nombre: p.nombre }))
      .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  const recipeName = (id) => knowledgeLibraryService?.getPiece?.(id)?.nombre ?? id;
  // Paso 12 (I-2): lo inferido en "solo mencionar" no cambió datos
  const mentionResult = (rec) => ({
    mencionado: true,
    action_id: rec.action_id,
    politica: rec.policy ? { modo: rec.policy.modo, motivo: rec.policy.motivo } : null,
    mensaje: 'Solo se menciona: no se registró nada. Pregúntale al usuario si lo anoto.',
  });
  // Bloque D: la lista de hábitos de la noche y sus marcas
  const habitMarkOf = (habitId, date) => habitService.getHabitOccurrences(habitId, { from: date, to: date, fillUnknown: false })[0] ?? null;
  const habitChecklist = (date) => (habitService?.listHabits({ status: 'ACTIVE' }) ?? [])
    .filter((h) => isHabitScheduledOnDate(h.frequency, date, h.start_date, clock?.timezone ?? 'UTC') && (!h.end_date || date <= h.end_date))
    .map((h) => ({ id: h.id, nombre: h.name, de_un_momento: h.momentary, estado: habitMarkOf(h.id, date)?.status ?? null }));
  function saveHabitMark(habit, date, status, options) {
    return actionLogService.record({
      ...options,
      operation_type: 'habit.mark',
      entity_type: 'habit_occurrence',
      entity_id: habitMarkOf(habit.id, date)?.id ?? null,
      summary: `Hábito ${habit.name} (${date}): ${HABIT_MARK_TEXT[status]}`,
    }, () => ({ entity_id: habitService.recordHabitOccurrence(habit.id, { scheduled_date: date, status }).id }));
  }

  const service = {
    // Marcar un hábito: si tiene hueco ese día, también queda en lo que pasó
    markHabit(date, { habit_id: habitId, status = 'COMPLETED' } = {}, options = {}) {
      assertDate(date);
      if (status === 'NONE') return service.unmarkHabit(date, habitId, options);
      if (!HABIT_MARKS.includes(status)) throw new NexusError(ERROR_CODES.VALIDATION_ERROR, `Marca desconocida: ${status}. Usa: ${HABIT_MARKS.join(', ')}.`, { field: 'status' });
      const habit = habitService.getHabit(habitId);
      const block = dayPlan(date).approved?.find((i) => i.source_entity_type === 'nl_habit' && i.source_entity_id === habit.id);
      if (block) {
        const r = service.recordReality(date, { item_id: block.id, status: REALITY_FROM_MARK[status] }, options);
        return { habit_id: habit.id, date, status, ...r };
      }
      const rec = saveHabitMark(habit, date, status, options);
      return { habit_id: habit.id, date, status, action_id: rec.action_id };
    },

    // Quitar una palomita = deshacer en la bitácora lo que la puso (todas las
    // veces que se haya cambiado, hasta que el registro desaparezca)
    clearMarks(getId, options = {}) {
      let vueltas = 0;
      for (let id = getId(); id && vueltas < 10; id = getId(), vueltas += 1) {
        const actual = id;
        const entry = actionLogService.list({ limit: 500 }).find((e) => e.review_status !== 'UNDONE' && !e.undo_of && e.undoable
          && (e.entity_id === actual || e.compensation_payload?.companion?.entity_id === actual));
        if (!entry) throw new NexusError(ERROR_CODES.CONFLICT, 'Esa marca no se puede quitar aquí: no está en la bitácora.');
        actionLogService.undo(entry.id, { origin: options.origin ?? 'USER_DIRECT' });
      }
    },

    // Quitar la marca = deshacer la última línea de la bitácora que la puso
    unmarkHabit(date, habitId, options = {}) {
      service.clearMarks(() => habitMarkOf(habitId, date)?.id ?? null, options);
      return { habit_id: habitId, date, status: null };
    },

    answerCheck: (date, input, options) => checksService.answerCheck(date, input, options),
    answerQuestionnaire: (date, input, options) => checksService.answerQuestionnaire(date, input, options),

    // "Tomar agua es de un momento": deja de apartar hueco (desde el siguiente armado)
    setHabitMomentary(habitId, momentary, options = {}) {
      const habit = habitService.getHabit(habitId);
      const rec = actionLogService.record({
        ...options,
        operation_type: 'habit.momentary',
        entity_type: 'habit',
        entity_id: habit.id,
        summary: momentary ? `${habit.name} es de un momento: ya no aparta hueco` : `${habit.name} vuelve a apartar hueco`,
      }, () => { habitService.updateHabit(habit.id, { momentary }); return { entity_id: habit.id }; });
      return { habit_id: habit.id, momentary, action_id: rec.action_id };
    },

    // Reglas de la noche (las usa también el resumen matutino, H-25)
    rules,

    // Plan del día con ajustes aplicados (lo usa también el resumen matutino)
    planForDate(date) {
      assertDate(date);
      return dayPlan(date);
    },

    // Paso 11b (V-3): las 3 capas de un día, por separado
    dayLayers(date) {
      assertDate(date);
      const { plan, approved = [], items, adjustments } = dayPlan(date);
      const realities = repo.listRealitiesForDate(date);
      const pick = (i) => ({ id: i.id, titulo: i.title, tipo: i.kind, inicio: i.starts_at, fin: i.ends_at, prioridad: i.priority_tier });
      return {
        date,
        plan_id: plan?.id ?? null,
        semana_inicio: plan?.week_start ?? null,
        sin_plan: !plan,
        aprobado: approved.map(pick),
        del_dia: items.map((i) => ({
          ...pick(i),
          cancelado: i.cancelado,
          agregado: Boolean(i.agregado_por_ajuste),
          ajustes: i.ajustes.map((a) => ({ id: a.id, tipo: a.change_type, motivo: a.reason, estado: a.status })),
        })),
        ajustes: adjustments.map((a) => ({ id: a.id, tipo: a.change_type, bloque: a.target_item_id, motivo: a.reason, estado: a.status })),
        real: realities.map((r) => ({ id: r.id, bloque: r.item_id, estado: r.status, inicio: r.actual_start, minutos: r.actual_minutes, motivo: r.reason, titulo: r.details?.titulo ?? null, comida: r.details?.comida ?? null })),
        // F-2: lo comido de verdad contra la meta del día
        comido: service.realDay(date),
      };
    },

    // Lo que la sesión nocturna necesita para conversar o mostrar el formulario
    nightContext(date) {
      assertDate(date);
      const { plan, items, adjustments } = dayPlan(date);
      const realities = repo.listRealitiesForDate(date);
      const byItem = new Map(realities.filter((r) => r.item_id).map((r) => [r.item_id, r]));
      const inferidas = actionLogService
        .list({ inferredOnly: true, reviewStatus: 'UNREVIEWED', from: dayBounds(date).from, to: dayBounds(date).to });
      const checkin = repo.findCheckin(date);
      // Paso 12 (I-2, I-3): primero lo que solo se mencionó y lo destacado
      const menciones = actionLogService.listMentions({ state: 'PENDING', to: dayBounds(date).to });
      const ctx = {
        date,
        plan_id: plan?.id ?? null,
        sin_plan: !plan,
        menciones: menciones.map((e) => ({ id: e.id, tipo: e.inference_type, resumen: e.summary, evidencia: e.evidence, fecha: e.occurred_at.slice(0, 10) })),
        destacadas: inferidas
          .filter((e) => e.policy_mode === 'APPLY_AND_HIGHLIGHT')
          .map((e) => ({ id: e.id, tipo: e.inference_type, resumen: e.summary, evidencia: e.evidence })),
        bloques: items.map((i) => ({
          id: i.id,
          titulo: i.title,
          tipo: i.kind,
          inicio: i.starts_at,
          fin: i.ends_at,
          prioridad: i.priority_tier,
          cancelado: i.cancelado,
          ajustes: i.ajustes.map((a) => ({ id: a.id, tipo: a.change_type, motivo: a.reason, estado: a.status })),
          realidad: byItem.get(i.id) ? { status: byItem.get(i.id).status, motivo: byItem.get(i.id).reason, causa_externa: Boolean(byItem.get(i.id).details?.causa_externa) } : null,
        })),
        sin_registrar: items.filter((i) => needsRecord(i) && !byItem.has(i.id)).map((i) => i.id),
        ajustes_por_confirmar: adjustments.filter((a) => a.status === 'PLANNED').map((a) => ({ id: a.id, tipo: a.change_type, motivo: a.reason })),
        fuera_de_plan: realities.filter((r) => !r.item_id).map((r) => ({ id: r.id, status: r.status, detalles: r.details })),
        registro_del_dia: checkin ? { ...checkin, molestias: parseMolestias(checkin.pain_notes) } : null,
        // O-45: molestias de los últimos días que siguen activas: "¿sigue?"
        molestias_por_confirmar: service.pendingMolestias(date),
        inferencias_sin_revisar: inferidas.map((e) => ({ id: e.id, tipo: e.inference_type, resumen: e.summary, evidencia: e.evidence, destacada: e.policy_mode === 'APPLY_AND_HIGHLIGHT' })),
        // F-1: las 5 comidas del menú sellado y lo que se registró de cada una
        comidas: service.mealsOfDay(date),
        recetas: recipeOptions(),
        // Bloque D: lista para palomear; no cuenta en las 8 preguntas
        habitos: habitChecklist(date),
        ...(checksService ? (({ checks, cuestionarios }) => ({ checks, cuestionarios_pendientes: cuestionarios }))(checksService.forDate(date)) : {}),
        cuestionarios_contestados: checksService?.history(date, date).cuestionarios ?? [],
      };
      // C1: la noche por excepción. Lo planeado cuenta como hecho; solo se
      // pregunta lo distinto, máximo 8 preguntas, y las causas van en lista corta.
      const q = nightQuestions(ctx);
      return { ...ctx, preguntas: q.preguntas, preguntas_omitidas: q.omitidas, causas: CAUSAS_NO_HECHO };
    },

    // Qué pasó con un bloque (o algo fuera de plan si no hay item_id)
    recordReality(date, input = {}, options = {}) {
      assertDate(date);
      if (input.status === 'NONE' && input.item_id) {
        service.clearMarks(() => repo.findRealityForItem(input.item_id)?.id ?? null, options);
        return { date, item_id: input.item_id, status: null };
      }
      if (!REALITY_STATUSES.includes(input.status)) {
        throw new NexusError(ERROR_CODES.VALIDATION_ERROR, `Estado desconocido: ${input.status}. Usa: ${REALITY_STATUSES.join(', ')}.`, { field: 'status' });
      }
      const plan = repo.findApprovedPlanForDate(date);
      let item = null;
      if (input.item_id) {
        item = (plan ? repo.listApprovedItemsForDate(plan, date) : []).find((i) => i.id === input.item_id) ?? null;
        if (!item) throw new NexusError(ERROR_CODES.NOT_FOUND, `El bloque ${input.item_id} no está en el plan del ${date}.`, { field: 'item_id' });
      } else if (!input.title && !input.details) {
        throw new NexusError(ERROR_CODES.VALIDATION_ERROR, 'Algo fuera de plan necesita un título o detalles.', { field: 'title' });
      }
      const existing = item ? repo.findRealityForItem(item.id) : null;
      const at = nowIso();
      const row = {
        id: existing?.id ?? randomUUID(),
        week_plan_id: plan?.id ?? null,
        item_id: item?.id ?? null,
        occurred_on: date,
        status: input.status,
        actual_start: input.actual_start ?? null,
        actual_minutes: input.actual_minutes ?? null,
        reason: input.reason ?? null,
        notes: input.notes ?? null,
        origin: actionLogService.resolveOrigin(options),
        recorded_at: at,
        details: { ...(input.title ? { titulo: input.title } : {}), ...(input.details ?? {}) },
      };
      const titulo = item?.title ?? input.title ?? 'fuera de plan';
      const mark = MARK_FROM_REALITY[row.status];
      const habit = mark && item?.source_entity_type === 'nl_habit' ? habitService?.listHabits({}).find((h) => h.id === item.source_entity_id) : null;
      const rec = actionLogService.record({
        ...options,
        operation_type: existing ? 'reality.update' : 'reality.record',
        entity_type: 'reality_entry',
        entity_id: row.id,
        summary: `${titulo}: ${input.status}${input.reason ? ` (${input.reason})` : ''}`,
        replay: { metodo: 'recordReality', date, input },
        // La marca del hábito va en la misma línea: un solo deshacer revierte las dos
        companion: habit ? {
          entity_type: 'habit_occurrence',
          findId: () => habitMarkOf(habit.id, date)?.id ?? null,
          mutate: () => habitService.recordHabitOccurrence(habit.id, { scheduled_date: date, status: mark }),
        } : null,
      }, () => {
        if (existing) repo.updateReality(row);
        else repo.insertReality(row);
        return { entity_id: row.id };
      });
      if (rec.mentioned) return mentionResult(rec);
      return { reality_id: row.id, action_id: rec.action_id };
    },

    // Registro del día: sueño, ánimo, peso, resumen (se combina con lo que ya hay)
    recordCheckin(date, fields = {}, options = {}) {
      assertDate(date);
      const current = repo.findCheckin(date);
      const next = { ...(current ?? { date }), date };
      for (const f of CHECKIN_FIELDS) if (fields[f] !== undefined) next[f] = fields[f];
      next.origin = actionLogService.resolveOrigin(options);
      next.updated_at = nowIso();
      const cambios = CHECKIN_FIELDS.filter((f) => fields[f] !== undefined).join(', ') || 'sin cambios';
      const { action_id } = actionLogService.record({
        ...options,
        operation_type: 'checkin.upsert',
        entity_type: 'daily_checkin',
        entity_id: date,
        summary: `Registro del ${date}: ${cambios}`,
      }, () => repo.upsertCheckin(next));
      return { date, action_id };
    },

    // H-47: registros del día (sueño, ánimo, peso…) entre dos fechas, para las pantallas
    listCheckins(from = null, to = null) {
      // Sin fechas: los últimos 14 días
      to = to || (clock?.todayDate ? clock.todayDate() : nowIso().slice(0, 10));
      from = from || addDaysIso(to, -14);
      assertDate(from);
      assertDate(to);
      return repo.listCheckins(from, to).map((c) => ({ ...c, molestias: parseMolestias(c.pain_notes) }));
    },

    // H-47: comidas registradas (del menú y fuera de él) entre dos fechas, más recientes primero
    foodLog(from = null, to = null) {
      // Sin fechas: los últimos 14 días
      to = to || (clock?.todayDate ? clock.todayDate() : nowIso().slice(0, 10));
      from = from || addDaysIso(to, -14);
      assertDate(from);
      assertDate(to);
      return repo.listRealitiesWithItems(from, to)
        .filter((r) => r.details?.comida || r.details?.comida_fuera === true || r.details?.tipo === 'comida_fuera_de_plan')
        .map((r) => ({
          id: r.id,
          fecha: r.occurred_on,
          estado: r.status,
          momento: r.details?.comida?.momento ?? r.details?.momento ?? null,
          titulo: r.details?.titulo ?? r.details?.comida?.nombre ?? 'Comida',
          energia_kcal_estimada: r.details?.energia_kcal_estimada ?? null,
          nota: r.notes ?? null,
        }))
        .reverse();
    },

    // O-45: molestias activas de los 7 días anteriores que hoy nadie ha contestado
    pendingMolestias(date) {
      assertDate(date);
      const hoy = new Set(parseMolestias(repo.findCheckin(date)?.pain_notes).map((m) => m.zona));
      return activeMolestias(repo.listCheckins(addDaysIso(date, -7), addDaysIso(date, -1)))
        .filter((m) => !hoy.has(m.zona))
        .map((m) => ({ zona: m.zona, intensidad: m.intensidad ?? null, desde: m.desde, pregunta: `¿Sigue la molestia en ${m.zona}?` }));
    },

    // O-45: "¿sigue la molestia?" → sí la mantiene (y sigue cuidando esa zona); no la cierra
    answerMolestia(date, zona, sigue, options = {}) {
      assertDate(date);
      if (!zona) throw new NexusError(ERROR_CODES.VALIDATION_ERROR, 'Falta la zona de la molestia.', { field: 'zona' });
      if (sigue) {
        const previa = activeMolestias(repo.listCheckins(addDaysIso(date, -7), date)).find((m) => m.zona === zona);
        return service.addMolestia(date, { zona, intensidad: previa?.intensidad ?? 'media', nota: 'Sigue' }, options);
      }
      const r = service.addMolestia(date, { zona, estado: 'resuelta' }, options);
      // Si ya no duele, los cambios de rutina pendientes por esa zona se descartan
      const descartados = repo.listPlannedReplacementsAfter(date)
        .filter((a) => a.reason.startsWith('Te molesta la') && a.reason.split(':')[0].includes(zona))
        .map((a) => service.confirmAdjustment(a.id, false, options).id);
      return { ...r, ajustes_descartados: descartados };
    },

    // N-2: molestia estructurada en el registro del día
    addMolestia(date, molestia = {}, options = {}) {
      assertDate(date);
      if (!molestia.zona) throw new NexusError(ERROR_CODES.VALIDATION_ERROR, 'La molestia necesita una zona (por ejemplo, rodilla).', { field: 'zona' });
      const current = repo.findCheckin(date);
      const lista = parseMolestias(current?.pain_notes).filter((m) => m.zona !== molestia.zona);
      const resuelta = molestia.estado === 'resuelta';
      lista.push(resuelta ? { zona: molestia.zona, estado: 'resuelta' } : { zona: molestia.zona, intensidad: molestia.intensidad ?? 'media', nota: molestia.nota ?? null });
      const next = { ...(current ?? { date, origin: actionLogService.resolveOrigin(options) }), date, pain_notes: JSON.stringify(lista), updated_at: nowIso() };
      const rec = actionLogService.record({
        ...options,
        operation_type: 'checkin.molestia',
        entity_type: 'daily_checkin',
        entity_id: date,
        summary: resuelta ? `Ya no hay molestia en ${molestia.zona}` : `Molestia en ${molestia.zona}${molestia.nota ? `: ${molestia.nota}` : ''}`,
        replay: { metodo: 'addMolestia', date, molestia },
      }, () => repo.upsertCheckin(next));
      if (rec.mentioned) return mentionResult(rec);
      return { date, action_id: rec.action_id };
    },

    // N-4: "¿pasó?" para un ajuste de hoy
    confirmAdjustment(adjustmentId, happened, options = {}) {
      const adj = repo.findAdjustment(adjustmentId);
      if (!adj) throw new NexusError(ERROR_CODES.NOT_FOUND, 'No existe ese ajuste.', { entity: 'DayAdjustment' });
      if (adj.status !== 'PLANNED') throw new NexusError(ERROR_CODES.CONFLICT, `Ese ajuste ya está ${adj.status === 'CONFIRMED' ? 'confirmado' : 'descartado'}.`);
      const status = happened ? 'CONFIRMED' : 'DISCARDED';
      const { action_id } = actionLogService.record({
        ...options,
        operation_type: 'adjustment.resolve',
        entity_type: 'day_adjustment',
        entity_id: adj.id,
        summary: `${happened ? 'Pasó' : 'No pasó'}: ${adj.reason}`,
      }, () => repo.setAdjustmentStatus(adj.id, status, nowIso()));
      return { id: adj.id, status, action_id };
    },

    // Cierra la noche: confirma lo que falta (N-4), aprende rechazos (N-5) y
    // deja los ajustes de mañana (N-3). Devuelve lo que el asistente debe decir.
    closeNight(date, { answers = {} } = {}) {
      const painWarnings = (d) => {
        const hoy = parseMolestias(repo.findCheckin(d)?.pain_notes).filter((m) => m.zona && m.estado !== 'resuelta');
        const fuertes = hoy.filter((m) => Number(m.intensidad) >= 7).map((m) => `Tu molestia en ${m.zona} es de ${m.intensidad}/10: si sigue o empeora, consulta a un profesional de la salud. Nexus no diagnostica.`);
        const viejas = service.pendingMolestias(d).filter((m) => m.desde && m.desde <= addDaysIso(d, -14)).map((m) => `La molestia en ${m.zona} sigue desde el ${m.desde}: si no mejora, consulta a un profesional de la salud.`);
        return [...fuertes, ...viejas];
      };
      assertDate(date);
      const plan = planOrFail(date);
      const r = rules();
      const today = dayPlan(date);
      const realities = repo.listRealitiesForDate(date);

      const resueltos = [];
      for (const res of resolveTodayAdjustments(today.adjustments, { answers, realities })) {
        const out = service.confirmAdjustment(res.id, res.status === 'CONFIRMED', res.por === 'automatico' ? { origin: 'ENGINE' } : {});
        resueltos.push({ ...out, por: res.por });
      }

      // N-5: rechazos repetidos → "no me gusta" (inferido por regla, se puede deshacer)
      const profile = repo.readProfile() ?? {};
      const gustos = [];
      const yaMencionadas = new Set(
        actionLogService.listMentions({ state: null }).filter((e) => e.mention_replay?.metodo === 'dislikeRecipe').map((e) => e.mention_replay.receta)
      );
      const menciones = [];
      // H-69: tu etiqueta manda. Si la receta ya tiene etiqueta tuya (favorita,
      // mejor evitar o nunca), Nexus no deduce nada sobre ella.
      const etiquetadas = [...(profile.dislikedRecipes ?? []), ...Object.keys(profile.piecePreferences ?? {})];
      for (const rec of rejectedRecipes(repo.listRejectionRealities(), { alreadyDisliked: etiquetadas, rules: r })) {
        if (yaMencionadas.has(rec.receta)) continue; // ya se te preguntó; no se repite cada noche
        const out = service.dislikeRecipe(rec.receta, {
          origin: 'INFERRED_RULE',
          inference_type: 'no_le_gusta',
          confidence: 0.8,
          evidence: `Rechazada ${rec.veces} veces: ${rec.fechas.join(', ')}`,
        });
        if (out.mencionado) menciones.push({ ...out, texto: `¿Ya no te propongo ${recipeName(rec.receta)}? La rechazaste ${rec.veces} veces; no lo cambié.` });
        else gustos.push({ ...rec, action_id: out.action_id });
      }

      // N-3: ajustes para mañana
      const tomorrow = addDaysIso(date, 1);
      const tomorrowPlan = dayPlan(tomorrow);
      // H-24: el resto de la semana aprobada, por si mañana no hay ejercicio
      const upcoming = [];
      const upcomingAdjustments = [];
      for (let d = 2; d <= 6 && tomorrowPlan.plan; d += 1) {
        const p = dayPlan(addDaysIso(date, d));
        if (p.plan?.id !== tomorrowPlan.plan.id) break;
        upcoming.push(...(p.approved ?? []));
        upcomingAdjustments.push(...p.adjustments);
      }
      const nuevos = tomorrowAdjustments({
        date,
        todayItems: today.items,
        realities,
        checkin: repo.findCheckin(date),
        tomorrowItems: tomorrowPlan.approved ?? [],
        upcomingItems: upcoming,
        existing: [...tomorrowPlan.adjustments, ...upcomingAdjustments],
        replacementFor: replacementFor(date),
        missedYesterdayTitles: (() => {
          const ayer = addDaysIso(date, -1);
          const reals = repo.listRealitiesForDate(ayer);
          const items = dayPlan(ayer).items;
          return items.filter((i) => i.kind === 'habit' && reals.some((x) => x.item_id === i.id && MISSED_STATUSES.includes(x.status))).map((i) => i.title);
        })(),
        rules: r,
      });
      const tomorrowPlanRow = tomorrowPlan.plan ?? null;
      const ajustes = [];
      for (const adj of nuevos) {
        if (!tomorrowPlanRow) break; // mañana ya es otra semana sin plan aprobado
        const out = service.planAdjustment(adj, tomorrowPlanRow.id, {
          origin: 'INFERRED_RULE',
          inference_type: adj.inference_type,
          confidence: adj.confidence,
          evidence: adj.reason,
        });
        if (out.mencionado) menciones.push({ ...out, texto: `${adj.reason} (No lo cambié; ¿lo aplico?)` });
        else ajustes.push({ id: out.id, tipo: adj.change_type, motivo: adj.reason, action_id: out.action_id });
      }

      const sinRegistrar = today.items.filter((i) => needsRecord(i) && !realities.some((x) => x.item_id === i.id));
      // F-2, F-3: cuenta real del día y de la semana (solo informa; no recorta nada)
      const comido = service.realDay(date);
      const semana = service.realWeek(date);
      const textoComido = comido.comidas_registradas > 0 && comido.libro.energia_kcal.valor !== null
        ? `Hoy comiste ${Math.round(comido.libro.energia_kcal.valor).toLocaleString('es-MX')} kcal${comido.libro.energia_kcal.meta ? ` de ${comido.libro.energia_kcal.meta.toLocaleString('es-MX')}` : ''}${comido.estimada ? ' (una parte estimada)' : ''}.`
        : null;
      return {
        date,
        plan_id: plan.id,
        ajustes_resueltos: resueltos,
        gustos_aprendidos: gustos,
        ajustes_para_manana: ajustes,
        menciones,
        sin_registrar: sinRegistrar.map((i) => ({ id: i.id, titulo: i.title })),
        comido_hoy: comido,
        semana_comida: semana,
        // Lo que el asistente menciona antes de despedirse (R-14)
        para_decir: [
          // C3: dolor de 7/10 o más, o una molestia de más de 14 días → ver a un profesional
          ...painWarnings(date),
          ...ajustes.map((a) => a.motivo),
          ...gustos.map((g) => `Dejo de proponerte ${recipeName(g.receta)}: la rechazaste ${g.veces} veces.`),
          ...menciones.map((m) => m.texto),
          ...(sinRegistrar.length > 0 ? [`Quedaron sin registrar: ${sinRegistrar.map((i) => i.title).join(', ')}.`] : []),
          ...(textoComido ? [textoComido] : []),
          ...(semana && semana.dias_fuera_de_tolerancia.length > 0 ? [semana.texto] : []),
        ],
      };
    },

    // F-2 (C-4): lo comido de verdad en un día, contra las metas del plan sellado
    realDay(date) {
      assertDate(date);
      const plan = repo.findApprovedPlanForDate(date);
      const metas = repo.findApprovedDeliverables(plan)?.nutricion_metas ?? null;
      const intake = dayIntake(repo.listRealitiesWithItems(date, date), totalsOf());
      return { fecha: date, ...intake, libro: realDayLedger(intake, metas ?? {}), metas };
    },

    // F-3 (C-5, D-3): la semana aprobada que contiene la fecha, hasta ese día
    realWeek(date) {
      assertDate(date);
      const plan = repo.findApprovedPlanForDate(date);
      if (!plan) return null;
      const dias = [];
      for (let d = plan.week_start; d <= date && dias.length < 7; d = addDaysIso(d, 1)) dias.push(service.realDay(d));
      const metas = dias[0]?.metas ?? {};
      return { semana: plan.week_start, dias: dias.map((d) => ({ fecha: d.fecha, energia_kcal: d.energia_kcal, estado: d.libro.energia_kcal.estado, estimada: d.estimada })), ...realWeekLedger(dias, metas ?? {}) };
    },

    // F-1 (C-1): comidas del día según el menú sellado
    mealsOfDay(date) {
      assertDate(date);
      const plan = repo.findApprovedPlanForDate(date);
      return mealsOfDay(repo.findApprovedMenuDay(plan, date), repo.listMealRealitiesForDate(date));
    },

    // F-1 (C-1, C-2): "comí todo" o comida por comida
    recordMeals(date, { todas = null, comidas = [] } = {}, options = {}) {
      assertDate(date);
      const plan = planOrFail(date);
      const delDia = service.mealsOfDay(date);
      if (delDia.length === 0) throw new NexusError(ERROR_CODES.NOT_FOUND, `El plan aprobado no tiene menú para el ${date}.`);
      const pedidos = new Map();
      if (todas) for (const m of delDia) pedidos.set(m.momento, { estado: todas });
      for (const c of comidas) {
        if (!delDia.some((m) => m.momento === c.momento)) {
          throw new NexusError(ERROR_CODES.VALIDATION_ERROR, `No hay "${c.momento}" en el menú del ${date}.`, { field: 'momento' });
        }
        pedidos.set(c.momento, c);
      }
      const registradas = [];
      for (const meal of delDia) {
        const input = pedidos.get(meal.momento);
        if (!input) continue;
        if (input.estado === 'NONE') {
          service.clearMarks(() => service.mealsOfDay(date).find((m) => m.momento === meal.momento)?.real?.reality_id ?? null, options);
          continue;
        }
        const f = mealRealityFields(meal, input);
        if (f.error) throw new NexusError(ERROR_CODES.VALIDATION_ERROR, f.error, { field: 'estado' });
        const existing = meal.real ? { id: meal.real.reality_id } : null;
        const row = {
          id: existing?.id ?? randomUUID(),
          week_plan_id: plan.id,
          item_id: null,
          occurred_on: date,
          status: f.status,
          actual_start: null,
          actual_minutes: null,
          reason: f.reason,
          notes: input.nota ?? null,
          origin: actionLogService.resolveOrigin(options),
          recorded_at: nowIso(),
          details: { titulo: meal.nombre, ...f.details },
        };
        const rec = actionLogService.record({
          ...options,
          operation_type: existing ? 'meal.update' : 'meal.record',
          entity_type: 'reality_entry',
          entity_id: row.id,
          summary: `${MEAL_LABEL[meal.momento] ?? meal.momento}: ${MEAL_STATE_LABELS[input.estado]}${f.details.comida.receta_real && f.details.comida.receta_real !== meal.receta ? ` (${recipeName(f.details.comida.receta_real)})` : ''}`,
          replay: { metodo: 'recordMeals', date, input: { comidas: [{ ...input, momento: meal.momento }] } },
        }, () => {
          if (existing) repo.updateReality(row);
          else repo.insertReality(row);
          return { entity_id: row.id };
        });
        if (rec.mentioned) registradas.push({ momento: meal.momento, ...mentionResult(rec) });
        else registradas.push({ momento: meal.momento, estado: input.estado, reality_id: row.id, action_id: rec.action_id });
      }
      afterMeals?.(); // Bloque D: lo comido sale de la despensa
      return { date, registradas };
    },

    // N-5: "no me gusta" en el perfil (lo usa la regla de la noche y "sí, anótalo")
    dislikeRecipe(receta, options = {}) {
      const rec = actionLogService.record({
        ...options,
        operation_type: 'profile.dislike',
        entity_type: 'personal_profile',
        entity_id: 'default',
        summary: `No te gusta ${recipeName(receta)}; deja de proponerse`,
        replay: { metodo: 'dislikeRecipe', receta },
      }, () => {
        const p = repo.readProfile() ?? {};
        validatePlanningFields({ dislikedRecipes: [...(p.dislikedRecipes ?? []), receta] }); // H-4
        repo.writeProfile({ ...p, dislikedRecipes: [...new Set([...(p.dislikedRecipes ?? []), receta])] }, nowIso());
      });
      if (rec.mentioned) return mentionResult(rec);
      return { receta, action_id: rec.action_id };
    },

    // N-3: un ajuste para un día del plan aprobado
    planAdjustment(adj, weekPlanId, options = {}) {
      const id = randomUUID();
      const rec = actionLogService.record({
        ...options,
        operation_type: 'adjustment.plan',
        entity_type: 'day_adjustment',
        entity_id: id,
        summary: adj.reason,
        replay: { metodo: 'planAdjustment', adj, week_plan_id: weekPlanId },
      }, () => {
        repo.insertAdjustment({ ...adj, id, week_plan_id: weekPlanId, origin: actionLogService.resolveOrigin(options), created_at: nowIso() });
        return { entity_id: id };
      });
      if (rec.mentioned) return mentionResult(rec);
      return { id, action_id: rec.action_id };
    },

    // Paso 12 (I-2, I-6): "sí, anótalo" aplica lo mencionado como pedido por el usuario
    confirmMention(actionId, options = {}) {
      const entry = actionLogService.get(actionId);
      if (!entry || entry.policy_mode !== 'MENTION_ONLY') throw new NexusError(ERROR_CODES.NOT_FOUND, 'No existe esa mención.');
      if (entry.mention_state !== 'PENDING') throw new NexusError(ERROR_CODES.CONFLICT, 'Esa mención ya se resolvió.');
      const replay = entry.mention_replay;
      if (!replay?.metodo) throw new NexusError(ERROR_CODES.CONFLICT, 'Esa mención no guardó cómo aplicarse; regístralo a mano.');
      const opts = { origin: options.origin ?? undefined };
      let applied;
      if (replay.metodo === 'recordReality') applied = service.recordReality(replay.date, replay.input, opts);
      else if (replay.metodo === 'addMolestia') applied = service.addMolestia(replay.date, replay.molestia, opts);
      else if (replay.metodo === 'dislikeRecipe') applied = service.dislikeRecipe(replay.receta, opts);
      else if (replay.metodo === 'recordMeals') applied = service.recordMeals(replay.date, replay.input, opts);
      else if (replay.metodo === 'planAdjustment') applied = service.planAdjustment(replay.adj, replay.week_plan_id, opts);
      else throw new NexusError(ERROR_CODES.CONFLICT, `No sé aplicar ${replay.metodo}.`);
      actionLogService.resolveMention(actionId, 'CONFIRMED');
      return { mention_id: actionId, aplicado: applied };
    },

    dismissMention(actionId) {
      actionLogService.resolveMention(actionId, 'DISMISSED');
      return { mention_id: actionId, descartada: true };
    },

    // Formulario sin IA (VISION: lo esencial funciona sin IA)
    closeNightForm(date, form = {}) {
      assertDate(date);
      for (const b of form.bloques ?? []) service.recordReality(date, b);
      for (const extra of form.fuera_de_plan ?? []) service.recordReality(date, { ...extra, item_id: null });
      if (form.comidas && (form.comidas.todas || (form.comidas.lista ?? []).length > 0)) {
        service.recordMeals(date, { todas: form.comidas.todas ?? null, comidas: form.comidas.lista ?? [] });
      }
      if (form.registro && Object.keys(form.registro).length > 0) service.recordCheckin(date, form.registro);
      for (const m of form.molestias ?? []) service.addMolestia(date, m);
      for (const h of form.habitos ?? []) service.markHabit(date, h);
      for (const c of form.checks ?? []) checksService.answerCheck(date, c);
      for (const q of form.cuestionarios ?? []) checksService.answerQuestionnaire(date, q);
      // C1: lo que no marcaste distinto se hizo como estaba planeado
      if (form.resto_hecho) {
        const ctx = service.nightContext(date);
        // Los pagos no: un pago marcado como hecho sin estarlo es un dato falso
        const pagos = new Set(ctx.bloques.filter((b) => /finance|payment|pago/.test(String(b.tipo))).map((b) => b.id));
        for (const id of ctx.sin_registrar) if (!pagos.has(id)) service.recordReality(date, { item_id: id, status: 'completed', details: { por_excepcion: true } });
      }
      // O-45: respuestas a "¿sigue la molestia?" ({ rodilla: true|false })
      for (const [zona, sigue] of Object.entries(form.molestias_siguen ?? {})) service.answerMolestia(date, zona, Boolean(sigue));
      return service.closeNight(date, { answers: form.ajustes ?? {} });
    },
  };
  return service;
}
