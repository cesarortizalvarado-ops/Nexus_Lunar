import { addDays } from '../../shared/clock.js';
import { STANDARD_EXERCISES } from '../../domain/knowledge/exercise-library-contract.js';

const STRESS_DOC_KEYWORDS_RE = /(estr[eé]s|ansied|respiraci[oó]n|relajaci[oó]n|movilidad|estiramiento|calma|descanso|sue[nñ]o)/i;
const ANT_EXPENSE_UNIT_THRESHOLD = 200;
const ANT_EXPENSE_MIN_CATEGORY_COUNT = 3;
const ANT_EXPENSE_MIN_TOTAL = 600;

function round2(value) {
  return Number(Number(value).toFixed(2));
}

export function createProactiveReadinessService({
  specializedSpacesService,
  libraryStats = () => ({ recipesCount: 0 }),
  goalService,
  financialAccountService,
  financialTransactionService,
  wellbeingService,
  knowledgeDocumentService,
  habitService = null,
  memoryService = null,
  persistenceService = null,
  clock,
}) {
  const todayDate = () => (clock ? clock.todayDate() : new Date().toISOString().slice(0, 10));

  function evaluateStressDetector(refDate) {
    const fromDate = addDays(refDate, -2);
    const recentMoods = wellbeingService.listMoodEntries({ from: fromDate, to: refDate }) || [];
    if (recentMoods.length === 0) {
      return {
        hasData: false,
        detected: false,
        maxStressLevel: null,
        latestEntryDate: null,
        triggers: [],
        recommendedExercises: [],
        recommendedDocs: [],
        message: 'Sin registros emocionales recientes para evaluar estrés.',
      };
    }

    const stressedEntries = recentMoods.filter(
      (m) => Number(m.stress_level) >= 4 || m.mood_label === 'stressed' || m.mood_label === 'anxious'
    );
    if (stressedEntries.length === 0) {
      const maxStress = Math.max(...recentMoods.map((m) => Number(m.stress_level || 0)));
      return {
        hasData: true,
        detected: false,
        maxStressLevel: maxStress,
        latestEntryDate: recentMoods[recentMoods.length - 1]?.entry_date ?? null,
        triggers: [],
        recommendedExercises: [],
        recommendedDocs: [],
        message: 'Niveles de estrés recientes dentro de rango estable.',
      };
    }

    const latest = stressedEntries[stressedEntries.length - 1];
    const maxStressLevel = Math.max(...stressedEntries.map((m) => Number(m.stress_level || 0)));
    const triggers = [...new Set(stressedEntries.flatMap((m) => (Array.isArray(m.triggers) ? m.triggers : [])))];

    const recommendedExercises = STANDARD_EXERCISES.filter((ex) =>
      ['ex-mobility-stretch', 'ex-walk-brisk'].includes(ex.id)
    ).map((ex) => ({
      id: ex.id,
      name: ex.name,
      category: ex.category,
      defaultDurationMinutes: ex.defaultDurationMinutes,
      mets: ex.mets,
    }));

    const activeDocs = knowledgeDocumentService.searchDocuments({ status: 'ACTIVE', limit: 100 }) || [];
    const recommendedDocs = activeDocs
      .filter((doc) => {
        const haystack = `${doc.title || ''} ${doc.description || ''} ${doc.content || ''}`;
        return STRESS_DOC_KEYWORDS_RE.test(haystack);
      })
      .slice(0, 5)
      .map((doc) => ({
        id: doc.id,
        title: doc.title,
        library_id: doc.library_id,
        description: doc.description || '',
      }));

    return {
      hasData: true,
      detected: true,
      maxStressLevel,
      latestEntryDate: latest.entry_date,
      triggers,
      recommendedExercises,
      recommendedDocs,
      message: `Estrés elevado detectado (${maxStressLevel}/5 el ${latest.entry_date}). Se recomiendan ejercicios de descarga (${recommendedExercises.map((e) => e.name).join(', ')}).`,
    };
  }

  function evaluateAntExpenseDetector(refDate) {
    const fromDate = addDays(refDate, -29);
    const allExpenses = (financialTransactionService.listTransactions({
      transaction_type: 'EXPENSE',
      from: fromDate,
      to: `${refDate}T23:59:59.999Z`,
    }) || []).filter((tx) => tx.status === 'POSTED');

    if (allExpenses.length === 0) {
      return {
        hasData: false,
        detected: false,
        totalMonthlyLeak: 0,
        annualizedLeak: 0,
        categories: [],
        message: 'Sin gastos registrados en los últimos 30 días.',
      };
    }

    const microExpenses = allExpenses.filter(
      (tx) => Number(tx.amount) > 0 && Number(tx.amount) <= ANT_EXPENSE_UNIT_THRESHOLD
    );

    const byCategory = new Map();
    for (const tx of microExpenses) {
      const cat = String(tx.category || 'general').trim().toLowerCase() || 'general';
      const current = byCategory.get(cat) ?? { category: cat, count: 0, total: 0 };
      current.count += 1;
      current.total = round2(current.total + Number(tx.amount));
      byCategory.set(cat, current);
    }

    const flaggedCategories = [...byCategory.values()]
      .filter((c) => c.count >= ANT_EXPENSE_MIN_CATEGORY_COUNT || c.total >= ANT_EXPENSE_MIN_TOTAL)
      .map((c) => ({
        ...c,
        avgAmount: round2(c.total / c.count),
      }))
      .sort((a, b) => b.total - a.total);

    const microGlobalTotal = round2(microExpenses.reduce((acc, tx) => acc + Number(tx.amount), 0));
    const globalFallbackTriggered =
      flaggedCategories.length === 0 && microExpenses.length >= 4 && microGlobalTotal >= ANT_EXPENSE_MIN_TOTAL;

    const categories = globalFallbackTriggered
      ? [...byCategory.values()]
          .map((c) => ({ ...c, avgAmount: round2(c.total / c.count) }))
          .sort((a, b) => b.total - a.total)
      : flaggedCategories;

    const detected = categories.length > 0;
    const totalMonthlyLeak = detected ? round2(categories.reduce((acc, c) => acc + c.total, 0)) : 0;
    const annualizedLeak = round2(totalMonthlyLeak * 12);

    return {
      hasData: true,
      detected,
      totalMonthlyLeak,
      annualizedLeak,
      categories,
      message: detected
        ? `Fuga de dinero / gastos hormiga detectados: $${totalMonthlyLeak} en 30 días ($${annualizedLeak}/año proyectado) en ${categories.map((c) => `${c.category} (${c.count}x)`).join(', ')}.`
        : 'Sin fugas significativas por gastos hormiga en los últimos 30 días.',
    };
  }

  function evaluateSleepDetector(refDate) {
    if (!memoryService?.searchMemory) {
      return { hasData: false, detected: false, avgHours: null, nightsCount: 0, message: 'Sin registros recientes de sueño.' };
    }
    const minDate = addDays(refDate, -6);
    const byOrigin = memoryService.searchMemory({ origin: 'MORNING_SLEEP', limit: 150 }) || [];
    const byText = memoryService.searchMemory({ q: 'Sueño', limit: 100 }) || [];
    const seenIds = new Set();
    const records = [...byOrigin, ...byText].filter((m) => {
      if (seenIds.has(m.id)) return false;
      seenIds.add(m.id);
      return m.context?.origin === 'MORNING_SLEEP' || /^sue[nñ]o\b/i.test(String(m.summary || ''));
    });
    const parsed = [];
    for (const r of records) {
      const dateMatch = String(r.context?.date || r.summary || r.content || r.recorded_at || '').match(/\b(\d{4}-\d{2}-\d{2})\b/);
      const entryDate = dateMatch ? dateMatch[1] : null;
      if (!entryDate || entryDate < minDate || entryDate > refDate) continue;
      let hrs = Number.isFinite(Number(r.context?.sleepHours)) ? Number(r.context.sleepHours) : null;
      if (hrs === null) {
        const hMatch = String(`${r.summary || ''} ${r.content || ''}`).match(/(\d+(?:\.\d+)?)\s*h(?:oras?)?\b/i);
        if (hMatch) hrs = Number(hMatch[1]);
      }
      if (hrs !== null && hrs > 0 && hrs <= 24) {
        parsed.push({ date: entryDate, hours: hrs });
      }
    }
    if (parsed.length < 2) {
      return {
        hasData: parsed.length > 0,
        detected: false,
        avgHours: parsed.length === 1 ? round2(parsed[0].hours) : null,
        nightsCount: parsed.length,
        message: parsed.length === 0 ? 'Sin registros recientes de sueño.' : 'Solo 1 noche registrada; registra al menos 2 noches para evaluar promedio.',
      };
    }
    const avgHours = round2(parsed.reduce((acc, p) => acc + p.hours, 0) / parsed.length);
    const detected = avgHours < 6;
    return {
      hasData: true,
      detected,
      avgHours,
      nightsCount: parsed.length,
      message: detected
        ? `Descanso insuficiente: promedio de ${avgHours} h en las últimas ${parsed.length} noches (< 6 h recomendadas).`
        : `Descanso promedio saludable (${avgHours} h en ${parsed.length} noches).`,
    };
  }

  function evaluateBudgetDetector(refDate, snapshot) {
    const monthPrefix = refDate.slice(0, 7);
    const monthStart = `${monthPrefix}-01`;
    const monthEnd = `${monthPrefix}-31T23:59:59.999Z`;
    const expenses = (financialTransactionService.listTransactions({
      transaction_type: 'EXPENSE',
      from: monthStart,
      to: monthEnd,
    }) || []).filter((tx) => tx.status === 'POSTED');
    const spent = round2(expenses.reduce((acc, tx) => acc + Number(tx.amount || 0), 0));

    let budgetLimit = Number(snapshot?.profile?.monthlyBudgetLimit) > 0 ? Number(snapshot.profile.monthlyBudgetLimit) : 0;
    if (!(budgetLimit > 0) && persistenceService?.getReadDatabase) {
      try {
        const db = persistenceService.getReadDatabase();
        const rows = db
          .prepare("SELECT amount_minor, scale FROM budgets WHERE status = 'ACTIVE' AND period_start <= ? AND period_end >= ?")
          .all(refDate, refDate);
        if (rows.length > 0) {
          budgetLimit = round2(
            rows.reduce((acc, r) => acc + Number(r.amount_minor || 0) / 10 ** Number(r.scale ?? 2), 0)
          );
        }
      } catch {
        // Ignorar si no existe consulta
      }
    }

    if (!(budgetLimit > 0)) {
      return {
        hasData: false,
        detected: false,
        spent,
        budgetLimit: null,
        pct: null,
        message: 'Sin límite de presupuesto mensual configurado.',
      };
    }

    const ratio = spent / budgetLimit;
    const pct = Math.round(ratio * 100);
    const detected = ratio >= 0.8;
    return {
      hasData: true,
      detected,
      spent,
      budgetLimit,
      pct,
      message: detected
        ? `Alerta de presupuesto mensual: llevas $${spent} de $${budgetLimit} (${pct}% usado).`
        : `Presupuesto mensual bajo control ($${spent} / $${budgetLimit}, ${pct}%).`,
    };
  }

  function evaluateHabitStreakDetector(refDate) {
    if (!habitService?.listHabits || !habitService?.getHabitOccurrences) {
      return { hasData: false, detected: false, atRiskHabits: [], message: 'Sin evaluación de rachas de hábitos.' };
    }
    const activeHabits = (habitService.listHabits({ status: 'ACTIVE' }) || []).filter(Boolean);
    if (activeHabits.length === 0) {
      return { hasData: false, detected: false, atRiskHabits: [], message: 'Sin hábitos activos.' };
    }
    const fromWindow = addDays(refDate, -14);
    const threeDaysAgo = addDays(refDate, -2);
    const atRiskHabits = [];
    for (const h of activeHabits) {
      const occs = habitService.getHabitOccurrences(h.id, { from: fromWindow, to: refDate, fillUnknown: false }) || [];
      if (occs.length === 0) continue;
      const completedRecent = occs.some((o) => o.scheduled_date >= threeDaysAgo && o.scheduled_date <= refDate && o.status === 'COMPLETED');
      if (!completedRecent) {
        atRiskHabits.push({
          habitId: h.id,
          name: h.name,
          lastRecordedDate: occs[occs.length - 1]?.scheduled_date || null,
        });
      }
    }
    const detected = atRiskHabits.length > 0;
    return {
      hasData: true,
      detected,
      atRiskHabits,
      message: detected
        ? `${atRiskHabits.length} hábito(s) llevan ≥3 días sin registro completado: ${atRiskHabits.map((h) => h.name).join(', ')}.`
        : 'Tus hábitos con historial mantienen actividad reciente.',
    };
  }

  function evaluateStalledGoalsDetector(refDate, activeGoals) {
    if (!Array.isArray(activeGoals) || activeGoals.length === 0) {
      return { hasData: false, detected: false, stalledGoals: [], message: 'Sin metas activas.' };
    }
    const cutoff = addDays(refDate, -14);
    const stalledGoals = activeGoals
      .filter((g) => {
        const touched = String(g.updated_at || g.created_at || '').slice(0, 10);
        return Boolean(touched) && touched <= cutoff;
      })
      .map((g) => ({
        goalId: g.id,
        name: g.name,
        lastUpdated: String(g.updated_at || g.created_at || '').slice(0, 10),
      }));
    const detected = stalledGoals.length > 0;
    return {
      hasData: true,
      detected,
      stalledGoals,
      message: detected
        ? `${stalledGoals.length} meta(s) activa(s) sin movimiento en >14 días: ${stalledGoals.map((g) => g.name).join(', ')}.`
        : 'Tus metas activas muestran movimiento reciente.',
    };
  }

  function evaluateReadiness({ referenceDate = null } = {}) {
    const refDate = referenceDate || todayDate();
    const snapshot = specializedSpacesService.getSnapshot();
    const profile = snapshot?.profile ?? null;
    const libs = libraryStats();
    const activeGoals = goalService.listGoals({ status: 'ACTIVE' }) || [];
    const accounts = financialAccountService.listAccounts({ status: 'ACTIVE' }) || [];
    const importantDates = wellbeingService.listImportantDates({ status: 'ACTIVE' }) || [];
    const recentMoods = wellbeingService.listMoodEntries({ from: addDays(refDate, -2), to: refDate }) || [];
    const unpaidCommitments = profile ? specializedSpacesService.detectUnpaidCommitments(refDate) : [];
    const biometricFreshness = profile ? specializedSpacesService.checkBiometricFreshness(refDate) : null;

    const requiredMissing = [];

    const hasValidBiometrics = Boolean(
      profile?.biometrics &&
        Number.isFinite(Number(profile.biometrics.currentWeightKg)) &&
        Number.isFinite(Number(profile.biometrics.heightCm)) &&
        typeof profile.biometrics.birthDate === 'string' &&
        profile.biometrics.birthDate.length >= 10
    );

    if (!profile || !hasValidBiometrics) {
      requiredMissing.push({
        id: 'profile',
        area: 'Perfil y Biometría',
        label: 'Perfil personal y biometría (peso, estatura, nacimiento) *',
        required: true,
        targetView: 'health',
        message: 'Falta inicializar tu perfil personal y biometría para calcular calorías base (BMR) y horarios de descanso.',
      });
    }

    if (!profile || !Array.isArray(profile.employments) || profile.employments.length === 0) {
      requiredMissing.push({
        id: 'employments',
        area: 'Empleos y Horarios',
        label: 'Al menos un empleo o actividad laboral (ingresos y bloques fijos) *',
        required: true,
        targetView: 'health',
        message: 'Falta registrar tu empleo o actividad para respetar horarios ocupados y calcular capacidad financiera.',
      });
    }

    if ((libs.recipesCount ?? 0) === 0) {
      requiredMissing.push({
        id: 'recipes_library',
        area: 'Nutrición y Despensa',
        label: 'Biblioteca de recetas e ingredientes *',
        required: true,
        targetView: 'nutrition',
        quickAction: null,
        // O-28/O-35: el menú del motor nuevo usa las piezas de la biblioteca de conocimiento, no los documentos de la semilla base
        message: 'No hay recetas en la biblioteca de conocimiento para armar el menú y la lista de compras. Cárgala con el comando npm run conocimiento:cargar.',
      });
    }

    const recommendedMissing = [];

    if (activeGoals.length === 0) {
      recommendedMissing.push({
        id: 'goals',
        area: 'Metas',
        label: 'Metas activas (ahorro, peso o estudio)',
        required: false,
        targetView: 'growth',
        message: 'Agrega al menos una meta para que comidas, ejercicios y ahorro semanal se alineen a tus objetivos.',
      });
    }

    if (accounts.length === 0) {
      recommendedMissing.push({
        id: 'finance_accounts',
        area: 'Finanzas',
        label: 'Cuenta financiera inicial',
        required: false,
        targetView: 'finance',
        message: 'Registra una cuenta financiera para seguir saldo disponible, gastos y detectar fugas de dinero.',
      });
    }

    if (importantDates.length === 0) {
      recommendedMissing.push({
        id: 'important_dates',
        area: 'Fechas Importantes',
        label: 'Fechas importantes (cumpleaños, renovaciones)',
        required: false,
        targetView: 'plan',
        message: 'Registra cumpleaños o fechas clave para incluirlas en el Calendario Maestro.',
      });
    }

    if (recentMoods.length === 0) {
      recommendedMissing.push({
        id: 'mood_checkin',
        area: 'Salud Mental / Emociones',
        label: 'Check-in emocional reciente (últimos 3 días)',
        required: false,
        targetView: 'mental',
        message: 'Registra tu ánimo y nivel de estrés para activar recomendaciones proactivas de descanso o ejercicio.',
      });
    }

    if (biometricFreshness?.isStale) {
      recommendedMissing.push({
        id: 'biometrics_freshness',
        area: 'Biometría',
        label: 'Actualización reciente de peso',
        required: false,
        targetView: 'health',
        message: biometricFreshness.message || 'Actualiza tu peso actual para ajustar calorías y metas físicas.',
      });
    }

    if (unpaidCommitments.length > 0) {
      recommendedMissing.push({
        id: 'unpaid_commitments',
        area: 'Pagos y Suscripciones',
        label: `${unpaidCommitments.length} pago(s) recurrente(s) pendiente(s)`,
        required: false,
        targetView: 'finance',
        message: `Tienes pendiente confirmar: ${unpaidCommitments.map((u) => u.commitmentName).join(', ')}.`,
      });
    }

    const stressAlert = evaluateStressDetector(refDate);
    const antExpenseAlert = evaluateAntExpenseDetector(refDate);
    const sleepAlert = evaluateSleepDetector(refDate);
    const budgetAlert = evaluateBudgetDetector(refDate, snapshot);
    const habitStreakAlert = evaluateHabitStreakDetector(refDate);
    const stalledGoalsAlert = evaluateStalledGoalsDetector(refDate, activeGoals);

    const proactiveAlerts = [
      stressAlert.detected ? { kind: 'stress', severity: 'err', targetView: 'mental', message: stressAlert.message } : null,
      sleepAlert.detected ? { kind: 'sleep', severity: 'warn', targetView: 'mental', message: sleepAlert.message } : null,
      budgetAlert.detected ? { kind: 'budget', severity: 'warn', targetView: 'finance', message: budgetAlert.message } : null,
      antExpenseAlert.detected ? { kind: 'ant_expense', severity: 'warn', targetView: 'finance', message: antExpenseAlert.message } : null,
      habitStreakAlert.detected ? { kind: 'habit_streak', severity: 'warn', targetView: 'growth', message: habitStreakAlert.message } : null,
      stalledGoalsAlert.detected ? { kind: 'stalled_goals', severity: 'warn', targetView: 'growth', message: stalledGoalsAlert.message } : null,
    ].filter(Boolean);

    const promptSegments = [];
    if (requiredMissing.length > 0) {
      promptSegments.push(
        `Para armar tu agenda semanal básica necesito estos datos obligatorios (*): ${requiredMissing.map((r) => r.area).join(', ')}.`
      );
    }
    if (recommendedMissing.length > 0) {
      promptSegments.push(
        `También ayudaría completar: ${recommendedMissing.slice(0, 3).map((r) => r.area).join(', ')}.`
      );
    }
    for (const alert of proactiveAlerts) {
      promptSegments.push(alert.message);
    }

    return {
      referenceDate: refDate,
      canGenerateBasicWeeklyAgenda: requiredMissing.length === 0,
      requiredMissing,
      recommendedMissing,
      stressAlert,
      antExpenseAlert,
      sleepAlert,
      budgetAlert,
      habitStreakAlert,
      stalledGoalsAlert,
      proactiveAlerts,
      proactivePrompt: promptSegments.length > 0
        ? promptSegments.join(' ')
        : 'Todo listo: Nexus Lunar tiene la información necesaria y sin alertas críticas activas.',
    };
  }

  return {
    evaluateReadiness,
  };
}
