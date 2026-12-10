// Archivos que Nexus entrega o recibe del usuario (R-2, R-3, R-6).
// Nexus no guarda copias: el archivo se entrega y el usuario elige dónde guardarlo.
import { escapeHtml, showToast } from './api.js';
import { askChoice, askTypedConfirm } from './dialogs.js';

export function uiToken() {
  return document.querySelector('meta[name="nexus-ui-token"]')?.getAttribute('content') || '';
}

async function errorFrom(res) {
  const body = await res.json().catch(() => ({}));
  const e = body?.error ?? {};
  const err = new Error(e.description ?? e.message ?? `Error HTTP ${res.status}`);
  err.remediation = e.remediation ?? null;
  return err;
}

/**
 * Abre "Guardar como" ANTES de pedir el archivo (el navegador exige que sea
 * justo después del clic). Si la ventana no lo permite, el navegador lo descarga
 * y pregunta según su propia configuración.
 * Devuelve { saved, cancelled, filename }.
 */
export async function saveFromServer({ url, body = {}, suggestedName, description = 'Respaldo de Nexus', accept = { 'application/gzip': ['.gz'] } }) {
  let handle = null;
  if (typeof window.showSaveFilePicker === 'function') {
    try {
      handle = await window.showSaveFilePicker({ suggestedName, types: [{ description, accept }] });
    } catch (err) {
      if (err?.name === 'AbortError') return { saved: false, cancelled: true };
      handle = null;
    }
  }
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-nexus-ui-token': uiToken() },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw await errorFrom(res);
  const filename = res.headers.get('x-nexus-filename') || suggestedName;
  const blob = await res.blob();
  if (handle) {
    const writable = await handle.createWritable();
    await writable.write(blob);
    await writable.close();
    return { saved: true, cancelled: false, filename: handle.name ?? filename, sha256: res.headers.get('x-nexus-sha256') };
  }
  const link = document.createElement('a');
  const objUrl = URL.createObjectURL(blob);
  link.href = objUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(objUrl), 2000);
  return { saved: true, cancelled: false, filename, viaDownload: true, sha256: res.headers.get('x-nexus-sha256') };
}

function backupName() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `nexus-respaldo_${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}.tar.gz`;
}

/** R-2: respaldar ahora y guardar donde el usuario elija. */
export async function backupNow({ passphrase = null } = {}) {
  const suggestedName = passphrase ? `${backupName()}.enc` : backupName();
  const r = await saveFromServer({ url: '/api/backups/archive', body: passphrase ? { passphrase } : {}, suggestedName });
  if (r.cancelled) {
    showToast('Respaldo cancelado: no se guardó nada.', { type: 'info' });
    return r;
  }
  showToast(
    r.viaDownload
      ? `Respaldo listo: ${r.filename}. Tu navegador lo guardó en su carpeta de descargas; muévelo a tu Drive u otro disco.`
      : `Respaldo guardado como ${r.filename}. Nexus no guardó ninguna copia.`,
    { type: 'ok' }
  );
  return r;
}

/**
 * Pregunta "¿Respaldar lo actual antes?" (R-3, R-4, B-7). Devuelve false si el
 * usuario cancela todo; true si se puede seguir (respaldó o eligió no hacerlo).
 */
export async function offerBackupBefore(actionText) {
  const choice = await askChoice({
    title: '¿Respaldar lo actual antes?',
    message: `<p>Vas a ${escapeHtml(actionText)}. Si quieres conservar lo que tienes ahora, respáldalo y elige dónde guardarlo.</p>`,
    buttons: [
      { label: 'Sí, respaldar y elegir dónde', value: 'si', kind: 'primary' },
      { label: 'No, seguir sin respaldo', value: 'no', kind: 'secondary' },
      { label: 'Cancelar', value: 'cancelar', kind: 'secondary' },
    ],
  });
  if (choice === null || choice === 'cancelar') return false;
  if (choice === 'si') {
    const r = await backupNow();
    if (r.cancelled) return false;
  }
  return true;
}

async function sendFile(url, file, headers = {}) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/octet-stream', 'x-nexus-ui-token': uiToken(), ...headers },
    body: file,
  });
  if (!res.ok) throw await errorFrom(res);
  const body = await res.json().catch(() => ({}));
  return body.data ?? body;
}

/** R-3: restaurar desde un archivo que elige el usuario. */
export async function restoreFromFile(file, { passphrase = null } = {}) {
  const passHeader = passphrase ? { 'x-nexus-passphrase': encodeURIComponent(passphrase) } : {};
  const info = await sendFile('/api/backups/inspect', file, passHeader);
  const when = info.backup?.created_at ? new Date(info.backup.created_at).toLocaleString() : 'fecha desconocida';
  const okToGo = await offerBackupBefore('reemplazar todos tus datos actuales por los de este respaldo');
  if (!okToGo) return { restored: false };
  const confirmed = await askTypedConfirm({
    title: 'Restaurar respaldo',
    message: `<p>Respaldo del <strong>${escapeHtml(when)}</strong> (versión de datos v${escapeHtml(info.backup?.schema_version ?? '?')}, revisado: sano).</p>
      <p>Todo lo que hay ahora en Nexus se reemplaza por el contenido de este archivo.</p>`,
    phrase: 'RESTAURAR',
    confirmLabel: 'Restaurar',
  });
  if (!confirmed) return { restored: false };
  const result = await sendFile('/api/backups/restore', file, { ...passHeader, 'x-nexus-confirm': 'RESTAURAR' });
  showToast('Datos restaurados. Recargando Nexus…', { type: 'ok' });
  setTimeout(() => window.location.reload(), 900);
  return { restored: true, result };
}
