import { renderActivityImportCard } from './imports-widget.js';
import { apiFetch, escapeHtml, FALLBACK_CLINICAL_RANGES, FALLBACK_EXERCISES, loadSleepLog, showToast, todayLocalIso } from '../api.js';
import { renderBodyBoard } from './health-board.js';
import { state } from '../state.js';
import {
  loadSpacesData,
  renderBiometricsAndClinicalCards,
} from './spaces-view.js';
import {
  filterLibrariesForSpace,
  loadSpaceLibraries,
  renderSpaceLibrariesSection,
  renderSpaceSubTabs,
} from './space-libraries-widget.js';

export async function renderHealthView(contentEl) {
  const [snap, sleepLogs, spaceLibs, medicalData, medicalSummary] = await Promise.all([
    loadSpacesData(),
    loadSleepLog(todayLocalIso(state.health?.timezone)),
    loadSpaceLibraries('health'),
    apiFetch('/api/spaces/v2/items?area=health_medical').catch(() => ({ items: [] })),
    apiFetch('/api/spaces/v2/summary?area=health_medical').catch(() => ({ kpis: [] })),
  ]);

  const activeTab = state.spaceTabs?.health || 'progress';
  const recentSleep = (Array.isArray(sleepLogs) ? sleepLogs : []).slice(0, 3);
  const medicalItems = Array.isArray(medicalData?.items) ? medicalData.items : [];
  const appointments = medicalItems.filter((i) => i.kind === 'medical_appointment');
  const medications = medicalItems.filter((i) => i.kind === 'medication');
  const profile = snap?.profile;
  const bio = profile?.biometrics;
  const latestLab = snap?.latestClinicalPanel;
  const exercises = state.catalog?.standardExercises || FALLBACK_EXERCISES;
  const clinicalRanges = state.catalog?.clinicalRanges || FALLBACK_CLINICAL_RANGES;

  let bodyHtml = '';
  if (activeTab === 'progress') {
    bodyHtml = `
      <div class="stats-grid">
        <div class="stat-box"><span>PESO ACTUAL</span><strong>${bio ? `${escapeHtml(bio.currentWeightKg)} kg` : 'Sin perfil *'}</strong><small>${bio ? `Estatura ${escapeHtml(bio.heightCm)} cm` : 'Obligatorio para agenda'}</small></div>
        <div class="stat-box"><span>PANEL CLÍNICO</span><strong>${latestLab ? 'Registrado' : 'Sin datos'}</strong><small>${latestLab ? escapeHtml(String(latestLab.recordedAt || '').slice(0, 10)) : 'Opcional para filtro clínico'}</small></div>
        <div class="stat-box"><span>SUEÑO (DESDE SALUD MENTAL)</span><strong>${recentSleep.length > 0 ? escapeHtml(`${recentSleep[0].hours} h`) : 'Sin registros'}</strong><small>${recentSleep.length > 0 ? `${recentSleep.length} registro(s) medidos` : 'Regístralo en Check-in o Salud Mental'}</small></div>
        <div class="stat-box"><span>HORARIO FIJO EN AGENDA</span><strong>${(profile?.employments || []).length > 0 ? `${(profile.employments || []).length} bloque(s)` : 'Sin configurar'}</strong><small>Se edita en Agenda Semanal / Trabajo</small></div>
      </div>

      <div class="grid-2">
        <article class="card">
          <div class="card-head">
            <div>
              <h3>Resumen Físico y Clínico</h3>
              <small>Estado de biometría, biomarcadores y descanso conectado</small>
            </div>
            <button type="button" class="btn btn-primary btn-sm" data-space-tab-space="health" data-space-tab="update">✏️ Actualizar peso / clínica</button>
          </div>
          <div class="list-stack">
            <div class="list-row"><span>Biometría base</span><strong>${bio ? `${escapeHtml(bio.currentWeightKg)} kg · ${escapeHtml(bio.heightCm)} cm` : 'Pendiente *'}</strong></div>
            <div class="list-row"><span>Último descanso (desde Salud Mental)</span><small>${recentSleep[0] ? escapeHtml(recentSleep[0].summary) : 'Sin registros aún'}</small></div>
          </div>
          <div style="margin-top:10px;display:flex;gap:8px;flex-wrap:wrap;">
            <button type="button" class="btn btn-secondary btn-sm" data-jump-view="mental">🌙 Registrar Sueño en Salud Mental</button>
            <button type="button" class="btn btn-secondary btn-sm" data-jump-view="nutrition">🥗 Ir a Nutrición</button>
          </div>
        </article>

        <article class="card">
          <div class="card-head">
            <div>
              <h3>Perfil Biométrico y Clínico</h3>
              <small>Peso objetivo, biometría base y rangos de laboratorio</small>
            </div>
            <button type="button" class="btn btn-secondary btn-sm" data-space-tab-space="health" data-space-tab="update">⚙️ Modificar biometría y clínica</button>
          </div>
          <p style="margin:0 0 10px;font-size:13px;color:var(--text-secondary);">
            Mantén tu peso actualizado para que el motor ajuste calorías, ejercicios y metas físicas sin desviaciones.
          </p>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button type="button" class="btn btn-secondary btn-sm" data-space-tab-space="health" data-space-tab="libraries">🏋 Ver ejercicios estándar (${exercises.length})</button>
            <button type="button" class="btn btn-secondary btn-sm" data-jump-view="career">💼 Ver horarios en Trabajo</button>
          </div>
        </article>
      </div>

      <article class="card" style="margin-top:14px;">
        <div class="card-head">
          <div>
            <h3>🩺 Citas Médicas y Medicación Preventiva (${medicalItems.length})</h3>
            <small>Seguimiento privado de consultas, estudios y tomas (marcado como sensible: no se envía al contexto de la IA)</small>
          </div>
          <span class="badge space-chip-sensitive">🔒 Privado · Solo local</span>
        </div>
        <div class="grid-2">
          <div class="list-stack">
            <strong style="font-size:12px;color:var(--text-secondary);">CITAS Y MEDICACIÓN ACTIVA</strong>
            ${
              medicalItems.length > 0
                ? medicalItems
                    .map((item) => {
                      const isDone = item.status === 'completed';
                      const icon = item.kind === 'medication' ? '💊' : '🩺';
                      const detail = [
                        item.kind === 'medication' ? item.attrs?.dosage || item.attrs?.frequency : item.attrs?.specialty || item.attrs?.doctor,
                        item.due_date ? `Fecha: ${item.due_date}` : null,
                      ]
                        .filter(Boolean)
                        .join(' · ');
                      return `
                      <div class="list-row">
                        <div>
                          <strong>${icon} ${escapeHtml(item.title)}</strong>
                          <div style="font-size:12px;color:var(--text-secondary);">${escapeHtml(detail || (item.kind === 'medication' ? 'Medicación activa' : 'Cita programada'))}</div>
                        </div>
                        <div style="display:flex;gap:6px;align-items:center;">
                          <span class="badge ${isDone ? 'badge-ok' : 'badge-accent'}">${isDone ? 'Completado' : item.kind === 'medication' ? 'Activo' : 'Agendada'}</span>
                          ${
                            item.kind === 'medication'
                              ? `<button type="button" class="btn btn-secondary btn-sm" data-health-medical-intake="${escapeHtml(item.id)}">✓ Toma</button>`
                              : !isDone
                                ? `<button type="button" class="btn btn-secondary btn-sm" data-health-medical-done="${escapeHtml(item.id)}">✓ Asistida</button>`
                                : ''
                          }
                        </div>
                      </div>
                    `;
                    })
                    .join('')
                : `<small style="color:var(--text-secondary);">${escapeHtml((medicalSummary?.kpis?.[0]?.sub) || 'Sin citas ni medicación registrada.')}</small>`
            }
          </div>
          <form id="health-medical-form" class="list-stack">
            <strong style="font-size:12px;color:var(--text-secondary);">AGREGAR CITA O MEDICACIÓN</strong>
            <div class="field-row">
              <label class="field"><span>Tipo</span>
                <select name="kind">
                  <option value="medical_appointment">Cita médica / Estudio</option>
                  <option value="medication">Medicación / Suplemento</option>
                </select>
              </label>
              <label class="field"><span>Título *</span><input type="text" name="title" required placeholder="Ej. Limpieza dental o Vitamina D"></label>
            </div>
            <div class="field-row">
              <label class="field"><span>Fecha próxima</span><input type="date" name="due_date"></label>
              <label class="field"><span>Detalle (especialidad / dosis)</span><input type="text" name="detail" placeholder="Ej. Dra. Pérez · 2000 UI"></label>
            </div>
            <div><button type="submit" class="btn btn-primary btn-sm">+ Guardar en Salud Física</button></div>
          </form>
        </div>
      </article>
    `;
  } else if (activeTab === 'update') {
    state.activityDays = await apiFetch('/api/activity').catch(() => []);
    bodyHtml = `${renderBiometricsAndClinicalCards(snap)}${renderActivityImportCard()}`;
  } else if (activeTab === 'configure') {
    bodyHtml = `
      ${!profile?.biometrics ? renderBiometricsAndClinicalCards(snap) : '<article class="card"><div class="card-head"><div><h3>Configuración Física</h3><small>Tus horarios fijos laborales están en Trabajo para mantener Salud Física enfocada en cuerpo y entrenamiento</small></div><button type="button" class="btn btn-secondary btn-sm" data-jump-view="career">💼 Ver horarios en Trabajo</button></div></article>'}
    `;
  } else {
    bodyHtml = `
      ${renderSpaceLibrariesSection('health', { spaceTitle: 'Salud Física y Ejercicios' })}
      <div class="grid-2" style="margin-top:14px;">
        <article class="card">
          <div class="card-head"><h3>Ejercicios Estándar Base</h3><span class="badge">${exercises.length}</span></div>
          <div class="list-stack">
            ${exercises
              .map(
                (ex) => `
              <div class="list-row">
                <div><strong>${escapeHtml(ex.name)}</strong><div style="font-size:12px;color:var(--text-secondary);">${escapeHtml(ex.category)}</div></div>
                <span class="mono">${escapeHtml(ex.mets)} MET · ${escapeHtml(ex.defaultDurationMinutes)}m</span>
              </div>
            `
              )
              .join('')}
          </div>
        </article>
        <article class="card">
          <div class="card-head"><h3>Rangos Clínicos de Referencia</h3><span class="badge">Determinista</span></div>
          <div class="table-wrap">
            <table>
              <thead><tr><th>Biomarcador</th><th>Mín</th><th>Máx</th><th>Unidad</th></tr></thead>
              <tbody>
                ${Object.values(clinicalRanges)
                  .map(
                    (r) => `
                  <tr>
                    <td>${escapeHtml(r.label)}</td>
                    <td class="mono">${escapeHtml(r.min)}</td>
                    <td class="mono">${escapeHtml(r.max)}</td>
                    <td>${escapeHtml(r.unit)}</td>
                  </tr>
                `
                  )
                  .join('')}
              </tbody>
            </table>
          </div>
        </article>
      </div>
    `;
  }

  // Avances = el tablero; lo escrito queda plegado debajo
  if (activeTab === 'progress') {
    bodyHtml = `${await renderBodyBoard()}<details class="card tb-mas"><summary>Datos, detalle y formularios</summary>${bodyHtml}</details>`;
  }

  const libCount = filterLibrariesForSpace('health', state.libraries).length || spaceLibs.length;

  contentEl.innerHTML = `
${activeTab === 'progress' ? '' : `<section class="notion-page-hero">
      <div class="notion-hero-title">
        <div class="notion-hero-icon" aria-hidden="true">🫀</div>
        <div>
          <h2>Salud Física y Rendimiento</h2>
          <p>Biometría, análisis clínicos, ejercicios base y biblioteca de salud física.</p>
        </div>
      </div>
      <button type="button" class="btn btn-secondary btn-sm" data-jump-view="nutrition">🥗 Ir a Nutrición</button>
    </section>`}

    ${renderSpaceSubTabs('health', activeTab, { libraries: libCount })}
    ${bodyHtml}
  `;
}

export async function handleHealthClick(e, rerender) {
  const intakeBtn = e.target.closest('[data-health-medical-intake]');
  if (intakeBtn) {
    await apiFetch('/api/spaces/v2/events', {
      method: 'POST',
      body: JSON.stringify({
        item_id: intakeBtn.dataset.healthMedicalIntake,
        event_type: 'session',
        notes: 'Toma registrada desde Salud Física',
      }),
    });
    showToast('Toma registrada.', { type: 'ok' });
    await rerender();
    return true;
  }

  const doneBtn = e.target.closest('[data-health-medical-done]');
  if (doneBtn) {
    await apiFetch(`/api/spaces/v2/items/${encodeURIComponent(doneBtn.dataset.healthMedicalDone)}`, {
      method: 'PATCH',
      body: JSON.stringify({ status: 'completed' }),
    });
    showToast('Cita médica marcada como completada.', { type: 'ok' });
    await rerender();
    return true;
  }

  return false;
}

export async function handleHealthSubmit(form, rerender) {
  if (form.id !== 'health-medical-form') return false;
  const fd = new FormData(form);
  const kind = fd.get('kind') === 'medication' ? 'medication' : 'medical_appointment';
  const detail = String(fd.get('detail') || '').trim();
  const attrs = kind === 'medication' ? (detail ? { dosage: detail } : {}) : detail ? { specialty: detail } : {};
  await apiFetch('/api/spaces/v2/items', {
    method: 'POST',
    body: JSON.stringify({
      area: 'health_medical',
      kind,
      title: String(fd.get('title') || '').trim(),
      status: kind === 'medication' ? 'active' : 'scheduled',
      due_date: fd.get('due_date') || null,
      is_sensitive: true,
      attrs,
    }),
  });
  showToast(kind === 'medication' ? 'Medicación guardada de forma privada.' : 'Cita médica agendada.', { type: 'ok' });
  await rerender();
  return true;
}
