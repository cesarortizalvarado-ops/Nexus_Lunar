import { randomUUID } from 'node:crypto';
import {
  validatePersonalProfile,
  validateBiometrics,
  validateEmployments,
  validateRecurringCommitments,
} from '../../domain/personal/personal-profile-contract.js';
import { evaluateClinicalPanel } from '../../domain/personal/clinical-reference-library.js';

function parseIsoDateParts(isoDateStr) {
  if (typeof isoDateStr !== 'string' || !/^\d{4}-\d{2}-\d{2}/.test(isoDateStr)) {
    throw new Error(`INVALID_ISO_DATE: Fecha ISO inválida (${isoDateStr}).`);
  }
  const [year, month, day] = isoDateStr.slice(0, 10).split('-').map(Number);
  return { year, month, day, periodKey: `${year}-${String(month).padStart(2, '0')}` };
}

function computeIsoWeekKey(year, month, day) {
  const d = new Date(Date.UTC(year, month - 1, day));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const isoYear = d.getUTCFullYear();
  const yearStart = new Date(Date.UTC(isoYear, 0, 1));
  const weekNo = Math.ceil((((d - yearStart) / 86400000) + 1) / 7);
  return `${isoYear}-W${String(weekNo).padStart(2, '0')}`;
}

function computePeriodKey(isoDateStr, frequency = 'monthly') {
  const { year, month, day } = parseIsoDateParts(isoDateStr);
  const freq = String(frequency || 'monthly').toLowerCase();
  const mm = String(month).padStart(2, '0');
  if (freq === 'annual') return String(year);
  if (freq === 'biweekly') return `${year}-${mm}-${day <= 15 ? 'Q1' : 'Q2'}`;
  if (freq === 'weekly') return computeIsoWeekKey(year, month, day);
  return `${year}-${mm}`;
}

function isCommitmentDueNow(commitment, refParts) {
  const freq = String(commitment.frequency || 'monthly').toLowerCase();
  const dueDay = Number.isInteger(commitment.dueDayOfMonth) ? commitment.dueDayOfMonth : null;
  const dueMonth = Number.isInteger(commitment.dueMonth) ? commitment.dueMonth : null;

  if (freq === 'weekly') return true;

  if (freq === 'annual') {
    if (dueMonth !== null) {
      return refParts.month > dueMonth || (refParts.month === dueMonth && refParts.day >= (dueDay ?? 1));
    }
    return dueDay === null || refParts.day >= dueDay;
  }

  if (freq === 'biweekly') {
    if (dueDay === null) return true;
    if (refParts.day <= 15) {
      return dueDay > 15 ? false : refParts.day >= dueDay;
    }
    return dueDay <= 15 ? true : refParts.day >= dueDay;
  }

  return dueDay === null || refParts.day >= dueDay;
}

function daysBetweenIsoDates(olderIso, newerIso) {
  const a = parseIsoDateParts(olderIso);
  const b = parseIsoDateParts(newerIso);
  const msA = Date.UTC(a.year, a.month - 1, a.day);
  const msB = Date.UTC(b.year, b.month - 1, b.day);
  return Math.floor((msB - msA) / (1000 * 60 * 60 * 24));
}

export function createSpecializedSpacesService({ repository, latestWeighIn = () => null, today = () => new Date().toISOString().slice(0, 10) }) {
  if (!repository || typeof repository.loadState !== 'function' || typeof repository.saveState !== 'function') {
    throw new Error('INVALID_REPOSITORY: Se requiere un repositorio con loadState y saveState.');
  }

  // El peso que muestran todas las pantallas: el más reciente entre el registro
  // del día y el escrito a mano en el perfil (cada uno con su fecha)
  function latestWeight(state) {
    const weighIn = latestWeighIn(today());
    const bio = state?.profile?.biometrics;
    const manual = Number(bio?.currentWeightKg) > 0 ? { kg: Number(bio.currentWeightKg), date: bio.weightRecordedOn ?? null } : null;
    if (weighIn && !(manual?.date > weighIn.date)) return { kg: weighIn.kg, date: weighIn.date };
    return manual;
  }

  // La fecha del peso escrito a mano solo cambia cuando cambia el número
  function stampWeight(next, previous) {
    const same = Number(previous?.currentWeightKg) === Number(next?.currentWeightKg);
    const date = same ? previous?.weightRecordedOn : today();
    if (next && date) next.weightRecordedOn = date;
    return next;
  }

  function getSnapshot() {
    const state = repository.loadState();
    return state ? { ...state, latestWeight: latestWeight(state) } : state;
  }

  function saveProfile(profile, { recordedAt } = {}) {
    validatePersonalProfile(profile);
    const state = repository.loadState();
    const nowIso = recordedAt || new Date().toISOString();

    const previous = state.profile?.biometrics;
    state.profile = structuredClone(profile);
    if (previous) stampWeight(state.profile.biometrics, previous);
    if (!Array.isArray(state.profile.clinicalHistory)) {
      state.profile.clinicalHistory = [];
    }
    state.biometricsUpdatedAt = nowIso;
    state.updatedAt = nowIso;

    repository.saveState(state);
    return structuredClone(state.profile);
  }

  function updateBiometricsSpace(biometricsPatch, { recordedAt } = {}) {
    const state = repository.loadState();
    if (!state.profile) {
      throw new Error('PROFILE_NOT_INITIALIZED: Inicializa el perfil personal antes de actualizar biometría.');
    }

    const updatedBiometrics = {
      ...state.profile.biometrics,
      ...biometricsPatch,
    };
    validateBiometrics(updatedBiometrics);

    const nowIso = recordedAt || new Date().toISOString();
    // Deshacer manda la fecha anterior (o null) y esa es la que vale
    if ('weightRecordedOn' in biometricsPatch) {
      if (!biometricsPatch.weightRecordedOn) delete updatedBiometrics.weightRecordedOn;
      state.profile.biometrics = updatedBiometrics;
    } else {
      state.profile.biometrics = stampWeight(updatedBiometrics, state.profile.biometrics);
    }
    state.biometricsUpdatedAt = nowIso;
    state.updatedAt = nowIso;

    repository.saveState(state);
    return structuredClone(updatedBiometrics);
  }

  function recordClinicalLabPanel(panel, { recordedAt } = {}) {
    const state = repository.loadState();
    if (!state.profile) {
      throw new Error('PROFILE_NOT_INITIALIZED: Inicializa el perfil personal antes de registrar análisis clínicos.');
    }

    const nowIso = recordedAt || panel.recordedAt || new Date().toISOString();
    const panelWithDate = { ...panel, recordedAt: nowIso };
    const evaluation = evaluateClinicalPanel(panelWithDate);

    if (!Array.isArray(state.profile.clinicalHistory)) {
      state.profile.clinicalHistory = [];
    }
    state.profile.clinicalHistory.push(panelWithDate);
    state.updatedAt = nowIso;

    repository.saveState(state);
    return {
      panel: panelWithDate,
      evaluation,
    };
  }

  function getLatestClinicalPanel() {
    const state = repository.loadState();
    const history = state.profile?.clinicalHistory;
    if (!Array.isArray(history) || history.length === 0) return null;
    return structuredClone(history[history.length - 1]);
  }

  function updateEmploymentsSpace(employments, { recordedAt } = {}) {
    const state = repository.loadState();
    if (!state.profile) {
      throw new Error('PROFILE_NOT_INITIALIZED: Inicializa el perfil personal antes de actualizar empleos.');
    }

    validateEmployments(employments);
    const nowIso = recordedAt || new Date().toISOString();
    state.profile.employments = structuredClone(employments);
    delete state.profile.employment;
    state.updatedAt = nowIso;

    repository.saveState(state);
    return structuredClone(state.profile.employments);
  }

  function updateRecurringCommitmentsSpace(commitments, { recordedAt } = {}) {
    const state = repository.loadState();
    if (!state.profile) {
      throw new Error('PROFILE_NOT_INITIALIZED: Inicializa el perfil personal antes de actualizar compromisos.');
    }

    validateRecurringCommitments(commitments);
    const nowIso = recordedAt || new Date().toISOString();
    state.profile.recurringCommitments = structuredClone(commitments);
    state.updatedAt = nowIso;

    repository.saveState(state);
    return structuredClone(state.profile.recurringCommitments);
  }

  function recordCommitmentPayment({ commitmentName, amount, paidAt, periodKey = null, notes = null }) {
    if (!commitmentName || typeof commitmentName !== 'string') {
      throw new Error('INVALID_COMMITMENT_PAYMENT: commitmentName requerido.');
    }
    if (typeof amount !== 'number' || amount <= 0) {
      throw new Error('INVALID_COMMITMENT_PAYMENT: amount debe ser mayor a 0.');
    }

    const nowIso = paidAt || new Date().toISOString();
    const state = repository.loadState();
    const matchedCommitment = (state.profile?.recurringCommitments || []).find(
      (c) => c.name.trim().toLowerCase() === commitmentName.trim().toLowerCase()
    );
    const resolvedPeriod =
      periodKey || computePeriodKey(nowIso, matchedCommitment?.frequency || 'monthly');

    const payment = {
      id: `pay-${resolvedPeriod}-${commitmentName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${randomUUID().slice(0, 8)}`,
      commitmentName,
      amount,
      periodKey: resolvedPeriod,
      paidAt: nowIso,
      notes,
    };

    state.commitmentPayments.push(payment);
    state.updatedAt = nowIso;
    repository.saveState(state);
    return payment;
  }

  function removeCommitmentPayment(id) {
    const state = repository.loadState();
    const i = state.commitmentPayments.findIndex((x) => x.id === id);
    if (i < 0) return null;
    const [removed] = state.commitmentPayments.splice(i, 1);
    state.updatedAt = new Date().toISOString();
    repository.saveState(state);
    return removed;
  }

  function detectUnpaidCommitments(referenceDate) {
    const state = repository.loadState();
    const commitments = state.profile?.recurringCommitments || [];
    const refParts = parseIsoDateParts(referenceDate);
    const missing = [];

    for (const commitment of commitments) {
      const dueDay = Number.isInteger(commitment.dueDayOfMonth) ? commitment.dueDayOfMonth : null;
      if (!isCommitmentDueNow(commitment, refParts)) continue;

      const expectedPeriodKey = computePeriodKey(referenceDate, commitment.frequency || 'monthly');
      const hasPayment = state.commitmentPayments.some(
        (p) =>
          p.commitmentName.trim().toLowerCase() === commitment.name.trim().toLowerCase() &&
          p.periodKey === expectedPeriodKey
      );

      if (!hasPayment) {
        missing.push({
          commitmentName: commitment.name,
          expectedAmount: commitment.amount,
          frequency: commitment.frequency,
          dueDayOfMonth: dueDay,
          periodKey: expectedPeriodKey,
          prompt: `No se ha registrado el pago de "${commitment.name}" ($${commitment.amount}) para el periodo ${expectedPeriodKey}. ¿Se pagó, se canceló o se pospuso?`,
        });
      }
    }

    return missing;
  }

  function checkBiometricFreshness(referenceDate, maxStaleDays = 14) {
    const state = repository.loadState();
    // H-32: también cuenta el último peso del registro del día (hasta la fecha de referencia)
    const fromCheckin = latestWeighIn(referenceDate)?.date ?? null;
    const candidates = [state.biometricsUpdatedAt ? String(state.biometricsUpdatedAt).slice(0, 10) : null, fromCheckin].filter(Boolean);
    const lastDate = candidates.length ? candidates.sort().at(-1) : null;
    if (!lastDate) {
      return {
        isStale: true,
        daysSinceUpdate: null,
        message: 'No hay fecha de actualización biométrica registrada.',
      };
    }
    const daysSinceUpdate = daysBetweenIsoDates(lastDate, referenceDate);
    const isStale = daysSinceUpdate > maxStaleDays;
    return {
      isStale,
      daysSinceUpdate,
      lastUpdatedAt: lastDate === fromCheckin ? lastDate : state.biometricsUpdatedAt,
      message: isStale
        ? `Tu peso y datos biométricos llevan ${daysSinceUpdate} días sin actualizarse (límite recomendado: ${maxStaleDays} días).`
        : null,
    };
  }

  return {
    getSnapshot,
    saveProfile,
    updateBiometricsSpace,
    recordClinicalLabPanel,
    getLatestClinicalPanel,
    updateEmploymentsSpace,
    updateRecurringCommitmentsSpace,
    recordCommitmentPayment,
    removeCommitmentPayment,
    detectUnpaidCommitments,
    checkBiometricFreshness,
  };
}
