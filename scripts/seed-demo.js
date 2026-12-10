import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { createNexusCore } from '../src/core/nexus-core.js';
import { validatePersonalProfile } from '../src/domain/personal/personal-profile-contract.js';

export function createRng(seed = 42) {
  let state = (Number(seed) >>> 0) || 42;
  return function next() {
    state |= 0;
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function addDaysIso(dateStr, days) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
  const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

export function assertSafeDemoDir(dataDir) {
  const resolved = path.resolve(dataDir);
  const repoRoot = path.resolve(process.cwd());
  const forbidden = [
    path.join(repoRoot, 'data'),
    path.join(repoRoot, 'data', 'real'),
    path.join(repoRoot, 'data', 'db'),
  ];
  if (forbidden.includes(resolved)) {
    throw new Error(`Ruta insegura para seed-demo: ${resolved}. Usa data-demo o un directorio temporal.`);
  }
}

export function seedDemoDatabase({
  dataDir = path.resolve(process.cwd(), 'data-demo'),
  backupDir = path.resolve(process.cwd(), 'backups-demo'),
  seed = 42,
  reset = true,
  referenceSunday = '2026-12-06',
} = {}) {
  assertSafeDemoDir(dataDir);
  if (reset && fs.existsSync(dataDir)) {
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
  fs.mkdirSync(dataDir, { recursive: true });
  fs.mkdirSync(backupDir, { recursive: true });

  const rng = createRng(seed);
  const core = createNexusCore({ dataDir, backupDir });

  try {
    const db = core.persistenceService.getDatabase();
    const nowIso = `${referenceSunday}T12:00:00.000Z`;

    // 1. Perfil base (persona ficticia)
    // H-21 y H-7: perfil con el contrato de la app (biometrics, workingHoursWindows,
    // pagos con amount en pesos, frequency y dueDayOfMonth)
    const profilePayload = {
      biometrics: { sex: 'male', birthDate: '1990-03-14', heightCm: 175, currentWeightKg: 78 },
      weeklyFoodBudgetMinor: 120000,
      employments: [{
        id: 'emp-1',
        type: 'fixed',
        title: 'Trabajo principal',
        workingHoursWindows: [1, 2, 3, 4, 5].map((dayOfWeek) => ({ dayOfWeek, startHour: 7, endHour: 16 })),
        income: { amount: 9000, frequency: 'biweekly' },
      }],
      sleep: { start: '23:00', end: '06:00' },
      recurringCommitments: [
        { id: 'rec-renta', name: 'Renta', amount: 6000, frequency: 'monthly', dueDayOfMonth: 5 },
        { id: 'rec-internet', name: 'Internet', amount: 450, frequency: 'monthly', dueDayOfMonth: 20 },
      ],
    };
    validatePersonalProfile(profilePayload);
    db.prepare(`
      INSERT OR REPLACE INTO specialized_spaces_profile (id, profile_json, biometrics_updated_at, updated_at)
      VALUES ('default', ?, ?, ?)
    `).run(JSON.stringify(profilePayload), nowIso, nowIso);

    // 2. Metas (recomp + ahorro CETES)
    const goalRecomp = core.goalService.createGoal({
      name: 'Mantener 75 kg y ganar músculo',
      description: 'Recomposición corporal con entrenamiento de fuerza y proteína adecuada',
      target_date: addDaysIso(referenceSunday, 90),
      resourceImpact: {
        body: { type: 'recomp', targetKg: 75 },
        time: { weeklyHoursRequired: 4 },
      },
    });
    const goalSavings = core.goalService.createGoal({
      name: 'Fondo de ahorro CETES',
      description: 'Ahorro semanal constante en CETES',
      target_date: addDaysIso(referenceSunday, 180),
      resourceImpact: {
        financial: { periodicContribution: 500, frequency: 'weekly', instrument: 'CETES' },
      },
    });

    // 3. Proyectos y tareas
    const projSong = core.projectService.createProject({
      name: 'Canción "Luna"',
      description: 'Producción musical semanal (4 h/semana)',
      goal_id: goalRecomp?.id ?? null,
    });
    for (const [idx, taskTitle] of ['Letra', 'Maqueta', 'Mezcla'].entries()) {
      core.taskService.createTask({
        project_id: projSong.id,
        title: `${taskTitle} — Canción Luna`,
        // H-18: nombres de campo que guarda la app
        estimated_duration_minutes: 60,
        priority_id: idx === 2 ? 'prio_high' : 'prio_medium',
      });
    }
    core.projectService.createProject({
      name: 'Curso C++',
      description: 'Aprendizaje técnico (3 h/semana)',
    });

    // 4. Hábito diario de lectura
    core.habitService.createHabit({
      name: 'Lectura',
      description: '20 min diarios en la noche',
      frequency: { type: 'DAILY' },
      // H-11: formato que guarda la app (la duración sale de la ventana)
      preferred_time_window: { start: '21:30', end: '21:50' },
    });

    // 5. Finanzas: cuenta + compromisos recurrentes
    const account = core.financialAccountService.createAccount({
      name: 'Cuenta Principal MXN',
      type: 'checking',
      currency: 'MXN',
      initial_balance_minor: 1500000,
    });
    core.financialCommitmentService?.createCommitment?.({
      account_id: account.id,
      title: 'Renta',
      amount_minor: 600000,
      due_day: 5,
      frequency: 'monthly',
    });
    core.financialCommitmentService?.createCommitment?.({
      account_id: account.id,
      title: 'Internet',
      amount_minor: 45000,
      due_day: 20,
      frequency: 'monthly',
    });

    // 6. Fecha importante: Cumpleaños de mamá
    core.importantDatesService?.createDate?.({
      title: 'Cumpleaños de mamá',
      category: 'birthday',
      month: 1,
      day: 10,
      recurrence: 'ANNUAL',
      related_person: 'Mamá',
    });

    // 7. Generar 4 semanas pasadas cerradas con 3 patrones deterministas
    const insertWeekPlan = db.prepare(`
      INSERT INTO week_plans (
        id, week_start, timezone, status, current_version, approved_version,
        approved_at, sealed_hash, sealed_snapshot_json, load_factor, load_reasons_json,
        created_at, updated_at
      ) VALUES (?, ?, 'America/Mexico_City', 'DRAFT', 1, 1, ?, ?, ?, 1.0, '[]', ?, ?)
    `);
    const insertWeekItem = db.prepare(`
      INSERT INTO week_items (
        id, week_plan_id, version, kind, title, starts_at, ends_at,
        priority_tier, flexibility, source_area, source_entity_type, source_entity_id,
        source_app, details_json, explanation
      ) VALUES (?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'nexus_lunar', '{}', ?)
    `);
    const insertReality = db.prepare(`
      INSERT INTO reality_entries (
        id, week_plan_id, item_id, occurred_on, status, actual_start,
        actual_minutes, reason, notes, origin, recorded_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, 'USER_DIRECT', ?)
    `);
    const insertCheckin = db.prepare(`
      INSERT INTO daily_checkins (
        date, sleep_hours, sleep_quality, mood, energy, stress,
        body_weight_kg, pain_notes, night_summary, morning_brief_json,
        origin, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?, NULL, 'USER_DIRECT', ?)
    `);

    let week3SleepSum = 0;
    let week3MoodSum = 0;
    let morningExTotal = 0;
    let morningExMissed = 0;
    let mezclaPlannedSum = 0;
    let mezclaActualSum = 0;

    for (let w = 1; w <= 4; w += 1) {
      const weekStart = addDaysIso(referenceSunday, -7 * (5 - w));
      const planId = `demo-week-${w}-${weekStart}`;
      const approvedAt = `${addDaysIso(weekStart, -1)}T21:00:00.000Z`;
      const hash = createHash('sha256').update(`${planId}:${seed}`).digest('hex');

      insertWeekPlan.run(
        planId,
        weekStart,
        approvedAt,
        hash,
        JSON.stringify({ week: w, weekStart, seed }),
        approvedAt,
        approvedAt
      );

      for (let d = 0; d < 7; d += 1) {
        const dayDate = addDaysIso(weekStart, d);

        // Patrón 1: Semana 3 con sueño < 6h y ánimo 2/5
        const isWeek3 = w === 3;
        const sleepHours = isWeek3 ? Number((5.1 + rng() * 0.5).toFixed(1)) : Number((7.0 + rng() * 0.6).toFixed(1));
        const sleepQuality = isWeek3 ? 2 : 4;
        const mood = isWeek3 ? 2 : 4;
        const energy = isWeek3 ? 2 : 4;
        const stress = isWeek3 ? 4 : 2;
        const weight = Number((78.0 - (w - 1) * 0.2).toFixed(1));

        if (isWeek3) {
          week3SleepSum += sleepHours;
          week3MoodSum += mood;
        }

        insertCheckin.run(
          dayDate,
          sleepHours,
          sleepQuality,
          mood,
          energy,
          stress,
          weight,
          isWeek3 ? 'Semana pesada, poco descanso' : 'Día estable',
          `${dayDate}T22:30:00.000Z`
        );

        // Patrón 2: Ejercicio 06:30 en L, Mi, V (d = 1, 3, 5) fallado >= 70%
        if (d === 1 || d === 3 || d === 5) {
          const exId = `${planId}-ex-am-${d}`;
          insertWeekItem.run(
            exId,
            planId,
            'exercise',
            'Entrenamiento fuerza 06:30',
            `${dayDate}T06:30:00`,
            `${dayDate}T07:00:00`,
            'IMPORTANT',
            'FLEXIBLE',
            'health',
            'exercise',
            'ex-am',
            'Bloque matutino antes del trabajo'
          );
          morningExTotal += 1;
          const missed = morningExTotal % 4 !== 0; // 9 de 12 = 75%
          if (missed) morningExMissed += 1;
          insertReality.run(
            `real-${exId}`,
            planId,
            exId,
            dayDate,
            missed ? 'missed' : 'completed',
            missed ? null : `${dayDate}T06:30:00`,
            missed ? 0 : 30,
            missed ? 'Sin energía tan temprano' : null,
            `${dayDate}T22:15:00.000Z`
          );
        }

        // Ejercicio sábado 17:00 cumplido
        if (d === 6) {
          const exPmId = `${planId}-ex-pm-${d}`;
          insertWeekItem.run(
            exPmId,
            planId,
            'exercise',
            'Entrenamiento fuerza tarde',
            `${dayDate}T17:00:00`,
            `${dayDate}T17:50:00`,
            'IMPORTANT',
            'FLEXIBLE',
            'health',
            'exercise',
            'ex-pm',
            'Bloque vespertino de sábado'
          );
          insertReality.run(
            `real-${exPmId}`,
            planId,
            exPmId,
            dayDate,
            'completed',
            `${dayDate}T17:00:00`,
            50,
            null,
            `${dayDate}T22:15:00.000Z`
          );
        }

        // Patrón 3: Tareas "Mezcla — Canción Luna" (jueves d = 4) planeadas 60 min, reales 96 min (1.6x)
        if (d === 4) {
          const mixId = `${planId}-mix-${d}`;
          insertWeekItem.run(
            mixId,
            planId,
            'project_work',
            'Mezcla — Canción Luna',
            `${dayDate}T18:00:00`,
            `${dayDate}T19:00:00`,
            'IMPORTANT',
            'FLEXIBLE',
            'creative',
            'personal_project',
            projSong.id,
            'Avance semanal de mezcla'
          );
          mezclaPlannedSum += 60;
          mezclaActualSum += 96;
          insertReality.run(
            `real-${mixId}`,
            planId,
            mixId,
            dayDate,
            'completed',
            `${dayDate}T18:00:00`,
            96,
            null,
            `${dayDate}T22:20:00.000Z`
          );
        }
      }
    }
    // v25: el plan se cierra después de guardar sus bloques (lo sellado ya no se toca)
    db.prepare("UPDATE week_plans SET status = 'CLOSED' WHERE status = 'DRAFT'").run();

    return {
      dataDir,
      seed,
      weeksCreated: 4,
      goalIds: { recomp: goalRecomp?.id ?? null, savings: goalSavings?.id ?? null },
      patterns: {
        week3AvgSleep: Number((week3SleepSum / 7).toFixed(2)),
        week3AvgMood: Number((week3MoodSum / 7).toFixed(2)),
        morningExerciseMissRate: Number((morningExMissed / morningExTotal).toFixed(2)),
        mezclaDurationRatio: Number((mezclaActualSum / mezclaPlannedSum).toFixed(2)),
      },
    };
  } finally {
    core.shutdown();
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = process.argv.slice(2);
  const reset = args.includes('--reset') || !args.includes('--no-reset');
  const seedArg = args.find((a) => a.startsWith('--seed='));
  const seed = seedArg ? Number(seedArg.split('=')[1]) : 42;
  const result = seedDemoDatabase({ seed, reset });
  console.log(JSON.stringify(result, null, 2));
}
