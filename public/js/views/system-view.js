import { renderWeatherSettingsCard } from './imports-widget.js';
import { apiFetch, escapeHtml, showToast } from '../api.js';
import { askTypedConfirm, pickFile } from '../dialogs.js';
import { backupNow, offerBackupBefore, restoreFromFile, saveFromServer } from '../user-files.js';
import { formatLocalDateTime, humanizeDomain, humanizeScheduleWindow } from '../human-labels.js';
import { state } from '../state.js';


function formatModelSize(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '';
  const gb = bytes / (1024 * 1024 * 1024);
  if (gb >= 1) return ` (${gb.toFixed(1)} GB)`;
  const mb = bytes / (1024 * 1024);
  return ` (${Math.round(mb)} MB)`;
}

function renderDoctorCard(report) {
  const badgeClass = report.status === 'OK' ? 'badge-ok' : report.status === 'WARN' ? 'badge-warn' : 'badge-err';
  const { storage, backups, sealedWeeks, libraries, ai } = report.checks;
  return `
    <div style="display:flex;flex-direction:column;gap:10px;">
      <div class="list-row">
        <span>Estado global del núcleo</span>
        <span class="badge ${badgeClass}">${escapeHtml(report.status)}</span>
      </div>
      <div class="stats-grid">
        <div class="stat-box"><span>SQLITE</span><strong>v${escapeHtml(storage.schema_version)}</strong><small>${storage.ok ? 'Íntegro' : 'Error'}</small></div>
        <div class="stat-box"><span>SEMANAS SELLADAS</span><strong>${sealedWeeks.validCount}/${sealedWeeks.total}</strong><small>Sello inválido: ${sealedWeeks.corruptedIds.length}</small></div>
        <div class="stat-box"><span>RECETAS / INSUMOS</span><strong>${libraries.recipesCount} / ${libraries.inventoryProductsCount}</strong><small>Respaldos: ${backups.count}</small></div>
        <div class="stat-box"><span>IA / OLLAMA</span><strong>${escapeHtml(ai.mode)}</strong><small>${ai.available ? `${ai.models.length} modelos` : 'Modo determinista activo'}</small></div>
      </div>
      ${
        report.recommendations.length > 0
          ? `
        <div class="list-stack">
          ${report.recommendations.map((rec) => `<div class="alert-banner warn"><span>${escapeHtml(rec)}</span></div>`).join('')}
        </div>
      `
          : '<div class="alert-banner ok"><span>Todas las verificaciones operativas están listas.</span></div>'
      }
    </div>
  `;
}

function renderAiAndMcpCard() {
  const cfg = state.aiConfig || { configured: false, endpoint: null, model: null, defaultEndpoint: 'http://127.0.0.1:11434' };
  const probe = state.ollamaModels || { available: false, endpoint: cfg.defaultEndpoint || 'http://127.0.0.1:11434', models: [] };
  const endpointValue = cfg.endpoint || probe.endpoint || 'http://127.0.0.1:11434';
  const currentModel = cfg.model || '';
  const downloadedModels = Array.isArray(probe.models) ? probe.models : [];
  const routerInfo = state.modelRouter || { router: {}, vramCheck: { fitsCleanly: true, warning: null } };
  const router = routerInfo.router || {};

  const optionItems = [];
  const seenNames = new Set();
  for (const m of downloadedModels) {
    seenNames.add(m.name);
    const selected = m.name === currentModel ? 'selected' : '';
    const extra = m.parameter_size ? ` · ${m.parameter_size}` : '';
    optionItems.push(
      `<option value="${escapeHtml(m.name)}" ${selected}>${escapeHtml(m.name + extra + formatModelSize(m.size))}</option>`
    );
  }
  if (currentModel && !seenNames.has(currentModel)) {
    optionItems.unshift(
      `<option value="${escapeHtml(currentModel)}" selected>${escapeHtml(currentModel)} (guardado, no detectado)</option>`
    );
  }
  if (optionItems.length === 0) {
    optionItems.push('<option value="">Sin modelos descargados detectados</option>');
  }

  const loadedState = state.ollamaLoaded || { available: false, loadedModels: [] };
  const loadedModels = Array.isArray(loadedState.loadedModels) ? loadedState.loadedModels : [];
  const otherLoaded = loadedModels.filter((m) => !currentModel || m.name !== currentModel);

  let aiBadge = cfg.configured
    ? '<span class="badge badge-ok">IA Activa</span>'
    : '<span class="badge badge-warn">Determinista Puro</span>';
  if (state.vramUnloading) {
    aiBadge = '<span class="badge badge-warn">Liberando memoria...</span>';
  } else if (cfg.configured && otherLoaded.length > 0) {
    aiBadge = `<span class="badge badge-warn">Memoria ocupada (${escapeHtml(otherLoaded.map((m) => m.name).join(', '))})</span>`;
  } else if (cfg.configured && routerInfo.vramCheck?.fitsCleanly === false) {
    aiBadge = '<span class="badge badge-warn">IA Lista · Offloading a RAM</span>';
  } else if (cfg.configured && loadedState.available && loadedModels.length <= 1) {
    aiBadge = '<span class="badge badge-ok">IA Lista · VRAM verificada</span>';
  }

  const loadedSummaryText = loadedState.available
    ? loadedModels.length > 0
      ? `En memoria ahora: ${loadedModels.map((m) => `${m.name}${formatModelSize(m.size_vram || m.size)}`).join(', ')}`
      : 'En memoria ahora: 0 modelos cargados (VRAM libre).'
    : 'En memoria: Ollama apagado o sin respuesta.';
  const probeNotice = probe.available
    ? `<div class="alert-banner ok"><span>Ollama local conectado (${downloadedModels.length} modelo(s) descargados).</span></div>`
    : `<div class="alert-banner warn"><span>No se detectó Ollama activo${probe.error ? ` (${escapeHtml(probe.error)})` : ''}. Puedes seguir operando en modo determinista o encender Ollama arriba.</span></div>`;

  const vramWarningBanner = routerInfo.vramCheck?.warning
    ? `<div class="alert-banner warn" style="margin-top:8px;"><span>⚠ ${escapeHtml(routerInfo.vramCheck.warning)}</span></div>`
    : '';

  const buildRouterOptions = (selectedValue) => [
    `<option value="">Usar modelo activo (${escapeHtml(currentModel || 'ninguno')})</option>`,
    ...downloadedModels.map(
      (m) => `<option value="${escapeHtml(m.name)}" ${m.name === selectedValue ? 'selected' : ''}>${escapeHtml(m.name + formatModelSize(m.size))}</option>`
    ),
  ].join('');

  return `
    <article class="card">
      <div class="card-head">
        <div>
          <h3>IA Local (Ollama) y Router Multi-Modelo</h3>
          <small>Asistente agéntico con escritura reversible (Deshacer); tus cálculos y reglas siguen siendo 100% deterministas</small>
        </div>
        ${aiBadge}
      </div>

      ${probeNotice}
      ${vramWarningBanner}

      <div class="grid-2" style="margin-top:12px;">
        <div style="display:flex;flex-direction:column;gap:10px;">
          <label class="field">
            <span>Dirección local de Ollama</span>
            <input type="url" id="ai-endpoint-input" class="mono" value="${escapeHtml(endpointValue)}" placeholder="http://127.0.0.1:11434" />
          </label>
          <label class="field">
            <span>Modelo activo para chat diario</span>
            <select id="ai-model-select" class="mono">
              ${optionItems.join('')}
            </select>
          </label>
          <div style="display:flex;flex-wrap:wrap;gap:8px;">
            <button type="button" class="btn btn-secondary btn-sm" id="ai-refresh-models-btn">↻ Actualizar modelos</button>
            <button type="button" class="btn btn-primary btn-sm" id="ai-save-config-btn" ${state.vramUnloading ? 'disabled' : ''}>${state.vramUnloading ? 'Liberando VRAM...' : 'Guardar y Activar Modelo'}</button>
            <button type="button" class="btn btn-secondary btn-sm" id="ai-unload-vram-btn" ${state.vramUnloading ? 'disabled' : ''}>🧹 Liberar VRAM</button>
            <button type="button" class="btn btn-secondary btn-sm" id="ai-disable-btn">Usar Solo Determinista</button>
          </div>
          <small style="color:var(--text-secondary);">${escapeHtml(loadedSummaryText)}</small>
        </div>

        <form id="ai-router-form" style="display:flex;flex-direction:column;gap:8px;">
          <strong>Asignación de Modelos por Rol (Router)</strong>
          <label class="field"><span>Copiloto Diario (7B–9B recomendado)</span>
            <select name="daily" class="mono">${buildRouterOptions(router.daily)}</select>
          </label>
          <label class="field"><span>Visión / Lectura de Tickets</span>
            <select name="vision" class="mono">${buildRouterOptions(router.vision)}</select>
          </label>
          <label class="field"><span>Cola Nocturna / Sábado (Modelo grande)</span>
            <select name="night_heavy" class="mono">${buildRouterOptions(router.night_heavy)}</select>
          </label>
          <div class="field-row">
            <label class="field"><span>Embeddings (RAG)</span>
              <input type="text" name="embeddings" class="mono" value="${escapeHtml(router.embeddings || 'nomic-embed-text:latest')}">
            </label>
            <label class="field"><span>VRAM física (GB)</span>
              <input type="number" name="vramLimitGb" min="4" max="128" value="${escapeHtml(router.vramLimitGb ?? 12)}">
            </label>
          </div>
          <div><button type="submit" class="btn btn-secondary btn-sm">Guardar Roles de Modelos</button></div>
        </form>
      </div>
    </article>
  `;
}

function renderPreferencesAndSyncCards() {
  const voice = state.voiceCapabilities;
  return `
    <article class="card">
      <div class="card-head">
        <div>
          <h3>Personalización del Chat y Voz Local</h3>
          <small>Ajusta cómo envías mensajes y conecta tu futuro modelo de voz clonada</small>
        </div>
      </div>
      <div class="list-stack">
        <div class="list-row">
          <div>
            <strong>Enviar mensaje al presionar Enter</strong>
            <div style="font-size:12px;color:var(--text-secondary);">
              ${state.chatEnterToSend ? 'Activado: Enter envía · Shift+Enter salta de línea' : 'Desactivado: Enter salta de línea · Botón o Ctrl+Enter envía'}
            </div>
          </div>
          <button type="button" class="toggle-switch" id="pref-enter-send-toggle" role="switch" aria-checked="${state.chatEnterToSend ? 'true' : 'false'}" aria-label="Enviar mensaje con Enter">
            <span class="toggle-knob"></span>
          </button>
        </div>
        <div class="list-row">
          <div>
            <strong>Primer día de la semana (Agenda y Calendario)</strong>
            <div style="font-size:12px;color:var(--text-secondary);">
              Unifica cómo inician tus calendarios y vistas semanales (${state.weekStartDay === 0 ? 'Domingo' : 'Lunes'})
            </div>
          </div>
          <div style="display:flex;gap:6px;">
            <button type="button" class="btn btn-sm ${state.weekStartDay === 1 ? 'btn-primary' : 'btn-secondary'}" data-set-week-start="1">Lunes</button>
            <button type="button" class="btn btn-sm ${state.weekStartDay === 0 ? 'btn-primary' : 'btn-secondary'}" data-set-week-start="0">Domingo</button>
          </div>
        </div>
        <div class="list-row">
          <span>Reconocimiento de voz (Whisper local)</span>
          <span class="badge ${voice?.stt?.localWhisperAvailable ? 'badge-ok' : 'badge-warn'}">${voice?.stt?.localWhisperAvailable ? 'Disponible' : 'Usa dictado navegador / pendiente'}</span>
        </div>
        <div class="list-row">
          <span>Voz hablada / clonada local</span>
          <span class="badge ${voice?.tts?.externalLocalTtsConfigured ? 'badge-ok' : 'badge-accent'}">${voice?.tts?.externalLocalTtsConfigured ? `Conectada (${escapeHtml(voice.tts.voiceModel)})` : 'Lista para conectar endpoint local'}</span>
        </div>
        <small style="color:var(--text-secondary);">
          Cuando tengas tu herramienta de creación de voz clonada, conéctala en Avanzado para que Nexus Lunar hable con esa voz.
        </small>
      </div>
    </article>
  `;
}

function renderAiQueueCard() {
  const models = Array.isArray(state.ollamaModels?.models) ? state.ollamaModels.models : [];
  const queue = Array.isArray(state.aiQueue) ? state.aiQueue : [];
  return `
    <article class="card">
      <div class="card-head">
        <div>
          <h3>🌙 Cola de IA en Tiempos Muertos</h3>
          <small>Programa análisis largos mientras duermes o trabajas; los resultados llegan a Revisión de la Mañana</small>
        </div>
        <span class="badge">${queue.length} tarea(s)</span>
      </div>
      <form id="ai-queue-form" class="list-stack" style="margin-bottom:12px;">
        <div class="field-row">
          <label class="field"><span>Título</span><input type="text" name="title" required placeholder="Ej. Análisis financiero para tinaco"></label>
          <label class="field"><span>Franja horaria</span>
            <select name="scheduleWindow">
              <option value="night_22_06">Noche (22:00 – 06:00)</option>
              <option value="work_08_16">Jornada laboral (08:00 – 16:00)</option>
              <option value="saturday_early">Sábado temprano (pre-agenda)</option>
            </select>
          </label>
          <label class="field"><span>Modelo especialista</span>
            <select name="preferredModel" class="mono">
              <option value="">Usar modelo nocturno / activo</option>
              ${models.map((m) => `<option value="${escapeHtml(m.name)}">${escapeHtml(m.name)}</option>`).join('')}
            </select>
          </label>
        </div>
        <label class="field"><span>Instrucción compleja *</span><textarea name="prompt" rows="2" required placeholder="Ej. Revisa mis metas y gastos para saber si puedo ahorrar $2,000 en 1 mes."></textarea></label>
        <div><button type="submit" class="btn btn-primary btn-sm">Encolar Tarea Pesada</button></div>
      </form>
      <div class="list-stack">
        ${
          queue.length > 0
            ? queue
                .slice(0, 6)
                .map(
                  (job) => `
              <div class="list-row" style="align-items:flex-start;">
                <div>
                  <strong>${escapeHtml(job.title)}</strong>
                  <div style="font-size:12px;color:var(--text-secondary);">
                    ${escapeHtml(humanizeScheduleWindow(job.scheduleWindow))}${job.preferredModel ? ` · ${escapeHtml(job.preferredModel)}` : ''}${job.vramReleased ? ' · VRAM liberada' : ''}
                  </div>
                  ${job.resultText ? `<small>${escapeHtml(String(job.resultText).slice(0, 180))}</small>` : ''}
                </div>
                <div style="display:flex;gap:6px;align-items:center;">
                  <span class="badge ${job.jobStatus === 'COMPLETED' ? 'badge-ok' : 'badge-accent'}">${job.jobStatus === 'COMPLETED' ? 'Completada' : 'En cola'}</span>
                  ${
                    job.jobStatus !== 'COMPLETED'
                      ? `<button type="button" class="btn btn-secondary btn-sm" data-run-ai-job="${escapeHtml(job.id)}">▶ Ejecutar ahora (prueba)</button>`
                      : ''
                  }
                </div>
              </div>
            `
                )
                .join('')
            : '<small style="color:var(--text-secondary);">Sin tareas pesadas en cola todavía.</small>'
        }
      </div>
    </article>
  `;
}

// Paso 12 (I-5): qué hace Nexus con cada tipo de inferencia, y forzar un modo
// F-5 (C-7): bitácora nueva con origen, deshacer, "lo dejo" y papelera.
// Reemplaza en pantalla a la bitácora vieja del asistente (sus rutas siguen).
const ACTION_FILTERS = [
  ['', 'Todo'],
  ['inferred', 'Solo lo inferido'],
  ['USER_DIRECT', 'Lo hiciste tú'],
  ['USER_REQUEST', 'Lo pediste al asistente'],
  ['ENGINE', 'Lo hizo el motor'],
  ['EXTERNAL_AGENT', 'Llegó de un agente'],
];
const REVIEW_LABELS = { UNREVIEWED: 'Sin revisar', KEPT: 'Lo dejaste', MODIFIED: 'Lo cambiaste', UNDONE: 'Deshecho' };
function renderActionLogCard() {
  const entries = Array.isArray(state.actionLogEntries) ? state.actionLogEntries : [];
  const trash = Array.isArray(state.trashItems) ? state.trashItems : [];
  const filter = state.actionLogFilter ?? '';
  const inferred = (e) => e.origin === 'INFERRED_LLM' || e.origin === 'INFERRED_RULE';
  return `
    <article class="card">
      <div class="card-head">
        <div>
          <h3>🗂 Bitácora (${entries.length})</h3>
          <small>Todo lo que cambió, quién lo originó y cómo deshacerlo. Lo nuevo que deshaces va a la papelera.</small>
        </div>
        <label class="field" style="min-width:200px;"><span>Mostrar</span>
          <select id="action-log-filter" aria-label="Filtrar la bitácora">
            ${ACTION_FILTERS.map(([v, l]) => `<option value="${v}" ${filter === v ? 'selected' : ''}>${l}</option>`).join('')}
          </select>
        </label>
      </div>
      <div class="list-stack" style="max-height:420px;overflow:auto;">
        ${entries.length === 0 ? '<small style="color:var(--text-secondary);">No hay cambios con ese filtro.</small>' : entries.map((e) => `
          <div class="list-row" style="flex-wrap:wrap;gap:6px;">
            <div style="flex:1;min-width:220px;">
              <strong>${escapeHtml(e.summary)}</strong>
              <div style="font-size:11px;color:var(--text-secondary);">
                ${escapeHtml(formatLocalDateTime(e.occurred_at, state.health?.timezone))} · ${escapeHtml(e.origin_label ?? e.origin)}${e.inference_type ? ` · ${escapeHtml(e.inference_type)}` : ''} · ${escapeHtml(REVIEW_LABELS[e.review_status] ?? e.review_status)}${e.evidence ? ` · ${escapeHtml(e.evidence)}` : ''}
              </div>
            </div>
            <span style="display:flex;gap:6px;">
              ${inferred(e) && e.review_status === 'UNREVIEWED' ? `<button type="button" class="btn btn-secondary btn-sm" data-actionlog-keep="${escapeHtml(e.id)}">Lo dejo</button>` : ''}
              ${e.review_status === 'UNDONE' || e.undo_of ? '' : e.undoable ? `<button type="button" class="btn btn-secondary btn-sm" data-actionlog-undo="${escapeHtml(e.id)}">↩ Deshacer</button>` : `<span class="badge" title="${escapeHtml(e.undo_note ?? '')}">Sin deshacer</span>`}
            </span>
          </div>`).join('')}
      </div>
      <h4 style="margin-top:12px;">🗑 Papelera (${trash.length})</h4>
      <div class="list-stack">
        ${trash.length === 0 ? '<small style="color:var(--text-secondary);">La papelera está vacía.</small>' : trash.map((t) => `
          <div class="list-row">
            <span>${escapeHtml(t.summary)} <small class="muted">${escapeHtml(formatLocalDateTime(t.trashed_at, state.health?.timezone))}</small></span>
            <button type="button" class="btn btn-secondary btn-sm" data-trash-restore="${escapeHtml(t.id)}">Recuperar</button>
          </div>`).join('')}
      </div>
    </article>
  `;
}

async function loadActionLog() {
  const f = state.actionLogFilter ?? '';
  const q = f === 'inferred' ? 'inferred=1' : f ? `origin=${encodeURIComponent(f)}` : '';
  const [entries, trash] = await Promise.all([
    apiFetch(`/api/action-log?limit=80${q ? `&${q}` : ''}`).catch(() => []),
    apiFetch('/api/trash').catch(() => []),
  ]);
  state.actionLogEntries = Array.isArray(entries) ? entries : [];
  state.trashItems = Array.isArray(trash) ? trash : [];
}

// Fase C: puente por carpetas con agentes externos
function renderBridgeCard() {
  const b = state.bridge;
  if (!b) return '';
  const q = Array.isArray(state.bridgeQuarantine) ? state.bridgeQuarantine : [];
  return `
      <article class="card">
        <div class="card-head">
          <div>
            <h3>🌉 Puente con agentes (Gemini Tasks, Meta Muse…)</h3>
            <small>Eliges una carpeta sincronizada con Google Drive (con rclone). Nexus solo escribe ahí y no se conecta a internet</small>
          </div>
        </div>
        <form id="bridge-folder-form" class="list-stack">
          <label class="field"><span>Carpeta del puente (ruta completa)</span>
            <input type="text" name="carpeta" value="${escapeHtml(b.carpeta ?? '')}" placeholder="/home/tu_usuario/AsistentePersonal">
          </label>
          <small class="muted">${b.carpeta ? (b.disponible ? `Conectada · ${b.pendientes} archivo(s) esperando · ${b.cuarentena} evento(s) en duda` : '⚠️ No se encuentra la carpeta. ¿Está conectada la unidad o Drive?') : 'Sin carpeta: el puente está apagado.'} Nexus crea dentro: AGemini/ y AMuse/ (ahí escriben los agentes) y NexusLunar/ (planes, diferencias y acuses). Recomendado: <code>/home/&lt;tu usuario&gt;/AsistentePersonal</code> sincronizada con Drive (guía: docs/integraciones/DRIVE_KUBUNTU.md).</small>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button type="submit" class="btn btn-primary btn-sm">Guardar carpeta</button>
            ${b.carpeta ? '<button type="button" class="btn btn-secondary btn-sm" data-bridge-process="1">Revisar ahora</button><button type="button" class="btn btn-secondary btn-sm" data-bridge-export="1">Publicar planes ahora</button>' : ''}
          </div>
        </form>
        ${q.length ? `
        <div class="list-stack" style="margin-top:10px;">
          <strong>En duda (tú decides)</strong>
          ${q.map((e) => `
            <div class="list-row" style="flex-wrap:wrap;gap:6px;">
              <div style="flex:1;min-width:220px;"><strong>${escapeHtml(e.tipo)}</strong> de ${escapeHtml(e.origen)}<br><small class="muted">${escapeHtml(e.motivo ?? '')} · ${escapeHtml(JSON.stringify(e.datos ?? {}))}</small></div>
              <button type="button" class="btn btn-secondary btn-sm" data-bridge-q="${escapeHtml(e.event_id)}" data-accion="aplicar">Aplicar</button>
              <button type="button" class="btn btn-secondary btn-sm" data-bridge-q="${escapeHtml(e.event_id)}" data-accion="descartar">Descartar</button>
            </div>`).join('')}
        </div>` : ''}
      </article>`;
}

// Fase B: qué puede salir de la computadora, por destino y por dato
function renderExportPolicyCard() {
  const p = state.exportPolicy;
  if (!p?.destinos) return '';
  return `
      <article class="card">
        <div class="card-head">
          <div>
            <h3>🔒 Qué sale de tu computadora</h3>
            <small>Todo empieza apagado. Eliges por destino y por dato. Lo marcado como "nunca" no se puede activar: ni tú por error ni la IA</small>
          </div>
        </div>
        <form id="export-policy-form" class="list-stack">
          ${Object.entries(p.destinos).map(([dest, info]) => {
            const conf = p.politica.destinos[dest] ?? { activo: false, campos: [] };
            return `
            <fieldset class="list-stack" style="border:1px solid var(--border);border-radius:10px;padding:10px;">
              <legend><label><input type="checkbox" name="activo_${escapeHtml(dest)}" ${conf.activo ? 'checked' : ''}> <strong>${escapeHtml(info.texto)}</strong></label></legend>
              ${Object.entries(p.campos).map(([campo, c]) => `
                <label style="display:flex;gap:8px;align-items:flex-start;${c.permitido ? '' : 'opacity:.55;'}">
                  <input type="checkbox" name="campo_${escapeHtml(dest)}" value="${escapeHtml(campo)}" ${conf.campos.includes(campo) ? 'checked' : ''} ${c.permitido ? '' : 'disabled'}>
                  <span>${escapeHtml(c.texto)}${c.permitido ? '' : ' <small class="muted">· nunca sale</small>'}</span>
                </label>`).join('')}
            </fieldset>`;
          }).join('')}
          <div><button type="submit" class="btn btn-primary btn-sm">Guardar qué sale</button></div>
        </form>
      </article>`;
}

function renderInferencePolicyCard() {
  const rows = Array.isArray(state.inferencePolicy) ? state.inferencePolicy : [];
  const modes = [
    ['AUTO', 'Automático'],
    ['APPLY', 'Aplicar'],
    ['APPLY_AND_HIGHLIGHT', 'Aplicar y destacar'],
    ['MENTION_ONLY', 'Solo mencionar'],
  ];
  return `
      <article class="card">
        <div class="card-head">
          <div>
            <h3>🧭 Qué hace Nexus con lo que infiere</h3>
            <small>Aprende de lo que conservas o deshaces. Con pocos casos siempre aplica; si casi siempre lo deshaces, solo te lo menciona</small>
          </div>
        </div>
        ${rows.length === 0 ? '<p class="muted">Sin datos de inferencias todavía.</p>' : `
        <form id="inference-policy-form" class="list-stack">
          ${rows.map((r) => `
            <div class="list-row" style="flex-wrap:wrap;gap:6px;">
              <div style="flex:1;min-width:220px;">
                <strong>${escapeHtml(r.descripcion)}</strong><br>
                <small class="muted">${escapeHtml(r.etiqueta)} · ${r.casos} caso(s), conservaste ${r.conservadas} · ${escapeHtml(r.motivo)}</small>
              </div>
              <select aria-label="Modo para ${escapeHtml(r.descripcion)}" name="inf_${escapeHtml(r.tipo)}" data-current="${escapeHtml(r.forzado ?? 'AUTO')}" style="width:auto;min-width:170px;">
                ${modes.map(([v, l]) => `<option value="${v}" ${(r.forzado ?? 'AUTO') === v ? 'selected' : ''}>${l}</option>`).join('')}
              </select>
            </div>`).join('')}
          <div><button type="submit" class="btn btn-primary btn-sm">Guardar modos</button></div>
        </form>`}
      </article>`;
}

function renderPermissionsAndAuditCards() {
  const perms = state.aiPermissions?.permissions || {};
  const permEntries = [
    ['inbox', 'Bandeja de Entrada'],
    ['finance', 'Finanzas'],
    ['health', 'Salud Física'],
    ['nutrition', 'Nutrición'],
    ['mental', 'Salud Mental'],
    ['growth', 'Metas y Hábitos'],
    ['learning', 'Aprendizaje'],
    ['creative', 'Creativo y Contenido'],
    ['home_logistics', 'Hogar y Documentos'],
    ['career', 'Trabajo y Empleo'],
    ['social', 'Vida, Relaciones y Ocio'],
    ['family_care', 'Familia, Cuidados y Mascotas'],
    ['fiscal', 'Fiscal y Trámites'],
  ];
  const actions = Array.isArray(state.aiActionsLog) ? state.aiActionsLog : [];

  return `
    <div class="grid-2">
      <article class="card">
        <div class="card-head">
          <div>
            <h3>🛡️ Permisos de IA por Área</h3>
            <small>Define en qué áreas puede actuar directo (con Deshacer) o solo consultar</small>
          </div>
        </div>
        <form id="ai-permissions-form" class="list-stack">
          ${permEntries
            .map(([key, label]) => {
              const cur = perms[key] || 'auto_capture_with_undo';
              return `
              <div class="list-row">
                <span>${escapeHtml(label)}</span>
                <select name="perm_${escapeHtml(key)}" style="width:auto;min-width:210px;">
                  <option value="auto_capture_with_undo" ${cur === 'auto_capture_with_undo' ? 'selected' : ''}>Agente completo (con Deshacer)</option>
                  <option value="confirm_writes" ${cur === 'confirm_writes' ? 'selected' : ''}>Pedir confirmación antes</option>
                  <option value="read_only" ${cur === 'read_only' ? 'selected' : ''}>Solo lectura</option>
                </select>
              </div>
            `;
            })
            .join('')}
          <div><button type="submit" class="btn btn-primary btn-sm">Guardar Permisos IA</button></div>
        </form>
      </article>

      ${renderInferencePolicyCard()}
      ${renderExportPolicyCard()}
      ${renderWeatherSettingsCard()}
      ${renderBridgeCard()}

      ${renderActionLogCard()}
    </div>
  `;
}

function renderEcosystemSpacesCard() {
  const catalog = [
    ['learning', '📚 Aprendizaje y Conocimiento', 'Cursos, idiomas, temarios, libros y notas'],
    ['creative', '🎵 Producción Creativa', 'Música, animación, motion, guiones e ideas'],
    ['home_logistics', '🏠 Hogar, Vehículos y Documentos', 'Mantenimientos, garantías, pólizas y vencimientos'],
    ['career', '💼 Trabajo y Negocios', 'Proyectos laborales, minutas, clientes e ideas de negocio'],
    ['social', '🤝 Relaciones, Ocio y Viajes', 'Contactos clave, películas, series, videojuegos y viajes'],
    ['family_care', '👪 Familia, Cuidados y Mascotas', 'Personas a tu cuidado, mascotas, vacunas, escuela y citas'],
    ['fiscal', '🧾 Fiscal y Trámites', 'Declaraciones, e.firma, constancias y deducibles'],
  ];
  const enabled = new Set(Array.isArray(state.enabledSpaces) ? state.enabledSpaces : []);
  return `
    <article class="card">
      <div class="card-head">
        <div>
          <h3>🧩 Espacios de Vida adicionales</h3>
          <small>Activa o esconde áreas en la sección "Espacios de Vida" de tu barra lateral sin saturar tu vista</small>
        </div>
        <span class="badge">${enabled.size}/${catalog.length} activos</span>
      </div>
      <div class="grid-2">
        ${catalog
          .map(([id, title, desc]) => {
            const on = enabled.has(id);
            return `
            <div class="list-row">
              <div>
                <strong>${escapeHtml(title)}</strong>
                <div style="font-size:12px;color:var(--text-secondary);">${escapeHtml(desc)}</div>
              </div>
              <button type="button" class="toggle-switch" data-toggle-ecosystem-space="${escapeHtml(id)}" role="switch" aria-checked="${on ? 'true' : 'false'}" aria-label="Activar ${escapeHtml(title)}">
                <span class="toggle-knob"></span>
              </button>
            </div>
          `;
          })
          .join('')}
      </div>
    </article>
  `;
}

function renderPermissionsAndAiQueueCards() {
  const perms = state.aiPermissions?.permissions || {};
  const permEntries = [
    ['inbox', 'Bandeja de Entrada'],
    ['finance', 'Finanzas'],
    ['health', 'Salud Física'],
    ['nutrition', 'Nutrición'],
    ['mental', 'Salud Mental'],
    ['growth', 'Metas y Hábitos'],
    ['learning', 'Aprendizaje (Owl)'],
    ['creative', 'Creativo (Efecto Luna)'],
    ['home_logistics', 'Hogar y Documentos'],
  ];
  const models = Array.isArray(state.ollamaModels?.models) ? state.ollamaModels.models : [];
  const queue = Array.isArray(state.aiQueue) ? state.aiQueue : [];

  return `
    <div class="grid-2">
      <article class="card">
        <div class="card-head">
          <div>
            <h3>🛡️ Permisos de IA por Área</h3>
            <small>Define dónde la IA siempre pide confirmación y dónde puede capturar rápido (con historial)</small>
          </div>
        </div>
        <form id="ai-permissions-form" class="list-stack">
          ${permEntries
            .map(([key, label]) => {
              const cur = perms[key] || 'confirm_writes';
              return `
              <div class="list-row">
                <span>${escapeHtml(label)}</span>
                <select name="perm_${escapeHtml(key)}" style="width:auto;min-width:190px;">
                  <option value="confirm_writes" ${cur === 'confirm_writes' ? 'selected' : ''}>Confirmar escritura</option>
                  <option value="auto_capture_with_undo" ${cur === 'auto_capture_with_undo' ? 'selected' : ''}>Auto-captura (trazable)</option>
                  <option value="read_only" ${cur === 'read_only' ? 'selected' : ''}>Solo lectura</option>
                </select>
              </div>
            `;
            })
            .join('')}
          <div><button type="submit" class="btn btn-primary btn-sm">Guardar Permisos IA</button></div>
        </form>
      </article>

      <article class="card">
        <div class="card-head">
          <div>
            <h3>🌙 Cola de IA en Tiempos Muertos</h3>
            <small>Programa tareas complejas para modelos pesados (noche, trabajo o sábado) y descarga VRAM al terminar</small>
          </div>
          <span class="badge">${queue.length} tarea(s)</span>
        </div>
        <form id="ai-queue-form" class="list-stack" style="margin-bottom:12px;">
          <div class="field-row">
            <label class="field"><span>Título</span><input type="text" name="title" required placeholder="Ej. Análisis financiero para tinaco"></label>
            <label class="field"><span>Franja horaria</span>
              <select name="scheduleWindow">
                <option value="night_22_06">Noche (22:00 – 06:00)</option>
                <option value="work_08_16">Jornada laboral (08:00 – 16:00)</option>
                <option value="saturday_early">Sábado temprano (pre-agenda)</option>
              </select>
            </label>
            <label class="field"><span>Modelo especialista</span>
              <select name="preferredModel" class="mono">
                <option value="">Usar modelo activo</option>
                ${models.map((m) => `<option value="${escapeHtml(m.name)}">${escapeHtml(m.name)}</option>`).join('')}
              </select>
            </label>
          </div>
          <label class="field"><span>Instrucción compleja *</span><textarea name="prompt" rows="2" required placeholder="Ej. Revisa mis metas y gastos para saber si puedo ahorrar $2,000 en 1 mes."></textarea></label>
          <div><button type="submit" class="btn btn-primary btn-sm">Encolar Tarea Pesada</button></div>
        </form>
        <div class="list-stack">
          ${
            queue.length > 0
              ? queue
                  .slice(0, 6)
                  .map(
                    (job) => `
                <div class="list-row" style="align-items:flex-start;">
                  <div>
                    <strong>${escapeHtml(job.title)}</strong>
                    <div style="font-size:12px;color:var(--text-secondary);">
                      ${escapeHtml(job.scheduleWindow)}${job.preferredModel ? ` · ${escapeHtml(job.preferredModel)}` : ''}${job.vramReleased ? ' · VRAM liberada' : ''}
                    </div>
                    ${job.resultText ? `<small>${escapeHtml(String(job.resultText).slice(0, 180))}</small>` : ''}
                  </div>
                  <div style="display:flex;gap:6px;align-items:center;">
                    <span class="badge ${job.jobStatus === 'COMPLETED' ? 'badge-ok' : 'badge-accent'}">${escapeHtml(job.jobStatus)}</span>
                    ${
                      job.jobStatus !== 'COMPLETED'
                        ? `<button type="button" class="btn btn-secondary btn-sm" data-run-ai-job="${escapeHtml(job.id)}">▶ Ejecutar ahora</button>`
                        : ''
                    }
                  </div>
                </div>
              `
                  )
                  .join('')
              : '<small style="color:var(--text-secondary);">Sin tareas pesadas en cola todavía.</small>'
          }
        </div>
      </article>
    </div>
  `;
}

// Respaldo semanal a Drive (decisión del 2026-12-11)
function renderDriveBackupCard(tz) {
  const d = state.driveBackup;
  if (!d) return '';
  const when = (iso) => (iso ? escapeHtml(formatLocalDateTime(iso, tz)) : '');
  return `
      <article class="card">
        <div class="card-head">
          <div>
            <h3>☁️ Respaldo semanal a Drive</h3>
            <small>Cada vez que apruebas una semana, Nexus arma el respaldo completo (con todos tus planes e historial) y lo sube con rclone a una carpeta de Drive <strong>fuera de AsistentePersonal</strong>. La copia de tu computadora se borra en cuanto Drive confirma la subida. Sin internet, espera <strong>uno solo</strong> y se vuelve a intentar cada 15 minutos.</small>
          </div>
          <button type="button" class="btn btn-secondary btn-sm" id="drive-backup-run-btn" ${d.activo ? '' : 'disabled'}>Respaldar a Drive ahora</button>
        </div>
        <form id="drive-backup-form" class="field-row">
          <label class="field" style="flex-direction:row;align-items:center;gap:8px;"><input type="checkbox" name="activo" ${d.activo ? 'checked' : ''}> <span>Activar el respaldo semanal a Drive</span></label>
          <label class="field"><span>Destino en rclone (remoto:carpeta)</span><input type="text" name="remoto" value="${escapeHtml(d.remoto)}" placeholder="gdrive:NexusLunar-Respaldos"></label>
          <button type="submit" class="btn btn-primary btn-sm">Guardar</button>
        </form>
        <ul style="margin:8px 0 0;color:var(--text-secondary);font-size:13px;">
          <li>${d.ultimo_subido ? `Último subido: <strong>${escapeHtml(d.ultimo_subido.archivo)}</strong> (${when(d.ultimo_subido.en)})` : 'Todavía no se ha subido ningún respaldo.'}</li>
          ${d.pendiente ? `<li>Esperando conexión: <span class="mono">${escapeHtml(d.pendiente.archivo)}</span></li>` : ''}
          ${d.ultimo_error ? `<li style="color:var(--warn, #f2c94c);">Último intento fallido (${when(d.ultimo_error.en)}): ${escapeHtml(d.ultimo_error.detalle)}</li>` : ''}
        </ul>
      </article>`;
}

export async function renderSystemView(contentEl) {
  const activeSysTab = state.systemTab || 'ai';
  const [storageHealth, modules, backups, aiConfig, ollamaModels, ollamaLoaded, mcpTools, voiceCapabilities, syncBundlePreview, aiPermissions, aiQueue, modelRouter, aiActionsLog, purgePreview, productionMode] = await Promise.all([
    apiFetch('/api/health/storage'),
    apiFetch('/api/modules'),
    activeSysTab === 'backups' ? apiFetch('/api/backups/legacy').catch(() => []) : Promise.resolve([]),
    apiFetch('/api/ai/config').catch(() => null),
    apiFetch('/api/ai/ollama/models').catch(() => null),
    apiFetch('/api/ai/ollama/loaded').catch(() => ({ available: false, loadedModels: [] })),
    apiFetch('/api/mcp/tools').catch(() => []),
    apiFetch('/api/voice/capabilities').catch(() => null),
    apiFetch('/api/sync/bundle').catch(() => null),
    apiFetch('/api/ai/permissions').catch(() => null),
    apiFetch('/api/ai/queue').catch(() => []),
    apiFetch('/api/ai/router').catch(() => null),
    apiFetch('/api/ai/actions?limit=40').catch(() => []),
    activeSysTab === 'backups' ? apiFetch('/api/system/purge-preview').catch(() => null) : Promise.resolve(null),
    activeSysTab === 'backups' ? apiFetch('/api/system/production-mode').catch(() => ({ enabled: false })) : Promise.resolve(null),
  ]);
  state.inferencePolicy = await apiFetch('/api/inference/policy').catch(() => []);
  state.exportPolicy = await apiFetch('/api/export-policy').catch(() => null);
  state.bridge = await apiFetch('/api/bridge').catch(() => null);
  state.weather = await apiFetch('/api/weather').catch(() => null);
  state.driveBackup = activeSysTab === 'backups' ? await apiFetch('/api/backups/drive').catch(() => null) : null;
  state.bridgeQuarantine = await apiFetch('/api/bridge/quarantine').catch(() => []);
  await loadActionLog();
  state.purgePreview = purgePreview;
  state.productionMode = productionMode || { enabled: false };
  state.storageHealth = storageHealth;
  state.modules = modules || [];
  state.legacyBackups = backups || [];
  state.aiConfig = aiConfig;
  state.ollamaModels = ollamaModels;
  state.ollamaLoaded = ollamaLoaded || { available: false, loadedModels: [] };
  state.mcpTools = Array.isArray(mcpTools) ? mcpTools : [];
  state.voiceCapabilities = voiceCapabilities;
  state.syncBundlePreview = syncBundlePreview;
  state.aiPermissions = aiPermissions;
  state.aiQueue = Array.isArray(aiQueue) ? aiQueue : [];
  state.modelRouter = modelRouter;
  state.aiActionsLog = Array.isArray(aiActionsLog) ? aiActionsLog : [];
  if (aiConfig) {
    state.copilotMode = aiConfig.configured ? 'ai_assisted' : 'deterministic_local';
  }

  const storageOk = Boolean(
    storageHealth.ok ??
      (storageHealth.integrity?.ok && storageHealth.files_integrity?.ok && !storageHealth.recovery?.recovery_mode)
  );
  const schemaVersion =
    storageHealth.schema_version ??
    storageHealth.metadata?.schema_version ??
    storageHealth.migrations?.current_version ??
    state.health?.schema_version ??
    '-';
  const tz = state.health?.timezone || 'America/Mexico_City';

  let sysBody = '';
  if (activeSysTab === 'ai') {
    sysBody = `
      ${renderAiAndMcpCard()}
      ${renderAiQueueCard()}
      ${renderEcosystemSpacesCard()}
    `;
  } else if (activeSysTab === 'voice') {
    sysBody = `
      ${renderPreferencesAndSyncCards()}
      ${renderEcosystemSpacesCard()}
    `;
  } else if (activeSysTab === 'permissions') {
    sysBody = renderPermissionsAndAuditCards();
  } else if (activeSysTab === 'backups') {
    const lastBackup = state.storageHealth?.last_backup ?? null;
    const legacy = state.legacyBackups || [];
    sysBody = `
      <article class="card">
        <div class="card-head">
          <div>
            <h3>💾 Respaldar tus datos</h3>
            <small>Nexus arma un solo archivo <span class="mono">.tar.gz</span> y te pregunta dónde guardarlo (tu Drive, otro disco, una USB). <strong>Nexus no guarda copias en tu computadora</strong>; lo único automático es el respaldo semanal a Drive, si lo activas abajo.</small>
          </div>
          <button type="button" class="btn btn-primary btn-sm" id="backup-now-btn">Respaldar ahora</button>
        </div>
        <p style="margin:0 0 10px;color:var(--text-secondary);font-size:13px;">${
          lastBackup ? `Último respaldo: <strong>${escapeHtml(formatLocalDateTime(lastBackup.created_at, tz))}</strong>` : 'Todavía no has respaldado tus datos.'
        }</p>
        <div class="field-row">
          <label class="field">
            <span>Contraseña opcional (cifra el respaldo; también sirve para abrir uno cifrado)</span>
            <input type="password" id="backup-passphrase-input" placeholder="Vacío = respaldo sin cifrar" autocomplete="off">
          </label>
        </div>
      </article>

      ${renderDriveBackupCard(tz)}

      <article class="card">
        <div class="card-head">
          <div>
            <h3>⤴ Restaurar desde un archivo</h3>
            <small>Para una instalación nueva, para empezar de cero o para volver a un momento anterior. Eliges tu archivo, Nexus revisa que esté sano, te pregunta si quieres respaldar lo actual y confirmas escribiendo RESTAURAR.</small>
          </div>
          <button type="button" class="btn btn-secondary btn-sm" id="restore-from-file-btn">Elegir archivo y restaurar</button>
        </div>
      </article>
      ${
        legacy.length
          ? `
      <article class="card">
        <div class="card-head">
          <div>
            <h3>Respaldos antiguos dentro de Nexus (${legacy.length})</h3>
            <small>Se hicieron solos antes de este cambio y ocupan espacio en la carpeta de Nexus. Guárdalos donde quieras y, si ya no los necesitas aquí, bórralos. Nexus no los borra por su cuenta.</small>
          </div>
        </div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Fecha local</th><th>Motivo</th><th></th></tr></thead>
            <tbody>
              ${legacy
                .map(
                  (b) => `
                <tr>
                  <td>${escapeHtml(formatLocalDateTime(b.created_at, tz))}</td>
                  <td>${escapeHtml(b.reason)}</td>
                  <td style="white-space:nowrap;">
                    <button type="button" class="btn btn-secondary btn-sm" data-legacy-save="${escapeHtml(b.id)}">Guardar en…</button>
                    <button type="button" class="btn btn-danger btn-sm" data-legacy-delete="${escapeHtml(b.id)}">Borrar de Nexus</button>
                  </td>
                </tr>`
                )
                .join('')}
            </tbody>
          </table>
        </div>
      </article>`
          : ''
      }

      <article class="card" style="border-color: rgba(239, 68, 68, 0.35);">
        <div class="card-head">
          <div>
            <h3>🧹 Borrar Datos de Prueba antes de Carga Real</h3>
            <small>Antes te pregunta si quieres respaldar y dónde guardarlo. Vacía tus registros conservando modelos, permisos y bibliotecas.</small>
          </div>
          <span class="badge badge-warn">${state.purgePreview ? `${state.purgePreview.totalRows} registro(s) actuales` : 'Acción protegida'}</span>
        </div>
        ${
          state.purgePreview
            ? `
          <div class="stats-grid" style="margin-bottom:10px;">
            <div class="stat-box"><span>FINANZAS</span><strong>${escapeHtml(state.purgePreview.byCategory?.finanzas ?? 0)}</strong></div>
            <div class="stat-box"><span>METAS / TAREAS</span><strong>${escapeHtml(state.purgePreview.byCategory?.metas_y_tareas ?? 0)}</strong></div>
            <div class="stat-box"><span>HÁBITOS</span><strong>${escapeHtml(state.purgePreview.byCategory?.habitos_y_rutinas ?? 0)}</strong></div>
            <div class="stat-box"><span>BIENESTAR / ESPACIOS</span><strong>${escapeHtml((state.purgePreview.byCategory?.bienestar_y_memoria ?? 0) + (state.purgePreview.byCategory?.agenda_y_perfil ?? 0) + (state.purgePreview.byCategory?.espacios_adicionales ?? 0))}</strong></div>
          </div>
          <small style="display:block;margin-bottom:10px;color:var(--text-secondary);">Se conservan: modelos Ollama, permisos de la IA, bibliotecas de conocimiento y productos. Las bibliotecas se borran aparte, desde cada espacio.</small>
        `
            : ''
        }
        <div class="list-row" style="margin-bottom:12px;">
          <div>
            <strong>🛡️ Marcar inicio de datos reales</strong>
            <div style="font-size:12px;color:var(--text-secondary);">Activa este seguro cuando empieces a cargar tu vida real. Exigirá escribir BORRAR DATOS REALES para poder vaciar la base.</div>
          </div>
          <button type="button" id="toggle-production-mode-btn" class="toggle-switch" role="switch" aria-checked="${state.productionMode?.enabled ? 'true' : 'false'}" aria-label="Marcar inicio de datos reales">
            <span class="toggle-knob"></span>
          </button>
        </div>
        <form id="purge-testdata-form" style="display:flex;gap:12px;align-items:center;flex-wrap:wrap;">
          <label class="checkbox-inline">
            <input type="checkbox" name="confirmPurge" required>
            <span>Confirmo que deseo vaciar los datos de prueba</span>
          </label>
          <label class="field" style="min-width:240px;">
            <span>${state.productionMode?.enabled ? 'Modo datos reales activo · Escribe <strong>BORRAR DATOS REALES</strong>' : 'Escribe <strong>BORRAR TODO</strong> para confirmar'}</span>
            <input type="text" name="confirmPhrase" required placeholder="${state.productionMode?.enabled ? 'BORRAR DATOS REALES' : 'BORRAR TODO'}" autocomplete="off">
          </label>
          <button type="submit" class="btn btn-danger btn-sm">Vaciar Datos de Prueba</button>
        </form>
      </article>
    `;
  } else {
    sysBody = `
      <div class="grid-2">
        <article class="card">
          <div class="card-head">
            <div>
              <h3>Diagnóstico Operativo (Doctor)</h3>
              <small>SQLite v${escapeHtml(schemaVersion)}, firmas SHA-256, bibliotecas y sonda Ollama</small>
            </div>
            <button type="button" class="btn btn-secondary btn-sm" id="run-doctor-btn">Ejecutar Diagnóstico</button>
          </div>
          ${state.doctorReport ? renderDoctorCard(state.doctorReport) : '<small style="color:var(--text-secondary);">Ejecuta el diagnóstico para revisar la integridad del sistema.</small>'}
        </article>

        <article class="card">
          <div class="card-head">
            <div>
              <h3>Sincronización Android y Apps Satélite</h3>
              <small>Endpoints internos para app móvil, voz externa clonada y servidor MCP (${state.mcpTools.length} herramientas)</small>
            </div>
          </div>
          <div class="list-stack">
            <div class="list-row"><span>Paquete móvil Android</span><span class="mono">GET /api/sync/bundle</span></div>
            <div class="list-row"><span>Enviar check-ins desde móvil</span><span class="mono">POST /api/sync/push</span></div>
            <div class="list-row"><span>Bus apps satélite</span><span class="mono">GET /api/ecosystem/feed · POST /api/ecosystem/push</span></div>
            <div class="list-row"><span>Voz clonada externa</span><span class="mono">NEXUS_LUNAR_TTS_ENDPOINT</span></div>
          </div>
        </article>
      </div>
      <details class="collapsible">
        <summary>Módulos internos (${state.modules.length}) y herramientas MCP (${state.mcpTools.length})</summary>
        <div class="grid-2" style="margin-top:10px;">
          <div class="list-stack">
            ${state.modules.map((m) => `<div class="list-row"><span>${escapeHtml(m.name || m.module_id)}</span><span class="badge ${m.status === 'AVAILABLE' ? 'badge-ok' : 'badge-warn'}">${escapeHtml(m.status)}</span></div>`).join('')}
          </div>
          <div class="list-stack" style="max-height:240px;overflow:auto;">
            ${state.mcpTools.map((t) => `<div class="list-row"><span class="mono" style="font-size:11px;">${escapeHtml(t.name)}</span><span class="badge">${escapeHtml(t.annotations?.nexusMode || 'TOOL')}</span></div>`).join('')}
          </div>
        </div>
      </details>
    `;
  }

  contentEl.innerHTML = `
    <section class="notion-page-hero">
      <div class="notion-hero-title">
        <div class="notion-hero-icon" aria-hidden="true">⚙</div>
        <div>
          <h2>Ajustes y Sistema</h2>
          <p>Administra tus modelos de IA, permisos, voz, respaldos cifrados y espacios visibles.</p>
        </div>
      </div>
      <span class="badge ${storageOk ? 'badge-ok' : 'badge-err'}">${storageOk ? 'Almacenamiento Íntegro' : 'Revisar'}</span>
    </section>

    <div class="subtabs" role="tablist" aria-label="Secciones de Ajustes">
      <button type="button" class="subtab ${activeSysTab === 'ai' ? 'active' : ''}" data-system-tab="ai">🤖 IA y Modelos</button>
      <button type="button" class="subtab ${activeSysTab === 'voice' ? 'active' : ''}" data-system-tab="voice">🎙 Voz y Chat</button>
      <button type="button" class="subtab ${activeSysTab === 'permissions' ? 'active' : ''}" data-system-tab="permissions">🛡️ Permisos y Bitácora</button>
      <button type="button" class="subtab ${activeSysTab === 'backups' ? 'active' : ''}" data-system-tab="backups">💾 Respaldos</button>
      <button type="button" class="subtab ${activeSysTab === 'advanced' ? 'active' : ''}" data-system-tab="advanced">🔧 Avanzado</button>
    </div>

    ${sysBody}
  `;
}

// F-5: filtro de la bitácora
export async function handleSystemChange(e, rerender) {
  if (e.target.id !== 'action-log-filter') return false;
  state.actionLogFilter = e.target.value;
  await rerender();
  return true;
}

export async function handleSystemClick(e, rerender) {
  // Fase C: puente por carpetas
  if (e.target.closest('[data-bridge-process]')) {
    try {
      const r = await apiFetch('/api/bridge/process', { method: 'POST', body: '{}' });
      showToast(r.archivos ? `Leí ${r.archivos} archivo(s) de los agentes. El resultado de cada uno está en NexusLunar/acuses/.` : 'No había nada nuevo de los agentes.', { type: 'ok' });
    } catch (err) { showToast(`No se pudo revisar: ${err.message}`, { type: 'err' }); }
    await rerender();
    return true;
  }
  if (e.target.closest('[data-bridge-export]')) {
    try {
      const r = await apiFetch('/api/bridge/publish', { method: 'POST', body: '{}' });
      showToast(r.publicado ? (r.escritos.length ? `Publiqué ${r.escritos.length} archivo(s) en NexusLunar/planes/.` : 'Los planes ya estaban al día.') : r.motivo, { type: r.publicado ? 'ok' : 'err' });
    } catch (err) { showToast(`No se generó: ${err.message}`, { type: 'err' }); }
    return true;
  }
  const bq = e.target.closest('[data-bridge-q]');
  if (bq) {
    try {
      await apiFetch('/api/bridge/quarantine', { method: 'PATCH', body: JSON.stringify({ event_id: bq.dataset.bridgeQ, accion: bq.dataset.accion }) });
      showToast(bq.dataset.accion === 'aplicar' ? 'Aplicado.' : 'Descartado.', { type: 'ok' });
    } catch (err) { showToast(`No se pudo: ${err.message}`, { type: 'err' }); }
    await rerender();
    return true;
  }
  const sysTabBtn = e.target.closest('[data-system-tab]');
  if (sysTabBtn) {
    state.systemTab = sysTabBtn.dataset.systemTab;
    await rerender();
    return true;
  }

  const undoLogBtn = e.target.closest('[data-actionlog-undo]');
  if (undoLogBtn) {
    try {
      await apiFetch(`/api/action-log/${encodeURIComponent(undoLogBtn.dataset.actionlogUndo)}/undo`, { method: 'POST', body: JSON.stringify({}) });
      showToast('Cambio deshecho.', { type: 'ok' });
    } catch (err) {
      showToast(err?.message ?? 'No se pudo deshacer.', { type: 'err' });
    }
    await rerender();
    return true;
  }
  const keepBtn = e.target.closest('[data-actionlog-keep]');
  if (keepBtn) {
    await apiFetch(`/api/action-log/${encodeURIComponent(keepBtn.dataset.actionlogKeep)}/review`, { method: 'PATCH', body: JSON.stringify({ status: 'KEPT' }) });
    showToast('Marcado: lo dejas.', { type: 'ok' });
    await rerender();
    return true;
  }
  const restoreBtn = e.target.closest('[data-trash-restore]');
  if (restoreBtn) {
    try {
      await apiFetch(`/api/trash/${encodeURIComponent(restoreBtn.dataset.trashRestore)}/restore`, { method: 'POST', body: JSON.stringify({}) });
      showToast('Recuperado de la papelera.', { type: 'ok' });
    } catch (err) {
      showToast(err?.message ?? 'No se pudo recuperar.', { type: 'err' });
    }
    await rerender();
    return true;
  }
  const undoSysBtn = e.target.closest('[data-sys-undo-action]');
  if (undoSysBtn) {
    const id = undoSysBtn.dataset.sysUndoAction;
    await apiFetch(`/api/ai/actions/${encodeURIComponent(id)}/undo`, {
      method: 'POST',
      body: JSON.stringify({}),
    });
    showToast('Acción de IA revertida desde la bitácora.', { type: 'ok' });
    await rerender();
    return true;
  }
  if (e.target.closest('#pref-enter-send-toggle')) {
    state.chatEnterToSend = !state.chatEnterToSend;
    try {
      localStorage.setItem('nexus_chat_enter_to_send', String(state.chatEnterToSend));
    } catch {
      // Ignorar si localStorage no está disponible
    }
    showToast(
      state.chatEnterToSend
        ? 'Chat: ahora Enter envía el mensaje (Shift+Enter para salto de línea).'
        : 'Chat: ahora Enter hace salto de línea (envía con el botón o Ctrl+Enter).',
      { type: 'info' }
    );
    await rerender();
    return true;
  }

  const weekStartBtn = e.target.closest('[data-set-week-start]');
  if (weekStartBtn) {
    state.weekStartDay = Number(weekStartBtn.dataset.setWeekStart) === 0 ? 0 : 1;
    try {
      localStorage.setItem('nexus_week_start_day', String(state.weekStartDay));
    } catch {
      // Ignorar si localStorage no está disponible
    }
    showToast(`Inicio de semana cambiado a ${state.weekStartDay === 0 ? 'Domingo' : 'Lunes'}.`, { type: 'info' });
    await rerender();
    return true;
  }

  if (e.target.id === 'ai-refresh-models-btn') {
    const endpoint = document.getElementById('ai-endpoint-input')?.value?.trim() || '';
    const query = endpoint ? `?endpoint=${encodeURIComponent(endpoint)}` : '';
    const probe = await apiFetch(`/api/ai/ollama/models${query}`);
    state.ollamaModels = probe;
    if (probe.available) {
      showToast(`Lista actualizada: ${probe.models.length} modelo(s) encontrados en Ollama.`, { type: 'ok' });
    } else {
      showToast(`Ollama no respondió en ${probe.endpoint}.`, { type: 'info' });
    }
    await rerender();
    return true;
  }

  if (e.target.id === 'ai-unload-vram-btn') {
    const endpoint = document.getElementById('ai-endpoint-input')?.value?.trim() || 'http://127.0.0.1:11434';
    state.vramUnloading = true;
    await rerender();
    try {
      const unloadRes = await apiFetch('/api/ai/ollama/unload', {
        method: 'POST',
        body: JSON.stringify({ endpoint }),
      });
      if (unloadRes.clean) {
        showToast(
          unloadRes.unloaded.length > 0
            ? `VRAM liberada: se descargaron ${unloadRes.unloaded.join(', ')}.`
            : 'La VRAM de Ollama ya estaba completamente libre.',
          { type: 'ok' }
        );
      } else {
        showToast('Aún hay modelos liberándose en Ollama; vuelve a comprobar en unos segundos.', { type: 'info' });
      }
    } finally {
      state.vramUnloading = false;
    }
    await rerender();
    return true;
  }

  if (e.target.id === 'ai-save-config-btn') {
    const endpoint = document.getElementById('ai-endpoint-input')?.value?.trim() || 'http://127.0.0.1:11434';
    const model = document.getElementById('ai-model-select')?.value?.trim() || undefined;
    state.vramUnloading = true;
    await rerender();
    try {
      const unloadRes = await apiFetch('/api/ai/ollama/unload', {
        method: 'POST',
        body: JSON.stringify({ endpoint, keepModel: model || null }),
      }).catch(() => ({ clean: true, unloaded: [], remainingLoaded: [] }));

      const saved = await apiFetch('/api/ai/config', {
        method: 'PUT',
        body: JSON.stringify({ enabled: true, endpoint, model }),
      });
      state.aiConfig = saved;
      state.copilotMode = saved.configured ? 'ai_assisted' : 'deterministic_local';
      if (unloadRes.clean) {
        showToast(`VRAM limpia · Modelo activo "${saved.model}" listo.`, { type: 'ok' });
      } else {
        showToast(`Modelo "${saved.model}" guardado, pero Ollama aún reporta otro modelo cargado en VRAM.`, { type: 'info' });
      }
    } finally {
      state.vramUnloading = false;
    }
    await rerender();
    return true;
  }

  if (e.target.id === 'drive-backup-run-btn') {
    e.target.disabled = true;
    showToast('Armando y subiendo el respaldo a Drive…', { type: 'info' });
    const r = await apiFetch('/api/backups/drive/run', { method: 'POST', body: JSON.stringify({ forzar: true }) });
    showToast(r.hecho ? `Subido a Drive: ${r.archivo}` : r.motivo, { type: r.hecho ? 'ok' : 'err' });
    await rerender();
    return true;
  }
  if (e.target.id === 'backup-now-btn') {
    const passphrase = document.getElementById('backup-passphrase-input')?.value || null;
    await backupNow({ passphrase });
    await rerender();
    return true;
  }

  if (e.target.id === 'restore-from-file-btn') {
    const file = await pickFile({ accept: '.gz,.tgz,.enc,application/gzip,application/octet-stream' });
    if (!file) return true;
    const passphrase = document.getElementById('backup-passphrase-input')?.value || null;
    await restoreFromFile(file, { passphrase });
    return true;
  }

  const legacySave = e.target.closest('[data-legacy-save]');
  if (legacySave) {
    const id = legacySave.dataset.legacySave;
    const r = await saveFromServer({ url: `/api/backups/legacy/${encodeURIComponent(id)}/archive`, suggestedName: `${id}.tar.gz` });
    if (!r.cancelled) showToast(`Respaldo antiguo guardado como ${r.filename}.`, { type: 'ok' });
    return true;
  }

  const legacyDelete = e.target.closest('[data-legacy-delete]');
  if (legacyDelete) {
    const id = legacyDelete.dataset.legacyDelete;
    const ok = await askTypedConfirm({
      title: 'Borrar respaldo antiguo de Nexus',
      message: '<p>Se borra de la carpeta de Nexus. Si no lo guardaste antes en otro lugar, no se podrá recuperar.</p>',
      phrase: 'BORRAR',
      confirmLabel: 'Borrar',
    });
    if (!ok) return true;
    await apiFetch(`/api/backups/legacy/${encodeURIComponent(id)}`, { method: 'DELETE' });
    showToast('Respaldo antiguo borrado de la carpeta de Nexus.', { type: 'ok' });
    await rerender();
    return true;
  }

  if (e.target.id === 'ai-disable-btn') {
    const saved = await apiFetch('/api/ai/config', {
      method: 'PUT',
      body: JSON.stringify({ enabled: false }),
    });
    state.aiConfig = saved;
    state.copilotMode = 'deterministic_local';
    showToast('Modo determinista puro activado (sin IA).', { type: 'info' });
    await rerender();
    return true;
  }

  const spaceToggle = e.target.closest('[data-toggle-ecosystem-space]');
  if (spaceToggle) {
    const id = spaceToggle.dataset.toggleEcosystemSpace;
    const current = new Set(Array.isArray(state.enabledSpaces) ? state.enabledSpaces : []);
    if (current.has(id)) current.delete(id);
    else current.add(id);
    state.enabledSpaces = [...current];
    try {
      localStorage.setItem('nexus_enabled_spaces', JSON.stringify(state.enabledSpaces));
    } catch {
      // Ignorar si localStorage no está disponible
    }
    showToast(`Espacio "${id}" ${current.has(id) ? 'activado' : 'ocultado'} en el menú.`, { type: 'info' });
    await rerender();
    return true;
  }

  const runJobBtn = e.target.closest('[data-run-ai-job]');
  if (runJobBtn) {
    const jobId = runJobBtn.dataset.runAiJob;
    runJobBtn.disabled = true;
    runJobBtn.textContent = 'Ejecutando...';
    const res = await apiFetch(`/api/ai/queue/${encodeURIComponent(jobId)}/run`, {
      method: 'POST',
      body: JSON.stringify({}),
    });
    showToast(
      `Tarea "${res.title}" completada (${res.executedWithModel})${res.vramReleased ? ' · VRAM liberada' : ''}.`,
      { type: 'ok' }
    );
    await rerender();
    return true;
  }

  if (e.target.closest('#toggle-production-mode-btn')) {
    const nextEnabled = !state.productionMode?.enabled;
    const saved = await apiFetch('/api/system/production-mode', {
      method: 'POST',
      body: JSON.stringify({ enabled: nextEnabled }),
    });
    state.productionMode = saved;
    showToast(
      saved.enabled
        ? 'Inicio de datos reales marcado: purga protegida con frase de seguridad.'
        : 'Seguro de datos reales desactivado.',
      { type: saved.enabled ? 'ok' : 'info' }
    );
    await rerender();
    return true;
  }

  if (e.target.id === 'run-doctor-btn') {
    const report = await apiFetch('/api/system/doctor');
    state.doctorReport = report;
    showToast(`Diagnóstico Doctor completado (${report.status}).`, { type: report.status === 'ERROR' ? 'err' : 'ok' });
    await rerender();
    return true;
  }

  return false;
}

export async function handleSystemSubmit(form, rerender) {
  if (form.id === 'drive-backup-form') {
    const fd = new FormData(form);
    await apiFetch('/api/backups/drive', { method: 'PATCH', body: JSON.stringify({ activo: fd.get('activo') === 'on', remoto: fd.get('remoto') }) });
    showToast(fd.get('activo') === 'on' ? 'Respaldo semanal a Drive activado.' : 'Respaldo semanal a Drive apagado.', { type: 'ok' });
    await rerender();
    return true;
  }
  if (form.id === 'ai-router-form') {
    const fd = new FormData(form);
    const res = await apiFetch('/api/ai/router', {
      method: 'PUT',
      body: JSON.stringify({
        daily: fd.get('daily') || null,
        vision: fd.get('vision') || null,
        night_heavy: fd.get('night_heavy') || null,
        embeddings: fd.get('embeddings') || null,
        vramLimitGb: Number(fd.get('vramLimitGb') || 12),
      }),
    });
    showToast(
      res.vramCheck?.warning
        ? `Roles guardados · Aviso VRAM: ${res.vramCheck.warning}`
        : 'Asignación de modelos por rol guardada.',
      { type: res.vramCheck?.warning ? 'info' : 'ok' }
    );
    await rerender();
    return true;
  }

  if (form.id === 'purge-testdata-form') {
    const fd = new FormData(form);
    if (fd.get('confirmPurge') !== 'on') {
      showToast('Marca la casilla de confirmación antes de vaciar.', { type: 'err' });
      return true;
    }
    // R-4: antes de vaciar, preguntar si respaldar y dónde guardarlo
    if (!(await offerBackupBefore('vaciar tus datos de prueba'))) return true;
    const res = await apiFetch('/api/system/purge', {
      method: 'POST',
      body: JSON.stringify({
        confirm: true,
        phrase: fd.get('confirmPhrase') ? String(fd.get('confirmPhrase')).trim() : '',
      }),
    });
    showToast(`Datos de prueba vaciados (${res.clearedRows} filas).`, { type: 'ok' });
    await rerender();
    return true;
  }

  if (form.id === 'bridge-folder-form') {
    const carpeta = String(new FormData(form).get('carpeta') ?? '').trim();
    try {
      await apiFetch('/api/bridge/folder', { method: 'PATCH', body: JSON.stringify({ carpeta: carpeta || null }) });
      showToast(carpeta ? 'Carpeta del puente guardada.' : 'Puente apagado.', { type: 'ok' });
    } catch (err) {
      showToast(`No se guardó: ${err.message}`, { type: 'err' });
    }
    await rerender();
    return true;
  }

  if (form.id === 'export-policy-form') {
    const fd = new FormData(form);
    const destinos = {};
    for (const dest of Object.keys(state.exportPolicy?.destinos ?? {})) {
      destinos[dest] = { activo: fd.get(`activo_${dest}`) === 'on', campos: fd.getAll(`campo_${dest}`) };
    }
    await apiFetch('/api/export-policy', { method: 'PATCH', body: JSON.stringify({ destinos }) });
    showToast('Guardado: qué sale de tu computadora.', { type: 'ok' });
    await rerender();
    return true;
  }

  if (form.id === 'inference-policy-form') {
    let cambios = 0;
    for (const sel of form.querySelectorAll('select[name^="inf_"]')) {
      if (sel.value === sel.dataset.current) continue;
      await apiFetch('/api/inference/policy', { method: 'PUT', body: JSON.stringify({ type: sel.name.slice(4), mode: sel.value }) });
      cambios += 1;
    }
    showToast(cambios ? `Modo actualizado en ${cambios} tipo(s) de inferencia.` : 'Sin cambios.', { type: 'ok' });
    await rerender();
    return true;
  }

  if (form.id === 'ai-permissions-form') {
    const fd = new FormData(form);
    const patch = {};
    for (const [k, v] of fd.entries()) {
      if (k.startsWith('perm_')) {
        patch[k.slice(5)] = v;
      }
    }
    await apiFetch('/api/ai/permissions', {
      method: 'PUT',
      body: JSON.stringify(patch),
    });
    showToast('Permisos de IA por área actualizados.', { type: 'ok' });
    await rerender();
    return true;
  }

  if (form.id === 'ai-queue-form') {
    const fd = new FormData(form);
    await apiFetch('/api/ai/queue', {
      method: 'POST',
      body: JSON.stringify({
        title: fd.get('title'),
        scheduleWindow: fd.get('scheduleWindow'),
        preferredModel: fd.get('preferredModel') || null,
        prompt: fd.get('prompt'),
      }),
    });
    showToast('Tarea pesada agregada a la Cola de Tiempos Muertos.', { type: 'ok' });
    await rerender();
    return true;
  }

  return false;
}
