// Fase E: tarjetas para importar archivos (banco, actividad) y para el clima.
// Nada se conecta a internet salvo el clima, y solo con permiso en Ajustes.
import { apiFetch, escapeHtml, showToast } from '../api.js';
import { state } from '../state.js';

const money = (n) => `$${Number(n || 0).toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

async function readFileText(input) {
  const file = input?.files?.[0];
  if (!file) throw new Error('Elige un archivo.');
  if (file.size > 2 * 1024 * 1024) throw new Error('El archivo pesa más de 2 MB.');
  return file.text();
}

// ── Banco ───────────────────────────────────────────────────────────────────
export function renderBankImportCard(accounts = []) {
  const prev = state.bankPreview;
  return `
    <article class="card" style="margin-top:14px;">
      <div class="card-head">
        <div>
          <h3>🏦 Importar estado de cuenta (CSV del banco)</h3>
          <small>Descarga el CSV desde la página de tu banco y súbelo aquí. Primero ves qué entendió Nexus; si vuelves a subir el mismo archivo, los repetidos se omiten</small>
        </div>
      </div>
      <form id="bank-csv-form" class="list-stack">
        <div class="field-row">
          <label class="field"><span>Archivo CSV *</span><input type="file" id="bank-csv-file" accept=".csv,text/csv,.txt" required></label>
          <label class="field"><span>Cuenta *</span><select name="account_id" required>${accounts.map((a) => `<option value="${escapeHtml(a.id)}" ${prev?.account_id === a.id ? 'selected' : ''}>${escapeHtml(a.name)}</option>`).join('') || '<option value="">Primero crea una cuenta</option>'}</select></label>
        </div>
        <div style="display:flex;gap:8px;"><button type="submit" class="btn btn-secondary btn-sm" name="accion" value="ver">Ver qué entendió</button>${prev ? '<button type="submit" class="btn btn-primary btn-sm" name="accion" value="importar">Importar</button>' : ''}</div>
      </form>
      ${prev ? `
      <div class="list-stack" style="margin-top:10px;">
        <small class="muted">${prev.movimientos.length} movimiento(s) · ${prev.movimientos.filter((m) => m.repetido).length} ya importado(s) · ${prev.errores.length} fila(s) que no entendí · separador "${escapeHtml(prev.delimitador)}"</small>
        ${prev.movimientos.slice(0, 15).map((m) => `<div class="list-row"><span style="flex:1;">${escapeHtml(m.fecha)} · ${escapeHtml(m.descripcion)}${m.repetido ? ' <small class="muted">(ya está)</small>' : ''}</span><small>${m.tipo === 'EXPENSE' ? '−' : '+'}${money(m.monto)} · ${escapeHtml(m.categoria)}</small></div>`).join('')}
        ${prev.errores.slice(0, 5).map((e) => `<small style="color:var(--warn,#e0a050);">Línea ${e.linea}: ${escapeHtml(e.motivo)}</small>`).join('')}
      </div>` : ''}
    </article>`;
}

// ── Actividad ───────────────────────────────────────────────────────────────
export function renderActivityImportCard() {
  const dias = Array.isArray(state.activityDays) ? state.activityDays : [];
  return `
    <article class="card" style="margin-top:14px;">
      <div class="card-head">
        <div>
          <h3>👟 Pasos y tiempo en la computadora</h3>
          <small>Importa el CSV de Google Fit (Takeout → Fit → métricas diarias) o de Health Connect, y la exportación JSON de ActivityWatch. Se guarda un registro por día</small>
        </div>
      </div>
      <form id="activity-import-form" class="field-row" style="align-items:flex-end;">
        <label class="field"><span>Tipo</span><select name="tipo"><option value="fit">Google Fit / Health Connect (CSV)</option><option value="activitywatch">ActivityWatch (JSON)</option></select></label>
        <label class="field"><span>Archivo *</span><input type="file" id="activity-file" accept=".csv,.json,text/csv,application/json" required></label>
        <div><button type="submit" class="btn btn-primary btn-sm">Importar</button></div>
      </form>
      <div class="list-stack" style="margin-top:10px;">
        ${dias.slice(-7).reverse().map((d) => `<div class="list-row"><span style="flex:1;">${escapeHtml(d.fecha)}</span><small>${d.pasos !== null ? `${d.pasos.toLocaleString('es-MX')} pasos` : ''}${d.minutos_activos !== null ? ` · ${d.minutos_activos} min activos` : ''}${d.minutos_computadora !== null ? ` · ${Math.round(d.minutos_computadora / 6) / 10} h en la computadora` : ''}</small></div>`).join('') || '<small class="muted">Sin actividad importada en los últimos 14 días.</small>'}
      </div>
    </article>`;
}

// ── Clima ───────────────────────────────────────────────────────────────────
export function renderWeatherNotice() {
  const w = state.weather;
  if (!w?.avisos?.length) return '';
  return `<div class="alert-banner warn" style="margin-bottom:12px;"><span>🌦 ${w.avisos.map((a) => escapeHtml(a.texto)).join('<br>')}<br><small>Solo es una sugerencia: tu plan aprobado no cambia.</small></span></div>`;
}

export function renderWeatherSettingsCard() {
  const w = state.weather;
  if (!w) return '';
  return `
    <article class="card">
      <div class="card-head">
        <div>
          <h3>🌦 Clima para tus actividades al aire libre</h3>
          <small>Usa Open-Meteo (sin cuenta). Solo envía coordenadas redondeadas (unos 10 km); el nombre de tu ciudad no sale. Requiere activar "Servicio de clima" en "Qué sale de tu computadora"</small>
        </div>
      </div>
      <form id="weather-location-form" class="field-row" style="align-items:flex-end;">
        <label class="field"><span>Ciudad</span><input type="text" name="ciudad" value="${escapeHtml(w.ubicacion?.ciudad ?? '')}" maxlength="80"></label>
        <label class="field"><span>Latitud</span><input type="number" name="latitud" step="0.1" min="-90" max="90"></label>
        <label class="field"><span>Longitud</span><input type="number" name="longitud" step="0.1" min="-180" max="180"></label>
        <div><button type="submit" class="btn btn-primary btn-sm">Guardar</button></div>
      </form>
      <small class="muted">${w.activo ? 'Activo.' : 'Apagado (sin permiso de salida).'} ${w.actualizado_en ? `Último pronóstico: ${escapeHtml(w.actualizado_en.slice(0, 16).replace('T', ' '))}.` : 'Aún sin pronóstico.'} ${w.ultimo_error ? `Último error: ${escapeHtml(w.ultimo_error)}` : ''}</small>
      ${w.ubicacion ? '<div style="margin-top:8px;"><button type="button" class="btn btn-secondary btn-sm" data-weather-refresh="1">Consultar ahora</button></div>' : ''}
    </article>`;
}

export async function handleImportsSubmit(form, rerender, event) {
  if (form.id === 'bank-csv-form') {
    const accion = event?.submitter?.value ?? 'ver';
    const fd = new FormData(form);
    try {
      const csv = await readFileText(document.getElementById('bank-csv-file'));
      const account_id = fd.get('account_id');
      if (accion === 'importar') {
        const r = await apiFetch('/api/bank/csv/import', { method: 'POST', body: JSON.stringify({ csv, account_id }) });
        state.bankPreview = null;
        showToast(`Importados ${r.importados}; ${r.repetidos} ya estaban; ${r.con_error} con error.`, { type: 'ok' });
      } else {
        state.bankPreview = { ...(await apiFetch('/api/bank/csv/preview', { method: 'POST', body: JSON.stringify({ csv, account_id }) })), account_id };
      }
    } catch (err) {
      showToast(`No se pudo: ${err.message}`, { type: 'err' });
    }
    await rerender();
    return true;
  }
  if (form.id === 'activity-import-form') {
    const tipo = new FormData(form).get('tipo');
    try {
      const text = await readFileText(document.getElementById('activity-file'));
      const r = tipo === 'activitywatch'
        ? await apiFetch('/api/activity/activitywatch', { method: 'POST', body: JSON.stringify({ json: text }) })
        : await apiFetch('/api/activity/fit', { method: 'POST', body: JSON.stringify({ csv: text }) });
      showToast(`Importados ${r.dias} día(s)${r.con_error ? `; ${r.con_error} fila(s) con error` : ''}.`, { type: 'ok' });
    } catch (err) {
      showToast(`No se pudo: ${err.message}`, { type: 'err' });
    }
    await rerender();
    return true;
  }
  if (form.id === 'weather-location-form') {
    const fd = new FormData(form);
    try {
      await apiFetch('/api/weather/location', { method: 'PATCH', body: JSON.stringify({ ciudad: fd.get('ciudad'), latitud: Number(fd.get('latitud')), longitud: Number(fd.get('longitud')) }) });
      showToast('Ubicación guardada.', { type: 'ok' });
    } catch (err) {
      showToast(`No se guardó: ${err.message}`, { type: 'err' });
    }
    await rerender();
    return true;
  }
  return false;
}

export async function handleImportsClick(e, rerender) {
  if (e.target.closest('[data-weather-refresh]')) {
    try {
      const r = await apiFetch('/api/weather/refresh', { method: 'POST', body: '{}' });
      showToast(r.actualizado ? 'Pronóstico actualizado.' : r.motivo, { type: r.actualizado ? 'ok' : 'err' });
    } catch (err) {
      showToast(`No se pudo: ${err.message}`, { type: 'err' });
    }
    await rerender();
    return true;
  }
  return false;
}
