export const DAY_NAMES = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];

export const EXECUTION_STATUSES = [
  'completed',
  'partial',
  'postponed',
  'interrupted',
  'blocked',
  'cancelled',
  'missed_with_reason',
  'off_schedule',
  'unconfirmed',
];

export const FALLBACK_CLINICAL_RANGES = {
  fastingGlucose: { min: 70, max: 99, unit: 'mg/dL', label: 'Glucosa en ayunas' },
  totalCholesterol: { min: 0, max: 199, unit: 'mg/dL', label: 'Colesterol total' },
  triglycerides: { min: 0, max: 149, unit: 'mg/dL', label: 'Triglicéridos' },
  ldlCholesterol: { min: 0, max: 99, unit: 'mg/dL', label: 'Colesterol LDL' },
  hdlCholesterol: { min: 40, max: 100, unit: 'mg/dL', label: 'Colesterol HDL' },
  systolicPressure: { min: 90, max: 120, unit: 'mmHg', label: 'Presión sistólica' },
  diastolicPressure: { min: 60, max: 80, unit: 'mmHg', label: 'Presión diastólica' },
};

export const FALLBACK_EXERCISES = [
  { id: 'ex-walk-brisk', name: 'Caminata rápida (dog walk / paseo)', category: 'cardio', mets: 3.8, defaultDurationMinutes: 30 },
  { id: 'ex-weightlifting-moderate', name: 'Entrenamiento con pesas (intensidad media/alta)', category: 'strength', mets: 5.0, defaultDurationMinutes: 40 },
  { id: 'ex-stationary-bike', name: 'Bicicleta estática (ritmo moderado)', category: 'cardio', mets: 6.8, defaultDurationMinutes: 30 },
  { id: 'ex-mobility-stretch', name: 'Movilidad articular y estiramiento', category: 'mobility', mets: 2.5, defaultDurationMinutes: 20 },
];

export function escapeHtml(val) {
  return String(val ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function formatHour(decimalHour) {
  const h = Math.floor(Number(decimalHour));
  const m = Math.round((Number(decimalHour) - h) * 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

// H-47: fecha ISO desplazada n días (sin zonas: trabaja sobre la fecha calendario)
export function shiftDateIso(iso, days) {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

// H-47: calidad del sueño 1–5 ↔ texto de la pantalla
export const SLEEP_QUALITY_LABELS = { 5: 'Excelente', 4: 'Buena', 3: 'Regular', 2: 'Mala / Interrumpida', 1: 'Muy mala' };

// H-47: noches con horas de sueño registradas (de la tabla que lee la agenda), más recientes primero
export async function loadSleepLog(today, days = 14) {
  const rows = await apiFetch(`/api/night/checkins?from=${shiftDateIso(today, -days)}&to=${today}`).catch(() => []);
  return (Array.isArray(rows) ? rows : [])
    .filter((c) => typeof c.sleep_hours === 'number')
    .reverse()
    .map((c) => ({
      date: c.date,
      hours: c.sleep_hours,
      quality: SLEEP_QUALITY_LABELS[c.sleep_quality] ?? null,
      label: `${c.date}: ${c.sleep_hours} h${SLEEP_QUALITY_LABELS[c.sleep_quality] ? ` (${SLEEP_QUALITY_LABELS[c.sleep_quality]})` : ''}`,
    }));
}

export function todayLocalIso(timeZone = null) {
  const d = new Date();
  if (timeZone) {
    try {
      const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).formatToParts(d);
      const get = (t) => parts.find((p) => p.type === t)?.value;
      return `${get('year')}-${get('month')}-${get('day')}`;
    } catch {
      // Fallback local
    }
  }
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function getNextSundayIso() {
  const now = new Date();
  const day = now.getDay();
  const offset = day === 0 ? 7 : 7 - day;
  const target = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset);
  const y = target.getFullYear();
  const m = String(target.getMonth() + 1).padStart(2, '0');
  const d = String(target.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function isTodaySaturday(health = null) {
  const tz = health?.timezone || null;
  if (tz) {
    try {
      const weekday = new Intl.DateTimeFormat('en-US', { timeZone: tz, weekday: 'short' }).format(new Date());
      return weekday === 'Sat';
    } catch {
      // Fallback local
    }
  }
  return new Date().getDay() === 6;
}

export function showToast(message, { type = 'info', remediation = null, accion = null } = {}) {
  const toastContainerEl = document.getElementById('toast-container');
  if (!toastContainerEl) return;
  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  const titleEl = document.createElement('div');
  titleEl.textContent = message;
  toast.appendChild(titleEl);

  if (remediation) {
    const subEl = document.createElement('small');
    subEl.textContent = remediation;
    toast.appendChild(subEl);
  }

  if (accion) {
    const boton = document.createElement('button');
    boton.type = 'button';
    boton.className = 'btn btn-secondary btn-sm';
    boton.textContent = accion.texto;
    boton.addEventListener('click', () => { toast.remove(); accion.alClic(); });
    toast.appendChild(boton);
  }

  toastContainerEl.appendChild(toast);
  setTimeout(() => {
    toast.remove();
  }, accion ? 12000 : 5500);
}

function getUiSessionToken() {
  if (typeof document === 'undefined') return '';
  return document.querySelector('meta[name="nexus-ui-token"]')?.getAttribute('content') || '';
}

export async function apiFetch(url, options = {}) {
  const method = String(options.method || 'GET').toUpperCase();
  const extraHeaders = {};
  if (method === 'POST' || method === 'PUT' || method === 'PATCH' || method === 'DELETE') {
    const token = getUiSessionToken();
    if (token) extraHeaders['x-nexus-ui-token'] = token;
  }
  // Las cabeceras propias se suman a las de la sesión (antes las reemplazaban y se perdía el token)
  const res = await fetch(url, {
    ...options,
    headers: { 'content-type': 'application/json', ...extraHeaders, ...(options.headers || {}) },
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const errObj = body?.error ?? body?.errors?.[0] ?? {};
    const err = new Error(errObj.description ?? `Error HTTP ${res.status}`);
    err.remediation = errObj.remediation ?? null;
    err.code = errObj.code ?? null;
    throw err;
  }
  return body.data !== undefined ? body.data : body;
}

// «12 dic» a partir de una fecha 2026-12-12
export const diaMes = (iso) => `${Number(iso.slice(8, 10))} ${['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'][Number(iso.slice(5, 7)) - 1]}`;
