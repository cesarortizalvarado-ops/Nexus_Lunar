import { apiFetch, DAY_NAMES, escapeHtml, loadSleepLog, showToast, todayLocalIso } from '../api.js';
import { renderMindBoard } from './health-board.js';
import { renderMoodEnergySparkline } from '../charts-svg.js';
import { state } from '../state.js';
import {
  filterLibrariesForSpace,
  loadSpaceLibraries,
  renderSpaceLibrariesSection,
  renderSpaceSubTabs,
} from './space-libraries-widget.js';

const MOOD_LABELS = [
  ['great', 'Excelente'],
  ['good', 'Bien'],
  ['calm', 'Tranquilo'],
  ['focused', 'Enfocado'],
  ['neutral', 'Neutral'],
  ['tired', 'Cansado'],
  ['stressed', 'Estresado'],
  ['anxious', 'Ansioso'],
  ['low', 'Bajo'],
  ['very_low', 'Muy bajo'],
];

function subtractDaysIso(dateStr, days) {
  const [y, m, d] = String(dateStr).split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d - days)).toISOString().slice(0, 10);
}

const TONOS_ANIMO = ['#ff6b6b', '#ff9f5a', '#f5c451', '#8fd46a', '#4ade80'];

function renderDayGrid(matrix, estilo, texto, elegido) {
  const huecos = matrix.length ? new Date(`${matrix[0].date}T12:00:00Z`).getUTCDay() : 0;
  return `<div class="day-grid">${['D', 'L', 'M', 'M', 'J', 'V', 'S'].map((x) => `<small class="muted">${x}</small>`).join('')}${'<span></span>'.repeat(huecos)}${matrix.map((d) => `<button type="button" class="day-cell ${d.date === elegido ? 'is-selected' : ''}" data-heatmap-date="${escapeHtml(d.date)}" style="${estilo(d)}" title="${escapeHtml(`${d.date}: ${texto(d)}`)}" aria-label="${escapeHtml(`${d.date}: ${texto(d)}`)}">${Number(d.date.slice(8))}</button>`).join('')}</div>`;
}

export async function renderMentalView(contentEl) {
  const refDate = todayLocalIso(state.health?.timezone);
  const fromDate = subtractDaysIso(refDate, Math.max(1, state.habitsMoodDays - 1));
  const [habitsMood, readiness, sleepLogs, spaceLibs, noche] = await Promise.all([
    apiFetch(`/api/dashboard/habits-mood?from=${encodeURIComponent(fromDate)}&to=${encodeURIComponent(refDate)}`),
    apiFetch(`/api/system/readiness?referenceDate=${encodeURIComponent(refDate)}`).catch(() => null),
    loadSleepLog(refDate),
    loadSpaceLibraries('mental'),
    apiFetch(`/api/night/context?date=${refDate}`).catch(() => null),
  ]);
  const pendientes = [
    ...(noche?.cuestionarios_pendientes ?? []).map((q) => q.nombre),
    ...(noche?.habitos ?? []).filter((h) => !h.estado).map((h) => h.nombre),
  ];
  state.dashHabitsMood = habitsMood;
  state.readiness = readiness;

  if (!state.selectedHeatmapDate || !(habitsMood.dailyMatrix || []).some((d) => d.date === state.selectedHeatmapDate)) {
    state.selectedHeatmapDate = refDate;
  }

  const activeTab = state.spaceTabs?.mental || 'progress';
  const moodSum = habitsMood.moodSummary || {};
  const matrix = habitsMood.dailyMatrix || [];
  const todayMood = matrix.find((d) => d.date === refDate)?.mood || null;
  const stress = readiness?.stressAlert;
  const selectedDay = matrix.find((d) => d.date === state.selectedHeatmapDate);
  const recentSleep = (Array.isArray(sleepLogs) ? sleepLogs : []).slice(0, 6);

  const hasMoodEntries = (moodSum.entriesCount ?? 0) > 0;
  let bodyHtml = '';
  if (activeTab === 'progress') {
    bodyHtml = `
      ${
        state.lastCrisisAlert
          ? `
        <div class="alert-banner err" style="margin-bottom:14px;flex-direction:column;align-items:flex-start;">
          <div style="display:flex;width:100%;justify-content:space-between;align-items:center;gap:8px;">
            <strong>Apoyo Inmediato y Líneas de Ayuda</strong>
            <button type="button" class="btn btn-secondary btn-sm" id="mental-dismiss-crisis-btn">Cerrar aviso</button>
          </div>
          <div style="white-space:pre-line;font-size:13px;">${escapeHtml(state.lastCrisisAlert.message)}</div>
        </div>
      `
          : ''
      }
      <div class="stats-grid">
        <div class="stat-box"><span>ÁNIMO PROMEDIO</span><strong>${moodSum.averageMood !== null && moodSum.averageMood !== undefined ? `${escapeHtml(moodSum.averageMood)}/5` : 'Sin datos'}</strong><small>${moodSum.entriesCount ?? 0} día(s) registrados</small></div>
        <div class="stat-box"><span>ENERGÍA PROMEDIO</span><strong>${moodSum.averageEnergy !== null && moodSum.averageEnergy !== undefined ? `${escapeHtml(moodSum.averageEnergy)}/5` : 'Sin datos'}</strong><small>Últimos ${state.habitsMoodDays} días</small></div>
        <div class="stat-box"><span>ESTRÉS PROMEDIO</span><strong>${moodSum.averageStress !== null && moodSum.averageStress !== undefined ? `${escapeHtml(moodSum.averageStress)}/5` : 'Sin datos'}</strong><small>${!hasMoodEntries ? 'Sin datos' : stress?.detected ? 'Alerta activa' : 'En rango sano'}</small></div>
        <div class="stat-box"><span>SUEÑO REGISTRADO</span><strong>${recentSleep.length > 0 ? escapeHtml(`${recentSleep[0].hours} h${recentSleep[0].quality ? ` (${recentSleep[0].quality})` : ''}`) : 'Sin datos'}</strong><small>${recentSleep.length} noche(s) recientes</small></div>
      </div>

      ${
        stress?.detected
          ? `
        <div class="alert-banner err" style="flex-direction:column;align-items:flex-start;">
          <strong>Alerta de Estrés (${escapeHtml(stress.maxStressLevel)}/5 el ${escapeHtml(stress.latestEntryDate)}):</strong>
          <span>${escapeHtml(stress.message)}</span>
          ${stress.recommendedExercises?.length ? `<small>Ejercicios sugeridos: ${stress.recommendedExercises.map((e) => `${escapeHtml(e.name)} (${e.defaultDurationMinutes} min)`).join(' · ')}</small>` : ''}
          ${stress.recommendedDocs?.length ? `<small>Guías en Bibliotecas: ${stress.recommendedDocs.map((d) => escapeHtml(d.title)).join(', ')}</small>` : ''}
        </div>
      `
          : ''
      }

      <article class="card">
        <div class="card-head">
          <div>
            <h3>Mapa Emocional y Tendencia de Energía</h3>
            <small>Ventana actual: últimos ${state.habitsMoodDays} días</small>
          </div>
          <button type="button" class="btn btn-primary btn-sm" data-space-tab-space="mental" data-space-tab="update">✏️ Registrar ánimo o sueño</button>
        </div>
        <div class="grid-2">
          <div>
            <div class="eyebrow" style="margin-bottom:8px;">Hábitos cumplidos (todos juntos)</div>
            ${renderDayGrid(matrix, (d) => (d.habits?.completionRate ? `background:rgba(139,92,246,${(0.25 + 0.75 * d.habits.completionRate).toFixed(2)})` : ''), (d) => (d.habits?.completionRate === null || d.habits?.completionRate === undefined ? 'sin hábitos marcados' : `${Math.round(d.habits.completionRate * 100)} % de hábitos`), state.selectedHeatmapDate)}
            <small class="muted">Más color: más hábitos cumplidos. Sin color: ninguno.</small>
          </div>
          <div>
            <div class="eyebrow" style="margin-bottom:8px;">Ánimo por día</div>
            ${renderDayGrid(matrix, (d) => (d.mood ? `background:${TONOS_ANIMO[d.mood.mood_score - 1]};color:#14102b` : ''), (d) => (d.mood ? `ánimo ${d.mood.mood_score} de 5` : 'sin ánimo anotado'), state.selectedHeatmapDate)}
            <small class="muted">Rojo: muy mal · amarillo: regular · verde: muy bien.</small>
          </div>
        </div>
        ${
          selectedDay
            ? `<div class="day-inspector"><strong>${escapeHtml(selectedDay.date)} (${escapeHtml(DAY_NAMES[selectedDay.dayOfWeek] || '')}):</strong> ${selectedDay.mood ? `Ánimo ${selectedDay.mood.mood_score}/5 · Energía ${selectedDay.mood.energy_level}/5 · Estrés ${selectedDay.mood.stress_level}/5` : 'Sin check-in registrado ese día.'}</div>`
            : ''
        }
      </article>

      ${pendientes.length ? `<article class="card"><div class="card-head"><h3>Pendientes de hoy</h3><button type="button" class="btn btn-primary btn-sm" data-jump-view="cierre">Cerrar el día</button></div><div class="list-stack">${pendientes.map((t) => `<div class="list-row"><span>${escapeHtml(t)}</span></div>`).join('')}</div></article>` : ''}

      <article class="card">
        <div class="card-head">
          <h3>Historial Reciente de Sueño</h3>
          <button type="button" class="btn btn-secondary btn-sm" data-space-tab-space="mental" data-space-tab="update">+ Registrar sueño</button>
        </div>
        <div class="list-stack">
          ${
            recentSleep.length > 0
              ? recentSleep.map((s) => `<div class="list-row"><span>${escapeHtml(s.date)}</span><small>${escapeHtml(`${s.hours} h${s.quality ? ` · ${s.quality}` : ''}`)}</small></div>`).join('')
              : '<small style="color:var(--text-secondary);">Sin registros de sueño todavía. Registra tus horas de descanso para cruzarlas con tu energía.</small>'
          }
        </div>
      </article>
    `;
  } else if (activeTab === 'update') {
    bodyHtml = `
      <article class="card">
        <div class="card-head">
          <div>
            <h3>Check-in Emocional y Momentos de Estrés</h3>
            <small>Registra cómo te sientes hoy o si tuviste un pico de estrés</small>
          </div>
        </div>
        <form id="mental-mood-form" class="panel-elevated">
          <div class="field-row">
            <label class="field"><span>Fecha</span><input type="date" name="entry_date" value="${escapeHtml(refDate)}" required></label>
            <label class="field"><span>Ánimo (1–5)</span><input type="number" name="mood_score" min="1" max="5" value="${escapeHtml(todayMood?.mood_score ?? 4)}" required></label>
            <label class="field"><span>Energía (1–5)</span><input type="number" name="energy_level" min="1" max="5" value="${escapeHtml(todayMood?.energy_level ?? 4)}" required></label>
            <label class="field"><span>Estrés (1–5)</span><input type="number" name="stress_level" min="1" max="5" value="${escapeHtml(todayMood?.stress_level ?? 2)}" required></label>
            <label class="field"><span>Estado</span>
              <select name="mood_label">
                <option value="" ${!todayMood?.mood_label ? 'selected' : ''}>Selecciona cómo te sientes...</option>
                ${MOOD_LABELS.map(([val, lbl]) => `<option value="${val}" ${todayMood?.mood_label === val ? 'selected' : ''}>${escapeHtml(lbl)}</option>`).join('')}
              </select>
            </label>
          </div>
          <div class="field-row" style="margin-top:10px;align-items:end;">
            <label class="field"><span>Disparadores (coma)</span><input type="text" name="triggers" value="${escapeHtml((todayMood?.triggers || []).join(', '))}" placeholder="trabajo, descanso, ejercicio"></label>
            <label class="field"><span>Nota</span><input type="text" name="notes" value="${escapeHtml(todayMood?.notes ?? '')}" placeholder="¿Qué influyó hoy?"></label>
            <button type="submit" class="btn btn-primary btn-sm">Guardar Check-in</button>
          </div>
        </form>
      </article>

      <article class="card">
        <div class="card-head">
          <div>
            <h3>Registrar Sueño y Descanso</h3>
            <small>Se guarda en Memoria y alimenta el cruce de energía diaria y rendimiento físico</small>
          </div>
        </div>
        <form id="mental-sleep-form" class="field-row" style="align-items:end;">
          <label class="field"><span>Fecha</span><input type="date" name="sleep_date" value="${escapeHtml(refDate)}" required></label>
          <label class="field"><span>Horas dormidas</span><input type="number" name="sleep_hours" step="0.5" min="1" max="16" placeholder="Ej. 7.5" required></label>
          <label class="field"><span>Calidad</span>
            <select name="sleep_quality" required>
              <option value="" selected disabled>Selecciona calidad...</option>
              <option value="5">Excelente</option>
              <option value="4">Buena</option>
              <option value="3">Regular</option>
              <option value="2">Mala / Interrumpida</option>
            </select>
          </label>
          <label class="field"><span>Nota</span><input type="text" name="sleep_note" placeholder="Ej. Me desperté descansado"></label>
          <button type="submit" class="btn btn-primary">Registrar Sueño</button>
        </form>
      </article>
    `;
  } else if (activeTab === 'configure') {
    bodyHtml = `
      <article class="card">
        <div class="card-head">
          <div>
            <h3>Configuración de Bienestar y Ventana de Análisis</h3>
            <small>Elige cuántos días se muestran en tu mapa de calor emocional y tendencias</small>
          </div>
        </div>
        <label class="field" style="max-width:240px;">
          <span>Ventana histórica de Salud Mental</span>
          <select id="mental-range-select">
            <option value="14" ${state.habitsMoodDays === 14 ? 'selected' : ''}>Últimos 14 días</option>
            <option value="30" ${state.habitsMoodDays === 30 ? 'selected' : ''}>Últimos 30 días</option>
            <option value="60" ${state.habitsMoodDays === 60 ? 'selected' : ''}>Últimos 60 días</option>
          </select>
        </label>
      </article>
    `;
  } else {
    bodyHtml = renderSpaceLibrariesSection('mental', { spaceTitle: 'Salud Mental y Descanso' });
  }

  // Avances = el tablero; lo escrito queda plegado debajo
  if (activeTab === 'progress') {
    bodyHtml = `${await renderMindBoard()}<details class="card tb-mas"><summary>Datos, detalle y formularios</summary>${bodyHtml}</details>`;
  }

  const libCount = filterLibrariesForSpace('mental', state.libraries).length || spaceLibs.length;

  contentEl.innerHTML = `
${activeTab === 'progress' ? '' : `<section class="notion-page-hero">
      <div class="notion-hero-title">
        <div class="notion-hero-icon" aria-hidden="true">🌙</div>
        <div>
          <h2>Salud Mental, Sueño y Bienestar</h2>
          <p>Ánimo, energía, horas de sueño, alertas de estrés y protocolos personales de calma.</p>
        </div>
      </div>
      <span class="badge ${!hasMoodEntries ? '' : stress?.detected ? 'badge-err' : 'badge-ok'}">${!hasMoodEntries ? 'Sin datos recientes' : stress?.detected ? `Estrés elevado (${stress.maxStressLevel}/5)` : 'Estado estable'}</span>
    </section>`}

    ${renderSpaceSubTabs('mental', activeTab, { libraries: libCount })}
    ${bodyHtml}
  `;
}

export async function handleMentalClick(e, rerender) {
  const heatmapCell = e.target.closest('[data-heatmap-date]');
  if (heatmapCell) {
    state.selectedHeatmapDate = heatmapCell.dataset.heatmapDate;
    await rerender();
    return true;
  }
  if (e.target.id === 'mental-dismiss-crisis-btn') {
    state.lastCrisisAlert = null;
    await rerender();
    return true;
  }
  return false;
}

export async function handleMentalChange(e, rerender) {
  if (e.target.id === 'mental-range-select') {
    state.habitsMoodDays = Number(e.target.value) || 30;
    await rerender();
    return true;
  }
  return false;
}

export async function handleMentalSubmit(form, rerender) {
  const fd = new FormData(form);
  if (form.id === 'mental-mood-form') {
    const triggers = String(fd.get('triggers') || '').split(',').map((s) => s.trim()).filter(Boolean);
    const selectedLabel = String(fd.get('mood_label') || '').trim();
    const res = await apiFetch('/api/wellbeing/moods', {
      method: 'POST',
      body: JSON.stringify({
        entry_date: fd.get('entry_date'),
        mood_score: Number(fd.get('mood_score')),
        energy_level: Number(fd.get('energy_level')),
        stress_level: Number(fd.get('stress_level')),
        ...(selectedLabel ? { mood_label: selectedLabel } : {}),
        triggers,
        notes: fd.get('notes') || '',
      }),
    });
    if (res?.crisisAlert) {
      state.lastCrisisAlert = res.crisisAlert;
      showToast('Aviso de apoyo inmediato activado en pantalla.', { type: 'err' });
    } else {
      showToast('Registro emocional guardado.', { type: 'ok' });
    }
    state.selectedHeatmapDate = fd.get('entry_date');
    await rerender();
    return true;
  }

  if (form.id === 'mental-sleep-form') {
    const date = fd.get('sleep_date');
    const hours = fd.get('sleep_hours');
    const quality = fd.get('sleep_quality');
    const note = String(fd.get('sleep_note') || '').trim();
    // H-47: va al registro del día, que es lo que lee la agenda (semana de alivio)
    const body = { date, sleep_hours: Number(hours), sleep_quality: Number(quality) };
    if (note) {
      const [dia] = await apiFetch(`/api/night/checkins?from=${date}&to=${date}`).catch(() => []);
      body.night_summary = dia?.night_summary ? `${dia.night_summary} · Sueño: ${note}` : `Sueño: ${note}`;
    }
    await apiFetch('/api/night/checkin', { method: 'PATCH', body: JSON.stringify(body) });
    showToast(`Sueño registrado (${hours} h).`, { type: 'ok' });
    await rerender();
    return true;
  }

  return false;
}
