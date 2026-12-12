// Cuadros de diálogo propios (sin ventanas del navegador): preguntar con botones
// y confirmar escribiendo una frase. Accesibles con teclado: Esc cancela.
import { escapeHtml } from './api.js';

function openDialog(innerHtml, { onReady } = {}) {
  return new Promise((resolve) => {
    const dlg = document.createElement('dialog');
    dlg.className = 'nl-dialog';
    dlg.innerHTML = innerHtml;
    document.body.appendChild(dlg);
    const finish = (value) => {
      if (dlg.open) dlg.close();
      dlg.remove();
      resolve(value);
    };
    dlg.addEventListener('cancel', (e) => {
      e.preventDefault();
      finish(null);
    });
    dlg.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-dialog-value]');
      if (btn && !btn.disabled) finish(btn.dataset.dialogValue);
    });
    dlg.showModal();
    onReady?.(dlg, finish);
  });
}

/**
 * Pregunta con botones. buttons: [{ label, value, kind: 'primary'|'secondary'|'danger' }]
 * Devuelve el value elegido, o null si el usuario cancela con Esc.
 */
export function askChoice({ title, message, buttons }) {
  const html = `
    <h3>${escapeHtml(title)}</h3>
    <div class="nl-dialog-body">${message}</div>
    <div class="nl-dialog-actions">
      ${buttons
        .map((b) => `<button type="button" class="btn btn-${escapeHtml(b.kind || 'secondary')} btn-sm" data-dialog-value="${escapeHtml(b.value)}">${escapeHtml(b.label)}</button>`)
        .join('')}
    </div>`;
  return openDialog(html, {
    onReady: (dlg) => dlg.querySelector('.nl-dialog-actions .btn-primary, .nl-dialog-actions .btn')?.focus(),
  });
}

/**
 * Confirmación fuerte: el botón solo se activa al escribir la frase exacta.
 * Devuelve true si confirmó, false si canceló.
 */
export async function askTypedConfirm({ title, message, phrase, confirmLabel = 'Confirmar', kind = 'danger' }) {
  const html = `
    <h3>${escapeHtml(title)}</h3>
    <div class="nl-dialog-body">${message}</div>
    <label class="field">
      <span>Escribe <strong>${escapeHtml(phrase)}</strong> para confirmar</span>
      <input type="text" class="nl-dialog-phrase" autocomplete="off" spellcheck="false">
    </label>
    <div class="nl-dialog-actions">
      <button type="button" class="btn btn-secondary btn-sm" data-dialog-value="no">Cancelar</button>
      <button type="button" class="btn btn-${escapeHtml(kind)} btn-sm nl-dialog-confirm" data-dialog-value="si" disabled>${escapeHtml(confirmLabel)}</button>
    </div>`;
  const value = await openDialog(html, {
    onReady: (dlg, finish) => {
      const input = dlg.querySelector('.nl-dialog-phrase');
      const ok = dlg.querySelector('.nl-dialog-confirm');
      input.addEventListener('input', () => {
        ok.disabled = input.value.trim() !== phrase;
      });
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !ok.disabled) finish('si');
      });
      input.focus();
    },
  });
  return value === 'si';
}

/**
 * Elegir archivos del equipo. Devuelve una lista de File (vacía si cancela).
 */
export function pickFiles({ accept = '', multiple = false } = {}) {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    if (accept) input.accept = accept;
    input.multiple = multiple;
    input.addEventListener('change', () => resolve([...(input.files ?? [])]), { once: true });
    input.addEventListener('cancel', () => resolve([]), { once: true });
    input.click();
  });
}

/** Elegir un archivo. Devuelve el File o null si cancela. */
export async function pickFile({ accept = '' } = {}) {
  const [file] = await pickFiles({ accept });
  return file ?? null;
}

/**
 * Dónde guardar los planes (H-68). En la ventana propia abre el selector de
 * carpetas del sistema; en el navegador se escribe la ruta. Devuelve la ruta
 * elegida o null si el usuario lo deja para después.
 */
export function askPlanFolder({ motivo = '', sugerida = null, actual = null } = {}) {
  const picker = typeof window !== 'undefined' && window.nexusVentana?.elegirCarpeta;
  const html = `
    <h3>¿Dónde guardo tus planes?</h3>
    <div class="nl-dialog-body">
      <p>${escapeHtml(motivo)}</p>
      <ul style="margin:6px 0 10px;padding-left:18px;color:var(--text-secondary);font-size:13px;">
        <li><strong>Carpeta local:</strong> los planes se quedan solo en tu computadora.</li>
        <li><strong>Carpeta compartida</strong> (por ejemplo ${escapeHtml(sugerida || '/home/tu-usuario/AsistentePersonal')}): llegan a Drive, Gemini y Muse.</li>
      </ul>
      <p style="font-size:13px;color:var(--text-secondary);">Nunca salen tu salud, tu ánimo, tu peso, tus montos de dinero ni tus notas.</p>
    </div>
    <label class="field">
      <span>Carpeta</span>
      <input type="text" class="nl-dialog-folder" autocomplete="off" spellcheck="false" value="${escapeHtml(actual || sugerida || '')}" placeholder="/home/tu-usuario/MisPlanes">
    </label>
    <div class="nl-dialog-actions">
      <button type="button" class="btn btn-secondary btn-sm" data-dialog-value="">Ahora no</button>
      ${picker ? '<button type="button" class="btn btn-secondary btn-sm nl-dialog-pick">Elegir carpeta…</button>' : ''}
      <button type="button" class="btn btn-primary btn-sm nl-dialog-save">Guardar aquí</button>
    </div>`;
  return openDialog(html, {
    onReady: (dlg, finish) => {
      const input = dlg.querySelector('.nl-dialog-folder');
      const save = () => { if (input.value.trim()) finish(input.value.trim()); };
      dlg.querySelector('.nl-dialog-save').addEventListener('click', save);
      input.addEventListener('keydown', (e) => { if (e.key === 'Enter') save(); });
      dlg.querySelector('.nl-dialog-pick')?.addEventListener('click', async () => {
        const ruta = await picker({ titulo: 'Elige dónde guardar tus planes' });
        if (ruta) input.value = ruta;
        input.focus();
      });
      input.focus();
    },
  }).then((v) => v || null);
}

/**
 * Tras aprobar (o cuando falte la carpeta): pide carpeta hasta que la entrega
 * funcione o el usuario lo deje para después. `apiFetch` y `showToast` se pasan
 * para no crear dependencias circulares.
 */
export async function ensurePlanDelivery(entrega, { apiFetch, showToast }) {
  let e = entrega;
  while (e && e.falta_carpeta) {
    const carpeta = await askPlanFolder({ motivo: e.motivo, sugerida: e.sugerida, actual: e.carpeta });
    if (!carpeta) {
      showToast('Tus planes no se guardaron en ninguna carpeta. Puedes elegirla en Ajustes → Puente con agentes.', { type: 'warn' });
      return e;
    }
    try {
      const r = await apiFetch('/api/bridge/folder', { method: 'PATCH', body: JSON.stringify({ carpeta }) });
      e = r.entrega ?? { publicado: false, motivo: 'Carpeta guardada.' };
    } catch (err) {
      e = { falta_carpeta: true, carpeta, sugerida: e.sugerida, motivo: err.message };
    }
  }
  if (e?.publicado) showToast(`Planes guardados en ${e.carpeta}/NexusLunar/planes (diario, semanal, quincenal y mensual).`, { type: 'ok' });
  else if (e?.motivo) showToast(e.motivo, { type: 'warn' });
  return e;
}
