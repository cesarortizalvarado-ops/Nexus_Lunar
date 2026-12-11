import { makeDemand } from '../../../domain/planning/demand-contract.js';

// H-18: la base guarda estados en mayúscula (ACTIVE, PENDING), la duración en
// estimated_duration_minutes y la prioridad en priority_id (prio_high…). Se
// acepta ese formato y el antiguo (active, estimated_minutes, priority).
const PRIORITY_BY_ID = { prio_critical: 'urgent', prio_high: 'high', prio_medium: 'medium', prio_low: 'low' };
const lower = (v) => (v === undefined || v === null ? v : String(v).toLowerCase());

function normalizeTask(t) {
  return {
    ...t,
    status: lower(t.status),
    estimated_minutes: t.estimated_minutes ?? t.estimated_duration_minutes ?? null,
    priority: lower(t.priority) ?? PRIORITY_BY_ID[t.priority_id] ?? null,
  };
}

export function collectGoalProjectDemands({ goals: rawGoals = [], projects: rawProjects = [], tasks: rawTasks = [] } = {}) {
  const demands = [];
  const goals = rawGoals.map((g) => ({ ...g, status: lower(g.status) }));
  const projects = rawProjects.map((p) => ({ ...p, status: lower(p.status) }));
  const tasks = rawTasks.map(normalizeTask);
  const activeProjects = projects.filter((p) => !p.status || ['active', 'in_progress', 'planning'].includes(p.status));
  const pendingTasks = tasks.filter((t) => !t.status || ['pending', 'preparation', 'in_progress'].includes(t.status));

  const consumedTaskIds = new Set();

  for (const proj of activeProjects) {
    const hoursPerWeek = Number(proj.hours_per_week ?? proj.hoursPerWeek ?? proj.weeklyHours ?? proj.weekly_hours ?? 0);
    const projTasks = pendingTasks.filter((t) => t.project_id === proj.id);
    let tasksTotalMin = 0;

    if (hoursPerWeek > 0) {
      const budgetMin = Math.round(hoursPerWeek * 60);
      for (const task of projTasks) {
        if (tasksTotalMin >= budgetMin) break;
        const est = Math.max(30, Number(task.estimated_minutes ?? 60));
        const alloc = Math.min(est, budgetMin - tasksTotalMin);
        if (alloc <= 0) break;
        consumedTaskIds.add(task.id);
        tasksTotalMin += alloc;
        demands.push(
          makeDemand({
            id: `task:${task.id}`,
            kind: 'task',
            title: task.title || task.name || 'Tarea de proyecto',
            source: { area: proj.area || 'projects', entityType: 'personal_task', entityId: String(task.id) },
            minutesPerWeek: alloc,
            session: { min: 30, ideal: Math.min(90, alloc), max: 120 },
            dueDate: task.due_date || null,
            energy: task.priority === 'high' || task.priority === 'urgent' ? 'high' : 'medium',
            priorityTier: task.priority === 'urgent' ? 'ESSENTIAL' : 'IMPORTANT',
            explanation: `Tarea del proyecto ${proj.name || proj.title || proj.id}`,
          })
        );
      }

      const remainingMin = budgetMin - tasksTotalMin;
      if (remainingMin > 0) {
        demands.push(
          makeDemand({
            id: `project:${proj.id}`,
            kind: 'project_work',
            title: `Avance: ${proj.name || proj.title || 'Proyecto'}`,
            source: { area: proj.area || 'projects', entityType: 'personal_project', entityId: String(proj.id) },
            minutesPerWeek: remainingMin,
            session: { min: 30, ideal: Math.min(90, remainingMin), max: 120 },
            energy: 'high',
            priorityTier: 'IMPORTANT',
            explanation: `Presupuesto semanal restante del proyecto (${hoursPerWeek} h/sem)`,
          })
        );
      }
    } else {
      for (const task of projTasks) {
        consumedTaskIds.add(task.id);
        const est = Math.max(30, Number(task.estimated_minutes ?? 60));
        demands.push(
          makeDemand({
            id: `task:${task.id}`,
            kind: 'task',
            title: task.title || task.name || 'Tarea',
            source: { area: proj.area || 'projects', entityType: 'personal_task', entityId: String(task.id) },
            minutesPerWeek: est,
            session: { min: 30, ideal: Math.min(90, est), max: 120 },
            dueDate: task.due_date || null,
            priorityTier: task.priority === 'urgent' ? 'ESSENTIAL' : 'IMPORTANT',
            explanation: `Tarea del proyecto ${proj.name || proj.title || proj.id}`,
          })
        );
      }
    }
  }

  for (const task of pendingTasks) {
    if (consumedTaskIds.has(task.id) || task.project_id) continue;
    const est = Math.max(30, Number(task.estimated_minutes ?? 60));
    demands.push(
      makeDemand({
        id: `task:${task.id}`,
        kind: 'task',
        title: task.title || task.name || 'Tarea pendiente',
        source: { area: 'tasks', entityType: 'personal_task', entityId: String(task.id) },
        minutesPerWeek: est,
        session: { min: 30, ideal: Math.min(90, est), max: 120 },
        dueDate: task.due_date || null,
        priorityTier: task.priority === 'urgent' ? 'ESSENTIAL' : 'IMPORTANT',
        explanation: 'Tarea pendiente sin proyecto asignado',
      })
    );
  }

  const activeGoals = goals.filter((g) => !g.status || g.status === 'active');
  for (const goal of activeGoals) {
    const hasLinkedProject = activeProjects.some((p) => p.goal_id === goal.id);
    const weeklyHours = Number(goal.resourceImpact?.time?.weeklyHoursRequired ?? 0);
    if (hasLinkedProject || weeklyHours <= 0) continue;
    demands.push(
      makeDemand({
        id: `goal:${goal.id}`,
        kind: 'project_work',
        title: `Meta: ${goal.name || goal.title || 'Objetivo'}`,
        source: { area: 'goals', entityType: 'goal', entityId: String(goal.id) },
        minutesPerWeek: Math.round(weeklyHours * 60),
        session: { min: 30, ideal: 60, max: 90 },
        energy: 'high',
        priorityTier: 'IMPORTANT',
        explanation: `Dedicación semanal declarada en meta (${weeklyHours} h/sem)`,
      })
    );
  }

  return demands;
}
