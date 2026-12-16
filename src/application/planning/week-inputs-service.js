import { evaluateClinicalPanel } from '../../domain/personal/clinical-reference-library.js';
import { routineDemands, spaceRuleDemands, wellbeingNotices } from '../../domain/planning/space-rules.js';
import { DEFAULT_PAYDAYS, paydaysBetween } from '../../domain/planning/periods.js';
// Lector de datos para armar la semana (paso 11a, S-1).
// Junta desde la base todo lo que necesita buildWeekDraft: horarios del
// perfil, hábitos, metas/proyectos/tareas, nutrición y entrenamiento (con
// pesos, gustos, molestias e historial reales), pagos y fechas, alivio y
// aprendizaje. Lo que falta no se inventa: se devuelve en `faltantes`.

import { effectivePreferences } from '../../domain/personal/piece-preferences.js';
import { planNutritionWeek } from '../../domain/knowledge/nutrition-plan.js';
import { planTrainingWeek } from '../../domain/knowledge/training-plan.js';
import { calibrationInput, dayIntake, recipeTotalsFrom } from '../../domain/knowledge/real-intake.js';
import { learningPart } from '../../domain/planning/learning.js';
import { activeMolestias, addDaysIso } from '../../domain/planning/night-rules.js';
import { planningProfile } from '../../domain/personal/planning-profile.js';
import { fixedAnchorsFrom } from '../../domain/planning/fixed-anchors.js';
import { spaceDemandsForWeek } from '../../domain/planning/space-demands.js';
import { nightTalkOf } from '../spaces/night-talk.js';

const SEX = { male: 'hombre', female: 'mujer', hombre: 'hombre', mujer: 'mujer' };
const DONE = new Set(['completed', 'partial', 'off_schedule']);

function clinicalNotices(history, weekStart) {
  if (!Array.isArray(history) || history.length === 0) return [];
  const desde = addDaysIso(weekStart, -90);
  const ultimo = new Map();
  for (const panel of history) {
    const fecha = String(panel.recordedAt ?? '').slice(0, 10);
    if (fecha < desde || fecha > weekStart) continue;
    for (const ev of evaluateClinicalPanel(panel).evaluations) {
      const prev = ultimo.get(ev.marker);
      if (!prev || prev.fecha <= fecha) ultimo.set(ev.marker, { ...ev, fecha });
    }
  }
  return [...ultimo.values()].filter((e) => e.isOutOfRange).map((e) => `Salud: tu ${e.label.toLowerCase()} del ${e.fecha} (${e.value} ${e.unit}) está fuera del rango de referencia (${e.referenceRange.min}–${e.referenceRange.max}). Nexus no diagnostica: coméntalo con tu médico.`);
}

export function createWeekInputsService({
  nightRepository,
  weeklyHistoryRepository,
  personalRepository,
  habitRoutineRepository,
  knowledgeLibraryService = null,
  foodPriceService = null,
  datedActionsService = null,
  weekSignalsService = null,
  // H-35: eventos del calendario y compromisos con hora como anclajes fijos
  calendarService = null,
  commitmentService = null,
  // Fase F / H-48: elementos de los espacios de vida (Aprendizaje, Hogar…)
  listSpaceItems = null,
  // C3: días de pago configurados (Finanzas)
  paydays = null,
  clock = null,
}) {
  // F-4 (C-6): gasto real de comida de la semana anterior frente al presupuesto
  const FOOD_CATEGORIES = ['comida', 'alimentos', 'super', 'súper', 'despensa', 'restaurantes'];
  const PISO_PRESUPUESTO = 0.8;
  const pesos = (c) => `$${Math.round(c / 100).toLocaleString('es-MX')}`;
  function foodSpending(weekStart, presupuesto) {
    if (!weeklyHistoryRepository.sumExpenses || presupuesto == null) return null;
    const { total_centavos: gastado, movimientos } = weeklyHistoryRepository.sumExpenses(addDaysIso(weekStart, -7), addDaysIso(weekStart, -1), FOOD_CATEGORIES);
    if (movimientos === 0) return { gastado: 0, presupuesto, aviso: null };
    if (gastado <= presupuesto) {
      return { gastado, presupuesto, aviso: `La semana pasada gastaste ${pesos(gastado)} en comida de ${pesos(presupuesto)} de presupuesto.` };
    }
    const exceso = gastado - presupuesto;
    const piso = Math.round(presupuesto * PISO_PRESUPUESTO);
    const ajustado = Math.max(presupuesto - exceso, piso);
    return {
      gastado,
      presupuesto,
      presupuesto_ajustado: ajustado,
      aviso: `La semana pasada gastaste ${pesos(gastado)} en comida, ${pesos(exceso)} más que tu presupuesto de ${pesos(presupuesto)}. Esta semana la lista apunta a ${pesos(ajustado)}${ajustado === piso ? ' (no baja de 80 % del presupuesto)' : ''}, sin quitar proteína ni energía.`,
    };
  }

  function readCalibration(weekStart, piezas, firstPlan, nSesiones) {
    if (!nightRepository.listRealitiesWithItems) return null;
    const desde = addDaysIso(weekStart, -28);
    const hasta = addDaysIso(weekStart, -1);
    const realidades = nightRepository.listRealitiesWithItems(desde, hasta);
    const totalsOf = recipeTotalsFrom(piezas);
    const porDia = new Map();
    for (const r of realidades) porDia.set(r.occurred_on, [...(porDia.get(r.occurred_on) ?? []), r]);
    const intakes = [...porDia.values()].map((rs) => dayIntake(rs, totalsOf));
    const pesos = (weeklyHistoryRepository.listCheckinsFull ? weeklyHistoryRepository.listCheckinsFull(addDaysIso(desde, -7), hasta) : [])
      .filter((c) => typeof c.body_weight_kg === 'number')
      .map((c) => ({ fecha: c.date, peso_kg: c.body_weight_kg }));
    const sesiones = realidades.filter((r) => r.item_kind === 'exercise' && DONE.has(r.status)).length;
    const base = calibrationInput({ intakes, pesos, desde, hasta, sesionesCompletadas: sesiones });
    if (!base) return null;
    // Gasto del ejercicio hecho de verdad, con las kcal por sesión del plan
    const kcalSemana = firstPlan.metas?.kcal_sesiones_semana?.valor ?? 0;
    const kcalPorSesion = nSesiones > 0 ? kcalSemana / nSesiones : 0;
    return { ...base, kcal_ejercicio_promedio_dia: Math.round((sesiones * kcalPorSesion) / 28) };
  }

  function readInputs(weekStart) {
    const faltantes = [];
    // H-21: el perfil de la app (biometrics, workingHoursWindows) y el formato plano antiguo
    const rawProfile = nightRepository.readProfile() ?? {};
    const profile = planningProfile(rawProfile);

    // Horarios (anclajes)
    const anchors = {};
    if (profile.sleep) anchors.sleep = profile.sleep;
    else faltantes.push('Horario de sueño del perfil: se usa 23:00 a 06:00.');
    if (profile.sleepWeekend) anchors.sleepWeekend = profile.sleepWeekend;
    anchors.charla = nightTalkOf(rawProfile);
    if (profile.work.length > 0) anchors.work = profile.work;
    else faltantes.push('Horario de trabajo del perfil: no hay; la semana no reserva trabajo.');
    // B4: ocio protegido (franja que el motor no llena)
    if (profile.protectedLeisure.length > 0) anchors.leisure = profile.protectedLeisure;
    if (clock && (calendarService || commitmentService)) {
      const from = `${addDaysIso(weekStart, -1)}T00:00:00.000Z`;
      const to = `${addDaysIso(weekStart, 8)}T23:59:59.999Z`;
      const { fixed, avisos } = fixedAnchorsFrom({
        events: calendarService ? calendarService.listEvents({ from, to }) ?? [] : [],
        commitments: commitmentService ? commitmentService.listCommitments({}) ?? [] : [],
        weekStart,
        toLocal: (iso) => ({ date: clock.formatDate(iso), time: clock.formatTime(iso).slice(0, 5) }),
      });
      if (fixed.length > 0) anchors.fixed = fixed;
      faltantes.push(...avisos);
    }

    // Hábitos, metas, proyectos y tareas
    const habits = habitRoutineRepository.listHabits({ status: 'ACTIVE' });
    const goals = personalRepository.listGoals({ status: 'ACTIVE' });
    const projects = personalRepository.listProjects({}).filter((p) => !['COMPLETED', 'CANCELLED', 'ARCHIVED'].includes(p.status));
    const tasks = personalRepository.listTasks({}).filter((t) => !['DONE', 'COMPLETED', 'CANCELLED', 'ARCHIVED'].includes(t.status));

    // Bibliotecas cargadas en la base
    const pieceList = knowledgeLibraryService?.listPieces ? knowledgeLibraryService.listPieces() : [];
    const piezas = new Map(pieceList.map((p) => [p.id, p]));
    const getKnowledgePiece = (id) => piezas.get(id) ?? null;
    const goalHistory = profile.bodyGoalHistory.filter((h) => h.from <= weekStart).sort((a, b) => a.from.localeCompare(b.from));
    const perfil = goalHistory.at(-1)?.profile ?? null;
    if (pieceList.length === 0) faltantes.push('Bibliotecas de conocimiento: no hay piezas cargadas; sin menú ni rutina.');
    else if (!perfil) faltantes.push('Meta corporal del perfil: no hay; sin menú ni rutina.');

    const load = weekSignalsService ? weekSignalsService.loadForWeek(weekStart) : null;
    const aprendido = weekSignalsService ? weekSignalsService.learningForWeek(weekStart) : null;
    // No se sugiere cambiar un hábito que ya archivaste o pausaste
    const activos = new Set(habitRoutineRepository.listHabits({ status: 'ACTIVE' }).map((h) => String(h.id)));
    const learning = aprendido && { ...aprendido, cronicos: aprendido.cronicos.filter((c) => c.kind !== 'habit' || activos.has(String(c.entity_id))) };

    // Nutrición: pesos reales de las 2 semanas anteriores, presupuesto y gustos
    let nutritionPlan = null;
    let trainingPlan = null;
    if (perfil && pieceList.length > 0) {
      const persona = {
        sexo: SEX[profile.sex] ?? profile.sex ?? null,
        fecha_nacimiento: profile.birthDate ?? null,
        estatura_cm: profile.heightCm ?? null,
        peso_meta_kg: profile.targetWeightKg ?? null,
        fecha_meta: profile.targetDate ?? null,
        nivel_vida_diaria: profile.dailyLifeLevel ?? null,
        nivel_entrenamiento: profile.trainingLevel ?? 'principiante',
        presupuesto_comida_semana_centavos: profile.weeklyFoodBudgetMinor ?? null,
        alimentos_no_gustan: profile.dislikedFoods,
        recetas_no_gustan: profile.dislikedRecipes,
        // R4: favorita / mejor evitar / nunca por pieza (las listas viejas cuentan como "nunca")
        preferencias: Object.fromEntries(effectivePreferences(profile)),
      };
      const checkins = weeklyHistoryRepository.listCheckinsFull
        ? weeklyHistoryRepository.listCheckinsFull(addDaysIso(weekStart, -14), addDaysIso(weekStart, -1))
        : [];
      // Sin pesos en 14 días se usa el último que haya, aunque sea más viejo
      const conPeso = (lista) => lista.filter((c) => typeof c.body_weight_kg === 'number').map((c) => ({ fecha: c.date, peso_kg: c.body_weight_kg }));
      let registros_peso = conPeso(checkins);
      if (!registros_peso.length && weeklyHistoryRepository.listCheckinsFull) {
        registros_peso = conPeso(weeklyHistoryRepository.listCheckinsFull('1900-01-01', addDaysIso(weekStart, -1)))
          .sort((a, b) => a.fecha.localeCompare(b.fecha)).slice(-1);
      }

      // Entrenamiento: molestias de la semana anterior e historial real
      // O-45: molestias de la última semana que la noche no marcó como "ya no"
      const molestias = activeMolestias(checkins.filter((c) => c.date >= addDaysIso(weekStart, -7)));
      const historial_ejercicio = (weekSignalsService ? weekSignalsService.readHistory(weekStart, 8) : [])
        .filter((h) => h.kind === 'exercise' && h.status !== 'unconfirmed')
        .map((h) => ({ parte: learningPart(h.starts_at), cumplido: DONE.has(h.status) }));
      trainingPlan = planTrainingWeek({ piezas, perfil, persona, molestias, historial_ejercicio, carga: load });
      if (!trainingPlan.ok) {
        faltantes.push(...(trainingPlan.sin_datos ?? []).map((x) => `Entrenamiento: ${x.dato} (${x.motivo})`));
        trainingPlan = null;
      }
      // F-4 (C-6): si la semana pasada se gastó de más en comida, esta apunta a gastar menos
      const gasto = foodSpending(weekStart, persona.presupuesto_comida_semana_centavos);
      if (gasto?.presupuesto_ajustado !== undefined) persona.presupuesto_comida_semana_centavos = gasto.presupuesto_ajustado;
      // H-5: el precio real de lo comprado sustituye al de referencia en los alimentos enlazados
      const precios = foodPriceService ? foodPriceService.withRealPrices(piezas, addDaysIso(weekStart, -1)) : { piezas, reales: {} };
      const nutritionInput = {
        piezas: precios.piezas,
        perfil,
        semana_inicio: weekStart,
        persona,
        registros_peso,
        rutina_semanal: trainingPlan?.rutina_semanal,
        carga: load,
        // B4: despensa (alimentos enlazados a productos): lo que caduca entra primero
        despensa: foodPriceService?.pantry ? foodPriceService.pantry(weekStart) : [],
      };
      nutritionPlan = planNutritionWeek(nutritionInput);
      // H-28 (P4): calibración del gasto con la comida y los pesos reales de las 4 semanas anteriores
      const calibracion = nutritionPlan.ok ? readCalibration(weekStart, piezas, nutritionPlan, trainingPlan?.sesiones?.length ?? 0) : null;
      if (calibracion) nutritionPlan = planNutritionWeek({ ...nutritionInput, calibracion });
      if (nutritionPlan.ok && gasto?.aviso) nutritionPlan = { ...nutritionPlan, avisos: [gasto.aviso, ...(nutritionPlan.avisos ?? [])], gasto_real: gasto };
      const nReales = Object.keys(precios.reales).filter((f) => piezas.has(f)).length;
      if (nutritionPlan.ok && nReales > 0) {
        nutritionPlan = { ...nutritionPlan, precios_reales: precios.reales, avisos: [...(nutritionPlan.avisos ?? []), `Precios: ${nReales} alimento(s) usan lo que pagaste en tus compras recientes; el resto usa el precio de referencia de la biblioteca.`] };
      }
      if (!nutritionPlan.ok) {
        faltantes.push(...(nutritionPlan.sin_datos ?? []).map((x) => `Nutrición: ${x.dato} (${x.motivo})`));
        nutritionPlan = null;
      }
    }

    const datedActions = datedActionsService ? datedActionsService.planWeek(weekStart) : null;

    // Fase F: lo que piden los espacios de vida (cursos, mantenimiento, trámites, contactos, citas)
    let spaceDemands = [];
    let spaceItemCount = 0;
    if (listSpaceItems) {
      const spaceItems = listSpaceItems() ?? [];
      spaceItemCount = spaceItems.length;
      const sp = spaceDemandsForWeek({ items: spaceItems, weekStart });
      // C3: reglas de los expertos por espacio (repasos, cumpleaños, viajes, trámites, citas…)
      const extra = spaceRuleDemands({ items: spaceItems, weekStart });
      spaceDemands = [...sp.demands, ...extra.demands];
      faltantes.push(...extra.avisos);
      if (sp.anchors.length) anchors.fixed = [...(anchors.fixed ?? []), ...sp.anchors].sort((a, b) => a.startsAt.localeCompare(b.startsAt));
      faltantes.push(...sp.avisos);
    }
    const dependencies = personalRepository.listAllDependencies ? personalRepository.listAllDependencies('task') : [];
    // C3: revisión semanal, plan de quincena, compras y cocina por lote
    const routine = routineDemands({ weekStart, paydays: paydaysBetween(weekStart, addDaysIso(weekStart, 6), paydays ? paydays() : DEFAULT_PAYDAYS), hasMenu: Boolean(nutritionPlan?.ok) });
    spaceDemands = [...spaceDemands, ...routine];
    // C3: ánimo, hábitos nuevos, actividad (OMS) y trabajo
    const recentCheckins = weeklyHistoryRepository.listCheckinsFull ? weeklyHistoryRepository.listCheckinsFull(addDaysIso(weekStart, -7), addDaysIso(weekStart, -1)) : [];
    const workHoursWeek = profile.work.reduce((s, w) => s + (w.days?.length ?? 5) * Math.max(0, (Number(String(w.end ?? '16:00').slice(0, 2)) * 60 + Number(String(w.end ?? '16:00').slice(3, 5)) - Number(String(w.start ?? '07:00').slice(0, 2)) * 60 - Number(String(w.start ?? '07:00').slice(3, 5))) / 60), 0);
    // C5: la medición más reciente (90 días) fuera del rango de referencia se avisa; Nexus no diagnostica
    faltantes.push(...clinicalNotices(rawProfile.clinicalHistory, weekStart));
    faltantes.push(...wellbeingNotices({ weekStart, checkins: recentCheckins, habits, training: trainingPlan, workHoursWeek: Math.round(workHoursWeek * 10) / 10, hasWork: profile.work.length > 0 }));
    // C2: manifiesto de entradas. Qué leyó el armado y cuánto, para que ningún dato
    // se pierda en silencio (el patrón de H-7, H-11, H-18, H-21, H-28 y H-52).
    const fixedList = anchors.fixed ?? [];
    const manifiesto = {
      perfil: { sueno: Boolean(profile.sleep), trabajo: profile.work.length, estatura: Boolean(profile.heightCm), peso_meta: profile.targetWeightKg ?? null },
      eventos: fixedList.filter((f) => f.source?.entityType === 'calendar_event').length,
      compromisos: fixedList.filter((f) => f.source?.entityType === 'commitment').length,
      habitos: habits.length,
      metas: goals.length,
      proyectos: projects.length,
      proyectos_con_horas: projects.filter((p) => Number(p.hours_per_week ?? 0) > 0).length,
      tareas: tasks.length,
      dependencias: dependencies.length,
      elementos_de_espacios: spaceItemCount,
      pendientes_de_espacios: spaceDemands.length,
      piezas_de_biblioteca: pieceList.length,
      menu: Boolean(nutritionPlan?.ok),
      rutina: Boolean(trainingPlan),
      pagos_y_fechas: Array.isArray(datedActions?.acciones) ? datedActions.acciones.length : 0,
    };
    return {
      manifiesto,
      ctx: {
        weekStart,
        anchors,
        demands: spaceDemands,
        habits,
        goals,
        projects,
        tasks,
        dependencies,
        nutritionPlan,
        trainingPlan,
        datedActions,
        load,
        learning,
        getKnowledgePiece,
      },
      faltantes,
    };
  }

  return { readInputs };
}
