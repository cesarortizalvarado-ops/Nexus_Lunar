import { collectGoalProjectDemands } from './goals-projects.js';
import { collectHabitDemands } from './habits.js';
import { collectSpaceDemands } from './spaces.js';
import { collectRestDemands } from './rest.js';
import { collectTripDemands } from './dated-actions.js';
import { collectMealPrepDemands, collectTrainingDemands } from './knowledge-plans.js';

export function collectAllDemands(ctx = {}, rules = {}) {
  const fromGoalsProjects = collectGoalProjectDemands({
    goals: ctx.goals || [],
    projects: ctx.projects || [],
    tasks: ctx.tasks || [],
    dependencies: ctx.dependencies || [],
    today: ctx.weekStart || null,
  });
  const fromHabits = collectHabitDemands({ habits: ctx.habits || [] });
  const fromSpaces = collectSpaceDemands({ spaceItems: ctx.spaceItems || [] });
  const fromRest = ctx.includeDefaultRest === false ? [] : collectRestDemands({ rules: rules.rest || {} });
  const explicit = Array.isArray(ctx.demands) ? ctx.demands : [];
  // Planes deterministas desde las bibliotecas de conocimiento (paso 5b)
  const fromTraining = ctx.trainingPlan ? collectTrainingDemands({ training: ctx.trainingPlan, weekStart: ctx.weekStart }) : [];
  // Pagos y ahorro con fecha (R-08): ya no son demandas, son avisos puntuales
  // que el armado agrega sin ocupar la cuadrícula (B3, dated-actions.js)
  const fromMealPrep = ctx.nutritionPlan && typeof ctx.getKnowledgePiece === 'function'
    ? collectMealPrepDemands({ nutrition: ctx.nutritionPlan, getPiece: ctx.getKnowledgePiece, weekStart: ctx.weekStart })
    : [];

  const fromExtra = [];
  if (Array.isArray(ctx.extraAdapters)) {
    for (const adapter of ctx.extraAdapters) {
      if (typeof adapter === 'function') {
        const res = adapter(ctx, rules);
        if (Array.isArray(res)) fromExtra.push(...res);
      }
    }
  }

  return [...explicit, ...fromGoalsProjects, ...fromHabits, ...fromSpaces, ...fromRest, ...fromTraining, ...fromMealPrep, ...collectTripDemands({ datedActions: ctx.datedActions, weekStart: ctx.weekStart }), ...fromExtra];
}
