import { initPendingBanner, refreshPendingBanner } from './js/pending-banner.js';
import { handleImportsClick, handleImportsSubmit } from './js/views/imports-widget.js';
import { apiFetch, escapeHtml, isTodaySaturday, showToast } from './js/api.js';
import { createChatPanelController } from './js/chat-panel.js';
import { state } from './js/state.js';
import { backupNow } from './js/user-files.js';
import { handlePanelClick } from './js/views/panel-cards.js';
import { handleFinanceClick, handleFinanceSubmit, renderFinanceView } from './js/views/finance-view.js';
import { handleHealthClick, handleHealthSubmit, renderHealthView } from './js/views/health-view.js';
import { handleNutritionClick, handleNutritionSubmit, renderNutritionView } from './js/views/nutrition-view.js';
import { handleMentalChange, handleMentalClick, handleMentalSubmit, renderMentalView } from './js/views/mental-view.js';
import { handleGrowthClick, renderGrowthView } from './js/views/growth-view.js';
import { handleBoardClick, handleBoardSubmit } from './js/views/health-board.js';
import { handleTodayChange, handleTodayClick, handleTodaySubmit, renderTodayView } from './js/views/today-view.js';
import { renderCloseView } from './js/views/close-view.js';
import { handleWeekClick, handleWeekSubmit } from './js/views/week-view.js';
import { handleExtrasChange, handleExtrasSubmit } from './js/views/space-extras.js';
import { loadAppearance, renderSpacesHub, renderTransversalHub } from './js/views/hub-view.js';
import {
  EXTENDED_SPACE_META,
  handleExtendedSpaceClick,
  handleExtendedSpaceSubmit,
  renderExtendedSpaceView,
} from './js/views/extended-space-view.js';
import { handleAreasChange, handleAreasClick, handleAreasSubmit } from './js/views/areas-view.js';
import { handleSpacesChange, handleSpacesClick, handleSpacesSubmit } from './js/views/spaces-view.js';
import { handleSpaceLibrariesChange, handleSpaceLibrariesClick, handleSpaceLibrariesSubmit, renderLibrariesView } from './js/views/space-libraries-widget.js';
import { handlePlanChange, handlePlanClick, handlePlanSubmit, renderPlanView } from './js/views/plan-view.js';
import { handleSystemChange, handleSystemClick, handleSystemSubmit, renderSystemView } from './js/views/system-view.js';

const VIEW_META = {
  espacios: { label: 'ESPACIOS', title: 'Espacios de vida' },
  transversales: { label: 'TRANSVERSALES', title: 'Proyectos, Metas y Hábitos' },
  dashboard: { label: 'INICIO', title: 'Inicio' },
  cierre: { label: 'CIERRE DEL DÍA', title: 'Cerrar el día' },
  finance: { label: 'FINANZAS', title: 'Finanzas Personales' },
  health: { label: 'SALUD FÍSICA', title: 'Salud Física y Rendimiento' },
  nutrition: { label: 'NUTRICIÓN', title: 'Nutrición, Recetas y Despensa' },
  mental: { label: 'SALUD MENTAL', title: 'Salud Mental, Sueño y Estrés' },
  growth: { label: 'METAS Y HÁBITOS', title: 'Metas, Objetivos y Hábitos' },
  plan: { label: 'AGENDA', title: 'Agenda' },
  system: { label: 'AJUSTES', title: 'Ajustes' },
  libraries: { label: 'BIBLIOTECAS', title: 'Bibliotecas de conocimiento' },
  learning: { label: 'APRENDIZAJE', title: EXTENDED_SPACE_META.learning.title },
  creative: { label: 'CREATIVO Y CONTENIDO', title: EXTENDED_SPACE_META.creative.title },
  home_logistics: { label: 'HOGAR Y DOCUMENTOS', title: EXTENDED_SPACE_META.home_logistics.title },
  career: { label: 'TRABAJO', title: EXTENDED_SPACE_META.career.title },
  social: { label: 'VIDA Y OCIO', title: EXTENDED_SPACE_META.social.title },
  family_care: { label: 'FAMILIA Y CUIDADOS', title: EXTENDED_SPACE_META.family_care.title },
  fiscal: { label: 'FISCAL', title: EXTENDED_SPACE_META.fiscal.title },
};

const VIEW_ORDER = ['dashboard', 'plan', 'espacios', 'transversales', 'libraries', 'system'];
// Pantallas que cuelgan de una entrada del menú
const VIEW_PARENT = {
  finance: 'espacios', health: 'espacios', nutrition: 'espacios', mental: 'espacios', learning: 'espacios', creative: 'espacios',
  home_logistics: 'espacios', career: 'espacios', social: 'espacios', family_care: 'espacios', fiscal: 'espacios', growth: 'transversales',
  cierre: 'dashboard',
};
const VIEW_ALIASES = { areas: 'growth', spaces: 'health' };

const shellEl = document.getElementById('app-shell');
const contentEl = document.getElementById('view-content');
const sectionNameEl = document.getElementById('section-name');
const pageTitleEl = document.getElementById('page-title');
const healthChipTextEl = document.getElementById('health-chip-text');
const sidebarStatusDotEl = document.getElementById('sidebar-status-dot');
const sidebarStatusTextEl = document.getElementById('sidebar-status-text');
const footerVersionEl = document.getElementById('footer-version');
const planSatBadgeEl = document.getElementById('plan-sat-badge');
const ollamaControlEl = document.getElementById('ollama-control');
const ollamaDotEl = document.getElementById('ollama-status-dot');
const ollamaLabelEl = document.getElementById('ollama-status-label');
const ollamaToggleEl = document.getElementById('ollama-power-toggle');
const sidebarEl = document.getElementById('sidebar');
const toggleCopilotBtnEl = document.getElementById('toggle-copilot-btn');
const backBtnEl = document.getElementById('back-btn');

function renderOllamaControl() {
  if (!ollamaControlEl || !ollamaDotEl || !ollamaLabelEl || !ollamaToggleEl) return;
  const proc = state.ollamaProcess || { running: false, busy: false, modelsCount: 0 };
  const running = Boolean(proc.running);
  const busy = Boolean(proc.busy);

  ollamaControlEl.classList.toggle('running', running);
  ollamaDotEl.className = `status-dot ${running ? '' : 'err'}`.trim();
  if (busy) {
    ollamaLabelEl.textContent = running ? 'Cerrando...' : 'Iniciando...';
  } else {
    ollamaLabelEl.textContent = running ? 'Ollama ON' : 'Ollama OFF';
  }
  ollamaToggleEl.setAttribute('aria-checked', running ? 'true' : 'false');
  ollamaToggleEl.disabled = busy;
  ollamaControlEl.title = running
    ? `Ollama activo (${proc.modelsCount || 0} modelo(s)) · clic para apagar`
    : 'Ollama detenido · clic en la palanca para iniciar';
}

function updatePlanSaturdayBadge() {
  if (!planSatBadgeEl) return;
  const draftPending = state.chatWeekDraft?.estado === 'DRAFT';
  const shouldShow = isTodaySaturday(state.health) || draftPending;
  planSatBadgeEl.classList.toggle('hidden', !shouldShow);
  planSatBadgeEl.textContent = draftPending ? 'BORRADOR' : 'SÁB';
}

function toggleCopilotPanel(forceOpen = null) {
  if (!shellEl) return;
  const currentlyCollapsed = shellEl.classList.contains('copilot-collapsed');
  const nextCollapsed = forceOpen === null ? !currentlyCollapsed : !forceOpen;
  shellEl.classList.toggle('copilot-collapsed', nextCollapsed);
  if (toggleCopilotBtnEl) {
    toggleCopilotBtnEl.setAttribute('aria-expanded', nextCollapsed ? 'false' : 'true');
  }
}

async function refreshGlobalStatus() {
  try {
    const [health, catalog, ollamaProc] = await Promise.all([
      apiFetch('/health'),
      state.catalog ? Promise.resolve(state.catalog) : apiFetch('/api/spaces/catalog').catch(() => null),
      apiFetch('/api/ai/ollama/process').catch(() => null),
    ]);
    state.health = health;
    if (catalog) state.catalog = catalog;
    if (ollamaProc) {
      state.ollamaProcess = { ...ollamaProc, busy: false };
    }
    healthChipTextEl.textContent = health.system_status === 'AVAILABLE' ? 'Núcleo local listo' : `Núcleo (${health.system_status})`;
    sidebarStatusDotEl.className = 'status-dot';
    sidebarStatusTextEl.textContent = health.system_status === 'AVAILABLE' ? 'Listo en este equipo' : `Núcleo ${health.system_status}`;
    footerVersionEl.textContent = `${health.version} · ${health.timezone}`;
    updatePlanSaturdayBadge();
    renderOllamaControl();
  } catch (err) {
    sidebarStatusDotEl.className = 'status-dot err';
    sidebarStatusTextEl.textContent = 'Núcleo sin conexión';
    renderOllamaControl();
    showToast(err.message, { type: 'err', remediation: err.remediation });
  }
}

async function renderCurrentView() {
  try {
    if (state.currentView === 'dashboard') await renderTodayView(contentEl);
    else if (state.currentView === 'cierre') await renderCloseView(contentEl);
    else if (state.currentView === 'espacios') await renderSpacesHub(contentEl);
    else if (state.currentView === 'transversales') renderTransversalHub(contentEl);
    else if (state.currentView === 'finance') await renderFinanceView(contentEl);
    else if (state.currentView === 'health') await renderHealthView(contentEl);
    else if (state.currentView === 'nutrition') await renderNutritionView(contentEl);
    else if (state.currentView === 'mental') await renderMentalView(contentEl);
    else if (state.currentView === 'growth') await renderGrowthView(contentEl);
    else if (state.currentView === 'plan') await renderPlanView(contentEl, renderCurrentView);
    else if (state.currentView === 'system') await renderSystemView(contentEl);
    else if (state.currentView === 'libraries') await renderLibrariesView(contentEl);
    else if (EXTENDED_SPACE_META[state.currentView]) await renderExtendedSpaceView(state.currentView, contentEl);
    updatePlanSaturdayBadge();
    refreshPendingBanner();
  } catch (err) {
    showToast(err.message, { type: 'err', remediation: err.remediation });
  }
}

const GROWTH_META = { projects: { label: 'PROYECTOS', title: 'Proyectos' }, goals: { label: 'METAS', title: 'Metas' }, habits: { label: 'HÁBITOS', title: 'Hábitos' } };

function switchView(rawViewName) {
  const viewName = VIEW_ALIASES[rawViewName] || rawViewName;
  if (!VIEW_META[viewName]) return;
  state.currentView = viewName;
  const meta = viewName === 'growth' ? GROWTH_META[state.growthSection] : VIEW_META[viewName];
  sectionNameEl.textContent = meta.label;
  pageTitleEl.textContent = meta.title;
  const parent = VIEW_PARENT[viewName];
  contentEl.setAttribute('aria-labelledby', `tab-${parent || viewName}`);
  backBtnEl.classList.toggle('hidden', !parent);
  backBtnEl.textContent = parent ? `← ${{ espacios: 'Espacios', transversales: 'Transversales', dashboard: 'Inicio' }[parent]}` : '';
  backBtnEl.dataset.target = parent || '';

  // Evitar corte horizontal en Agenda Semanal auto-colapsando la barra lateral
  const sidebarToggleBtn = document.getElementById('sidebar-toggle');
  if (viewName === 'plan') {
    if (!shellEl.classList.contains('sidebar-collapsed')) {
      shellEl.classList.add('sidebar-collapsed');
      state.autoCollapsedSidebarForPlan = true;
      sidebarToggleBtn?.setAttribute('aria-expanded', 'false');
    }
  } else if (state.autoCollapsedSidebarForPlan) {
    shellEl.classList.remove('sidebar-collapsed');
    state.autoCollapsedSidebarForPlan = false;
    sidebarToggleBtn?.setAttribute('aria-expanded', 'true');
  }

  document.querySelectorAll('.nav-tab').forEach((tab) => {
    const active = tab.dataset.view === (parent || viewName);
    tab.classList.toggle('active', active);
    tab.setAttribute('aria-selected', active ? 'true' : 'false');
    tab.setAttribute('tabindex', active ? '0' : '-1');
  });

  chatController.render();
  renderCurrentView();
}

const chatController = createChatPanelController({
  onSwitchView: (view) => switchView(view),
  onDataChanged: async ({ silentViewRefresh = false } = {}) => {
    updatePlanSaturdayBadge();
    if (!silentViewRefresh) {
      await renderCurrentView();
    }
  },
});

contentEl.addEventListener('click', async (e) => {
  try {
    if (await handleImportsClick(e, renderCurrentView)) return;
    const spaceTabBtn = e.target.closest('[data-space-tab]');
    if (spaceTabBtn) {
      const targetSpace = spaceTabBtn.dataset.spaceTabSpace || state.currentView;
      state.spaceTabs = { ...(state.spaceTabs || {}), [targetSpace]: spaceTabBtn.dataset.spaceTab };
      state.openedSpaceLibraryId = null;
      await renderCurrentView();
      return;
    }

    const jumpBtn = e.target.closest('[data-jump-view]');
    if (jumpBtn) {
      const targetView = jumpBtn.dataset.jumpView;
      const targetSubTab = jumpBtn.dataset.jumpSpaceTab;
      if (targetSubTab) {
        state.spaceTabs = { ...(state.spaceTabs || {}), [targetView]: targetSubTab };
      }
      if (jumpBtn.dataset.jumpPrompt) {
        const chatInput = document.getElementById('chat-input');
        if (chatInput) {
          chatInput.value = jumpBtn.dataset.jumpPrompt;
          chatInput.focus();
        }
      }
      if (jumpBtn.dataset.growthSection) state.growthSection = jumpBtn.dataset.growthSection;
      if (jumpBtn.dataset.systemGroup) state.systemTab = jumpBtn.dataset.systemGroup;
      if (targetView === 'cierre') state.closeDate = jumpBtn.dataset.closeDate || null;
      if (jumpBtn.dataset.openWeek) {
        state.weekViewStart = jumpBtn.dataset.openWeek;
        state.planSubMode = 'week';
      }
      switchView(targetView);
      return;
    }

    if (await handleBoardClick(e, renderCurrentView)) return;
    if (await handlePanelClick(e)) return;
    if (await handleSpaceLibrariesClick(e, renderCurrentView)) return;

    if (state.currentView === 'dashboard' && (await handleTodayClick(e, renderCurrentView))) return;
    if (state.currentView === 'cierre' && (await handleWeekClick(e, renderCurrentView))) return;
    if (state.currentView === 'finance') {
      if (await handleFinanceClick(e, renderCurrentView)) return;
      if (await handleAreasClick(e, renderCurrentView)) return;
      if (await handleSpacesClick(e, renderCurrentView)) return;
    }
    if (state.currentView === 'health') {
      if (await handleHealthClick(e, renderCurrentView)) return;
      if (await handleSpacesClick(e, renderCurrentView)) return;
      if (await handleAreasClick(e, renderCurrentView)) return;
    }
    if (state.currentView === 'nutrition') {
      if (await handleNutritionClick(e, renderCurrentView)) return;
      if (await handleAreasClick(e, renderCurrentView)) return;
    }
    if (state.currentView === 'mental' && (await handleMentalClick(e, renderCurrentView))) return;
    if (state.currentView === 'growth' && ((await handleGrowthClick(e, renderCurrentView)) || (await handleAreasClick(e, renderCurrentView)))) return;
    if (['career', 'family_care'].includes(state.currentView) && (await handleSpacesClick(e, renderCurrentView))) return;
    if (EXTENDED_SPACE_META[state.currentView] && (await handleExtendedSpaceClick(e, renderCurrentView))) return;
    if (state.currentView === 'plan') {
      if (await handlePlanClick(e, renderCurrentView)) return;
    }
    if (state.currentView === 'system') {
      const handled = await handleSystemClick(e, renderCurrentView);
      if (handled) {
        await refreshGlobalStatus();
        chatController.render();
      }
    }
  } catch (err) {
    showToast(err.message, { type: 'err', remediation: err.remediation });
  }
});

contentEl.addEventListener('change', async (e) => {
  try {
    if (await handleSpaceLibrariesChange(e, renderCurrentView)) return;
    if (state.currentView === 'finance') {
      if (e.target.matches('[data-money-account]')) { state.moneyAccount = e.target.value; return; }
      if (await handleAreasChange(e, renderCurrentView)) return;
      if (handleSpacesChange(e)) return;
    }
    if (state.currentView === 'health' && handleSpacesChange(e)) return;
    if (state.currentView === 'mental' && (await handleMentalChange(e, renderCurrentView))) return;
    if (state.currentView === 'growth' && (await handleAreasChange(e, renderCurrentView))) return;
    if (state.currentView === 'career' && ((await handleExtrasChange(e)) || handleSpacesChange(e))) return;
    if (state.currentView === 'plan') await handlePlanChange(e, renderCurrentView);
    if (state.currentView === 'dashboard' && (await handleTodayChange(e, renderCurrentView))) return;
    if (state.currentView === 'system' && (await handleSystemChange(e, renderCurrentView))) return;
  } catch (err) {
    showToast(err.message, { type: 'err', remediation: err.remediation });
  }
});

contentEl.addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.target;
  try {
    if (await handleBoardSubmit(form, renderCurrentView)) return;
    if (await handleSpaceLibrariesSubmit(form, renderCurrentView)) return;
    if (await handleImportsSubmit(form, renderCurrentView, e)) return;
    if (state.currentView === 'dashboard' && (await handleTodaySubmit(form, renderCurrentView))) return;
    if (state.currentView === 'cierre' && (await handleWeekSubmit(form, renderCurrentView))) return;
    if (state.currentView === 'finance') {
      if (await handleFinanceSubmit(form, renderCurrentView)) return;
      if (await handleAreasSubmit(form, renderCurrentView)) return;
      if (await handleSpacesSubmit(form, renderCurrentView)) return;
    }
    if (state.currentView === 'health') {
      if (await handleHealthSubmit(form, renderCurrentView)) return;
      if (await handleSpacesSubmit(form, renderCurrentView)) return;
      if (await handleAreasSubmit(form, renderCurrentView)) return;
    }
    if (state.currentView === 'nutrition') {
      if (await handleNutritionSubmit(form, renderCurrentView)) return;
      if (await handleAreasSubmit(form, renderCurrentView)) return;
    }
    if (state.currentView === 'mental' && (await handleMentalSubmit(form, renderCurrentView))) return;
    if (state.currentView === 'growth' && (await handleAreasSubmit(form, renderCurrentView))) return;
    if (state.currentView === 'career' && (await handleExtrasSubmit(form, renderCurrentView))) return;
    if (['career', 'family_care'].includes(state.currentView) && (await handleSpacesSubmit(form, renderCurrentView))) return;
    if (EXTENDED_SPACE_META[state.currentView] && (await handleExtendedSpaceSubmit(form, renderCurrentView))) return;
    if (state.currentView === 'system' && (await handleSystemSubmit(form, renderCurrentView))) return;
    if (state.currentView === 'plan') {
      await handlePlanSubmit(form, renderCurrentView);
    }
  } catch (err) {
    showToast(err.message, { type: 'err', remediation: err.remediation });
  }
});

sidebarEl?.addEventListener('click', (e) => {
  const btn = e.target.closest('.nav-tab');
  if (btn?.dataset.view) switchView(btn.dataset.view);
});

sidebarEl?.addEventListener('keydown', (e) => {
  if (!e.target.closest('.nav-tabs')) return;
  if (!['ArrowDown', 'ArrowUp', 'ArrowRight', 'ArrowLeft'].includes(e.key)) return;
  e.preventDefault();
  const visibleTabs = [...sidebarEl.querySelectorAll('.nav-tab:not(.hidden)')];
  if (!visibleTabs.length) return;
  const idx = visibleTabs.findIndex((el) => el.dataset.view === (VIEW_PARENT[state.currentView] || state.currentView));
  const delta = e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : -1;
  const nextEl = visibleTabs[(Math.max(0, idx) + delta + visibleTabs.length) % visibleTabs.length];
  if (nextEl?.dataset.view) {
    switchView(nextEl.dataset.view);
    nextEl.focus();
  }
});

const searchFormEl = document.getElementById('global-search-form');
const searchInputEl = document.getElementById('global-search-input');
const searchDrawerEl = document.getElementById('global-search-drawer');
const shortcutsModalEl = document.getElementById('shortcuts-modal');

function renderSearchDrawer() {
  if (!searchDrawerEl) return;
  const data = state.globalSearchResults;
  if (!data || !state.globalSearchQuery) {
    searchDrawerEl.classList.add('hidden');
    searchDrawerEl.innerHTML = '';
    return;
  }
  searchDrawerEl.classList.remove('hidden');
  searchDrawerEl.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:8px;">
      <strong>Resultados para "${escapeHtml(state.globalSearchQuery)}" (${escapeHtml(data.total || 0)})</strong>
      <button type="button" class="btn btn-secondary btn-sm" id="close-search-drawer-btn">Cerrar</button>
    </div>
    <div class="list-stack" style="max-height:240px;overflow:auto;">
      ${
        (data.results || []).length > 0
          ? data.results
              .map(
                (r) => `
            <button type="button" class="list-row search-result-row" data-search-jump="${escapeHtml(r.view || 'dashboard')}">
              <span><strong>${escapeHtml(r.title)}</strong> <small style="color:var(--text-secondary);">· ${escapeHtml(r.detail || r.kind)}</small></span>
              <span class="badge">${escapeHtml(r.area || r.kind)}</span>
            </button>
          `
              )
              .join('')
          : '<small style="color:var(--text-secondary);">No se encontraron coincidencias en tus espacios.</small>'
      }
    </div>
  `;
}

searchFormEl?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const q = searchInputEl?.value?.trim() || '';
  if (!q) {
    state.globalSearchQuery = '';
    state.globalSearchResults = null;
    renderSearchDrawer();
    return;
  }
  state.globalSearchQuery = q;
  try {
    state.globalSearchResults = await apiFetch(`/api/search?q=${encodeURIComponent(q)}&limit=25`);
    renderSearchDrawer();
  } catch (err) {
    showToast(err.message, { type: 'err', remediation: err.remediation });
  }
});

searchDrawerEl?.addEventListener('click', (e) => {
  if (e.target.id === 'close-search-drawer-btn') {
    state.globalSearchQuery = '';
    state.globalSearchResults = null;
    if (searchInputEl) searchInputEl.value = '';
    renderSearchDrawer();
    return;
  }
  const item = e.target.closest('[data-search-jump]');
  if (item) {
    const view = item.dataset.searchJump;
    state.globalSearchQuery = '';
    state.globalSearchResults = null;
    renderSearchDrawer();
    switchView(view);
  }
});

function toggleShortcutsModal(forceOpen = null) {
  if (!shortcutsModalEl) return;
  const open = forceOpen === null ? shortcutsModalEl.classList.contains('hidden') : Boolean(forceOpen);
  shortcutsModalEl.classList.toggle('hidden', !open);
}

document.getElementById('open-shortcuts-btn')?.addEventListener('click', () => toggleShortcutsModal(true));
document.getElementById('close-shortcuts-btn')?.addEventListener('click', () => toggleShortcutsModal(false));
shortcutsModalEl?.addEventListener('click', (e) => {
  if (e.target === shortcutsModalEl) toggleShortcutsModal(false);
});

document.addEventListener('keydown', (e) => {
  const inInput = ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName);
  if (e.key === 'F1' || (e.key === '?' && !inInput)) {
    e.preventDefault();
    toggleShortcutsModal();
    return;
  }
  if (e.key === '/' && !inInput) {
    e.preventDefault();
    searchInputEl?.focus();
    return;
  }
  if (e.key === 'Escape') {
    toggleShortcutsModal(false);
    if (state.globalSearchResults) {
      state.globalSearchQuery = '';
      state.globalSearchResults = null;
      renderSearchDrawer();
    }
    return;
  }
  if (!e.altKey) return;
  if (e.key === 'c' || e.key === 'C') {
    e.preventDefault();
    toggleCopilotPanel();
    return;
  }
  const index = Number(e.key) - 1;
  if (Number.isInteger(index) && index >= 0 && index < VIEW_ORDER.length) {
    e.preventDefault();
    switchView(VIEW_ORDER[index]);
  }
});

document.getElementById('sidebar-toggle').addEventListener('click', (e) => {
  const collapsed = shellEl.classList.toggle('sidebar-collapsed');
  e.currentTarget.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
});

toggleCopilotBtnEl?.addEventListener('click', () => toggleCopilotPanel());
document.getElementById('close-copilot-btn')?.addEventListener('click', () => toggleCopilotPanel(false));

ollamaToggleEl?.addEventListener('click', async () => {
  if (state.ollamaProcess?.busy) return;
  const wasRunning = Boolean(state.ollamaProcess?.running);
  state.ollamaProcess = { ...(state.ollamaProcess || {}), busy: true };
  renderOllamaControl();

  try {
    if (!wasRunning) {
      const endpoint = document.getElementById('ai-endpoint-input')?.value?.trim() || state.aiConfig?.endpoint || null;
      const res = await apiFetch('/api/ai/ollama/start', {
        method: 'POST',
        body: JSON.stringify(endpoint ? { endpoint } : {}),
      });
      state.ollamaProcess = { ...res, busy: false };
      showToast(
        res.alreadyRunning
          ? `Ollama ya estaba corriendo (${res.modelsCount} modelo(s)).`
          : `Ollama local iniciado (${res.modelsCount} modelo(s) listos).`,
        { type: 'ok' }
      );
    } else {
      const res = await apiFetch('/api/ai/ollama/stop', { method: 'POST' });
      state.ollamaProcess = { ...res, busy: false };
      if (res.externalProcess) {
        showToast(res.message, { type: 'info' });
      } else {
        showToast('Ollama local cerrado.', { type: 'info' });
      }
    }
    await refreshGlobalStatus();
    await renderCurrentView();
    chatController.render();
  } catch (err) {
    state.ollamaProcess = { ...(state.ollamaProcess || {}), busy: false };
    renderOllamaControl();
    showToast(err.message, { type: 'err', remediation: err.remediation });
  }
});

document.getElementById('refresh-btn').addEventListener('click', async () => {
  await refreshGlobalStatus();
  await renderCurrentView();
  await chatController.init();
});

document.getElementById('quick-backup-btn').addEventListener('click', async () => {
  try {
    // R-2: el respaldo se guarda donde el usuario elija; Nexus no guarda copias
    const r = await backupNow();
    if (!r.cancelled && state.currentView === 'system') await renderCurrentView();
  } catch (err) {
    showToast(err.message, { type: 'err', remediation: err.remediation });
  }
});

if (window.innerWidth < 1180) {
  toggleCopilotPanel(false);
}

backBtnEl.addEventListener('click', () => switchView(backBtnEl.dataset.target));
sectionNameEl.textContent = VIEW_META.dashboard.label;
pageTitleEl.textContent = VIEW_META.dashboard.title;
await loadAppearance();
await refreshGlobalStatus();
await Promise.all([renderCurrentView(), chatController.init()]);
initPendingBanner(renderCurrentView);
