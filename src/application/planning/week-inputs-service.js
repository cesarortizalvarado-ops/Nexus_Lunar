// Lector de datos para armar la semana (paso 11a, S-1).
// Junta desde la base todo lo que necesita buildWeekDraft: horarios del
// perfil, hábitos, metas/proyectos/tareas, nutrición y entrenamiento (con
// pesos, gustos, molestias e historial reales), pagos y fechas, alivio y
// aprendizaje. Lo que falta no se inventa: se devuelve en `faltantes`.

import { planNutritionWeek } from '../../domain/knowledge/nutrition-plan.js';
import { planTrainingWeek } from '../../domain/knowledge/training-plan.js';
import { learningPart } from '../../domain/planning/learning.js';
import { addDaysIso, parseMolestias } from '../../domain/planning/night-rules.js';

const SEX = { male: 'hombre', female: 'mujer', hombre: 'hombre', mujer: 'mujer' };
const DONE = new Set(['completed', 'partial', 'off_schedule']);

export function createWeekInputsService({
  nightRepository,
  weeklyHistoryRepository,
  personalRepository,
  habitRoutineRepository,
  knowledgeLibraryService = null,
  datedActionsService = null,
  weekSignalsService = null,
}) {
  function readInputs(weekStart) {
    const faltantes = [];
    const profile = nightRepository.readProfile() ?? {};

    // Horarios (anclajes)
    const anchors = {};
    if (profile.sleep?.start && profile.sleep?.end) anchors.sleep = profile.sleep;
    else faltantes.push('Horario de sueño del perfil: se usa 23:00 a 06:00.');
    const employments = Array.isArray(profile.employments) ? profile.employments : [];
    if (employments.length > 0) anchors.work = employments.map((e) => ({ days: e.days, start: e.start, end: e.end, title: e.name }));
    else faltantes.push('Horario de trabajo del perfil: no hay; la semana no reserva trabajo.');

    // Hábitos, metas, proyectos y tareas
    const habits = habitRoutineRepository.listHabits({ status: 'ACTIVE' });
    const goals = personalRepository.listGoals({ status: 'ACTIVE' });
    const projects = personalRepository.listProjects({}).filter((p) => !['COMPLETED', 'CANCELLED', 'ARCHIVED'].includes(p.status));
    const tasks = personalRepository.listTasks({}).filter((t) => !['DONE', 'COMPLETED', 'CANCELLED', 'ARCHIVED'].includes(t.status));

    // Bibliotecas cargadas en la base
    const pieceList = knowledgeLibraryService?.listPieces ? knowledgeLibraryService.listPieces() : [];
    const piezas = new Map(pieceList.map((p) => [p.id, p]));
    const getKnowledgePiece = (id) => piezas.get(id) ?? null;
    const goalHistory = (profile.bodyGoalHistory ?? []).filter((h) => h.from <= weekStart).sort((a, b) => a.from.localeCompare(b.from));
    const perfil = goalHistory.at(-1)?.profile ?? null;
    if (pieceList.length === 0) faltantes.push('Bibliotecas de conocimiento: no hay piezas cargadas; sin menú ni rutina.');
    else if (!perfil) faltantes.push('Meta corporal del perfil: no hay; sin menú ni rutina.');

    const load = weekSignalsService ? weekSignalsService.loadForWeek(weekStart) : null;
    const learning = weekSignalsService ? weekSignalsService.learningForWeek(weekStart) : null;

    // Nutrición: pesos reales de las 2 semanas anteriores, presupuesto y gustos
    let nutritionPlan = null;
    let trainingPlan = null;
    if (perfil && pieceList.length > 0) {
      const persona = {
        sexo: SEX[profile.sex] ?? profile.sex ?? null,
        fecha_nacimiento: profile.birthDate ?? null,
        estatura_cm: profile.heightCm ?? null,
        nivel_vida_diaria: profile.dailyLifeLevel ?? null,
        nivel_entrenamiento: profile.trainingLevel ?? 'principiante',
        presupuesto_comida_semana_centavos: profile.weeklyFoodBudgetMinor ?? null,
        alimentos_no_gustan: profile.dislikedFoods ?? [],
        recetas_no_gustan: profile.dislikedRecipes ?? [],
      };
      const checkins = weeklyHistoryRepository.listCheckinsFull
        ? weeklyHistoryRepository.listCheckinsFull(addDaysIso(weekStart, -14), addDaysIso(weekStart, -1))
        : [];
      const registros_peso = checkins.filter((c) => typeof c.body_weight_kg === 'number').map((c) => ({ fecha: c.date, peso_kg: c.body_weight_kg }));

      // Entrenamiento: molestias de la semana anterior e historial real
      const molestias = checkins
        .filter((c) => c.date >= addDaysIso(weekStart, -7))
        .flatMap((c) => parseMolestias(c.pain_notes))
        .filter((m, i, all) => m.zona && all.findIndex((x) => x.zona === m.zona) === i);
      const historial_ejercicio = (weekSignalsService ? weekSignalsService.readHistory(weekStart, 8) : [])
        .filter((h) => h.kind === 'exercise' && h.status !== 'unconfirmed')
        .map((h) => ({ parte: learningPart(h.starts_at), cumplido: DONE.has(h.status) }));
      trainingPlan = planTrainingWeek({ piezas, perfil, persona, molestias, historial_ejercicio, carga: load });
      if (!trainingPlan.ok) {
        faltantes.push(...(trainingPlan.sin_datos ?? []).map((x) => `Entrenamiento: ${x.dato} (${x.motivo})`));
        trainingPlan = null;
      }
      nutritionPlan = planNutritionWeek({
        piezas,
        perfil,
        semana_inicio: weekStart,
        persona,
        registros_peso,
        rutina_semanal: trainingPlan?.rutina_semanal,
        carga: load,
      });
      if (!nutritionPlan.ok) {
        faltantes.push(...(nutritionPlan.sin_datos ?? []).map((x) => `Nutrición: ${x.dato} (${x.motivo})`));
        nutritionPlan = null;
      }
    }

    const datedActions = datedActionsService ? datedActionsService.planWeek(weekStart) : null;
    return {
      ctx: {
        weekStart,
        anchors,
        habits,
        goals,
        projects,
        tasks,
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
