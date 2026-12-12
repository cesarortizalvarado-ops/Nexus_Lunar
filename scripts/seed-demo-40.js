// Escenario "Demo 40": 4 meses (17 semanas) de historia FICTICIA para la prueba
// de punta a punta (docs/pruebas/DEMO40.md §2 y §3).
//
// Persona inventada; nunca usa datos reales. Siembra con las tablas de las tres
// capas (week_plans / week_items / reality_entries), daily_checkins, finanzas y
// action_log, usando los ids de las bibliotecas ficticias de conocimiento-demo/.
// Mismo `seed` → mismos datos (los ids internos de finanzas y metas sí cambian).

import fs from 'node:fs';
import path from 'node:path';
import { sealSnapshot } from '../src/domain/planning/draft-edits.js';
import { fileURLToPath } from 'node:url';
import { createNexusCore } from '../src/core/nexus-core.js';
import { readKnowledgeFolder } from '../src/infrastructure/knowledge/library-files.js';
import { sumaComposicion } from '../src/domain/knowledge/formulas.js';
import { validateActionEntry } from '../src/domain/actions/action-log-rules.js';
import { validatePersonalProfile } from '../src/domain/personal/personal-profile-contract.js';
import { addDaysIso, assertSafeDemoDir, createRng } from './demo-helpers.js';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export const DEMO40 = Object.freeze({
  historyStart: '2026-08-09', // domingo, semana 1
  weeks: 17, // termina el sábado 2026-12-05
  goalChangeWeek: 15,
  budgetWeeklyMinor: 120000,
  knowledgeDir: 'conocimiento-demo',
  // R3: una biblioteca por área de vida, en orden de carga (cada una puede usar las anteriores)
  libraries: Object.freeze([
    { slug: 'demo-general', dir: 'general', area: 'general', nombre: 'General (ficticia)', descripcion: 'Fuente ficticia y diccionario de unidades que usan las demás.' },
    { slug: 'demo-salud-fisica', dir: 'salud-fisica', area: 'health', nombre: 'Salud física (ficticia)', descripcion: 'Músculos, ejercicios, rutinas y reglas de entrenamiento inventadas.' },
    { slug: 'demo-nutricion', dir: 'nutricion', area: 'nutrition', nombre: 'Nutrición (ficticia)', descripcion: 'Alimentos, recetas, menú tipo, metas del cuerpo y reglas de nutrición inventadas.' },
    { slug: 'demo-agenda', dir: 'agenda', area: 'agenda', nombre: 'Agenda (ficticia)', descripcion: 'Reglas del armado de la semana, la noche, el aprendizaje y las inferencias.' },
  ]),
});

const DAY_NAMES = ['domingo', 'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado'];
const MEAL_TIMES = {
  desayuno: ['06:40', 20],
  colacion_manana: ['10:00', 10],
  comida: ['16:30', 30],
  colacion_tarde: ['17:40', 10],
  cena: ['20:30', 30],
};
const WEEKEND_MEAL_TIMES = { desayuno: ['08:30', 30] };

const P1_BAD_SLEEP_WEEKS = new Set([6, 13]);
const P2_MORNING_WEEKS_END = 8;
const P4_STALL_WEEKS = new Set([9, 10, 11]);
const P5_SHORT_PROTEIN_WEEKS = new Set([4, 5, 6, 7]);
const P6_OVER_BUDGET_WEEKS = new Set([10, 11]);
const P7_BROCCOLI_WEEKS = new Set([3, 5, 8]);
const P8_KNEE_WEEK = 12;
const P9_LATE_RENT = { due: '2026-10-05', paid: '2026-10-08' };
const P10_PARTY = { week: 16, day: 6, kcal: 1200 };
const P12_INFERENCE_WEEKS = [9, 10, 11, 12, 13]; // la 6.ª llega en la semana de prueba 2
const P12_KEPT_WEEK = 11;
const P14_NO_WEIGHT = { from: '2026-11-06', to: '2026-11-14' };

function time(date, hhmm, plusMinutes = 0) {
  const [h, m] = hhmm.split(':').map(Number);
  const total = h * 60 + m + plusMinutes;
  const hh = String(Math.floor(total / 60)).padStart(2, '0');
  const mm = String(total % 60).padStart(2, '0');
  return `${date}T${hh}:${mm}:00`;
}

// Peso "real" ficticio por día de la historia (P4, P13): baja, se estanca, baja y sube.
function weightTrendForDay(i) {
  if (i <= 55) return 82.0 - 2.5 * (i / 55);
  if (i <= 76) return 79.5;
  if (i <= 97) return 79.5 - 0.9 * ((i - 77) / 20);
  return 78.6 + 0.2 * ((i - 98) / 20);
}

function loadDemoLibraries() {
  const { archivos, erroresLectura } = readKnowledgeFolder(path.join(repoRoot, DEMO40.knowledgeDir));
  if (erroresLectura.length > 0) throw new Error(`No se pudo leer ${DEMO40.knowledgeDir}: ${erroresLectura[0].mensaje}`);
  loadDemoLibraries.archivos = archivos;
  const pieces = new Map();
  for (const { contenido } of archivos) {
    for (const list of Object.values(contenido)) {
      if (Array.isArray(list)) list.forEach((p) => p?.id && pieces.set(p.id, p));
    }
  }
  return pieces;
}

export function seedDemo40Database({
  dataDir = path.resolve(process.cwd(), 'data-demo40'),
  backupDir = path.resolve(process.cwd(), 'backups-demo40'),
  seed = 40,
  reset = true,
} = {}) {
  assertSafeDemoDir(dataDir);
  if (reset && fs.existsSync(dataDir)) fs.rmSync(dataDir, { recursive: true, force: true });
  fs.mkdirSync(dataDir, { recursive: true });
  fs.mkdirSync(backupDir, { recursive: true });

  const lib = loadDemoLibraries();
  const piece = (id) => {
    const p = lib.get(id);
    if (!p) throw new Error(`La biblioteca demo no tiene ${id}`);
    return p;
  };
  const alimentos = new Map([...lib.values()].filter((p) => p.tipo === 'alimento').map((p) => [p.id, p]));
  const mealTotals = (recetaId) => sumaComposicion({ ingredientes: piece(recetaId).ingredientes, alimentos });
  const semanaTipo = piece('semana.demo_5_comidas');

  const rng = createRng(seed);
  const historyEnd = addDaysIso(DEMO40.historyStart, DEMO40.weeks * 7 - 1);
  const nowFn = () => new Date(`${historyEnd}T22:00:00.000Z`);
  const core = createNexusCore({ dataDir, backupDir, nowFn });

  try {
    const db = core.persistenceService.getDatabase();
    const nowIso = nowFn().toISOString();

    // 0. Bibliotecas ficticias dentro de la base (tabla knowledge_pieces)
    // R3: una biblioteca por área; cada una se valida con las anteriores como contexto
    const libraryLoad = { nuevas: 0 };
    const contexto = [];
    for (const def of DEMO40.libraries) {
      const archivos = loadDemoLibraries.archivos.filter((a) => a.archivo.startsWith(`${def.dir}/`)).map((a) => ({ ...a, archivo: a.archivo.slice(def.dir.length + 1) }));
      const r = core.knowledgeLibraryService.loadLibrary({ library: def.slug, archivos, contexto });
      if (!r.ok) throw new Error(`La biblioteca demo "${def.slug}" no pasó la carga: ${r.errores[0]?.mensaje}`);
      libraryLoad.nuevas += r.nuevas;
      contexto.push(...archivos.map((a) => ({ ...a, archivo: `${def.dir}/${a.archivo}` })));
      const id = core.libraryCatalogService.catalog().find((l) => l.slug === def.slug).id;
      core.libraryCatalogService.setArea(id, def.area);
      db.prepare('UPDATE knowledge_libraries SET name = ?, description = ? WHERE id = ?').run(def.nombre, def.descripcion, id);
    }

    // 1. Perfil y datos personales (persona ficticia)
    // H-21: perfil con el contrato de la app (biometrics y workingHoursWindows);
    // lo demás son campos de planeación que el contrato conserva tal cual.
    const profile = {
      biometrics: { sex: 'male', birthDate: '1986-06-20', heightCm: 175, currentWeightKg: 82.0 },
      weeklyFoodBudgetMinor: DEMO40.budgetWeeklyMinor,
      employments: [{
        id: 'emp-1',
        type: 'fixed',
        title: 'Trabajo principal',
        workingHoursWindows: [1, 2, 3, 4, 5].map((dayOfWeek) => ({ dayOfWeek, startHour: 7, endHour: 16 })),
        income: { amount: 9000, frequency: 'biweekly' },
      }],
      sleep: { start: '23:00', end: '06:00' },
      // H-7: mismo formato que valida el perfil (name, amount en pesos, frequency, dueDayOfMonth)
      recurringCommitments: [
        { name: 'Renta', amount: 6000, frequency: 'monthly', dueDayOfMonth: 5 },
        { name: 'Internet', amount: 450, frequency: 'monthly', dueDayOfMonth: 20 },
      ],
      dailyLifeLevel: 'sedentario',
      trainingLevel: 'principiante',
      equipment: ['mancuerna', 'banco', 'barra_dominadas', 'banda'],
      allergies: [],
      // El atún lo dijo desde el inicio; el brócoli cocido Nexus debe aprenderlo (P7).
      dislikedFoods: ['alimento.atun_agua_lata'],
      dislikedRecipes: [],
      bodyGoalHistory: [
        { from: DEMO40.historyStart, profile: 'perfil.bajar_grasa_conservando_musculo' },
        { from: addDaysIso(DEMO40.historyStart, (DEMO40.goalChangeWeek - 1) * 7), profile: 'perfil.ganar_musculo' },
      ],
    };
    const saveProfileRow = () => validatePersonalProfile(profile) && db.prepare(`
      INSERT OR REPLACE INTO specialized_spaces_profile (id, profile_json, biometrics_updated_at, updated_at)
      VALUES ('default', ?, ?, ?)
    `).run(JSON.stringify(profile), `${DEMO40.historyStart}T12:00:00.000Z`, nowIso);
    saveProfileRow();

    // 2. Metas, proyecto, hábito y cuentas
    const goalCut = core.goalService.createGoal({
      name: 'Bajar grasa conservando músculo',
      description: 'De 82 kg a unos 79 kg sin perder fuerza',
      target_date: addDaysIso(DEMO40.historyStart, 98),
    });
    core.goalService.changeGoalStatus(goalCut.id, 'ACHIEVED', { reason: 'Cambio de meta en la semana 15: ahora ganar músculo (P13)' });
    const goalBulk = core.goalService.createGoal({
      name: 'Ganar músculo',
      description: 'Superávit pequeño y rutina de torso y pierna 4 días',
      target_date: addDaysIso(historyEnd, 120),
    });
    const goalSavings = core.goalService.createGoal({
      name: 'Fondo de ahorro CETES',
      description: 'Ahorro semanal de $500 en CETES',
      target_date: addDaysIso(historyEnd, 180),
    });
    // G-2: la regla de ahorro vive en el perfil, ligada a su meta
    profile.savingsRules = [
      { id: 'ahorro-cetes', name: 'Ahorro CETES', amount: 500, frequency: 'weekly', on: 'first_workday', goalId: goalSavings.id },
    ];
    saveProfileRow();
    // Fecha importante ficticia (G-5)
    const birthday = core.wellbeingService.createImportantDate({
      title: 'Cumpleaños de Sofía',
      category: 'birthday',
      month: 1,
      day: 12,
      year: 1990,
      related_person: 'amiga ficticia',
    });
    const project = core.projectService.createProject({
      name: 'Canción "Luna"',
      description: 'Producción musical: avance semanal de mezcla',
    });
    const mixTask = core.taskService.createTask({
      project_id: project.id,
      title: 'Mezcla — Canción Luna',
      // H-18: nombres de campo que guarda la app
      estimated_duration_minutes: 60,
      priority_id: 'prio_high',
    });
    const habit = core.habitService.createHabit({
      name: 'Lectura',
      description: '20 min en la noche',
      frequency: { type: 'DAILY' },
      // H-11: formato que guarda la app (la duración sale de la ventana)
      preferred_time_window: { start: '21:30', end: '21:50' },
    });
    const account = core.financialAccountService.createAccount({
      name: 'Cuenta principal (demo)',
      type: 'checking',
      currency: 'MXN',
      initial_balance_minor: 6000000,
    });
    const cetes = core.financialAccountService.createAccount({
      name: 'CETES (demo)',
      type: 'investment',
      currency: 'MXN',
      initial_balance_minor: 0,
    });

    // 3. Historia semana por semana
    const insertWeekPlan = db.prepare(`
      INSERT INTO week_plans (
        id, week_start, timezone, status, current_version, approved_version,
        approved_at, sealed_hash, sealed_snapshot_json, load_factor, load_reasons_json,
        created_at, updated_at
      ) VALUES (?, ?, 'America/Mexico_City', 'DRAFT', 1, 1, ?, ?, ?, 1.0, '[]', ?, ?)
    `);
    const insertItem = db.prepare(`
      INSERT INTO week_items (
        id, week_plan_id, version, kind, title, starts_at, ends_at, priority_tier, flexibility,
        source_area, source_entity_type, source_entity_id, source_app, details_json, explanation
      ) VALUES (?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'nexus_lunar', ?, ?)
    `);
    const insertReality = db.prepare(`
      INSERT INTO reality_entries (
        id, week_plan_id, item_id, occurred_on, status, actual_start, actual_minutes,
        reason, notes, details_json, origin, recorded_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'USER_DIRECT', ?)
    `);
    const insertCheckin = db.prepare(`
      INSERT INTO daily_checkins (
        date, sleep_hours, sleep_quality, mood, energy, stress, body_weight_kg,
        pain_notes, night_summary, morning_brief_json, origin, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, 'USER_DIRECT', ?)
    `);
    const insertAction = db.prepare(`
      INSERT INTO action_log (
        id, occurred_at, origin, inference_type, confidence, operation_type, entity_type,
        entity_id, summary, review_status, reviewed_at, evidence, undoable, undo_note
      ) VALUES (?, ?, 'INFERRED_LLM', 'exceso_comida', 0.6, 'reality.annotate', 'reality_entry', ?, ?, ?, ?, ?, 0, ?)
    `);

    const finance = []; // se registran al final con los servicios de la app
    const commitmentPayments = []; // pagos de compromisos fijos (H-7), se registran al final
    const stats = {
      sleepBad: [], moodBad: [],
      morningTotal: 0, morningMissed: 0, eveningTotal: 0, eveningDone: 0,
      mixPlanned: 0, mixActual: 0,
      weeklyWeights: {}, proteinByWeek: {}, kcalByWeek: {}, foodSpendByWeek: {},
      broccoliRejections: 0, kneeMissed: 0, kneeSessions: 0,
      readingWeekend: [0, 0], readingWeekday: [0, 0],
      inferences: 0, inferencesUndone: 0, longestNoWeight: 0,
    };
    let noWeightRun = 0;
    let exerciseCounter = 0;
    let readingCounter = 0;

    db.exec('BEGIN');
    try {
      for (let w = 1; w <= DEMO40.weeks; w += 1) {
        const weekStart = addDaysIso(DEMO40.historyStart, (w - 1) * 7);
        const planId = `demo40-semana-${String(w).padStart(2, '0')}-${weekStart}`;
        const approvedAt = `${addDaysIso(weekStart, -1)}T21:00:00`;
        const bulking = w >= DEMO40.goalChangeWeek;
        const rutinaSemanal = piece(bulking ? 'rutina.semana_torso_pierna' : 'rutina.semana_cuerpo_completo_aba');
        const items = [];
        let itemSeq = 0;
        const addItem = (date, kind, title, start, minutes, area, details, extra = {}) => {
          itemSeq += 1;
          const id = `${planId}-i${String(itemSeq).padStart(3, '0')}`;
          const it = {
            id, date, kind, title, starts_at: start, ends_at: start.replace(/T(\d\d):(\d\d)/, (_, h, m) => {
              const t = Number(h) * 60 + Number(m) + minutes;
              return `T${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
            }),
            priority: extra.priority ?? 'IMPORTANT', flexibility: extra.flexibility ?? 'FLEXIBLE',
            area, entityType: extra.entityType ?? null, entityId: extra.entityId ?? null,
            details, explanation: extra.explanation ?? '', minutes,
          };
          items.push(it);
          return it;
        };
        const realities = [];
        // details: lo que realmente pasó, estructurado (reality_entries.details_json, v23)
        const addReality = (item, date, status, { start = null, minutes = null, reason = null, notes = null, details = {} } = {}) => {
          realities.push({
            id: `real-${item ? item.id : `${planId}-extra-${realities.length}`}`,
            item: item?.id ?? null, date, status, start, minutes, reason, notes,
            details: JSON.stringify(details),
          });
        };
        stats.proteinByWeek[w] = 0;
        stats.kcalByWeek[w] = 0;

        for (let d = 0; d < 7; d += 1) {
          const date = addDaysIso(weekStart, d);
          const dayIndex = (w - 1) * 7 + d;
          const weekday = d >= 1 && d <= 5;
          const dayType = semanaTipo.asignacion[DAY_NAMES[d]];

          // Comidas (5 al día) según la semana tipo de la biblioteca demo
          for (const momento of semanaTipo.momentos) {
            let receta = semanaTipo.dias_tipo[dayType][momento];
            if (receta === 'receta.pollo_brocoli_cocido') {
              // En la historia, el brócoli solo se planeó los martes de las semanas de P7.
              receta = P7_BROCCOLI_WEEKS.has(w) && d === 2 ? receta : 'receta.lomo_cerdo_camote';
            }
            const [hhmm, minutes] = (!weekday && WEEKEND_MEAL_TIMES[momento]) || MEAL_TIMES[momento];
            const item = addItem(date, 'meal', piece(receta).nombre, time(date, hhmm), minutes, 'nutrition',
              { momento, receta, porcion: 1 }, { entityType: 'recipe', entityId: receta });
            const snack = momento.startsWith('colacion');
            let eaten = receta;
            if (snack && weekday && P5_SHORT_PROTEIN_WEEKS.has(w)) {
              addReality(item, date, 'missed_with_reason', { reason: 'Se me pasó la colación', details: { receta_real: null } });
              eaten = null;
            } else if (receta === 'receta.pollo_brocoli_cocido') {
              eaten = 'receta.pollo_arroz_calabacita';
              stats.broccoliRejections += 1;
              addReality(item, date, 'missed_with_reason', {
                reason: 'No me gusta el brócoli cocido; comí pollo con arroz',
                // Rechazo estructurado (N-5): la sesión nocturna lo cuenta para inferir "no me gusta"
                details: { receta_real: eaten, porcion: 1, rechazo: { receta: 'receta.pollo_brocoli_cocido', motivo: 'no_le_gusta' } },
              });
            } else {
              addReality(item, date, 'completed', { start: item.starts_at, minutes, details: { receta_real: receta, porcion: 1 } });
            }
            if (eaten) {
              const t = mealTotals(eaten);
              stats.proteinByWeek[w] += t.proteina_g;
              stats.kcalByWeek[w] += t.energia_kcal;
            }
          }

          // Ejercicio (P2: 05:30 en semanas 1–8, 18:00 después; P8: rodilla en la semana 12)
          const sesion = rutinaSemanal.sesiones.find((s) => s.dia === DAY_NAMES[d]);
          if (sesion) {
            const rutina = piece(sesion.rutina);
            const morning = w <= P2_MORNING_WEEKS_END;
            const start = time(date, morning ? '05:30' : '18:00');
            const item = addItem(date, 'exercise', rutina.nombre, start, rutina.consume.tiempo_min, 'health',
              { rutina: rutina.id, rutina_semanal: rutinaSemanal.id },
              { entityType: 'training_template', entityId: rutina.id, explanation: morning ? 'Bloque antes del trabajo' : 'Bloque después del trabajo' });
            exerciseCounter += 1;
            let done;
            let reason = null;
            if (w === P8_KNEE_WEEK) {
              done = false;
              reason = 'Dolor de rodilla';
              stats.kneeSessions += 1;
              stats.kneeMissed += 1;
            } else if (morning) {
              done = exerciseCounter % 4 === 0;
              reason = done ? null : 'Sin energía tan temprano';
              stats.morningTotal += 1;
              if (!done) stats.morningMissed += 1;
            } else {
              done = exerciseCounter % 7 !== 3;
              reason = done ? null : 'Se me complicó la tarde';
              stats.eveningTotal += 1;
              if (done) stats.eveningDone += 1;
            }
            if (done) addReality(item, date, 'completed', { start, minutes: rutina.consume.tiempo_min, details: { rutina: rutina.id } });
            else addReality(item, date, 'missed_with_reason', { reason });
          }

          // P3: Mezcla los jueves, planeada 60 min, real 96 min
          if (d === 4) {
            const item = addItem(date, 'project_work', 'Mezcla — Canción Luna', time(date, '19:15'), 60, 'creative',
              { proyecto: project.id }, { entityType: 'personal_task', entityId: mixTask.id, explanation: 'Avance semanal de mezcla' });
            addReality(item, date, 'completed', { start: item.starts_at, minutes: 96 });
            stats.mixPlanned += 60;
            stats.mixActual += 96;
          }

          // P11: lectura diaria; se cumple en fin de semana y casi nunca entre semana
          {
            const item = addItem(date, 'habit', 'Lectura', time(date, '21:30'), 20, 'learning', { habito: habit.id },
              { priority: 'COMPLEMENTARY', entityType: 'habit', entityId: habit.id });
            readingCounter += 1;
            const done = weekday ? readingCounter % 5 === 0 : readingCounter % 10 !== 0;
            const bucket = weekday ? stats.readingWeekday : stats.readingWeekend;
            bucket[1] += 1;
            if (done) {
              bucket[0] += 1;
              addReality(item, date, 'completed', { start: item.starts_at, minutes: 20 });
            } else {
              addReality(item, date, 'missed_with_reason', { reason: weekday ? 'Llegué cansado' : 'Salí con amigos' });
            }
          }

          // Ahorro CETES los lunes
          if (d === 1) {
            const item = addItem(date, 'saving', 'Ahorro CETES $500', time(date, '21:00'), 10, 'finance', { monto_centavos: 50000 },
              { entityType: 'goal', entityId: goalSavings.id });
            addReality(item, date, 'completed', { start: item.starts_at, minutes: 10 });
            finance.push({ kind: 'transfer', amount: 500, date, description: 'Ahorro semanal CETES' });
          }

          // Súper los sábados (P6: semanas 10 y 11 se pasa 25 % del presupuesto)
          if (d === 6) {
            const item = addItem(date, 'errand', 'Súper de la semana', time(date, '10:00'), 60, 'nutrition', {});
            addReality(item, date, 'completed', { start: item.starts_at, minutes: 70 });
            const amount = P6_OVER_BUDGET_WEEKS.has(w) ? 1500 : 1000 + Math.round(rng() * 100);
            stats.foodSpendByWeek[w] = amount * 100;
            finance.push({ kind: 'expense', amount, date, category: 'comida', description: 'Súper de la semana' });
          }

          // Pagos fijos (P9: la renta de octubre se pagó el 8, no el 5)
          for (const [dayOfMonth, title, amount] of [[5, 'Pagar renta', 6000], [20, 'Pagar internet', 450]]) {
            if (Number(date.slice(8, 10)) !== dayOfMonth) continue;
            const item = addItem(date, 'payment', title, time(date, '21:10'), 10, 'finance', { monto_centavos: amount * 100 },
              { priority: 'ESSENTIAL', flexibility: 'FIXED' });
            const late = date === P9_LATE_RENT.due;
            const paidOn = late ? P9_LATE_RENT.paid : date;
            if (late) addReality(item, paidOn, 'off_schedule', { start: time(paidOn, '21:10'), minutes: 10, reason: 'Se me olvidó el día 5' });
            else addReality(item, date, 'completed', { start: item.starts_at, minutes: 10 });
            finance.push({ kind: 'expense', amount, date: paidOn, category: title === 'Pagar renta' ? 'renta' : 'servicios', description: title });
            // H-7: además del gasto, el pago queda registrado como pago del compromiso, con su fecha real
            commitmentPayments.push({ commitmentName: title === 'Pagar renta' ? 'Renta' : 'Internet', amount, paidAt: `${paidOn}T21:10:00.000Z`, periodKey: date.slice(0, 7) });
          }

          // P10: festejo fuera de plan
          if (w === P10_PARTY.week && d === P10_PARTY.day) {
            addReality(null, date, 'off_schedule', {
              reason: 'Festejo de cumpleaños de un amigo',
              notes: 'Tacos, pastel y refresco',
              details: { tipo: 'comida_fuera_de_plan', energia_kcal_estimada: P10_PARTY.kcal, estimada: true },
            });
            stats.kcalByWeek[w] += P10_PARTY.kcal;
          }

          // Check-in diario (P1 sueño, P8 rodilla, P14 días sin pesarse)
          const bad = P1_BAD_SLEEP_WEEKS.has(w);
          const sleepHours = Number((bad ? 5.1 + rng() * 0.5 : 6.8 + rng() * 0.8).toFixed(1));
          const noWeight = date >= P14_NO_WEIGHT.from && date <= P14_NO_WEIGHT.to;
          const weight = noWeight ? null : Number((weightTrendForDay(dayIndex) + (rng() - 0.5) * 0.6).toFixed(1));
          noWeightRun = noWeight ? noWeightRun + 1 : 0;
          stats.longestNoWeight = Math.max(stats.longestNoWeight, noWeightRun);
          if (weight !== null) (stats.weeklyWeights[w] ??= []).push(weight);
          if (bad) {
            stats.sleepBad.push(sleepHours);
            stats.moodBad.push(2);
          }
          insertCheckin.run(
            date, sleepHours, bad ? 2 : 4, bad ? 2 : 4, bad ? 2 : 4, bad ? 4 : 2, weight,
            w === P8_KNEE_WEEK ? 'Dolor de rodilla derecha al bajar escaleras' : null,
            bad ? 'Semana pesada, poco descanso' : 'Día estable',
            `${date}T22:30:00`
          );
        }

        // Plan semanal cerrado con sus bloques y su realidad
        // H-31: el sello usa el mismo formato que la app (sealSnapshot), así el diagnóstico lo puede verificar
        const { json: snapshot, hash } = sealSnapshot({
          weekStart,
          version: 1,
          items: items.map((i) => ({
            id: i.id, kind: i.kind, title: i.title, starts_at: i.starts_at, ends_at: i.ends_at,
            priority_tier: i.priority, flexibility: i.flexibility, details: i.details ?? {},
          })),
          deliverables: {},
        });
        insertWeekPlan.run(planId, weekStart, approvedAt, hash, snapshot, approvedAt, `${addDaysIso(weekStart, 6)}T23:00:00`);
        for (const i of items) {
          insertItem.run(i.id, planId, i.kind, i.title, i.starts_at, i.ends_at, i.priority, i.flexibility,
            i.area, i.entityType, i.entityId, JSON.stringify(i.details), i.explanation);
        }
        // v25: se cierra después de guardar sus bloques (lo sellado ya no se toca)
        db.prepare("UPDATE week_plans SET status = 'CLOSED' WHERE id = ?").run(planId);
        for (const r of realities) {
          insertReality.run(r.id, planId, r.item, r.date, r.status, r.start, r.minutes, r.reason, r.notes, r.details, `${r.date}T22:15:00`);
        }

        // P12: inferencia "se pasó en la cena" del viernes; casi siempre deshecha
        if (P12_INFERENCE_WEEKS.includes(w)) {
          const friday = addDaysIso(weekStart, 5);
          const cena = realities.find((r) => r.date === friday && items.find((i) => i.id === r.item)?.details.momento === 'cena');
          const kept = w === P12_KEPT_WEEK;
          // Historia sembrada: se escribe directo, pero con las reglas de la bitácora (paso 8)
          const entry = {
            origin: 'INFERRED_LLM', inference_type: 'exceso_comida', confidence: 0.6, operation_type: 'reality.annotate',
            entity_type: 'reality_entry', summary: 'Se infiere que se pasó en la cena', review_status: kept ? 'KEPT' : 'UNDONE',
          };
          const problems = validateActionEntry(entry);
          if (problems.length > 0) throw new Error(`Inferencia P12 inválida: ${problems.join(' ')}`);
          insertAction.run(`demo40-inferencia-${w}`, `${friday}T22:20:00`, cena.id, entry.summary,
            entry.review_status, `${addDaysIso(friday, 1)}T09:00:00`, '"Cené de más" (conversación ficticia)',
            'Historia sembrada: sin foto de antes y después.');
          stats.inferences += 1;
          if (!kept) stats.inferencesUndone += 1;
        }
      }
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    // 4. Movimientos de dinero con los servicios de la app
    for (const p of commitmentPayments) core.specializedSpacesService.recordCommitmentPayment(p);
    for (const f of finance) {
      const occurred_at = `${f.date}T21:00:00.000Z`;
      if (f.kind === 'transfer') {
        core.financialTransactionService.recordTransfer({
          account_id: account.id, counterparty_account_id: cetes.id, amount: f.amount, occurred_at,
          category: 'ahorro', description: f.description,
        });
      } else {
        core.financialTransactionService.recordExpense({
          account_id: account.id, amount: f.amount, occurred_at, category: f.category, description: f.description,
        });
      }
    }

    // 5. Resumen de los patrones sembrados (lo que la prueba debe encontrar)
    const avg = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
    const r2 = (n) => Number(n.toFixed(2));
    const weekAvgWeight = (w) => avg(stats.weeklyWeights[w]);
    const dailyProtein = (weeks) => avg(weeks.map((w) => stats.proteinByWeek[w] / 7));
    const allWeeks = Array.from({ length: DEMO40.weeks }, (_, i) => i + 1);
    const proteinOther = allWeeks.filter((w) => !P5_SHORT_PROTEIN_WEEKS.has(w));
    const stallWeights = [...P4_STALL_WEEKS].map(weekAvgWeight);

    return {
      dataDir,
      seed,
      historyStart: DEMO40.historyStart,
      historyEnd,
      weeksCreated: DEMO40.weeks,
      knowledgePiecesLoaded: libraryLoad.nuevas,
      ids: { goalCut: goalCut.id, goalBulk: goalBulk.id, goalSavings: goalSavings.id, project: project.id, habit: habit.id, birthday: birthday.id },
      commitmentPaymentsRecorded: commitmentPayments.length,
      patterns: {
        P1_badSleepAvgHours: r2(avg(stats.sleepBad)),
        P1_badSleepAvgMood: r2(avg(stats.moodBad)),
        P2_morningMissRate: r2(stats.morningMissed / stats.morningTotal),
        P2_eveningDoneRate: r2(stats.eveningDone / stats.eveningTotal),
        P3_mixRatio: r2(stats.mixActual / stats.mixPlanned),
        P4_stallWeightSpreadKg: r2(Math.max(...stallWeights) - Math.min(...stallWeights)),
        P4_stallAvgKcalPerDay: r2(avg([...P4_STALL_WEEKS].map((w) => stats.kcalByWeek[w] / 7))),
        P5_proteinRatio: r2(dailyProtein([...P5_SHORT_PROTEIN_WEEKS]) / dailyProtein(proteinOther)),
        P6_overBudgetRatio: r2(avg([...P6_OVER_BUDGET_WEEKS].map((w) => stats.foodSpendByWeek[w])) / DEMO40.budgetWeeklyMinor),
        P7_broccoliRejections: stats.broccoliRejections,
        P8_kneeSessionsMissed: `${stats.kneeMissed}/${stats.kneeSessions}`,
        P9_rentDaysLate: 3,
        P10_partyKcal: P10_PARTY.kcal,
        P11_readingWeekendRate: r2(stats.readingWeekend[0] / stats.readingWeekend[1]),
        P11_readingWeekdayRate: r2(stats.readingWeekday[0] / stats.readingWeekday[1]),
        P12_inferencesUndone: `${stats.inferencesUndone}/${stats.inferences}`,
        P13_goalChangeDate: profile.bodyGoalHistory[1].from,
        P14_longestDaysWithoutWeight: stats.longestNoWeight,
        weightStartKg: r2(weekAvgWeight(1)),
        weightEndKg: r2(weekAvgWeight(DEMO40.weeks)),
      },
    };
  } finally {
    core.shutdown();
  }
}

// O-54 (2026-12-12): opciones estrictas. Una opción desconocida (o --help) ya
// no borra ni regenera nada: muestra la ayuda y termina.
const AYUDA = `Uso: npm run seed:demo40 -- [opciones]

Crea la persona ficticia Demo 40 en una carpeta de datos de prueba.
BORRA esa carpeta antes de crearla (salvo con --no-reset).

  --dir=RUTA     carpeta de datos (por omisión: NEXUS_LUNAR_DATA_DIR o ./data-demo40)
  --seed=N       semilla de los datos al azar (por omisión 40)
  --no-reset     no borra la carpeta antes
  --help         muestra esta ayuda sin tocar nada

Nunca escribe en ./data, ./data/db ni ./data/real.`;

export function parseSeedArgs(args = [], env = {}) {
  const out = { seed: 40, reset: true, dataDir: env.NEXUS_LUNAR_DATA_DIR || null, help: false };
  for (const a of args) {
    if (a === '--help' || a === '-h') out.help = true;
    else if (a === '--no-reset') out.reset = false;
    else if (a.startsWith('--seed=') && Number.isInteger(Number(a.slice(7)))) out.seed = Number(a.slice(7));
    else if (a.startsWith('--dir=') && a.length > 6) out.dataDir = a.slice(6);
    else return { ...out, error: `Opción desconocida: ${a}` };
  }
  return out;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const opts = parseSeedArgs(process.argv.slice(2), process.env);
  if (opts.help || opts.error) {
    if (opts.error) console.error(opts.error);
    console.log(AYUDA);
    process.exit(opts.error ? 2 : 0);
  }
  const dataDir = opts.dataDir ? path.resolve(opts.dataDir) : undefined;
  const result = seedDemo40Database({ seed: opts.seed, reset: opts.reset, ...(dataDir ? { dataDir, backupDir: path.join(dataDir, 'backups') } : {}) });
  console.log(JSON.stringify(result, null, 2));
}
