export const STATUS_LABELS = Object.freeze({
  UNKNOWN: 'Sin confirmar',
  UNCONFIRMED: 'Sin confirmar',
  COMPLETED: 'Completado',
  PARTIAL: 'Parcial',
  POSTPONED: 'Pospuesto',
  INTERRUPTED: 'Interrumpido',
  BLOCKED: 'Bloqueado',
  CANCELLED: 'Cancelado',
  MISSED: 'No cumplido',
  MISSED_WITH_REASON: 'No cumplido (justificado)',
  SKIPPED: 'Omitido',
  OFF_SCHEDULE: 'Fuera de horario',
  ACTIVE: 'Activa',
  PENDING: 'Pendiente',
  IN_PROGRESS: 'En progreso',
  ARCHIVED: 'Archivada',
  QUEUED: 'En cola',
  ACCEPTED: 'Aceptada',
  DISMISSED: 'Descartada',
  CONVERTED: 'Convertida a tarea',
  PENDING_REVIEW: 'Pendiente de revisión',
  DONE: 'Atendido',
});

export const CATEGORY_LABELS = Object.freeze({
  sleep: 'Descanso nocturno',
  work_fixed: 'Trabajo fijo',
  exercise: 'Ejercicio',
  meal: 'Alimentación',
  nutrition: 'Alimentación',
  habit: 'Hábito',
  routine: 'Rutina',
  task: 'Tarea',
  commitment: 'Compromiso',
  project: 'Proyecto',
  goal: 'Meta',
  recurring_commitment: 'Pago recurrente',
});

export const DOMAIN_LABELS = Object.freeze({
  dashboard: 'Inicio',
  growth: 'Metas y Hábitos',
  plan: 'Agenda Semanal',
  finance: 'Finanzas',
  health: 'Salud Física',
  nutrition: 'Nutrición',
  mental: 'Salud Mental',
  learning: 'Aprendizaje',
  creative: 'Creativo y Contenido',
  home_logistics: 'Hogar y Documentos',
  career: 'Trabajo',
  social: 'Vida y Ocio',
  family_care: 'Familia y Cuidados',
  fiscal: 'Fiscal',
  inbox: 'Bandeja de Entrada',
  general: 'General',
  knowledge: 'Bibliotecas',
  system: 'Sistema',
});

export const SCHEDULE_WINDOW_LABELS = Object.freeze({
  night_22_06: 'Noche (22:00 – 06:00)',
  work_08_16: 'Jornada laboral (08:00 – 16:00)',
  saturday_early: 'Sábado temprano (pre-agenda)',
});

export function humanizeStatus(raw) {
  if (!raw) return 'Sin datos';
  const key = String(raw).trim().toUpperCase();
  return STATUS_LABELS[key] || String(raw);
}

export function humanizeCategory(raw) {
  if (!raw) return 'General';
  const key = String(raw).trim().toLowerCase();
  return CATEGORY_LABELS[key] || String(raw);
}

export function humanizeDomain(raw) {
  if (!raw) return 'General';
  const key = String(raw).trim().toLowerCase();
  return DOMAIN_LABELS[key] || String(raw);
}

export function humanizeScheduleWindow(raw) {
  if (!raw) return 'Horario programado';
  return SCHEDULE_WINDOW_LABELS[raw] || String(raw);
}

export function formatLocalDateTime(isoString, timeZone = 'America/Mexico_City') {
  if (!isoString) return 'Sin fecha';
  const dt = new Date(isoString);
  if (Number.isNaN(dt.getTime())) return String(isoString);
  try {
    return new Intl.DateTimeFormat('es-MX', {
      timeZone: timeZone || 'America/Mexico_City',
      year: 'numeric',
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    }).format(dt);
  } catch {
    return dt.toLocaleString('es-MX');
  }
}

export function isEnoughData(count, minSamples = 3) {
  return Number.isFinite(Number(count)) && Number(count) >= minSamples;
}
