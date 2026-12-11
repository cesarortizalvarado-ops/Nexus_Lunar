import { apiFetch, escapeHtml, showToast } from '../api.js';
import { state } from '../state.js';
import {
  filterLibrariesForSpace,
  loadSpaceLibraries,
  renderSpaceLibrariesSection,
  renderSpaceSubTabs,
} from './space-libraries-widget.js';

export const EXTENDED_SPACE_META = {
  learning: {
    id: 'learning',
    icon: '📚',
    title: 'Aprendizaje y Conocimiento',
    subtitle: 'Cursos, idiomas, temarios, libros, notas atómicas y progreso por horas de práctica.',
    badge: 'Estudio y Tutor',
    defaultKind: 'course',
    categories: ['Cursos y Temarios', 'Idiomas', 'Libros y Medios', 'Notas Atómicas', 'Práctica'],
    placeholder: 'Ej. Curso C++ moderno: punteros inteligentes o Libro Hábitos Atómicos',
    emptyHint: 'Ejemplo: "Curso de C++ Moderno (45%)" o "Nota atómica sobre memoria dinámica".',
    voiceTip: 'Pídele al asistente: "Guarda en Aprendizaje el curso C++ Moderno con 15% de avance".',
  },
  home_logistics: {
    id: 'home_logistics',
    icon: '🏠',
    title: 'Hogar, Vehículos y Documentos',
    subtitle: 'Bienes del hogar, mantenimientos recurrentes, pólizas, trámites y proveedores de confianza.',
    badge: 'Patrimonio',
    defaultKind: 'maintenance',
    categories: ['Mantenimiento Hogar', 'Vehículos', 'Garantías e Inventario', 'Documentos y Pólizas', 'Trámites'],
    placeholder: 'Ej. Servicio de aceite cada 6 meses o Póliza de seguro vence el 15',
    emptyHint: 'Ejemplo: "Cambio de aceite cada 6 meses" o "Póliza de seguro de auto".',
    voiceTip: 'Pídele al asistente: "Anota en Hogar renovar póliza de auto el 20 de octubre".',
  },
  creative: {
    id: 'creative',
    icon: '🎵',
    title: 'Creativo y Contenido',
    subtitle: 'Tablero Kanban de piezas creativas, banco de ideas asistido por IA, canales y proyectos.',
    badge: 'Contenido y Negocio',
    defaultKind: 'piece',
    categories: ['Almacén de Ideas', 'Producción en Curso', 'Calendario Editorial', 'Monetización y Redes', 'Guiones y Letras'],
    placeholder: 'Ej. Pista Nocturne (mezcla) o Idea: flujo local-first con IA',
    emptyHint: 'Ejemplo: "Canción Luna Gris (en revisión)" o "Idea de Reel semanal sobre productividad local".',
    voiceTip: 'Pídele al asistente: "Anota en Creativo una idea de video sobre IA local sin nube".',
  },
  career: {
    id: 'career',
    icon: '💼',
    title: 'Trabajo y Empleo',
    subtitle: 'Seguimiento de tu empleo actual, entregables, clientes/oportunidades y logros (puedes pausarlo en Ajustes).',
    badge: 'Empleo Activo',
    defaultKind: 'work_item',
    categories: ['Proyecto Laboral', 'Reuniones / Minutas', 'Clientes / Freelance', 'Vacantes / CV', 'Portafolio'],
    placeholder: 'Ej. Minuta de reunión semanal o Propuesta para cliente',
    emptyHint: 'Ejemplo: "Entregable semanal de oficina" o "Oportunidad de colaboración Q2".',
    voiceTip: 'Pídele al asistente: "Guarda en Trabajo preparar minuta para la junta del miércoles".',
  },
  social: {
    id: 'social',
    icon: '🤝',
    title: 'Vida, Relaciones y Ocio',
    subtitle: 'Vínculos personales por contactar, planes o viajes y lista de películas, series, videojuegos o música.',
    badge: 'Vida Social',
    defaultKind: 'person',
    categories: ['Personas / Vínculos', 'Películas y Series', 'Videojuegos y Música', 'Viajes', 'Lugares Recomendados'],
    placeholder: 'Ej. Película Interestelar o Llamar a mamá cada 7 días',
    emptyHint: 'Ejemplo: "Mamá (contactar cada 7 días)" o "Ver película Duna Parte 2".',
    voiceTip: 'Pídele al asistente: "Anota en Vida y Ocio ver la película Duna parte 2 el sábado".',
  },
  family_care: {
    id: 'family_care',
    icon: '👪',
    title: 'Familia, Cuidados y Mascotas',
    subtitle: 'Personas a tu cuidado, mascotas, vacunas, medicinas, escuela y citas.',
    badge: 'Cuidados',
    defaultKind: 'care_task',
    categories: ['Personas a tu cuidado', 'Mascotas', 'Cuidados recurrentes', 'Citas y escuela'],
    placeholder: 'Ej. Vacuna de Luna cada 365 días o Junta escolar el viernes',
    emptyHint: 'Ejemplo: "Desparasitar a Luna cada 90 días" o "Junta de la escuela el 20".',
    voiceTip: 'Pídele al asistente: "Anota en Familia la vacuna del perro cada año".',
  },
  fiscal: {
    id: 'fiscal',
    icon: '🧾',
    title: 'Fiscal y Trámites',
    subtitle: 'Declaraciones, e.firma, constancias y gastos deducibles, con avisos antes de que venzan.',
    badge: 'Impuestos',
    defaultKind: 'tax_obligation',
    categories: ['Declaraciones', 'Documentos fiscales', 'Deducibles'],
    placeholder: 'Ej. Declaración anual 2026 o e.firma vence el 10 de agosto',
    emptyHint: 'Ejemplo: "e.firma (vence 2027-08-10)" o "Consulta dental deducible $800".',
    voiceTip: 'Pídele al asistente: "Anota en Fiscal que mi e.firma vence el 10 de agosto".',
  },
};

const CREATIVE_STAGES = [
  { status: 'in_production', title: '🛠 En Producción', next: 'review', nextLabel: '→ Revisión' },
  { status: 'review', title: '🔍 En Revisión', next: 'scheduled', nextLabel: '→ Programar' },
  { status: 'scheduled', title: '📅 Programada', next: 'published', nextLabel: '→ Publicar' },
  { status: 'published', title: '🚀 Publicada', next: null, nextLabel: null },
];

const STATUS_LABELS = {
  raw: 'Borrador',
  maturing: 'Madurando',
  converted: 'Convertida',
  discarded: 'Descartada',
  in_production: 'En Producción',
  review: 'En Revisión',
  scheduled: 'Programada',
  published: 'Publicada',
  active: 'Activo',
  paused: 'En Pausa',
  completed: 'Completado',
  pending: 'Pendiente',
  in_progress: 'En Curso',
  contact: 'Primer Contacto',
  proposal: 'Propuesta',
  closed: 'Cerrado',
  maintenance: 'En Servicio',
  retired: 'Retirado',
  pending_renewal: 'Por Renovar',
  overdue: 'Atrasado',
  planning: 'Planeando',
  confirmed: 'Confirmado',
  cancelled: 'Cancelado',
  abandoned: 'Abandonado',
  archived: 'Archivado',
};

function renderV2ItemRow(item, spaceId, catalogKinds = {}) {
  const isEditing = state.editingV2ItemId === item.id;
  const kindDef = catalogKinds[item.kind] || { label: item.kind, statuses: [item.status] };
  const isDone = item.status === 'completed' || item.status === 'published';
  const attrs = item.attrs || {};

  const badges = [];
  if (item.is_sensitive) {
    badges.push('<span class="badge space-chip-sensitive">🔒 Privado</span>');
  }
  badges.push(`<span class="badge ${isDone ? 'badge-ok' : 'badge-accent'}">${escapeHtml(STATUS_LABELS[item.status] || item.status)}</span>`);

  const metaParts = [
    kindDef.label || item.kind,
    item.due_date ? `Fecha: ${item.due_date}` : null,
    item.amount !== null && item.amount !== undefined ? `$${item.amount}` : null,
    attrs.platform ? `Canal: ${attrs.platform}` : null,
    attrs.recurrence_months ? `Cada ${attrs.recurrence_months}m` : null,
    attrs.contact_frequency_days ? `Cada ${attrs.contact_frequency_days}d` : null,
    attrs.horasPorSemana ? `${attrs.horasPorSemana} h/semana en tu agenda` : null,
    attrs.notes || null,
  ].filter(Boolean);

  let quickAction = '';
  if (spaceId === 'learning' && item.kind === 'course' && item.status !== 'completed') {
    quickAction = `<button type="button" class="btn btn-secondary btn-sm" data-log-v2-session="${escapeHtml(item.id)}" title="Registrar 30 min de práctica">+30 min</button>`;
  } else if ((spaceId === 'home_logistics' && ['maintenance', 'obligation', 'asset', 'digital', 'mobility'].includes(item.kind)) || (spaceId === 'family_care' && item.kind === 'care_task') || (spaceId === 'fiscal' && item.kind === 'document')) {
    quickAction = `<button type="button" class="btn btn-secondary btn-sm" data-log-v2-service="${escapeHtml(item.id)}" title="Registrar mantenimiento o renovación">✓ Renovar / Hecho</button>`;
  } else if (spaceId === 'social' && item.kind === 'person') {
    quickAction = `<button type="button" class="btn btn-secondary btn-sm" data-log-v2-contact="${escapeHtml(item.id)}" title="Registrar contacto de hoy">✓ Contactado hoy</button>`;
  } else if (spaceId === 'creative' && item.kind === 'idea') {
    quickAction = `<button type="button" class="btn btn-secondary btn-sm" data-brainstorm-idea="${escapeHtml(item.title)}" title="Aterrizar con IA">✦ Ideas IA</button>
      <button type="button" class="btn btn-secondary btn-sm" data-promote-creative-idea="${escapeHtml(item.id)}" title="Convertir en pieza en producción">→ Producción</button>`;
  }

  return `
    <div class="notion-check-row-wrap">
      <div class="notion-check-row ${isDone ? 'is-done' : ''}">
        <button
          type="button"
          class="notion-checkbox ${isDone ? 'checked' : ''}"
          data-toggle-v2-done="${escapeHtml(item.id)}"
          data-v2-kind="${escapeHtml(item.kind)}"
          data-v2-status="${escapeHtml(item.status)}"
          aria-pressed="${isDone ? 'true' : 'false'}"
          title="Marcar completado / reabrir"
        >${isDone ? '✓' : ''}</button>
        <div class="notion-check-body">
          <strong>${escapeHtml(item.title)}</strong>
          <small>${escapeHtml(metaParts.join(' · '))}</small>
          ${
            spaceId === 'learning' && item.kind === 'course'
              ? `
            <div style="margin-top:6px;display:flex;align-items:center;gap:8px;">
              <div class="progress-bar-track" style="max-width:220px;">
                <div class="progress-bar-fill" style="width:${Math.min(100, Math.max(0, Number(attrs.progress_pct || 0)))}%;"></div>
              </div>
              <small class="mono">${Math.min(100, Math.max(0, Number(attrs.progress_pct || 0)))}%</small>
            </div>
          `
              : ''
          }
        </div>
        <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;">
          ${badges.join('')}
          ${quickAction}
          <button type="button" class="btn btn-secondary btn-sm" data-edit-v2-item="${escapeHtml(item.id)}" title="Editar en línea">✎</button>
        </div>
      </div>
      ${
        isEditing
          ? `
        <form class="notion-inline-edit space-v2-inline-form" data-id="${escapeHtml(item.id)}" data-area="${escapeHtml(spaceId)}">
          <div class="field-row">
            <label class="field"><span>Título *</span><input type="text" name="title" required value="${escapeHtml(item.title)}"></label>
            <label class="field"><span>Estado</span>
              <select name="status">
                ${(kindDef.statuses || [item.status]).map((st) => `<option value="${escapeHtml(st)}" ${item.status === st ? 'selected' : ''}>${escapeHtml(STATUS_LABELS[st] || st)}</option>`).join('')}
              </select>
            </label>
            <label class="field"><span>Fecha</span><input type="date" name="due_date" value="${escapeHtml(item.due_date || '')}"></label>
          </div>
          <div class="field-row">
            <label class="field"><span>Notas / Detalle</span><input type="text" name="notes" value="${escapeHtml(attrs.notes || '')}" placeholder="Detalles..."></label>
            ${
              spaceId === 'learning' && item.kind === 'course'
                ? `<label class="field"><span>Avance (%)</span><input type="number" name="progress_pct" min="0" max="100" value="${escapeHtml(attrs.progress_pct ?? 0)}"></label>`
                : ''
            }
            ${['learning', 'creative', 'career'].includes(spaceId)
              ? `<label class="field"><span>Horas por semana</span><input type="number" name="horasPorSemana" min="0" max="40" step="0.5" value="${escapeHtml(attrs.horasPorSemana ?? '')}"></label>`
              : ''}
            <label class="checkbox-inline" style="align-self:flex-end;">
              <input type="checkbox" name="is_sensitive" ${item.is_sensitive ? 'checked' : ''}>
              <span>🔒 Privado (excluir de IA)</span>
            </label>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button type="submit" class="btn btn-primary btn-sm">Guardar cambios</button>
            <button type="button" class="btn btn-secondary btn-sm" data-cancel-v2-edit="true">Cancelar</button>
          </div>
        </form>
      `
          : ''
      }
    </div>
  `;
}

function renderSummaryHeader(summary) {
  const kpis = Array.isArray(summary?.kpis) ? summary.kpis : [];
  const alerts = Array.isArray(summary?.needsAttention) ? summary.needsAttention : [];
  return `
    ${
      kpis.length > 0
        ? `
      <div class="stats-grid">
        ${kpis
          .map(
            (k) => `
          <div class="stat-box">
            <span>${escapeHtml(k.label)}</span>
            <strong>${escapeHtml(k.value)}</strong>
            <small>${escapeHtml(k.sub || '')}</small>
          </div>
        `
          )
          .join('')}
      </div>
    `
        : ''
    }
    ${
      alerts.length > 0
        ? `
      <div class="list-stack" style="margin-bottom:14px;">
        ${alerts
          .map(
            (a) => `
          <div class="alert-banner ${a.severity === 'err' ? 'err' : a.severity === 'warn' ? 'warn' : 'info'}">
            <span><strong>${escapeHtml(a.title)}:</strong> ${escapeHtml(a.detail || '')}</span>
          </div>
        `
          )
          .join('')}
      </div>
    `
        : ''
    }
  `;
}

function renderCreativeProgress(items, catalogKinds, meta) {
  const pieces = items.filter((i) => i.kind === 'piece');
  const ideas = items.filter((i) => i.kind === 'idea');
  const others = items.filter((i) => i.kind !== 'piece' && i.kind !== 'idea');

  return `
    <article class="card notion-page" style="margin-bottom:14px;">
      <div class="card-head">
        <div>
          <h3>🎬 Tablero de Piezas Creativas (${pieces.length})</h3>
          <small>Canciones, videos o piezas en flujo semanal · Avanza etapas con un clic</small>
        </div>
        <button type="button" class="btn btn-primary btn-sm" data-space-tab-space="creative" data-space-tab="update">+ Nueva pieza o idea</button>
      </div>
      <div class="kanban-board">
        ${CREATIVE_STAGES.map((col) => {
          const colItems = pieces.filter((p) => p.status === col.status);
          return `
            <div class="kanban-col">
              <div class="kanban-col-head">
                <span>${escapeHtml(col.title)}</span>
                <span class="badge">${colItems.length}</span>
              </div>
              ${
                colItems.length > 0
                  ? colItems
                      .map(
                        (p) => `
                    <div class="kanban-card">
                      <strong>${escapeHtml(p.title)}</strong>
                      <small style="color:var(--text-secondary);">
                        ${escapeHtml([p.attrs?.platform, p.due_date ? `Meta: ${p.due_date}` : null].filter(Boolean).join(' · ') || 'Sin canal')}
                      </small>
                      <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:4px;">
                        ${
                          col.next
                            ? `<button type="button" class="btn btn-primary btn-sm" data-advance-v2-stage="${escapeHtml(p.id)}" data-next-stage="${escapeHtml(col.next)}">${escapeHtml(col.nextLabel)}</button>`
                            : ''
                        }
                        <button type="button" class="btn btn-secondary btn-sm" data-edit-v2-item="${escapeHtml(p.id)}" title="Editar">✎</button>
                      </div>
                    </div>
                  `
                      )
                      .join('')
                  : '<small style="color:var(--text-secondary);font-size:11px;">Sin piezas en esta etapa.</small>'
              }
            </div>
          `;
        }).join('')}
      </div>
    </article>

    <article class="card notion-page">
      <div class="card-head">
        <div>
          <h3>💡 Banco de Ideas y Proyectos (${ideas.length + others.length})</h3>
          <small>Aterriza ideas con la IA o promuévelas directo al tablero de producción</small>
        </div>
      </div>
      <div class="list-stack">
        ${
          [...ideas, ...others].length > 0
            ? [...ideas, ...others].map((item) => renderV2ItemRow(item, 'creative', catalogKinds)).join('')
            : `<div class="empty-state" style="padding:16px;"><strong>${escapeHtml(meta.emptyHint)}</strong><small style="display:block;margin-top:6px;">💡 ${escapeHtml(meta.voiceTip)}</small></div>`
        }
      </div>
    </article>
  `;
}

export async function renderExtendedSpaceView(spaceId, contentEl) {
  const meta = EXTENDED_SPACE_META[spaceId];
  if (!meta) return;

  const [v2ItemsRes, v2Summary, v2CatalogRes, spaceLibs, snap, legacyRecords] = await Promise.all([
    apiFetch(`/api/spaces/v2/items?area=${encodeURIComponent(spaceId)}&limit=120`).catch(() => ({ items: [] })),
    apiFetch(`/api/spaces/v2/summary?area=${encodeURIComponent(spaceId)}`).catch(() => ({ kpis: [], needsAttention: [] })),
    apiFetch(`/api/spaces/v2/catalog?area=${encodeURIComponent(spaceId)}`).catch(() => ({ areaCatalog: { kinds: {} } })),
    loadSpaceLibraries(spaceId),
    spaceId === 'career' ? apiFetch('/api/spaces/snapshot').catch(() => null) : Promise.resolve(null),
    apiFetch(`/api/domains/records?domain=${encodeURIComponent(spaceId)}`).catch(() => []),
  ]);

  const items = Array.isArray(v2ItemsRes?.items) ? v2ItemsRes.items : [];
  const catalogKinds = v2CatalogRes?.areaCatalog?.kinds || {};
  const legacyList = Array.isArray(legacyRecords) ? legacyRecords : [];
  const activeTab = state.spaceTabs?.[spaceId] || 'progress';

  let bodyHtml = '';
  if (activeTab === 'progress') {
    const careerCard =
      spaceId === 'career'
        ? `
      <article class="card" style="margin-bottom:14px;">
        <div class="card-head">
          <div>
            <h3>💼 Empleos y Horarios Fijos Vinculados</h3>
            <small>Conectado con Agenda Semanal y Finanzas · Puedes pausar este espacio desde Ajustes cuando lo necesites</small>
          </div>
          <button type="button" class="btn btn-secondary btn-sm" data-jump-view="plan">Editar en Agenda Semanal</button>
        </div>
        <div class="list-stack">
          ${
            (snap?.profile?.employments || [])
              .map(
                (emp) => `
              <div class="list-row">
                <span><strong>${escapeHtml(emp.title || 'Empleo')}</strong> <small>(${emp.type === 'fixed' ? 'Empleo fijo' : escapeHtml(emp.type)})</small></span>
                <span class="mono">${(emp.workingHoursWindows || []).length} bloque(s) horario(s)</span>
              </div>
            `
              )
              .join('') || '<small style="color:var(--text-secondary);">Sin empleo fijo configurado todavía. Agrégalo en Agenda Semanal → Horarios Fijos.</small>'
          }
        </div>
      </article>
    `
        : '';

    const mainSpaceBlock =
      spaceId === 'creative'
        ? renderCreativeProgress(items, catalogKinds, meta)
        : `
      <article class="card notion-page">
        <div class="card-head">
          <div>
            <h3>${escapeHtml(meta.icon)} ${escapeHtml(meta.title)} (${items.length})</h3>
            <small>Acciones rápidas, progreso vivo y edición en línea con ✎</small>
          </div>
          <button type="button" class="btn btn-primary btn-sm" data-space-tab-space="${escapeHtml(spaceId)}" data-space-tab="update">+ Agregar elemento</button>
        </div>
        <div class="list-stack">
          ${
            items.length > 0
              ? items.map((item) => renderV2ItemRow(item, spaceId, catalogKinds)).join('')
              : `
            <div class="empty-state" style="padding:18px;">
              <strong>Aún no tienes elementos en ${escapeHtml(meta.title)}</strong>
              <p style="margin:6px 0;">${escapeHtml(meta.emptyHint || '')}</p>
              <small style="color:var(--text-secondary);display:block;margin-bottom:10px;">💡 ${escapeHtml(meta.voiceTip || '')}</small>
              <button type="button" class="btn btn-primary btn-sm" data-space-tab-space="${escapeHtml(spaceId)}" data-space-tab="update">+ Crear primer elemento</button>
            </div>
          `
          }
        </div>
      </article>
    `;

    const legacyBlock =
      legacyList.length > 0
        ? `
      <article class="card" style="margin-top:14px;">
        <div class="card-head">
          <div><h3>Registros rápidos previos (${legacyList.length})</h3><small>Notas simples anteriores del espacio</small></div>
        </div>
        <div class="list-stack">
          ${legacyList
            .map(
              (rec) => `
            <div class="list-row">
              <span>${escapeHtml(rec.title)} <small style="color:var(--text-secondary);">(${escapeHtml(rec.category)})</small></span>
              <button type="button" class="btn btn-secondary btn-sm" data-toggle-domain-record="${escapeHtml(rec.id)}">${rec.status === 'COMPLETED' ? '✓ Listo' : 'Pendiente'}</button>
            </div>
          `
            )
            .join('')}
        </div>
      </article>
    `
        : '';

    bodyHtml = `
      ${renderSummaryHeader(v2Summary)}
      ${careerCard}
      ${mainSpaceBlock}
      ${legacyBlock}
    `;
  } else if (activeTab === 'update') {
    const kindEntries = Object.entries(catalogKinds);
    bodyHtml = `
      <article class="card notion-page">
        <div class="card-head">
          <div>
            <h3>Agregar a ${escapeHtml(meta.title)}</h3>
            <small>Se guarda estructurado con su catálogo del área y queda conectado con el asistente y tu agenda</small>
          </div>
        </div>
        <form id="space-v2-item-form" class="list-stack">
          <input type="hidden" name="area" value="${escapeHtml(spaceId)}" />
          <div class="field-row">
            <label class="field"><span>Tipo de elemento</span>
              <select name="kind">
                ${kindEntries.map(([k, def]) => `<option value="${escapeHtml(k)}" ${k === meta.defaultKind ? 'selected' : ''}>${escapeHtml(def.label)}</option>`).join('')}
              </select>
            </label>
            <label class="field"><span>Título *</span><input type="text" name="title" required placeholder="${escapeHtml(meta.placeholder)}"></label>
            <label class="field"><span>Fecha objetivo / vencimiento (opc.)</span><input type="date" name="due_date"></label>
          </div>
          <div class="field-row">
            ${
              spaceId === 'creative'
                ? '<label class="field"><span>Canal / Plataforma</span><input type="text" name="platform" placeholder="Ej. YouTube, Spotify, TikTok"></label>'
                : ''
            }
            ${
              spaceId === 'learning'
                ? '<label class="field"><span>Avance inicial (%)</span><input type="number" name="progress_pct" min="0" max="100" value="0"></label>'
                : ''
            }
            ${
              ['home_logistics', 'family_care'].includes(spaceId)
                ? '<label class="field"><span>Cada cuántos meses (recurrencia)</span><input type="number" name="recurrence_months" min="0" placeholder="Ej. 6 o 12"></label>'
                : ''
            }
            ${
              spaceId === 'social'
                ? '<label class="field"><span>Frecuencia de contacto (días)</span><input type="number" name="contact_frequency_days" min="0" placeholder="Ej. 14"></label>'
                : ''
            }
            <label class="field"><span>Monto estimado (opcional)</span><input type="number" name="amount" step="0.01" placeholder="0.00"></label>
          </div>
          <div class="field-row">
            ${['learning', 'creative', 'career'].includes(spaceId)
              ? '<label class="field"><span>Horas por semana (para tu agenda)</span><input type="number" name="horasPorSemana" min="0" max="40" step="0.5" placeholder="Ej. 3"></label>'
              : ''}
            ${['home_logistics', 'career', 'family_care', 'fiscal'].includes(spaceId)
              ? '<label class="field"><span>Minutos que toma (opc.)</span><input type="number" name="minutosEstimados" min="5" max="600" placeholder="Ej. 45"></label>'
              : ''}
            ${['home_logistics', 'family_care'].includes(spaceId)
              ? '<label class="field"><span>Última vez que se hizo (opc.)</span><input type="date" name="ultimaVez"></label>'
              : ''}
            ${spaceId === 'family_care'
              ? '<label class="field"><span>Hora de la cita (opc.)</span><input type="time" name="hora"></label><label class="field"><span>Duración (min)</span><input type="number" name="duracionMin" min="15" max="720" placeholder="60"></label><label class="field"><span>Cumpleaños (opc.)</span><input type="date" name="cumpleanos"></label>'
              : ''}
            ${['home_logistics', 'fiscal'].includes(spaceId)
              ? '<label class="field"><span>Días que tarda el trámite (opc.)</span><input type="number" name="diasTramite" min="1" max="365" placeholder="Ej. 30"></label>'
              : ''}
            ${spaceId === 'social'
              ? '<label class="field"><span>Último contacto (opc.)</span><input type="date" name="ultimoContacto"></label><label class="field"><span>Hora de la salida (opc.)</span><input type="time" name="hora"></label><label class="field"><span>Duración (min)</span><input type="number" name="duracionMin" min="15" max="720" placeholder="120"></label>'
              : ''}
          </div>
          <small class="muted">Con estos datos Nexus pone el tiempo en tu borrador semanal. Sin ellos, solo se guarda aquí.</small>
          <label class="field"><span>Notas o detalle (opcional)</span><textarea name="notes" rows="2" placeholder="Avance, detalles clave o recordatorio..."></textarea></label>
          <label class="checkbox-inline">
            <input type="checkbox" name="is_sensitive">
            <span>🔒 Marcar como información privada (no se enviará al contexto de la IA)</span>
          </label>
          <div><button type="submit" class="btn btn-primary btn-sm">Guardar Elemento</button></div>
        </form>
      </article>
    `;
  } else if (activeTab === 'configure') {
    bodyHtml = `
      <article class="card notion-page">
        <div class="card-head">
          <div>
            <h3>Gestión y Privacidad (${items.length} registros)</h3>
            <small>Edita estados, privacidad o visibilidad del espacio en Ajustes</small>
          </div>
          <button type="button" class="btn btn-secondary btn-sm" data-jump-view="system">Permisos y visibilidad</button>
        </div>
        <div class="list-stack">
          ${
            items.length > 0
              ? items.map((item) => renderV2ItemRow(item, spaceId, catalogKinds)).join('')
              : '<small style="color:var(--text-secondary);">Sin registros todavía en este espacio.</small>'
          }
        </div>
      </article>
    `;
  } else {
    bodyHtml = renderSpaceLibrariesSection(spaceId, { spaceTitle: meta.title });
  }

  const libCount = filterLibrariesForSpace(spaceId, state.libraries).length || spaceLibs.length;

  contentEl.innerHTML = `
    <section class="notion-page-hero">
      <div class="notion-hero-title">
        <div class="notion-hero-icon" aria-hidden="true">${meta.icon}</div>
        <div>
          <h2>${escapeHtml(meta.title)}</h2>
          <p>${escapeHtml(meta.subtitle)}</p>
        </div>
      </div>
      <span class="badge badge-accent">${escapeHtml(meta.badge)}</span>
    </section>

    ${renderSpaceSubTabs(spaceId, activeTab, { libraries: libCount })}
    ${bodyHtml}
  `;
}

export async function handleExtendedSpaceClick(e, rerender) {
  const stageBtn = e.target.closest('[data-advance-v2-stage]');
  if (stageBtn) {
    const id = stageBtn.dataset.advanceV2Stage;
    const nextStage = stageBtn.dataset.nextStage;
    await apiFetch(`/api/spaces/v2/items/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ status: nextStage }),
    });
    showToast(`Pieza movida a: ${STATUS_LABELS[nextStage] || nextStage}.`, { type: 'ok' });
    await rerender();
    return true;
  }

  const promoteBtn = e.target.closest('[data-promote-creative-idea]');
  if (promoteBtn) {
    const id = promoteBtn.dataset.promoteCreativeIdea;
    await apiFetch(`/api/spaces/v2/items/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ status: 'converted' }),
    });
    const row = promoteBtn.closest('.notion-check-row');
    const title = row?.querySelector('strong')?.textContent?.trim() || 'Nueva pieza';
    await apiFetch('/api/spaces/v2/items', {
      method: 'POST',
      body: JSON.stringify({ area: 'creative', kind: 'piece', title, status: 'in_production', parent_id: id }),
    });
    showToast('Idea convertida y enviada al tablero de Producción.', { type: 'ok' });
    await rerender();
    return true;
  }

  const sessionBtn = e.target.closest('[data-log-v2-session]');
  if (sessionBtn) {
    await apiFetch('/api/spaces/v2/events', {
      method: 'POST',
      body: JSON.stringify({ item_id: sessionBtn.dataset.logV2Session, event_type: 'session', duration_minutes: 30, notes: 'Sesión rápida 30 min' }),
    });
    showToast('Sesión de estudio (+30 min) registrada.', { type: 'ok' });
    await rerender();
    return true;
  }

  const serviceBtn = e.target.closest('[data-log-v2-service]');
  if (serviceBtn) {
    await apiFetch('/api/spaces/v2/events', {
      method: 'POST',
      body: JSON.stringify({ item_id: serviceBtn.dataset.logV2Service, event_type: 'service', notes: 'Mantenimiento / renovación completada' }),
    });
    showToast('Servicio registrado y próxima fecha recalculada.', { type: 'ok' });
    await rerender();
    return true;
  }

  const contactBtn = e.target.closest('[data-log-v2-contact]');
  if (contactBtn) {
    await apiFetch('/api/spaces/v2/events', {
      method: 'POST',
      body: JSON.stringify({ item_id: contactBtn.dataset.logV2Contact, event_type: 'contact', notes: 'Contacto registrado desde UI' }),
    });
    showToast('Contacto de hoy registrado.', { type: 'ok' });
    await rerender();
    return true;
  }

  const toggleV2Btn = e.target.closest('[data-toggle-v2-done]');
  if (toggleV2Btn) {
    const id = toggleV2Btn.dataset.toggleV2Done;
    const kind = toggleV2Btn.dataset.v2Kind;
    const cur = toggleV2Btn.dataset.v2Status;
    const isCurrentlyDone = cur === 'completed' || cur === 'published';
    let nextStatus = isCurrentlyDone ? 'active' : 'completed';
    if (kind === 'piece') nextStatus = isCurrentlyDone ? 'in_production' : 'published';
    else if (kind === 'idea') nextStatus = isCurrentlyDone ? 'raw' : 'converted';
    else if (kind === 'work_item') nextStatus = isCurrentlyDone ? 'pending' : 'completed';
    else if (kind === 'opportunity') nextStatus = isCurrentlyDone ? 'active' : 'closed';
    else if (kind === 'plan') nextStatus = isCurrentlyDone ? 'planning' : 'completed';

    await apiFetch(`/api/spaces/v2/items/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ status: nextStatus }),
    });
    showToast(isCurrentlyDone ? 'Elemento reabierto.' : 'Elemento completado.', { type: 'ok' });
    await rerender();
    return true;
  }

  const editV2Btn = e.target.closest('[data-edit-v2-item]');
  if (editV2Btn) {
    const id = editV2Btn.dataset.editV2Item;
    state.editingV2ItemId = state.editingV2ItemId === id ? null : id;
    await rerender();
    return true;
  }

  if (e.target.closest('[data-cancel-v2-edit]')) {
    state.editingV2ItemId = null;
    await rerender();
    return true;
  }

  const toggleBtn = e.target.closest('[data-toggle-domain-record]');
  if (toggleBtn) {
    const id = toggleBtn.dataset.toggleDomainRecord;
    const res = await apiFetch(`/api/domains/records/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify({}),
    });
    showToast(res.status === 'COMPLETED' ? 'Elemento marcado como completado.' : 'Elemento reabierto.', { type: 'ok' });
    await rerender();
    return true;
  }

  const ideaBtn = e.target.closest('[data-brainstorm-idea]');
  if (ideaBtn) {
    const title = ideaBtn.dataset.brainstormIdea;
    const chatInput = document.getElementById('chat-input');
    if (chatInput) {
      chatInput.value = `Ayúdame a aterrizar esta idea creativa "${title}": dame pasos concretos, tiempo semanal sugerido, formato para redes y cómo convertirla en proyecto o meta si conviene.`;
      chatInput.focus();
      showToast('Prompt listo en el chat: pulsa Enviar para recibir sugerencias de la IA.', { type: 'info' });
    }
    return true;
  }

  return false;
}

export async function handleExtendedSpaceSubmit(form, rerender) {
  if (form.classList.contains('space-v2-inline-form')) {
    const id = form.dataset.id;
    const fd = new FormData(form);
    const attrs = {};
    if (fd.has('notes')) attrs.notes = String(fd.get('notes') || '').trim();
    if (fd.has('progress_pct')) attrs.progress_pct = Number(fd.get('progress_pct') || 0);
    if (fd.has('horasPorSemana')) attrs.horasPorSemana = Number(fd.get('horasPorSemana') || 0);
    await apiFetch(`/api/spaces/v2/items/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify({
        title: String(fd.get('title') || '').trim(),
        status: fd.get('status'),
        due_date: fd.get('due_date') || null,
        is_sensitive: fd.get('is_sensitive') === 'on',
        attrs,
      }),
    });
    state.editingV2ItemId = null;
    showToast('Elemento actualizado en línea.', { type: 'ok' });
    await rerender();
    return true;
  }

  if (form.id !== 'space-v2-item-form') return false;
  const fd = new FormData(form);
  const area = String(fd.get('area') || '');
  const attrs = {};
  if (fd.get('notes')) attrs.notes = String(fd.get('notes')).trim();
  if (fd.get('platform')) attrs.platform = String(fd.get('platform')).trim();
  if (fd.get('progress_pct')) attrs.progress_pct = Number(fd.get('progress_pct'));
  if (fd.get('recurrence_months')) attrs.recurrence_months = Number(fd.get('recurrence_months'));
  if (fd.get('contact_frequency_days')) attrs.contact_frequency_days = Number(fd.get('contact_frequency_days'));
  for (const k of ['horasPorSemana', 'minutosEstimados', 'duracionMin', 'diasTramite']) if (fd.get(k)) attrs[k] = Number(fd.get(k));
  for (const k of ['ultimaVez', 'ultimoContacto', 'hora', 'cumpleanos']) if (fd.get(k)) attrs[k] = String(fd.get(k));

  const amountRaw = fd.get('amount');
  await apiFetch('/api/spaces/v2/items', {
    method: 'POST',
    body: JSON.stringify({
      area,
      kind: fd.get('kind'),
      title: String(fd.get('title') || '').trim(),
      due_date: fd.get('due_date') || null,
      amount: amountRaw ? Number(amountRaw) : null,
      is_sensitive: fd.get('is_sensitive') === 'on',
      attrs,
    }),
  });
  showToast('Elemento guardado en tu espacio.', { type: 'ok' });
  if (area) {
    state.spaceTabs = { ...(state.spaceTabs || {}), [area]: 'progress' };
  }
  await rerender();
  return true;
}
