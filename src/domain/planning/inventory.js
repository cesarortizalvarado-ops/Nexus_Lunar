// Revisión de inventario al final del armado (auditoría de perfiles, I-3 e I-4).
// Pura. Todo pendiente activo debe quedar en la agenda o en "sin espacio" con
// su motivo; si algo se perdió por un error, aparece aquí y nunca en silencio.

const lower = (v) => String(v ?? '').toLowerCase();
const ACTIVE_PROJECT = new Set(['active', 'in_progress', 'planning', '']);
const PENDING_TASK = new Set(['pending', 'preparation', 'in_progress', '']);

const demandIdOf = (it) => it.demandId ?? String(it.id).split('#')[0];
const minutesOf = (it) => (Date.parse(it.endsAt) - Date.parse(it.startsAt)) / 60000;

export function inventoryCheck({ demands = [], items = [], unplaced = [], projects = [], tasks = [] }) {
  const extraUnplaced = [];
  const notices = [];
  const explained = new Set(unplaced.map((u) => u.demandId).filter(Boolean));

  // 1. Cada demanda: lo colocado más lo explicado cubre lo pedido
  const placed = new Map();
  for (const it of items) placed.set(demandIdOf(it), (placed.get(demandIdOf(it)) ?? 0) + minutesOf(it));
  for (const d of demands) {
    const want = Number(d.minutesPerWeek ?? 0);
    const got = placed.get(d.id) ?? 0;
    if (want > 0 && got + 1 < want && !explained.has(d.id)) {
      extraUnplaced.push({ demandId: d.id, title: d.title, kind: d.kind, missingMinutes: Math.round(want - got), reason: `Faltaron ${Math.round(want - got)} min y el armado no dijo por qué (revisión de inventario)` });
    }
  }

  // 2. Cada tarea pendiente tiene su demanda o un motivo
  const withDemand = new Set(demands.map((d) => String(d.source?.entityId ?? '')));
  const projectById = new Map(projects.map((p) => [p.id, p]));
  for (const t of tasks) {
    // Lo que el usuario ya puso en la semana cuenta como colocado
    if (!PENDING_TASK.has(lower(t.status)) || withDemand.has(String(t.id)) || placed.has(`task:${t.id}`)) continue;
    const p = t.project_id ? projectById.get(t.project_id) : null;
    let reason = 'No entró al armado (revisión de inventario)';
    if (p && !ACTIVE_PROJECT.has(lower(p.status))) reason = `Su proyecto "${p.name}" no está activo`;
    else if (p) reason = `Ya no cabe en las horas por semana del proyecto "${p.name}"`;
    extraUnplaced.push({ demandId: `task:${t.id}`, title: t.title ?? 'Tarea', kind: 'task', missingMinutes: Number(t.estimated_minutes ?? t.estimated_duration_minutes ?? 60), reason });
  }

  // 3. Proyectos activos sin horas ni tareas: no es un error, pero se dice
  for (const p of projects) {
    const st = lower(p.status);
    if (!['active', 'in_progress'].includes(st) || withDemand.has(String(p.id))) continue;
    const hasTasks = tasks.some((t) => t.project_id === p.id && PENDING_TASK.has(lower(t.status)));
    if (!hasTasks) notices.push(`El proyecto "${p.name}" no tiene horas por semana ni tareas pendientes; no entra a la agenda.`);
  }
  return { extraUnplaced, notices };
}
