import { collectGoalProjectDemands } from './goals-projects.js';
import { collectHabitDemands } from './habits.js';
import { collectSpaceDemands } from './spaces.js';
import { collectRestDemands } from './rest.js';

export function collectAllDemands(ctx = {}, rules = {}) {
  const fromGoalsProjects = collectGoalProjectDemands({
    goals: ctx.goals || [],
    projects: ctx.projects || [],
    tasks: ctx.tasks || [],
  });
  const fromHabits = collectHabitDemands({ habits: ctx.habits || [] });
  const fromSpaces = collectSpaceDemands({ spaceItems: ctx.spaceItems || [] });
  const fromRest = ctx.includeDefaultRest === false ? [] : collectRestDemands({ rules: rules.rest || {} });
  const explicit = Array.isArray(ctx.demands) ? ctx.demands : [];

  const fromExtra = [];
  if (Array.isArray(ctx.extraAdapters)) {
    for (const adapter of ctx.extraAdapters) {
      if (typeof adapter === 'function') {
        const res = adapter(ctx, rules);
        if (Array.isArray(res)) fromExtra.push(...res);
      }
    }
  }

  return [...explicit, ...fromGoalsProjects, ...fromHabits, ...fromSpaces, ...fromRest, ...fromExtra];
}
