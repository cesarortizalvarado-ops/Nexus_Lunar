import { ERROR_CODES, NexusError } from '../../shared/errors.js';

export const SPACE_CATALOG_VERSION = '1.0';

export const SPACE_AREA_CATALOG = Object.freeze({
  creative: {
    area: 'creative',
    label: 'Creativo y Contenido',
    kinds: {
      idea: { label: 'Idea rápida', statuses: ['raw', 'maturing', 'converted', 'discarded'], defaultStatus: 'raw' },
      piece: {
        label: 'Obra / Pieza',
        statuses: ['in_production', 'review', 'scheduled', 'published', 'archived'],
        defaultStatus: 'in_production',
        stageOrder: ['in_production', 'review', 'scheduled', 'published'],
      },
      creative_project: { label: 'Proyecto creativo', statuses: ['active', 'paused', 'completed'], defaultStatus: 'active' },
      channel: { label: 'Canal / Plataforma', statuses: ['active', 'paused'], defaultStatus: 'active' },
      resource: { label: 'Equipo / Herramienta', statuses: ['active', 'archived'], defaultStatus: 'active' },
    },
    eventTypes: ['session', 'metric'],
    defaultSensitiveKinds: [],
  },
  career: {
    area: 'career',
    label: 'Trabajo y Empleo',
    kinds: {
      work_item: { label: 'Entregable / Minuta', statuses: ['pending', 'in_progress', 'completed', 'archived'], defaultStatus: 'pending' },
      opportunity: { label: 'Oportunidad / Cliente', statuses: ['contact', 'proposal', 'active', 'closed', 'archived'], defaultStatus: 'contact' },
      achievement: { label: 'Logro laboral', statuses: ['active', 'archived'], defaultStatus: 'active' },
      // Conductor de app: horas y kilómetros en attrs, ganancia en amount; la gasolina va como gasto en Finanzas
      shift: { label: 'Jornada de app (conducir o repartir)', statuses: ['active', 'archived'], defaultStatus: 'active' },
    },
    eventTypes: ['payment', 'achievement', 'session'],
    defaultSensitiveKinds: [],
  },
  learning: {
    area: 'learning',
    label: 'Aprendizaje y Conocimiento',
    kinds: {
      course: { label: 'Curso / Temario / Idioma', statuses: ['pending', 'active', 'paused', 'completed'], defaultStatus: 'active' },
      unit: { label: 'Unidad / Tema', statuses: ['pending', 'active', 'completed'], defaultStatus: 'pending' },
      resource: { label: 'Libro / Recurso', statuses: ['pending', 'active', 'completed'], defaultStatus: 'active' },
      atomic_note: { label: 'Nota atómica', statuses: ['active', 'archived'], defaultStatus: 'active' },
    },
    eventTypes: ['session', 'achievement'],
    defaultSensitiveKinds: [],
  },
  home_logistics: {
    area: 'home_logistics',
    label: 'Hogar, Vehículos y Documentos',
    kinds: {
      asset: { label: 'Bien / Vehículo / Equipo', statuses: ['active', 'maintenance', 'retired'], defaultStatus: 'active' },
      obligation: { label: 'Póliza / Documento / Trámite', statuses: ['active', 'pending_renewal', 'completed', 'archived'], defaultStatus: 'active' },
      maintenance: { label: 'Mantenimiento preventivo', statuses: ['active', 'overdue', 'completed'], defaultStatus: 'active' },
      provider: { label: 'Proveedor de confianza', statuses: ['active', 'archived'], defaultStatus: 'active' },
      // C4: secciones de Hogar que propusieron los expertos
      digital: { label: 'Vida digital (cuenta, suscripción, respaldo)', statuses: ['active', 'maintenance', 'retired'], defaultStatus: 'active' },
      mobility: { label: 'Movilidad (trayecto, transporte, verificación)', statuses: ['active', 'maintenance', 'retired'], defaultStatus: 'active' },
    },
    eventTypes: ['service', 'payment'],
    defaultSensitiveKinds: [],
  },
  social: {
    area: 'social',
    label: 'Vida, Relaciones y Ocio',
    kinds: {
      person: { label: 'Persona / Vínculo', statuses: ['active', 'archived'], defaultStatus: 'active' },
      plan: { label: 'Salida / Viaje / Evento', statuses: ['planning', 'confirmed', 'completed', 'cancelled'], defaultStatus: 'planning' },
      leisure: { label: 'Película / Serie / Juego / Música', statuses: ['pending', 'active', 'completed', 'abandoned'], defaultStatus: 'pending' },
    },
    eventTypes: ['contact', 'payment'],
    defaultSensitiveKinds: [],
  },
  // C4: espacios nuevos de la síntesis de expertos
  family_care: {
    area: 'family_care',
    label: 'Familia, Cuidados y Mascotas',
    kinds: {
      dependent: { label: 'Persona a tu cuidado', statuses: ['active', 'archived'], defaultStatus: 'active' },
      pet: { label: 'Mascota', statuses: ['active', 'archived'], defaultStatus: 'active' },
      care_task: { label: 'Cuidado recurrente (vacuna, medicina, escuela…)', statuses: ['active', 'overdue', 'completed'], defaultStatus: 'active' },
      appointment: { label: 'Cita o evento (veterinario, escuela, médico)', statuses: ['scheduled', 'completed', 'cancelled'], defaultStatus: 'scheduled' },
      emergency_contact: { label: 'Contacto de emergencia', statuses: ['active', 'archived'], defaultStatus: 'active' },
    },
    eventTypes: ['service', 'contact', 'payment'],
    defaultSensitiveKinds: ['dependent', 'emergency_contact'],
  },
  fiscal: {
    area: 'fiscal',
    label: 'Fiscal y Trámites',
    kinds: {
      tax_obligation: { label: 'Declaración u obligación fiscal', statuses: ['pending', 'in_progress', 'completed'], defaultStatus: 'pending' },
      document: { label: 'Documento fiscal (e.firma, constancia…)', statuses: ['active', 'pending_renewal', 'archived'], defaultStatus: 'active' },
      deductible: { label: 'Gasto deducible', statuses: ['active', 'archived'], defaultStatus: 'active' },
    },
    eventTypes: ['payment', 'service'],
    defaultSensitiveKinds: ['document', 'deductible', 'tax_obligation'],
  },
  health_medical: {
    area: 'health_medical',
    label: 'Salud Preventiva y Citas',
    kinds: {
      medical_appointment: { label: 'Cita médica / dental', statuses: ['scheduled', 'completed', 'cancelled'], defaultStatus: 'scheduled' },
      medication: { label: 'Medicación / Suplemento', statuses: ['active', 'paused', 'completed'], defaultStatus: 'active' },
    },
    eventTypes: ['session', 'service'],
    defaultSensitiveKinds: ['medical_appointment', 'medication'],
  },
});

export const VALID_SPACE_AREAS = Object.freeze(Object.keys(SPACE_AREA_CATALOG));
export const VALID_EVENT_TYPES = Object.freeze(['session', 'service', 'contact', 'metric', 'payment', 'achievement']);
export const VALID_LINK_RELATIONS = Object.freeze(['finances', 'supports_goal', 'schedules', 'evidences', 'parent_project']);

export function getAreaCatalog(area) {
  const cat = SPACE_AREA_CATALOG[area];
  if (!cat) {
    throw new NexusError(ERROR_CODES.VALIDATION_ERROR, `Área estructurada inválida: ${area}`, { field: 'area' });
  }
  return cat;
}

export function validateSpaceItemInput(input = {}, { isUpdate = false } = {}) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new NexusError(ERROR_CODES.VALIDATION_ERROR, 'El payload del elemento de espacio debe ser un objeto válido.');
  }

  let area = input.area;
  let kind = input.kind;
  let status = input.status;

  if (!isUpdate) {
    if (!area || !SPACE_AREA_CATALOG[area]) {
      throw new NexusError(ERROR_CODES.VALIDATION_ERROR, `area inválida o faltante: ${area}`, { field: 'area' });
    }
    const cat = SPACE_AREA_CATALOG[area];
    if (!kind || !cat.kinds[kind]) {
      const valid = Object.keys(cat.kinds).join(', ');
      throw new NexusError(ERROR_CODES.VALIDATION_ERROR, `kind inválido para ${area}: "${kind}". Permitidos: ${valid}`, {
        field: 'kind',
      });
    }
    if (typeof input.title !== 'string' || !input.title.trim()) {
      throw new NexusError(ERROR_CODES.VALIDATION_ERROR, 'title es obligatorio.', { field: 'title' });
    }
    const kindDef = cat.kinds[kind];
    if (!status) {
      status = kindDef.defaultStatus;
    } else if (!kindDef.statuses.includes(status)) {
      throw new NexusError(
        ERROR_CODES.VALIDATION_ERROR,
        `status "${status}" inválido para ${area}/${kind}. Permitidos: ${kindDef.statuses.join(', ')}`,
        { field: 'status' }
      );
    }
  } else {
    if (area && !SPACE_AREA_CATALOG[area]) {
      throw new NexusError(ERROR_CODES.VALIDATION_ERROR, `area inválida: ${area}`, { field: 'area' });
    }
    if (area && kind && SPACE_AREA_CATALOG[area].kinds[kind] && status) {
      const allowed = SPACE_AREA_CATALOG[area].kinds[kind].statuses;
      if (!allowed.includes(status)) {
        throw new NexusError(ERROR_CODES.VALIDATION_ERROR, `status "${status}" inválido para ${area}/${kind}.`, {
          field: 'status',
        });
      }
    }
  }

  if (kind === 'shift' && !isUpdate) {
    const { horas, km } = input.attrs ?? {};
    if (!(typeof horas === 'number' && horas > 0 && horas <= 24)) throw new NexusError(ERROR_CODES.VALIDATION_ERROR, 'En la jornada, "horas" va de 0 a 24.', { field: 'attrs.horas' });
    if (km !== undefined && km !== null && !(typeof km === 'number' && km >= 0)) throw new NexusError(ERROR_CODES.VALIDATION_ERROR, 'En la jornada, "km" debe ser un número de 0 en adelante.', { field: 'attrs.km' });
    if (!input.due_date) throw new NexusError(ERROR_CODES.VALIDATION_ERROR, 'La jornada necesita su fecha (due_date).', { field: 'due_date' });
  }

  const priority = input.priority !== undefined ? Number(input.priority) : 3;
  if (!Number.isInteger(priority) || priority < 1 || priority > 5) {
    throw new NexusError(ERROR_CODES.VALIDATION_ERROR, 'priority debe ser un entero entre 1 y 5.', { field: 'priority' });
  }

  let normalizedAmount = null;
  if (input.amount !== undefined && input.amount !== null && input.amount !== '') {
    const parsedAmt = Number(input.amount);
    if (!Number.isFinite(parsedAmt) || parsedAmt < 0) {
      throw new NexusError(ERROR_CODES.VALIDATION_ERROR, 'amount debe ser un número mayor o igual a 0.', { field: 'amount' });
    }
    normalizedAmount = Number(parsedAmt.toFixed(2));
  }

  let normalizedAttrs;
  if (input.attrs !== undefined) {
    if (!input.attrs || typeof input.attrs !== 'object' || Array.isArray(input.attrs)) {
      throw new NexusError(ERROR_CODES.VALIDATION_ERROR, 'attrs debe ser un objeto clave-valor.', { field: 'attrs' });
    }
    normalizedAttrs = { ...input.attrs };
    if (normalizedAttrs.progress_pct !== undefined && normalizedAttrs.progress_pct !== null && normalizedAttrs.progress_pct !== '') {
      const pct = Number(normalizedAttrs.progress_pct);
      if (!Number.isFinite(pct) || pct < 0 || pct > 100) {
        throw new NexusError(ERROR_CODES.VALIDATION_ERROR, 'attrs.progress_pct debe estar entre 0 y 100.', { field: 'attrs.progress_pct' });
      }
      normalizedAttrs.progress_pct = Math.round(pct);
    }
    if (normalizedAttrs.recurrence_months !== undefined && normalizedAttrs.recurrence_months !== null && normalizedAttrs.recurrence_months !== '') {
      const rm = Number(normalizedAttrs.recurrence_months);
      if (!Number.isFinite(rm) || rm < 0) {
        throw new NexusError(ERROR_CODES.VALIDATION_ERROR, 'attrs.recurrence_months debe ser >= 0.', { field: 'attrs.recurrence_months' });
      }
      normalizedAttrs.recurrence_months = Math.round(rm);
    }
    if (normalizedAttrs.contact_frequency_days !== undefined && normalizedAttrs.contact_frequency_days !== null && normalizedAttrs.contact_frequency_days !== '') {
      const cfd = Number(normalizedAttrs.contact_frequency_days);
      if (!Number.isFinite(cfd) || cfd < 0) {
        throw new NexusError(ERROR_CODES.VALIDATION_ERROR, 'attrs.contact_frequency_days debe ser >= 0.', { field: 'attrs.contact_frequency_days' });
      }
      normalizedAttrs.contact_frequency_days = Math.round(cfd);
    }
  }

  return {
    ...(area ? { area } : {}),
    ...(kind ? { kind } : {}),
    ...(input.title !== undefined ? { title: String(input.title).trim() } : {}),
    ...(status !== undefined ? { status } : {}),
    priority,
    due_date: input.due_date ?? null,
    end_date: input.end_date ?? null,
    amount: normalizedAmount,
    currency: String(input.currency || 'MXN').trim().toUpperCase(),
    parent_id: input.parent_id ?? null,
    attrs: normalizedAttrs,
    is_sensitive: input.is_sensitive !== undefined ? (input.is_sensitive ? 1 : 0) : undefined,
    origin: typeof input.origin === 'string' && input.origin.trim() ? input.origin.trim() : 'human',
    ...(input.is_deleted !== undefined ? { is_deleted: input.is_deleted ? 1 : 0 } : {}),
  };
}

export function validateSpaceEventInput(input = {}) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new NexusError(ERROR_CODES.VALIDATION_ERROR, 'El evento de espacio debe ser un objeto válido.');
  }
  if (!input.item_id || typeof input.item_id !== 'string') {
    throw new NexusError(ERROR_CODES.VALIDATION_ERROR, 'item_id es obligatorio en space_events.', { field: 'item_id' });
  }
  if (!VALID_EVENT_TYPES.includes(input.event_type)) {
    throw new NexusError(ERROR_CODES.VALIDATION_ERROR, `event_type inválido: ${input.event_type}`, { field: 'event_type' });
  }
  if (input.duration_minutes !== undefined && input.duration_minutes !== null && input.duration_minutes !== '') {
    const mins = Number(input.duration_minutes);
    if (!Number.isFinite(mins) || mins < 0) {
      throw new NexusError(ERROR_CODES.VALIDATION_ERROR, 'duration_minutes debe ser >= 0.', { field: 'duration_minutes' });
    }
  }
  return {
    item_id: input.item_id.trim(),
    event_type: input.event_type,
    event_date: input.event_date || null,
    value_num: input.value_num !== undefined && input.value_num !== null && input.value_num !== '' ? Number(input.value_num) : null,
    unit: input.unit ? String(input.unit).trim() : null,
    duration_minutes:
      input.duration_minutes !== undefined && input.duration_minutes !== null && input.duration_minutes !== ''
        ? Math.round(Number(input.duration_minutes))
        : null,
    notes: input.notes !== undefined && input.notes !== null ? String(input.notes).trim() : '',
    attrs: input.attrs && typeof input.attrs === 'object' && !Array.isArray(input.attrs) ? input.attrs : {},
    origin: typeof input.origin === 'string' && input.origin.trim() ? input.origin.trim() : 'human',
  };
}

export function validateSpaceLinkInput(input = {}) {
  if (!input || typeof input !== 'object') {
    throw new NexusError(ERROR_CODES.VALIDATION_ERROR, 'El enlace entre entidades debe ser un objeto.');
  }
  const required = ['source_type', 'source_id', 'target_type', 'target_id', 'relation'];
  for (const field of required) {
    if (typeof input[field] !== 'string' || !input[field].trim()) {
      throw new NexusError(ERROR_CODES.VALIDATION_ERROR, `${field} es obligatorio para enlazar entidades.`, { field });
    }
  }
  if (!VALID_LINK_RELATIONS.includes(input.relation)) {
    throw new NexusError(ERROR_CODES.VALIDATION_ERROR, `relation inválida: ${input.relation}`, { field: 'relation' });
  }
  return {
    source_type: input.source_type.trim(),
    source_id: input.source_id.trim(),
    target_type: input.target_type.trim(),
    target_id: input.target_id.trim(),
    relation: input.relation.trim(),
    is_primary: input.is_primary === false || input.is_primary === 0 ? 0 : 1,
  };
}
