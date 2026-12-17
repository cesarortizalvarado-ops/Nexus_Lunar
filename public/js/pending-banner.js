// Avisos de la IA que esperan tu decisión: una acción de un área en «pedir confirmación» (por ejemplo, un gasto
// en Finanzas) o una duda que la IA dejó pendiente. Se ven en todas las pantallas y solo se quitan al
// confirmar, cancelar o vencer (7 días).
import { apiFetch, escapeHtml, showToast } from './api.js';

const AREAS = { finance: 'Finanzas', health: 'Salud', inbox: 'Bandeja', growth: 'Metas y hábitos', learning: 'Aprendizaje', career: 'Trabajo', social: 'Familia y social', home_logistics: 'Hogar', creative: 'Creativo', nutrition: 'Nutrición', mental: 'Salud mental' };

let bannerEl = null;

function diasRestantes(iso) {
  return Math.max(0, Math.ceil((Date.parse(iso) - Date.now()) / 86400000));
}

export async function refreshPendingBanner() {
  bannerEl ??= document.getElementById('pending-banner');
  if (!bannerEl) return;
  let lista = [];
  try {
    lista = await apiFetch('/api/ai/confirmations');
  } catch {
    lista = [];
  }
  bannerEl.hidden = !lista.length;
  bannerEl.innerHTML = lista.length
    ? `<div class="pending-head"><strong>${lista.length === 1 ? '1 aviso espera' : `${lista.length} avisos esperan`} tu decisión</strong><small>Se quitan solo al confirmar o cancelar (o a los 7 días).</small></div>
       ${lista.map((p) => `<div class="pending-row" data-pending-id="${escapeHtml(p.id)}">
          <span class="pending-text"><span class="badge badge-warn">${escapeHtml(p.kind === 'duda' ? 'Duda de la IA' : `Confirmar · ${AREAS[p.area] ?? p.area ?? ''}`)}</span> ${escapeHtml(p.message)} <small class="muted">vence en ${diasRestantes(p.expires_at)} día(s)</small></span>
          <span class="pending-actions">
            <button type="button" class="btn btn-primary btn-sm" data-pending-confirm="${escapeHtml(p.id)}">${p.tool_name ? 'Confirmar' : 'Entendido'}</button>
            <button type="button" class="btn btn-secondary btn-sm" data-pending-cancel="${escapeHtml(p.id)}">Cancelar</button>
          </span>
        </div>`).join('')}`
    : '';
}

export function initPendingBanner(onResolved) {
  bannerEl = document.getElementById('pending-banner');
  if (!bannerEl) return;
  bannerEl.addEventListener('click', async (e) => {
    const ok = e.target.closest('[data-pending-confirm]');
    const no = e.target.closest('[data-pending-cancel]');
    const btn = ok || no;
    if (!btn) return;
    btn.disabled = true;
    try {
      if (ok) {
        await apiFetch('/api/ai/confirmations/confirm', { method: 'POST', body: JSON.stringify({ id: ok.dataset.pendingConfirm }) });
        showToast('Confirmado: la IA lo registró. Lo puedes deshacer desde la bitácora.', { type: 'ok' });
      } else {
        await apiFetch('/api/ai/confirmations/cancel', { method: 'POST', body: JSON.stringify({ id: no.dataset.pendingCancel }) });
        showToast('Cancelado: no se registró nada.', { type: 'info' });
      }
    } catch (err) {
      showToast(err.message, { type: 'err', remediation: err.remediation });
    }
    await refreshPendingBanner();
    await onResolved?.();
  });
  refreshPendingBanner();
  setInterval(refreshPendingBanner, 30000);
}
