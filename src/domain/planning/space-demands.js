// Fase F (VISION fase 2): los espacios de vida generan pendientes para la
// agenda. Puro: recibe los elementos de los espacios y la semana, y devuelve
// demandas (para colocar) y anclajes (con hora fija). Cada uno explica de dónde
// salió. Lo que no tiene datos suficientes no se inventa: no genera nada.
//
// Datos que lee de cada elemento (attrs), todos opcionales:
//   horasPorSemana / minutosPorSemana  → dedicación semanal (curso, proyecto…)
//   minutosEstimados                   → tarea única con fecha límite
//   cadaDias + ultimaVez               → mantenimiento periódico del hogar
//   contactoCadaDias + ultimoContacto  → mantener el contacto con una persona
//   hora (HH:MM) + duracionMin         → cita o salida con hora fija

import { makeDemand } from './demand-contract.js';

const addDays = (date, n) => {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

// Estados en los que un elemento todavía pide tiempo
const OPEN = new Set(['active', 'pending', 'in_progress', 'in_production', 'review', 'maturing', 'planning', 'confirmed', 'scheduled', 'overdue', 'pending_renewal', 'contact', 'proposal', 'maintenance']);

const KIND_OF = {
  learning: { course: 'learning', unit: 'learning', resource: 'reading' },
  // C3: las ideas van a un banco, no a la agenda
  creative: { piece: 'creative', creative_project: 'creative' },
  career: { work_item: 'project_work', opportunity: 'project_work' },
  home_logistics: { maintenance: 'admin', obligation: 'admin', asset: 'admin', digital: 'admin', mobility: 'admin' },
  family_care: { care_task: 'admin', dependent: 'social' },
  fiscal: { tax_obligation: 'admin', document: 'admin' },
  social: { person: 'social', leisure: 'leisure', plan: 'social' },
};
const DEFAULT_MINUTES = { work_item: 60, unit: 60, piece: 90, obligation: 30, maintenance: 60, care_task: 30, digital: 30, mobility: 60, tax_obligation: 120, document: 60 };
const PERIODIC = new Set(['maintenance', 'care_task', 'digital', 'mobility']);
const RENEWABLE = new Set(['obligation', 'document', 'tax_obligation']);
const AREA_LABEL = { learning: 'Aprendizaje', creative: 'Creativo', career: 'Trabajo', home_logistics: 'Hogar', social: 'Relaciones', health_medical: 'Salud', family_care: 'Familia y cuidados', fiscal: 'Fiscal' };

function num(v) {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : null;
}

export function spaceDemandsForWeek({ items = [], weekStart }) {
  const weekEnd = addDays(weekStart, 6);
  const demands = [];
  const anchors = [];
  const avisos = [];

  for (const it of items) {
    if (it.is_deleted || !OPEN.has(it.status)) continue;
    const raw = it.attrs ?? {};
    // Las claves que ya guarda la pantalla de espacios también cuentan
    const a = {
      ...raw,
      cadaDias: raw.cadaDias ?? (num(raw.recurrence_months) ? num(raw.recurrence_months) * 30 : undefined),
      contactoCadaDias: raw.contactoCadaDias ?? raw.contact_frequency_days,
      ultimaVez: raw.ultimaVez ?? it.ultimo_evento ?? null,
      ultimoContacto: raw.ultimoContacto ?? it.ultimo_evento ?? null,
    };
    const area = it.area;
    const label = AREA_LABEL[area] ?? area;
    const source = { area, entityType: 'space_item', entityId: String(it.id) };
    const priorityTier = Number(it.priority) <= 2 ? 'IMPORTANT' : 'COMPLEMENTARY';

    // 1) Cita o salida con hora fija → anclaje (no se mueve)
    if ((it.kind === 'medical_appointment' || it.kind === 'plan' || it.kind === 'appointment') && DATE.test(String(it.due_date ?? ''))) {
      if (it.due_date < weekStart || it.due_date > weekEnd) continue;
      if (!HHMM.test(String(a.hora ?? ''))) {
        avisos.push(`${label}: "${it.title}" es el ${it.due_date} pero no tiene hora; no la puse en la agenda.`);
        continue;
      }
      const dur = num(a.duracionMin) ?? 60;
      const [h, m] = a.hora.split(':').map(Number);
      const end = h * 60 + m + dur;
      if (end > 24 * 60) { avisos.push(`${label}: "${it.title}" termina después de medianoche; revísala.`); continue; }
      anchors.push({
        id: `space-${it.id}`,
        title: it.kind === 'medical_appointment' && it.is_sensitive ? 'Cita médica' : it.title,
        kind: 'commitment',
        startsAt: `${it.due_date}T${a.hora}:00`,
        endsAt: `${it.due_date}T${String(Math.floor(end / 60)).padStart(2, '0')}:${String(end % 60).padStart(2, '0')}:00`,
        source: { area, entityType: 'space_item' },
      });
      continue;
    }

    const kind = KIND_OF[area]?.[it.kind];
    if (!kind) continue;

    // 2) Dedicación semanal
    const perWeek = num(a.minutosPorSemana ?? a.minutesPerWeek) ?? (num(a.horasPorSemana ?? a.hoursPerWeek) ? num(a.horasPorSemana ?? a.hoursPerWeek) * 60 : null);
    if (perWeek) {
      demands.push(makeDemand({
        id: `space:${it.id}`, kind, title: it.title, source, priorityTier,
        minutesPerWeek: Math.round(perWeek),
        // C3: aprendizaje en bloques de 25 a 50 min (30 a 60 en la cuadrícula); creativo de 60 a 120 con energía alta
        session: kind === 'learning' ? { min: 30, ideal: 60, max: 60 } : kind === 'creative' ? { min: 60, ideal: 90, max: 120 } : { min: 30, ideal: Math.min(90, Math.max(30, num(a.sesionMin) ?? 60)), max: 120 },
        ...(kind === 'creative' ? { energy: 'high' } : {}),
        dueDate: DATE.test(String(it.due_date ?? '')) && it.due_date >= weekStart && it.due_date <= weekEnd ? it.due_date : null,
        explanation: `${label}: dedicas ${Math.round(perWeek)} min por semana a "${it.title}".`,
        details: { espacio: area, tipo_elemento: it.kind },
      }));
      continue;
    }

    // 3) Mantenimiento periódico del hogar
    if (PERIODIC.has(it.kind) && num(a.cadaDias) && !DATE.test(String(a.ultimaVez ?? ''))) {
      avisos.push(`${label}: "${it.title}" es cada ${num(a.cadaDias)} días, pero no sé cuándo fue la última vez. Registra un servicio o la fecha de la última vez.`);
      continue;
    }
    if (PERIODIC.has(it.kind) && num(a.cadaDias) && DATE.test(String(a.ultimaVez ?? ''))) {
      const toca = addDays(a.ultimaVez, num(a.cadaDias));
      if (toca > weekEnd) continue;
      const min = num(a.minutosEstimados) ?? DEFAULT_MINUTES[it.kind] ?? DEFAULT_MINUTES.maintenance;
      demands.push(makeDemand({
        id: `space:${it.id}:${weekStart}`, kind, title: it.title, source, priorityTier: 'IMPORTANT',
        minutesPerWeek: min, sessionsPerWeek: 1, session: { min, ideal: min, max: min },
        explanation: `${label}: "${it.title}" toca cada ${num(a.cadaDias)} días; la última vez fue el ${a.ultimaVez}${toca < weekStart ? ' (ya está atrasado)' : ''}.`,
        details: { espacio: area, tipo_elemento: it.kind, toca },
      }));
      continue;
    }

    // 4) Mantener el contacto con una persona
    if (it.kind === 'person' && num(a.contactoCadaDias) && DATE.test(String(a.ultimoContacto ?? ''))) {
      const toca = addDays(a.ultimoContacto, num(a.contactoCadaDias));
      if (toca > weekEnd) continue;
      demands.push(makeDemand({
        id: `space:${it.id}:${weekStart}`, kind: 'social', title: `Contactar a ${it.title}`, source, priorityTier: 'COMPLEMENTARY',
        minutesPerWeek: 30, sessionsPerWeek: 1, session: { min: 30, ideal: 30, max: 30 }, preferredParts: ['evening'],
        explanation: `${label}: quieres hablar con ${it.title} cada ${num(a.contactoCadaDias)} días; la última vez fue el ${a.ultimoContacto}.`,
        details: { espacio: area, tipo_elemento: it.kind },
      }));
      continue;
    }

    // 5) Trámite por vencer (hasta 30 días antes) o entregable con fecha en la semana
    if (DATE.test(String(it.due_date ?? ''))) {
      const horizonte = RENEWABLE.has(it.kind) ? addDays(weekEnd, 30) : weekEnd;
      if (it.due_date > horizonte) continue;
      const min = num(a.minutosEstimados) ?? DEFAULT_MINUTES[it.kind] ?? null;
      if (!min) continue;
      const vencido = it.due_date < weekStart;
      // Las sesiones suman justo lo pedido: nada queda colgando sin explicación
      const sesiones = Math.max(1, Math.ceil(min / 120));
      const cada = Math.ceil(min / sesiones / 30) * 30;
      demands.push(makeDemand({
        id: `space:${it.id}:${weekStart}`, kind, title: RENEWABLE.has(it.kind) ? `Renovar o atender: ${it.title}` : it.title, source,
        priorityTier: vencido || it.due_date <= weekEnd ? 'IMPORTANT' : priorityTier,
        minutesPerWeek: min, sessionsPerWeek: sesiones, session: { min: cada, ideal: cada, max: cada },
        dueDate: it.due_date >= weekStart && it.due_date <= weekEnd ? it.due_date : null,
        explanation: `${label}: "${it.title}" vence el ${it.due_date}${vencido ? ' (ya pasó)' : ''}; calculé ${min} min.`,
        details: { espacio: area, tipo_elemento: it.kind, vence: it.due_date },
      }));
    }
  }
  return { demands, anchors, avisos };
}
