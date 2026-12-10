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
