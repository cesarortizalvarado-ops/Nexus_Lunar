// H-21: lectura del perfil para la planeación.
// La app guarda el perfil con el contrato de personal-profile-contract.js:
// biometrics { sex, birthDate, heightCm, currentWeightKg } y empleos con
// workingHoursWindows [{ dayOfWeek, startHour, endHour }]. Las semillas
// antiguas usaban campos planos (sex, heightCm, employments[].days/start/end).
// Aquí se aceptan los dos y se entrega una sola forma.

const pad = (n) => String(n).padStart(2, '0');

function hourToHhmm(h) {
  const n = Number(h);
  const hh = Math.floor(n);
  const mm = Math.round((n - hh) * 60);
  return `${pad(hh)}:${pad(mm)}`;
}

// Ventanas de trabajo agrupadas por mismo horario: [{ days, start, end, title }]
export function workAnchorsFromProfile(profile = {}) {
  const employments = Array.isArray(profile.employments)
    ? profile.employments
    : profile.employment
      ? [profile.employment]
      : [];
  const out = [];
  for (const e of employments) {
    if (Array.isArray(e.workingHoursWindows) && e.workingHoursWindows.length > 0) {
      const groups = new Map();
      for (const w of e.workingHoursWindows) {
        const start = hourToHhmm(w.startHour);
        const end = hourToHhmm(w.endHour);
        const key = `${start}-${end}`;
        if (!groups.has(key)) groups.set(key, { days: [], start, end, title: e.title ?? e.name ?? 'Trabajo' });
        groups.get(key).days.push(Number(w.dayOfWeek));
      }
      for (const g of groups.values()) out.push({ ...g, days: [...new Set(g.days)].sort((a, b) => a - b) });
    } else if (Array.isArray(e.days) && e.start && e.end) {
      out.push({ days: e.days, start: e.start, end: e.end, title: e.title ?? e.name ?? 'Trabajo' });
    }
  }
  return out;
}

export function planningProfile(profile = {}) {
  const p = profile ?? {};
  const b = p.biometrics ?? {};
  const work = workAnchorsFromProfile(p);
  return {
    sex: b.sex ?? p.sex ?? null,
    birthDate: b.birthDate ?? p.birthDate ?? null,
    heightCm: b.heightCm ?? p.heightCm ?? null,
    weightKg: b.currentWeightKg ?? p.weightKg ?? null,
    targetWeightKg: b.targetWeightKg ?? p.targetWeightKg ?? null,
    targetDate: b.targetDate ?? p.targetDate ?? null,
    work,
    workDays: [...new Set(work.flatMap((w) => w.days))].sort((a, b2) => a - b2),
    sleep: p.sleep?.start && p.sleep?.end ? p.sleep : null,
    sleepWeekend: p.sleepWeekend?.start && p.sleepWeekend?.end ? p.sleepWeekend : null,
    timezone: p.timezone ?? null,
    dailyLifeLevel: p.dailyLifeLevel ?? null,
    trainingLevel: p.trainingLevel ?? null,
    weeklyFoodBudgetMinor: p.weeklyFoodBudgetMinor ?? null,
    dislikedFoods: p.dislikedFoods ?? [],
    dislikedRecipes: p.dislikedRecipes ?? [],
    allergies: p.allergies ?? [],
    piecePreferences: p.piecePreferences ?? {},
    bodyGoalHistory: p.bodyGoalHistory ?? [],
    protectedLeisure: Array.isArray(p.protectedLeisure) ? p.protectedLeisure : [],
  };
}
