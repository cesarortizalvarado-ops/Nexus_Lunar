import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createNexusCore } from '../../src/core/nexus-core.js';
import { loadKnowledgeFolderIntoNexus } from '../../scripts/cargar-conocimiento.js';

const root = path.dirname(fileURLToPath(import.meta.url));
const WEEK_STARTS = ['2026-03-01', '2026-03-08', '2026-03-15', '2026-03-22', '2026-03-29', '2026-04-05'];
const HISTORY_WEEKS = 4;
const TZ = 'America/Mexico_City';
const SOURCE = { actor_type: 'USER', actor_id: 'prueba-ficticia-perfiles' };
const TRACKABLE = new Set(['exercise', 'habit', 'task', 'project_work', 'learning', 'admin', 'social', 'finance_action', 'appointment', 'meal_prep']);
const NOT_VISIBLE_KINDS = new Set(['sleep', 'work', 'rest', 'leisure', 'blocked']);
const EXPECTED_BY_RULE = {
  'I-1': 'Ningún bloque del borrador se encima con otro.',
  'I-2': 'El sueño, el trabajo, las citas y los compromisos fijos aparecen en sus horas, sin choques.',
  'I-3': 'Cada tarea, proyecto con horas, meta con dedicación y espacio accionable aparece en bloques o en sin_espacio con motivo.',
  'I-4': 'Los datos activos que deben influir en la semana aparecen en la agenda o se declaran en faltantes.',
  'I-5': 'Los hábitos respetan sus días y el número de sesiones indicado.',
  'I-6': 'El menú contiene cinco comidas diarias, respeta restricciones y queda dentro de ±5 % de la meta de energía.',
  'I-7': 'La lista de compras corresponde al menú, informa los precios desconocidos y respeta el presupuesto cuando hay datos.',
  'I-8': 'Los pagos, ahorros y fechas importantes aparecen en el día que corresponde.',
  'I-9': 'La rutina disponible no carga zonas con una molestia reciente.',
  'I-10': 'Dos armados con los mismos datos producen el mismo contenido de agenda y entregables.',
  'I-11': 'El sello aprobado se verifica y queda igual tras los registros nocturnos.',
  'I-12': 'Los textos visibles están en español y no muestran identificadores internos.',
  'I-13': 'Las operaciones se completan sin excepciones no controladas.',
};
const TITLE_BY_RULE = {
  'I-1': 'La agenda contiene bloques superpuestos.',
  'I-2': 'Un horario fijo, turno o cita no queda respetado.',
  'I-3': 'Hay un pendiente activo que no aparece en la agenda ni en sin_espacio.',
  'I-4': 'Hay datos activos que no llegan a la agenda ni a los faltantes.',
  'I-5': 'Un hábito aparece en un día no permitido.',
  'I-6': 'El menú incumple restricciones o se aleja de la meta de energía.',
  'I-7': 'La compra se sale del presupuesto o no explica un precio desconocido.',
  'I-8': 'Un pago, ahorro o fecha importante no aparece el día correcto.',
  'I-9': 'La rutina no respeta una molestia reciente.',
  'I-10': 'Dos armados con los mismos datos producen borradores distintos.',
  'I-11': 'El borrador aprobado no conserva un sello válido.',
  'I-12': 'Un texto visible incluye un código interno.',
  'I-13': 'Una operación lanzó una excepción no controlada.',
};
const SUSPECT_BY_RULE = {
  'I-1': 'src/application/planning/week-builder.js',
  'I-2': 'src/application/planning/week-builder.js y src/application/planning/week-inputs-service.js',
  'I-3': 'src/application/planning/demand-sources/ y src/application/spaces/structured-spaces-service.js',
  'I-4': 'src/application/planning/week-inputs-service.js',
  'I-5': 'src/application/planning/demand-sources/habits.js',
  'I-6': 'src/domain/knowledge/nutrition-plan.js',
  'I-7': 'src/application/knowledge/pantry-planner-service.js y src/domain/knowledge/nutrition-plan.js',
  'I-8': 'src/application/planning/dated-actions-service.js',
  'I-9': 'src/domain/knowledge/training-plan.js',
  'I-10': 'src/application/planning/week-builder.js',
  'I-11': 'src/application/planning/week-draft-service.js',
  'I-12': 'src/domain/knowledge/nutrition-plan.js y mensajes de planificación',
  'I-13': 'src/core/operation-registry.js y manejadores de operación',
};

const addDays = (iso, amount) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + amount)).toISOString().slice(0, 10);
};
const weekday = (iso) => new Date(`${iso}T12:00:00Z`).getUTCDay();
const canonical = (value) => JSON.stringify(value, Object.keys(value ?? {}).sort());
const durationMinutes = (block) => Math.max(0, (Date.parse(block.ends_at) - Date.parse(block.starts_at)) / 60000);

function saveJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);
}

function safeOwnedPath(slug, child) {
  const base = path.resolve(root, slug);
  const target = path.resolve(base, child);
  if (!target.startsWith(`${base}${path.sep}`)) throw new Error(`Ruta fuera del perfil: ${target}`);
  return target;
}

function dateAt(date, time) { return `${date}T${time}:00-06:00`; }

function eventFor(title, date, start, end, description = '') {
  return {
    title,
    start_at: dateAt(date, start),
    end_at: dateAt(date, end),
    timezone: TZ,
    event_type: 'EVENT',
    description,
    status: 'CONFIRMED',
  };
}

function eventsForWeek(profile, weekStart) {
  const events = [];
  for (const spec of profile.weeklyEvents ?? []) {
    const date = addDays(weekStart, Number(spec.dayOfWeek));
    events.push(eventFor(spec.title, date, spec.start, spec.end, 'Horario ficticio repetido para la prueba.'));
  }
  return events;
}

function eventInWeek(event, weekStart) {
  const start = String(event.start_at ?? '').slice(0, 10);
  return start >= weekStart && start <= addDays(weekStart, 6);
}

function collectVisibleText(draft) {
  const values = [];
  for (const b of draft?.bloques ?? []) values.push(b.title, b.explanation);
  for (const x of draft?.sin_espacio ?? []) values.push(x.title, x.titulo, x.reason, x.motivo);
  for (const a of draft?.entregables?.pagos_y_fechas ?? []) values.push(a.title, a.titulo, a.explanation);
  for (const d of draft?.entregables?.menu ?? []) for (const c of d.comidas ?? []) values.push(c.nombre);
  for (const x of draft?.entregables?.nutricion_avisos ?? []) values.push(x);
  return values.filter((x) => typeof x === 'string');
}

function firstDifferences(a, b, pathKey = '$', out = [], limit = 8) {
  if (out.length >= limit || JSON.stringify(a) === JSON.stringify(b)) return out;
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) out.push(`${pathKey}: ${a.length} elementos frente a ${b.length}`);
    for (let i = 0; i < Math.min(a.length, b.length) && out.length < limit; i += 1) {
      firstDifferences(a[i], b[i], `${pathKey}[${i}]`, out, limit);
    }
    return out;
  }
  if (a && b && typeof a === 'object' && typeof b === 'object' && !Array.isArray(a) && !Array.isArray(b)) {
    for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
      if (out.length >= limit) break;
      firstDifferences(a[key], b[key], `${pathKey}.${key}`, out, limit);
    }
    return out;
  }
  out.push(`${pathKey}: ${String(JSON.stringify(a)).slice(0, 90)} → ${String(JSON.stringify(b)).slice(0, 90)}`);
  return out;
}

function isSpaceActionable(item) {
  const attrs = item.attrs ?? {};
  const hasDuration = Number(attrs.hoursPerWeek ?? 0) > 0 || Number(attrs.minutesPerWeek ?? 0) > 0;
  const hasDate = Boolean(item.due_date || attrs.contact_frequency_days || attrs.recurrence_months);
  if (hasDuration || hasDate) return true;
  return new Set(['obligation', 'work_item', 'opportunity', 'plan', 'medical_appointment', 'medication', 'creative_project', 'maintenance']).has(item.kind);
}

function deterministicSnapshot(draft) {
  return {
    bloques: (draft?.bloques ?? []).map(({ db_id, ...block }) => block),
    entregables: draft?.entregables ?? {},
    sin_espacio: draft?.sin_espacio ?? [],
  };
}

function combineIntervals(intervals) {
  const sorted = intervals.sort((a, b) => a[0] - b[0]);
  let total = 0;
  let start = null;
  let end = null;
  for (const [a, b] of sorted) {
    if (start === null) { start = a; end = b; continue; }
    if (a <= end) end = Math.max(end, b);
    else { total += end - start; start = a; end = b; }
  }
  if (start !== null) total += end - start;
  return total;
}

function scheduledMinutes(draft, profile) {
  let booked = 0;
  let awake = 0;
  for (let day = 0; day < 7; day += 1) {
    const date = addDays(draft.semana_inicio, day);
    let sleepMinutes = 8 * 60;
    const sleep = profile?.sleep;
    if (sleep?.start && sleep?.end) {
      const [sh, sm] = sleep.start.split(':').map(Number);
      const [eh, em] = sleep.end.split(':').map(Number);
      let delta = eh * 60 + em - sh * 60 - sm;
      if (delta <= 0) delta += 1440;
      sleepMinutes = delta;
    }
    awake += Math.max(0, 1440 - sleepMinutes);
    const intervals = [];
    for (const b of draft.bloques ?? []) {
      if (NOT_VISIBLE_KINDS.has(b.kind)) continue;
      const start = Date.parse(b.starts_at);
      const end = Date.parse(b.ends_at);
      const dayStart = Date.parse(`${date}T00:00:00-06:00`);
      const dayEnd = dayStart + 1440 * 60000;
      const lo = Math.max(start, dayStart);
      const hi = Math.min(end, dayEnd);
      if (hi > lo) intervals.push([(lo - dayStart) / 60000, (hi - dayStart) / 60000]);
    }
    booked += combineIntervals(intervals);
  }
  return { minutes: Math.round(booked), awakeMinutes: Math.round(awake), percent: awake > 0 ? Number((booked / awake * 100).toFixed(2)) : 0 };
}

function recipeEnergy(recipe, pieces) {
  let kcal = 0;
  for (const ingredient of recipe?.ingredientes ?? []) {
    const food = pieces.get(ingredient.alimento);
    const value = food?.aporta?.energia_kcal;
    if (typeof value !== 'number') return null;
    kcal += value * Number(ingredient.g ?? 0) / 100;
  }
  return kcal;
}

function evaluateRules({ profile, draft, stableDraft, rebuiltDraft, seal, opState, created, weekStart, core }) {
  // Las notas de todo el día (kind day_note) no ocupan horas: no cuentan como choque (decisión del 2026-12-11).
  // Los avisos puntuales (inicio = fin: pagos, ahorro) tampoco ocupan horas (B3, 2026-12-12).
  const blocks = (draft?.bloques ?? []).filter((b) => b.kind !== 'day_note' && b.starts_at !== b.ends_at);
  const allBlocks = draft?.bloques ?? [];
  const overlaps = [];
  const overlapPairs = [];
  const sorted = [...blocks].sort((a, b) => a.starts_at.localeCompare(b.starts_at));
  for (let i = 0; i < sorted.length; i += 1) {
    for (let j = i + 1; j < sorted.length && sorted[j].starts_at < sorted[i].ends_at; j += 1) {
      if (Date.parse(sorted[i].starts_at) < Date.parse(sorted[j].ends_at)) {
        overlaps.push(`${sorted[i].title} / ${sorted[j].title} (${sorted[i].starts_at})`);
        overlapPairs.push([sorted[i], sorted[j]]);
      }
    }
  }
  const fixedConflicts = overlapPairs.filter(([a, b]) => ['sleep', 'work'].includes(a.kind) || ['sleep', 'work'].includes(b.kind) || /guardia|clase|recoger|carrera larga|velocidad|festivo|cita/i.test(`${a.title} ${b.title}`));
  const sleepBlocks = blocks.filter((b) => b.kind === 'sleep');
  const profileHasSleep = Boolean(profile?.sleep);
  const fixedHours = (profile?.employments ?? []).flatMap((e) => e.workingHoursWindows ?? []);
  const workBlocks = blocks.filter((b) => b.kind === 'work');
  // Un evento real puede partir el trabajo de ese día (decisión del 2026-12-11): basta con que el trabajo empiece y termine en su horario
  const workMissing = fixedHours.filter((w) => {
    const del = workBlocks.filter((b) => weekday(b.starts_at.slice(0, 10)) === w.dayOfWeek);
    return !del.some((b) => Number(b.starts_at.slice(11, 13)) <= w.startHour) || !del.some((b) => Number(b.ends_at.slice(11, 13)) >= w.endHour);
  });
  const expectedEvents = [];
  for (const spec of profile?.weeklyEvents ?? []) {
    const date = addDays(weekStart, Number(spec.dayOfWeek));
    expectedEvents.push({ title: spec.title, date, start: spec.start });
  }
  for (const event of profile?.calendarEvents ?? []) {
    if (eventInWeek(event, weekStart)) expectedEvents.push({ title: event.title, date: event.start_at.slice(0, 10), start: event.start_at.slice(11, 16) });
  }
  for (const shift of profile?.rotatingShifts ?? []) {
    if (shift.date >= weekStart && shift.date <= addDays(weekStart, 6)) expectedEvents.push({ title: `Guardia: ${profile.nombre}`, date: shift.date, start: shift.start });
    if (shift.endDate >= weekStart && shift.endDate <= addDays(weekStart, 6)) expectedEvents.push({ title: `Guardia: ${profile.nombre}`, date: shift.endDate, start: '00:00' });
  }
  const eventsMissing = expectedEvents.filter((e) => !allBlocks.some((b) => b.title === e.title && b.starts_at.startsWith(e.date) && b.starts_at.slice(11, 16) === e.start));

  const unplaced = draft?.sin_espacio ?? [];
  const itemPresent = (id, title) => {
    const textMatches = (value) => typeof value === 'string' && (value === title || value.includes(title));
    return blocks.some((b) => b.source_entity_id === id || textMatches(b.title)) || unplaced.some((b) => b.source_entity_id === id || b.sourceEntityId === id || textMatches(b.title) || textMatches(b.titulo));
  };
  const actionableSpaceItems = (created.spaceItems ?? []).filter(isSpaceActionable);
  const activeProjects = (created.projects ?? []).filter((x) => Number(x.requestedHoursPerWeek ?? 0) > 0 && ['ACTIVE', 'IN_PROGRESS', 'PLANNING', 'active', 'in_progress', 'planning'].includes(x.status));
  const timeBoundGoals = (created.goals ?? []).filter((x) => Number(x.requestedWeeklyHours ?? 0) > 0);
  const pendingItems = [...(created.tasks ?? []), ...actionableSpaceItems, ...activeProjects, ...timeBoundGoals];
  const pendingMissing = pendingItems.filter((x) => !itemPresent(x.id, x.title ?? x.name));

  const habitsOutOfPattern = [];
  for (const h of created.habits ?? []) {
    const matches = blocks.filter((b) => b.kind === 'habit' && (b.source_entity_id === h.id || b.title === h.name));
    const allowedDays = new Set();
    const freq = h.frequency ?? {};
    if (freq.type === 'DAILY') for (let d = 0; d < 7; d += 1) allowedDays.add(d);
    else if (freq.type === 'SPECIFIC_DAYS') for (const d of freq.weekdays ?? []) allowedDays.add(Number(d));
    else if (freq.type === 'WEEKLY') allowedDays.add(Number(freq.weekday ?? weekday(h.start_date ?? weekStart)));
    else if (freq.type === 'MONTHLY') for (let d = 0; d < 7; d += 1) if (Number(addDays(weekStart, d).slice(8, 10)) === Number(freq.day_of_month ?? String(h.start_date ?? weekStart).slice(8, 10))) allowedDays.add(d);
    else for (let d = 0; d < 7; d += 1) allowedDays.add(d);
    for (const b of matches) if (!allowedDays.has(weekday(b.starts_at.slice(0, 10)))) habitsOutOfPattern.push(`${h.name} el ${b.starts_at.slice(0, 10)}`);
    if (freq.type === 'TIMES_PER_WEEK' && matches.length > Number(freq.times_per_week)) habitsOutOfPattern.push(`${h.name}: ${matches.length}/${freq.times_per_week} sesiones`);
    if (unplaced.some((b) => b.source_entity_id === h.id || b.sourceEntityId === h.id)) continue;
  }

  const menu = draft?.entregables?.menu;
  const pieces = new Map((core.knowledgeLibraryService?.listPieces?.() ?? []).map((p) => [p.id, p]));
  const meals = (menu ?? []).flatMap((d) => d.comidas ?? []);
  const mealCountsOk = Array.isArray(menu) && menu.length === 7 && menu.every((d) => (d.comidas ?? []).length === 5);
  const allergens = new Set(profile?.allergies ?? []);
  const dislikes = new Set(profile?.dislikedFoods ?? []);
  const mealConstraintErrors = [];
  for (const meal of meals) {
    const recipe = pieces.get(meal.receta);
    if (!recipe) { mealConstraintErrors.push(`No existe receta ${meal.receta}`); continue; }
    for (const ingredient of recipe.ingredientes ?? []) {
      if (allergens.has(ingredient.alimento)) mealConstraintErrors.push(`Alergia ${ingredient.alimento} en ${meal.nombre}`);
      if (dislikes.has(ingredient.alimento)) mealConstraintErrors.push(`Alimento excluido ${ingredient.alimento} en ${meal.nombre}`);
    }
  }
  const energyTarget = draft?.entregables?.nutricion_metas?.energia_kcal_dia;
  const energyErrors = [];
  if (menu && energyTarget) {
    for (const day of menu) {
      const total = (day.comidas ?? []).reduce((sum, meal) => sum + (recipeEnergy(pieces.get(meal.receta), pieces) ?? 0) * Number(meal.porcion ?? 1), 0);
      if (Math.abs(total - energyTarget) > energyTarget * 0.05) energyErrors.push(`${day.fecha}: ${Math.round(total)} kcal frente a ${Math.round(energyTarget)} kcal`);
    }
  }
  const nutrientMissing = (draft?.entregables?.faltantes ?? []).filter((x) => /nutrici[oó]n|peso|perfil/i.test(String(x)));
  const i6Pass = menu ? mealCountsOk && mealConstraintErrors.length === 0 && energyErrors.length === 0 : !profile || nutrientMissing.length > 0 || !(profile.bodyGoalHistory?.length);

  const shopping = draft?.entregables?.lista_compras;
  const budget = draft?.entregables?.nutricion_metas?.presupuesto_centavos_semana ?? profile?.weeklyFoodBudgetMinor ?? null;
  const shoppingCostKnown = Array.isArray(shopping) ? shopping.reduce((sum, x) => sum + Number(x.dinero_centavos ?? 0), 0) : null;
  const noPriceUsed = meals.some((meal) => (pieces.get(meal.receta)?.ingredientes ?? []).some((i) => i.alimento.endsWith('_sin_precio')));
  const noPriceInList = (shopping ?? []).some((x) => String(x.alimento ?? x.food_id ?? '').endsWith('_sin_precio') && x.dinero_centavos == null);
  const shoppingPass = menu ? Array.isArray(shopping) && (budget === null || shoppingCostKnown <= budget) && (!noPriceUsed || noPriceInList || (draft.entregables.nutricion_sin_datos ?? []).length > 0) : !profile || nutrientMissing.length > 0;

  const actions = draft?.entregables?.pagos_y_fechas ?? [];
  const due31Expected = profile?.recurringCommitments?.some((x) => x.dueDayOfMonth === 31) && weekStart === '2026-03-29';
  const due31Found = actions.some((x) => x.fecha === '2026-03-31');
  const anyPaymentExpected = Boolean(profile && !profile.empty && weekStart === '2026-03-29');
  const anyPaymentFound = actions.some((x) => x.fecha === '2026-03-31');
  const datesInWeek = (profile?.importantDates ?? []).filter((x) => {
    for (let d = 0; d < 7; d += 1) {
      const date = addDays(weekStart, d);
      if (Number(date.slice(5, 7)) === x.month && Number(date.slice(8, 10)) === x.day && (!x.year || Number(date.slice(0, 4)) === x.year)) return true;
    }
    return false;
  });
  const importantDateExpected = datesInWeek.length > 0;
  const importantDateFound = datesInWeek.every((date) => actions.some((x) => String(x.title ?? x.titulo ?? '').toLowerCase().includes(date.title.toLowerCase())));
  const savingsRules = profile?.savingsRules ?? [];
  const savingsExpected = savingsRules.length > 0;
  const savingsFound = savingsRules.every((rule) => actions.some((x) => {
    const title = String(x.title ?? x.titulo ?? '').toLowerCase();
    return title.includes(rule.name.toLowerCase()) && (!Number.isInteger(rule.weekday) || weekday(x.fecha) === rule.weekday);
  }));
  const i8Details = [];
  if (due31Expected && !due31Found) i8Details.push('No aparece el compromiso recurrente del día 31.');
  if (anyPaymentExpected && !anyPaymentFound) i8Details.push('El pago ficticio con vencimiento el día 31 no aparece en la fecha correcta.');
  if (importantDateExpected && !importantDateFound) i8Details.push(`La fecha importante ${datesInWeek.map((x) => x.title).join(', ')} no aparece en esta semana.`);
  if (!savingsFound) i8Details.push('No aparece la regla de ahorro semanal.');

  const painRecent = profile?.painDate && profile.painDate >= addDays(weekStart, -7) && profile.painDate < weekStart;
  const exerciseBlocks = blocks.filter((b) => b.kind === 'exercise');
  const training = draft?.entregables?.rutina;
  const injuryViolations = [];
  if (painRecent) {
    for (const block of exerciseBlocks) {
      const routine = pieces.get(block.details?.rutina ?? block.source_entity_id);
      for (const line of routine?.bloques ?? []) {
        const exercise = pieces.get(line.ejercicio);
        const level = exercise?.zonas_carga?.rodilla;
        if (['media', 'alta'].includes(level)) injuryViolations.push(`${routine.id}: ${exercise?.nombre ?? line.ejercicio} carga ${level} en rodilla`);
      }
    }
  }
  const i9Pass = !painRecent || !exerciseBlocks.length || Boolean(training?.sesiones?.length) && injuryViolations.length === 0;
  const sealOk = Boolean(seal?.ok ?? seal?.valido ?? seal?.success);
  const sealBefore = seal?.sello ?? seal?.hash ?? draft?.sello ?? null;
  const visibleCodes = collectVisibleText(draft).filter((x) => /\b(?:alimento|receta|ejercicio|perfil|tabla|formula)\.[a-z0-9_]+/i.test(x));
  const hours = scheduledMinutes(draft ?? { semana_inicio: weekStart, bloques: [] }, profile);
  let determinismDiff = [];
  if (stableDraft && rebuiltDraft) {
    try { determinismDiff = firstDifferences(JSON.parse(stableDraft), JSON.parse(rebuiltDraft)); } catch { determinismDiff = ['No se pudo comparar el JSON de ambos borradores.']; }
  }

  const rules = [
    { regla: 'I-1', ok: overlaps.length === 0, detalle: overlaps.length ? overlaps.slice(0, 8).join('; ') : 'No hay bloques que se empalmen.' },
    { regla: 'I-2', ok: fixedConflicts.length === 0 && workMissing.length === 0 && eventsMissing.length === 0 && (!profileHasSleep || sleepBlocks.length > 0), detalle: `${fixedConflicts.length} choques con sueño/trabajo/compromisos${fixedConflicts.length ? ` (${fixedConflicts.slice(0, 3).map(([a, b]) => `${a.title} / ${b.title}`).join('; ')})` : ''}; ${workMissing.length} ventanas de trabajo ausentes; ${eventsMissing.length} eventos fijos ausentes${eventsMissing.length ? ` (${eventsMissing.slice(0, 4).map((e) => `${e.title} ${e.date} ${e.start}`).join('; ')})` : ''}; ${sleepBlocks.length} bloques de sueño.` },
    { regla: 'I-3', ok: pendingMissing.length === 0, detalle: pendingMissing.length ? `Pendientes que no aparecen ni en sin_espacio: ${pendingMissing.map((x) => x.title ?? x.name).join(', ')}` : `${created.tasks?.length ?? 0} tareas, ${activeProjects.length} proyectos con horas y ${actionableSpaceItems.length} elementos accionables de espacio aparecen o tienen motivo de falta de espacio.` },
    { regla: 'I-4', ok: profile ? pendingMissing.length === 0 && (!profile.bodyGoalHistory?.length || menu || nutrientMissing.length > 0) : (draft?.entregables?.faltantes ?? []).length > 0, detalle: profile ? `Se revisaron trabajo, tareas, espacios, menú y faltantes (${draft?.entregables?.faltantes?.length ?? 0}).` : 'Instalación sin perfil: el borrador debe declarar los datos que faltan.' },
    { regla: 'I-5', ok: habitsOutOfPattern.length === 0, detalle: habitsOutOfPattern.length ? habitsOutOfPattern.join('; ') : `Frecuencias respetadas o pendientes con motivo (${created.habits?.length ?? 0} hábitos).` },
    { regla: 'I-6', ok: i6Pass, detalle: !menu ? `Sin menú; faltantes: ${nutrientMissing.join('; ') || 'perfil vacío, no se inventó un menú'}` : `${mealConstraintErrors.length} restricciones incumplidas${mealConstraintErrors.length ? ` (${mealConstraintErrors.slice(0, 4).join('; ')})` : ''}; ${energyErrors.length} días fuera de ±5 % de energía${energyErrors.length ? ` (${energyErrors.slice(0, 3).join('; ')})` : ''}; ${mealCountsOk ? '5 comidas por día' : 'cantidad de comidas incorrecta'}.` },
    { regla: 'I-7', ok: shoppingPass, detalle: !menu ? 'No hay menú personal; la lista de compras no se inventa.' : `Compra conocida: ${shoppingCostKnown} centavos; presupuesto: ${budget ?? 'Sin datos'}; caso sin precio usado: ${noPriceUsed}; aviso de precio ausente: ${noPriceInList || (draft?.entregables?.nutricion_sin_datos ?? []).length > 0}.` },
    { regla: 'I-8', ok: i8Details.length === 0, detalle: i8Details.length ? i8Details.join(' ') : `${actions.length} acciones con fecha; pagos, ahorro y fechas aplicables revisados.` },
    { regla: 'I-9', ok: i9Pass, detalle: painRecent ? `${exerciseBlocks.length} bloques de ejercicio; rutina disponible: ${Boolean(training?.sesiones?.length)}; cargas en rodilla: ${injuryViolations.length ? injuryViolations.join('; ') : 'sin cargas medias o altas'}.` : `${exerciseBlocks.length} bloques de ejercicio; sin molestia previa activa.` },
    { regla: 'I-10', ok: Boolean(stableDraft && rebuiltDraft && stableDraft === rebuiltDraft), detalle: stableDraft && rebuiltDraft && stableDraft === rebuiltDraft ? 'Dos armados consecutivos con los mismos datos produjeron los mismos bloques y entregables.' : `Los dos armados no fueron iguales o uno falló${determinismDiff.length ? `; diferencias: ${determinismDiff.join('; ')}` : '.'}` },
    { regla: 'I-11', ok: sealOk, detalle: sealOk ? `Sello aprobado verificado${sealBefore ? ` (${String(sealBefore).slice(0, 12)}…)` : ''}.` : `El sello no se verificó: ${JSON.stringify(seal).slice(0, 180)}` },
    { regla: 'I-12', ok: visibleCodes.length === 0, detalle: visibleCodes.length ? `Códigos internos visibles: ${visibleCodes.slice(0, 8).join('; ')}` : 'Los títulos, avisos, comidas y acciones visibles están en español y no incluyen ids internos.' },
    { regla: 'I-13', ok: opState.thrown === 0, detalle: opState.thrown === 0 ? `${opState.calls} operaciones; ninguna lanzó una excepción no controlada.` : `${opState.thrown} excepciones no controladas en operaciones.` },
  ];
  return { reglas: rules, horasDespiertas: hours, pendientesSinEspacio: unplaced.length, diferenciaCompraPresupuestoCentavos: budget === null || shoppingCostKnown === null ? null : budget - shoppingCostKnown, determinismo: { igual: determinismDiff.length === 0, diferencias: determinismDiff } };
}

async function seedBase(core, profile, op) {
  const created = { tasks: [], habits: [], spaceItems: [], goals: [], projects: [] };
  if (profile.perfil) {
    await op('spaces.profile.save', { profile: profile.perfil, recordedAt: '2026-03-01T12:00:00-06:00' });
    if (profile.clinicalPanel) await op('spaces.clinical.record', { panel: profile.clinicalPanel, recordedAt: profile.clinicalPanel.recordedAt });
  }
  for (const g of profile.goals ?? []) {
    const saved = await op('goals.create', g);
    if (saved) created.goals.push({ ...saved, requestedWeeklyHours: Number(g.resourceImpact?.time?.weeklyHoursRequired ?? 0) });
  }
  for (const p of profile.projects ?? []) {
    const saved = await op('projects.create', p);
    if (saved) created.projects.push({ ...saved, requestedHoursPerWeek: Number(p.hoursPerWeek ?? p.weeklyHours ?? p.weekly_hours ?? 0) });
  }
  for (const t of profile.tasks ?? []) {
    const saved = await op('tasks.create', t);
    if (saved) created.tasks.push({ id: saved.id, title: t.title });
  }
  for (const h of profile.habits ?? []) {
    const saved = await op('habits.create', h);
    if (saved) created.habits.push({ id: saved.id, name: h.name, start_date: h.start_date, frequency: h.frequency });
  }
  for (const item of profile.spaceItems ?? []) {
    const saved = await op('spacesV2.items.save', item);
    if (saved) created.spaceItems.push({ id: saved.id, title: item.title, area: item.area, kind: item.kind, attrs: item.attrs ?? {}, due_date: item.due_date ?? null });
  }
  for (const date of profile.importantDates ?? []) await op('wellbeing.dates.create', date);
  for (const event of profile.calendarEvents ?? []) await op('calendar.createEvent', { status: 'CONFIRMED', timezone: TZ, ...event });
  for (const shift of profile.rotatingShifts ?? []) {
    await op('calendar.createEvent', eventFor(`Guardia: ${profile.nombre}`, shift.date, shift.start, '23:59', 'Turno nocturno ficticio; bloque dividido por medianoche.'));
    await op('calendar.createEvent', eventFor(`Guardia: ${profile.nombre}`, shift.endDate, '00:00', shift.end, 'Continuación del turno nocturno ficticio.'));
  }
  if (profile.income !== null && profile.income !== undefined) {
    const account = await op('finance.accounts.create', { name: `Cuenta ficticia ${profile.slug}`, currency: 'MXN', account_type: 'CHECKING', confirmed_balance: 5000 });
    if (account?.id) {
      created.accountId = account.id;
      if (profile.income > 0) await op('finance.recordIncome', { account_id: account.id, amount: profile.income, category: 'ingreso_ficticio', description: `Ingreso de prueba: ${profile.nombre}`, occurred_at: '2026-03-01T12:00:00-06:00' });
      for (const income of profile.variableIncomes ?? []) await op('finance.recordIncome', { account_id: account.id, amount: income.amount, category: 'ingreso_variable_ficticio', description: `Ingreso variable: ${profile.nombre}`, occurred_at: `${income.date}T12:00:00-06:00` });
      await op('finance.recordExpense', { account_id: account.id, amount: 180, category: 'comida', description: `Compra ficticia: ${profile.nombre}`, occurred_at: '2026-03-03T13:00:00-06:00' });
    }
  }
  if (profile.budget) await op('finance.budgets.create', { ...profile.budget, currency: 'MXN', period_start: '2026-03-01', period_end: '2026-04-30' });
  if (!profile.empty) await op('finance.commitments.create', { description: `Pago de prueba de ${profile.nombre}`, amount: 320, currency: 'MXN', due_date: '2026-03-31' });
  return created;
}

export async function ejecutarPerfil(profile, { reuse = process.argv.includes('--reuse') } = {}) {
  const profileDir = path.resolve(root, profile.slug);
  const dataDir = safeOwnedPath(profile.slug, 'datos');
  const backupDir = safeOwnedPath(profile.slug, 'respaldos');
  const weeksDir = safeOwnedPath(profile.slug, 'semanas');
  fs.mkdirSync(weeksDir, { recursive: true });

  if (!reuse) {
    fs.rmSync(dataDir, { recursive: true, force: true });
    fs.rmSync(backupDir, { recursive: true, force: true });
    fs.mkdirSync(dataDir, { recursive: true });
    fs.mkdirSync(backupDir, { recursive: true });
    const loaded = loadKnowledgeFolderIntoNexus({ folder: path.join(profileDir, 'bibliotecas'), dataDir, backupDir, library: `perfil-${profile.slug}` });
    if (!loaded.ok) throw new Error(`No se pudo cargar biblioteca ${profile.slug}: ${JSON.stringify(loaded.errores)}`);
  } else if (!fs.existsSync(dataDir)) {
    throw new Error(`No existe ${dataDir}; primero carga la biblioteca con npm run conocimiento:cargar.`);
  }

  const fixedNow = new Date('2026-04-12T18:00:00-06:00');
  const core = createNexusCore({ dataDir, backupDir, timezone: TZ, nowFn: () => new Date(fixedNow) });
  const operationLog = [];
  const operationState = { calls: 0, thrown: 0 };
  const op = async (operation_type, payload = {}) => {
    operationState.calls += 1;
    try {
      const r = await core.executeOperationAsync({ operation_type, payload, source: SOURCE });
      operationLog.push({ operation_type, ok: Boolean(r?.success), errors: (r?.errors ?? []).map((e) => ({ code: e.code, description: e.description ?? e.message })) });
      return r?.success ? r.result : null;
    } catch (error) {
      operationState.thrown += 1;
      operationLog.push({ operation_type, ok: false, thrown: true, error: error?.message ?? String(error) });
      return null;
    }
  };

  try {
    const created = await seedBase(core, profile, op);
    const weeklyEventRegistry = [];
    for (const weekStart of WEEK_STARTS) {
      const weeklyEvents = eventsForWeek(profile, weekStart);
      weeklyEventRegistry.push(...weeklyEvents);
      for (const event of weeklyEvents) await op('calendar.createEvent', event);
    }
    const results = [];
    for (let weekIndex = 0; weekIndex < WEEK_STARTS.length; weekIndex += 1) {
      const weekStart = WEEK_STARTS[weekIndex];
      const firstBuild = await op('week.draft.build', { weekStart });
      let initial = core.weekDraftService.getDraft(weekStart);
      if (!initial && firstBuild) initial = firstBuild;
      const baselineSnapshot = JSON.stringify(deterministicSnapshot(initial));
      const secondBuild = await op('week.draft.build', { weekStart });
      const rebuilt = core.weekDraftService.getDraft(weekStart) ?? secondBuild;
      const rebuiltSnapshot = JSON.stringify(deterministicSnapshot(rebuilt));

      const editDate = addDays(weekStart, 2);
      let editResult = await op('week.draft.constraint', { weekStart, date: editDate, after: '21:00' });
      if (!editResult) {
        const movable = (rebuilt?.bloques ?? []).find((b) => !['sleep', 'work', 'blocked'].includes(b.kind) && b.flexibility !== 'FIXED');
        if (movable) editResult = await op('week.draft.move', { weekStart, item_id: movable.id, start: movable.starts_at.slice(11, 16) });
      }
      await op('week.draft.approve', { weekStart, frase: 'Apruebo la semana ficticia de prueba' });
      let draft = core.weekDraftService.getDraft(weekStart) ?? rebuilt;
      const seal = core.weekDraftService.verifySeal(weekStart);
      const sealSnapshotBeforeNights = seal?.sello ?? seal?.hash ?? draft?.sello ?? null;
      const profileNow = profile.perfil ? { ...profile.perfil, importantDates: profile.importantDates ?? [], weeklyEvents: profile.weeklyEvents ?? [], calendarEvents: profile.calendarEvents ?? [], rotatingShifts: profile.rotatingShifts ?? [], nombre: profile.nombre } : null;
      let skipDates = null;
      if (weekIndex < HISTORY_WEEKS && profile.skipHistoryDates) skipDates = profile.skipHistoryDates;

      for (let day = 0; day < 7; day += 1) {
        const date = addDays(weekStart, day);
        const inSkippedGap = skipDates && date >= skipDates.from && date <= skipDates.to;
        if (inSkippedGap) continue;
        await op('morning.brief.preview', { date, useAi: false });
        const dayContext = await op('night.context', { date });
        const selected = (dayContext?.bloques ?? []).find((b) => !b.cancelado && TRACKABLE.has(b.tipo)) ?? null;
        const status = day % 5 === 4 ? 'missed_with_reason' : 'completed';
        if (selected) {
          await op('night.recordReality', { date, item_id: selected.id, status, ...(status === 'missed_with_reason' ? { reason: 'Cambio de prioridad ficticio durante la prueba.' } : {}), actual_minutes: Math.round((Date.parse(selected.fin) - Date.parse(selected.inicio)) / 60000) });
        } else {
          await op('night.recordReality', { date, status: 'completed', title: 'Registro nocturno fuera de plan ficticio', details: { resultado: 'Se registró el día de prueba sin actividad programada.' } });
        }
        const history = profile.history ?? { sleep: 7, mood: 3, energy: 3, stress: 2, weightDrift: 0 };
        const weight = profileNow?.biometrics?.currentWeightKg;
        await op('night.recordCheckin', {
          date,
          sleep_hours: history.sleep,
          sleep_quality: history.sleep >= 7 ? 4 : 2,
          mood: history.mood,
          energy: history.energy,
          stress: history.stress,
          ...(typeof weight === 'number' ? { body_weight_kg: Number((weight + Number(history.weightDrift ?? 0) * (weekIndex / 6)).toFixed(1)) } : {}),
          night_summary: `Cierre nocturno ficticio del perfil ${profile.slug}.`
        });
        if (draft?.entregables?.menu?.length) await op('night.recordMeals', { date, todas: 'comi' });
        if (profile.painDate === date) await op('night.addMolestia', { date, zona: 'rodilla', intensidad: 'media', nota: 'Molestia ficticia de entrenamiento, solo para probar exclusiones.' });
        await op('night.close', { date });
      }

      const finalSeal = core.weekDraftService.verifySeal(weekStart);
      const sealUnchanged = (finalSeal?.sello ?? finalSeal?.hash ?? null) === sealSnapshotBeforeNights;
      draft = core.weekDraftService.getDraft(weekStart) ?? draft;
      const measured = evaluateRules({ profile: profileNow, draft, stableDraft: baselineSnapshot, rebuiltDraft: rebuiltSnapshot, seal: finalSeal, opState: operationState, created, weekStart, core });
      const i11 = measured.reglas.find((r) => r.regla === 'I-11');
      if (i11) {
        i11.ok = i11.ok && sealUnchanged;
        i11.detalle += sealUnchanged ? ' El sello quedó igual después de las noches.' : ' El sello cambió después del registro nocturno.';
      }
      const operationsWeek = operationLog.slice();
      const output = {
        perfil: profile.slug,
        semana_inicio: weekStart,
        periodo: { desde: weekStart, hasta: addDays(weekStart, 6) },
        borrador_completo: draft,
        edicion: { operation: editResult ? 'week.draft.constraint' : null, aplicada: Boolean(editResult) },
        sello_verificado: finalSeal,
        reglas: measured.reglas,
        determinismo: measured.determinismo,
        metricas: {
          horas_despiertas_con_bloque_pct: measured.horasDespiertas.percent,
          minutos_ocupados_despiertos: measured.horasDespiertas.minutes,
          minutos_despiertos_disponibles: measured.horasDespiertas.awakeMinutes,
          pendientes_sin_espacio: measured.pendientesSinEspacio,
          diferencia_compra_presupuesto_centavos: measured.diferenciaCompraPresupuestoCentavos,
        },
        caso: { historia: weekIndex < HISTORY_WEEKS, ciclo_prueba: weekIndex >= HISTORY_WEEKS, dias_sin_registro: skipDates ? [skipDates] : [] },
        errores_operaciones_acumulados: operationState.thrown,
      };
      saveJson(path.join(weeksDir, `${weekStart}.json`), output);
      results.push({ weekStart, reglas: measured.reglas, metricas: output.metricas, outputPath: path.relative(root, path.join(weeksDir, `${weekStart}.json`)) });
    }

    const findings = [];
    let nextId = 1;
    for (const row of results) {
      for (const rule of row.reglas) {
        if (rule.ok) continue;
        const id = `P-${String(nextId++).padStart(3, '0')}`;
        findings.push({
          id,
          severidad: ['I-1', 'I-2', 'I-3', 'I-4', 'I-11', 'I-13'].includes(rule.regla) ? 'grave' : ['I-6', 'I-7', 'I-8', 'I-9'].includes(rule.regla) ? 'media' : 'menor',
          perfil: profile.slug,
          regla: rule.regla,
          titulo: TITLE_BY_RULE[rule.regla],
          pasos: [`node test/perfiles/${profile.slug}/sembrar.js`, `revisar semana ${row.weekStart}`],
          esperado: EXPECTED_BY_RULE[rule.regla],
          obtenido: rule.detalle,
          evidencia: `${row.outputPath}, reglas de ${row.weekStart}`,
          sospecha: SUSPECT_BY_RULE[rule.regla],
          reproducir: `node test/perfiles/${profile.slug}/sembrar.js`
        });
      }
    }
    saveJson(path.join(profileDir, 'reglas.json'), results.map((r) => ({ semana: r.weekStart, reglas: r.reglas })));
    saveJson(path.join(profileDir, 'metricas.json'), results.map((r) => ({ semana: r.weekStart, ...r.metricas })));
    saveJson(path.join(profileDir, 'operaciones.json'), { llamadas: operationState.calls, excepciones_no_controladas: operationState.thrown, operaciones: operationLog });
    saveJson(path.join(profileDir, 'hallazgos.json'), findings);
    return { perfil: profile.slug, semanas: results, hallazgos: findings, operations: operationState };
  } finally {
    core.shutdown();
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const profiles = JSON.parse(fs.readFileSync(path.join(root, 'perfiles.json'), 'utf8'));
  const selected = process.argv.slice(2).find((x) => !x.startsWith('--'));
  const targets = selected ? profiles.filter((p) => p.slug === selected) : profiles;
  if (!targets.length) throw new Error(`Perfil no encontrado: ${selected}`);
  for (const p of targets) {
    const r = await ejecutarPerfil(p);
    console.log(`${r.perfil}: ${r.semanas.length} semanas, ${r.hallazgos.length} hallazgos, ${r.operations.thrown} excepciones.`);
  }
}
