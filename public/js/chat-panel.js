import { apiFetch, escapeHtml, showToast, todayLocalIso } from './api.js';
import { state } from './state.js';
import { createVoiceBridge } from './voice-bridge.js';

export function createChatPanelController({ onSwitchView, onDataChanged }) {
  const selectEl = document.getElementById('chat-conversation-select');
  const closeDayBtnEl = document.getElementById('chat-close-day-btn');
  const newBtnEl = document.getElementById('chat-new-conv-btn');
  const modeBadgeEl = document.getElementById('chat-mode-badge');
  const ttsToggleEl = document.getElementById('chat-tts-toggle');
  const messagesEl = document.getElementById('chat-messages');
  const proactiveSlotEl = document.getElementById('chat-proactive-slot');
  const voiceSlotEl = document.getElementById('chat-voice-slot');
  const saturdaySlotEl = document.getElementById('chat-saturday-slot');
  const proposalsSlotEl = document.getElementById('chat-proposals-slot');
  const formEl = document.getElementById('chat-form');
  const inputEl = document.getElementById('chat-input');
  const voiceBtnEl = document.getElementById('chat-voice-btn');
  const sendBtnEl = document.getElementById('chat-send-btn');
  const enterHintEl = document.getElementById('chat-enter-hint');

  const voiceBridge = createVoiceBridge({
    onTranscript: (text) => {
      if (inputEl) inputEl.value = text;
    },
    onStatusChange: (mode) => {
      state.voiceState = mode;
      updateVoiceButton();
    },
    onAudioClip: (clip) => {
      if (state.voiceClip?.url) URL.revokeObjectURL(state.voiceClip.url);
      state.voiceClip = clip;
      renderVoiceSlot();
    },
    onError: (msg) => {
      showToast(msg, { type: 'info' });
    },
  });

  function updateVoiceButton() {
    if (!voiceBtnEl) return;
    const isListening = state.voiceState === 'listening';
    const isRecording = state.voiceState === 'recording';
    voiceBtnEl.disabled = false;
    voiceBtnEl.classList.toggle('voice-recording', isListening || isRecording);
    if (isListening) {
      voiceBtnEl.textContent = '⏹ Escuchando...';
    } else if (isRecording) {
      voiceBtnEl.textContent = '⏹ Grabando...';
    } else {
      voiceBtnEl.textContent = '🎙 Voz';
    }
  }

  const PLACEHOLDERS_BY_VIEW = {
    dashboard: 'Ej: Peso 78.5 kg, gasté 180 en comida o captura en inbox: comprar focos...',
    finance: 'Ej: Gasté 220 en Netflix, recibí 5500 de nómina o ¿cuánto disponible tengo?',
    health: 'Ej: Peso 78.5 kg o agrega una rutina de brazo en Salud Física...',
    nutrition: 'Ej: ¿Qué puedo preparar mañana con mi despensa? o agrega receta saludable...',
    mental: 'Ej: Hoy me siento tranquilo (ánimo 4, estrés 2) o necesito respirar...',
    growth: 'Ej: Crea tarea: revisar mezcla o marca hecho mi hábito de lectura...',
    plan: 'Ej: Ayúdame a preparar el borrador de la agenda semanal...',
    learning: 'Ej: Guarda en Aprendizaje el tema de punteros en C++...',
    creative: 'Ej: Anota en Creativo una idea de video o avance de canción...',
    home_logistics: 'Ej: Anota en Hogar: servicio de aceite en 15 días o póliza vence el 20...',
    career: 'Ej: Guarda en Trabajo: minuta de proyecto o entregar reporte el viernes...',
    social: 'Ej: Anota en Vida y Ocio: ver película pendiente o comida el domingo...',
  };

  function updateTtsButton() {
    if (!ttsToggleEl) return;
    ttsToggleEl.classList.toggle('btn-primary', state.ttsEnabled);
    ttsToggleEl.classList.toggle('btn-secondary', !state.ttsEnabled);
    ttsToggleEl.setAttribute('aria-pressed', state.ttsEnabled ? 'true' : 'false');
    ttsToggleEl.textContent = state.ttsEnabled ? '🔊 Voz activa' : '🔊 Voz';
  }

  function updateModeBadge() {
    if (!modeBadgeEl) return;
    const isAi = state.copilotMode === 'ai_assisted';
    const modelName = state.aiConfig?.model;
    modeBadgeEl.textContent = isAi ? (modelName ? `IA · ${modelName}` : 'IA Asistida') : 'Determinista Local';
    modeBadgeEl.className = `badge ${isAi ? 'badge-accent' : 'badge-ok'}`;
    if (enterHintEl) {
      enterHintEl.textContent = state.chatEnterToSend
        ? 'Enter envía · Shift+Enter nueva línea'
        : 'Enter nueva línea · Ctrl+Enter envía';
    }
    if (inputEl && PLACEHOLDERS_BY_VIEW[state.currentView]) {
      inputEl.placeholder = PLACEHOLDERS_BY_VIEW[state.currentView];
    }
  }

  function renderConversationsSelect() {
    if (!selectEl) return;
    const options = [
      '<option value="">+ Nueva conversación</option>',
      ...state.conversations.map((conv) => {
        const isDaily = conv.conversation_type === 'COPILOT_DAILY' || String(conv.context_reference || '').startsWith('daily:');
        const dailyDate = String(conv.context_reference || '').replace(/^daily:/, '') || String(conv.created_at || '').slice(0, 10);
        const label = isDaily
          ? `📅 Diario · ${dailyDate}`
          : `${conv.title || conv.conversation_type || 'Hilo aparte'} (${String(conv.updated_at || conv.created_at || '').slice(0, 10)})`;
        const selected = conv.id === state.activeConversationId ? 'selected' : '';
        return `<option value="${escapeHtml(conv.id)}" ${selected}>${escapeHtml(label)}</option>`;
      }),
    ];
    selectEl.innerHTML = options.join('');
  }

  function renderMessages() {
    if (!messagesEl) return;
    if (!state.chatMessages.length) {
      messagesEl.innerHTML = `
        <div class="chat-empty">
          <strong>Asistente agéntico listo.</strong><br>
          Puedo consultar tus espacios, crear o marcar tareas, hábitos, movimientos financieros, peso, ánimo, registros y bibliotecas (cada cambio incluye botón ↩ Deshacer).
        </div>
      `;
      return;
    }

    messagesEl.innerHTML = state.chatMessages
      .map((msg) => {
        const role = msg.role === 'USER' ? 'user' : 'assistant';
        const roleLabel = role === 'user' ? 'Tú' : 'Asistente';
        const timeStr = String(msg.created_at || '').slice(11, 16);
        const durationSec =
          typeof msg.metadata?.durationMs === 'number'
            ? ` · ${(msg.metadata.durationMs / 1000).toFixed(1)}s`
            : '';
        const isSpeaking = state.speakingMessageId === msg.id;
        const executedActions = Array.isArray(msg.metadata?.executedActions) ? msg.metadata.executedActions : [];
        const actionsHtml =
          role === 'assistant' && executedActions.length > 0
            ? `
          <div class="ai-action-list">
            ${executedActions
              .map(
                (act) => `
              <div class="ai-action-chip ${act.undone ? 'is-undone' : ''}">
                <span>✦ ${escapeHtml(act.summary || act.toolName)}</span>
                ${
                  act.undone
                    ? '<span class="badge">Deshecha</span>'
                    : act.actionId && act.undoSupported !== false
                      ? `<button type="button" class="btn btn-secondary btn-sm chat-undo-action-btn" data-undo-action-id="${escapeHtml(act.actionId)}">↩ Deshacer</button>`
                      : ''
                }
              </div>
            `
              )
              .join('')}
          </div>
        `
            : '';

        return `
          <div class="chat-msg ${role}">
            <div class="chat-msg-meta">
              <span>${roleLabel}</span>
              <div style="display:flex;align-items:center;gap:6px;">
                <span class="mono">${escapeHtml(timeStr + durationSec)}</span>
                ${
                  role === 'assistant'
                    ? `<button type="button" class="btn btn-secondary btn-sm chat-tts-msg-btn" data-msg-id="${escapeHtml(msg.id)}" style="padding:2px 6px;font-size:10px;">${isSpeaking ? '⏹ Detener' : '🔊 Leer'}</button>`
                    : ''
                }
              </div>
            </div>
            <div>${escapeHtml(msg.content)}</div>
            ${actionsHtml}
          </div>
        `;
      })
      .join('');
    messagesEl.scrollTop = messagesEl.scrollHeight;
  }

  function renderVoiceSlot() {
    if (!voiceSlotEl) return;
    if (!state.voiceClip) {
      voiceSlotEl.innerHTML = '';
      return;
    }
    voiceSlotEl.innerHTML = `
      <div class="chat-slot-inner">
        <div class="voice-status-bar" style="flex-direction:column;align-items:stretch;">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
            <strong>Audio local grabado</strong>
            <button type="button" class="btn btn-secondary btn-sm" id="chat-discard-voice-btn">Descartar</button>
          </div>
          <audio controls src="${escapeHtml(state.voiceClip.url)}"></audio>
          <small>${escapeHtml(state.voiceClip.notice)}</small>
        </div>
      </div>
    `;
  }

  function renderSaturdayCard() {
    if (!saturdaySlotEl) return;
    if (!state.chatWeekDraft) {
      saturdaySlotEl.innerHTML = '';
      return;
    }
    saturdaySlotEl.innerHTML = `
      <div class="chat-slot-inner">
        <div class="chat-saturday-card">
          <div>
            <strong>${state.chatWeekDraft.estado === 'APPROVED' ? 'Semana aprobada y sellada' : 'Borrador de la semana (pendiente de tu aprobación)'}</strong>
            <div style="color:var(--text-secondary);margin-top:2px;">
              Inicio: <span class="mono">${escapeHtml(state.chatWeekDraft.semana_inicio || '-')}</span> · Versión ${escapeHtml(state.chatWeekDraft.version ?? '-')}
            </div>
          </div>
          <button type="button" class="btn btn-primary btn-sm" id="chat-open-plan-btn">Abrir en Semana</button>
        </div>
      </div>
    `;
  }

  function renderProposalsQueue() {
    if (!proposalsSlotEl) return;
    if (!state.copilotQueue.length) {
      proposalsSlotEl.innerHTML = '';
      return;
    }
    proposalsSlotEl.innerHTML = `
      <div class="chat-slot-inner">
        <div class="eyebrow">Propuestas Pendientes (${state.copilotQueue.length})</div>
        ${state.copilotQueue
          .map(
            (prop, idx) => `
          <div class="chat-proposal-card">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;">
              <span class="badge badge-accent">${escapeHtml(prop.type)}</span>
              <div style="display:flex;gap:6px;">
                <button type="button" class="btn btn-primary btn-sm chat-apply-prop-btn" data-prop-index="${idx}">Confirmar y Aplicar</button>
                <button type="button" class="btn btn-secondary btn-sm chat-discard-prop-btn" data-prop-index="${idx}">Descartar</button>
              </div>
            </div>
            <div class="mono" style="font-size:11px;color:var(--text-secondary);">${escapeHtml(JSON.stringify(prop.payload))}</div>
          </div>
        `
          )
          .join('')}
      </div>
    `;
  }

  function renderProactiveSlot() {
    if (!proactiveSlotEl) return;
    const isAiActive = Boolean(state.aiConfig?.configured);
    const r = state.readiness;
    const hasMissing = Boolean(r && ((r.requiredMissing?.length || 0) > 0 || (r.recommendedMissing?.length || 0) > 0));
    const hasAlert = Boolean(r && (r.stressAlert?.detected || r.antExpenseAlert?.detected));
    if (!isAiActive || !r || (!hasMissing && !hasAlert)) {
      proactiveSlotEl.innerHTML = '';
      return;
    }

    const firstTarget = r.requiredMissing?.[0]?.targetView || r.recommendedMissing?.[0]?.targetView || 'spaces';
    proactiveSlotEl.innerHTML = `
      <div class="chat-slot-inner">
        <div class="proactive-ai-banner">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
            <strong>✦ Notificación Proactiva (IA Activa)</strong>
            <span class="badge ${r.requiredMissing?.length ? 'badge-err' : 'badge-warn'}">${r.requiredMissing?.length ? 'Faltan obligatorios' : 'Sugerencia'}</span>
          </div>
          <div style="color:var(--text-secondary);">${escapeHtml(r.proactivePrompt)}</div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            <button type="button" class="btn btn-primary btn-sm" id="chat-proactive-reply-btn">Responder por chat</button>
            <button type="button" class="btn btn-secondary btn-sm" id="chat-proactive-open-btn" data-target-view="${escapeHtml(firstTarget)}">Ir a completar</button>
          </div>
        </div>
      </div>
    `;
  }

  function renderAll() {
    updateModeBadge();
    updateTtsButton();
    updateVoiceButton();
    renderConversationsSelect();
    renderProactiveSlot();
    renderMessages();
    renderVoiceSlot();
    renderSaturdayCard();
    renderProposalsQueue();
  }

  async function loadConversationMessages(conversationId) {
    if (!conversationId) {
      state.activeConversationId = null;
      state.chatMessages = [];
      renderAll();
      return;
    }
    try {
      const messages = await apiFetch(`/api/copilot/conversations/${encodeURIComponent(conversationId)}/messages`);
      state.activeConversationId = conversationId;
      state.chatMessages = Array.isArray(messages) ? messages : [];
      const lastAssistant = [...state.chatMessages].reverse().find((m) => m.role === 'ASSISTANT');
      if (lastAssistant?.metadata?.mode) {
        state.copilotMode = lastAssistant.metadata.mode;
      }
      renderAll();
    } catch (err) {
      showToast(err.message, { type: 'err', remediation: err.remediation });
    }
  }

  async function refreshConversations() {
    try {
      const refDate = todayLocalIso(state.health?.timezone);
      const [list, pendingProposals, aiCfg, readiness] = await Promise.all([
        apiFetch('/api/copilot/conversations'),
        apiFetch('/api/copilot/proposals?status=PROPOSED').catch(() => []),
        apiFetch('/api/ai/config').catch(() => null),
        apiFetch(`/api/system/readiness?referenceDate=${encodeURIComponent(refDate)}`).catch(() => null),
      ]);
      state.conversations = Array.isArray(list) ? list : [];
      if (Array.isArray(pendingProposals)) {
        state.copilotQueue = pendingProposals;
      }
      if (aiCfg) {
        state.aiConfig = aiCfg;
        state.copilotMode = aiCfg.configured ? 'ai_assisted' : 'deterministic_local';
      }
      if (readiness) {
        state.readiness = readiness;
      }
      if (!state.activeConversationId) {
        const daily = await apiFetch('/api/copilot/daily', {
          method: 'POST',
          body: JSON.stringify({ referenceDate: refDate }),
        }).catch(() => null);
        if (daily?.conversation?.id) {
          state.activeConversationId = daily.conversation.id;
          const refreshed = await apiFetch('/api/copilot/conversations').catch(() => null);
          if (Array.isArray(refreshed)) state.conversations = refreshed;
        } else if (state.conversations.length > 0) {
          state.activeConversationId = state.conversations[0].id;
        }
      }
      if (state.activeConversationId) {
        await loadConversationMessages(state.activeConversationId);
      } else {
        state.chatMessages = [];
        renderAll();
      }
    } catch (err) {
      showToast(err.message, { type: 'err', remediation: err.remediation });
    }
  }

  async function applyProposal(idx) {
    const prop = state.copilotQueue[idx];
    if (!prop) return;

    if (prop.id) {
      await apiFetch(`/api/copilot/proposals/${encodeURIComponent(prop.id)}/apply`, {
        method: 'POST',
        body: JSON.stringify({ baselineId: state.selectedBaselineId || null }),
      });
    } else if (prop.type === 'update_weight') {
      await apiFetch('/api/spaces/biometrics', {
        method: 'PATCH',
        body: JSON.stringify({ currentWeightKg: prop.payload.currentWeightKg }),
      });
    } else if (prop.type === 'record_payment') {
      await apiFetch('/api/spaces/commitments/payments', {
        method: 'POST',
        body: JSON.stringify(prop.payload),
      });
    } else if (prop.type === 'log_execution') {
      const targetBaselineId = prop.payload.baselineId || state.selectedBaselineId;
      if (!targetBaselineId) {
        throw new Error('Selecciona una baseline activa en Plan Semanal para registrar la ejecución.');
      }
      await apiFetch(`/api/planning/baselines/${encodeURIComponent(targetBaselineId)}/executions`, {
        method: 'POST',
        body: JSON.stringify(prop.payload),
      });
    } else {
      showToast(`Revisa "${prop.type}" directamente en Perfil y Mini-Apps para confirmarlo.`, { type: 'info' });
      onSwitchView('spaces');
      return;
    }

    state.copilotQueue.splice(idx, 1);
    showToast(`Propuesta "${prop.type}" confirmada y aplicada.`, { type: 'ok' });
    renderAll();
    await onDataChanged();
  }

  selectEl?.addEventListener('change', async () => {
    const chosenId = selectEl.value || null;
    await loadConversationMessages(chosenId);
  });

  newBtnEl?.addEventListener('click', () => {
    state.activeConversationId = null;
    state.chatMessages = [];
    renderAll();
    inputEl?.focus();
    showToast('Hilo aparte listo: tu Hilo Diario sigue guardado en el selector.', { type: 'info' });
  });

  closeDayBtnEl?.addEventListener('click', async () => {
    try {
      const refDate = todayLocalIso(state.health?.timezone);
      const res = await apiFetch('/api/copilot/daily/close', {
        method: 'POST',
        body: JSON.stringify({
          conversationId: state.activeConversationId,
          referenceDate: refDate,
        }),
      });
      state.activeConversationId = res.conversationId;
      await refreshConversations();
      showToast(`Cierre diario (${res.referenceDate}) guardado en Memoria.`, { type: 'ok' });
    } catch (err) {
      showToast(err.message, { type: 'err', remediation: err.remediation });
    }
  });

  ttsToggleEl?.addEventListener('click', () => {
    state.ttsEnabled = !state.ttsEnabled;
    if (!state.ttsEnabled) {
      voiceBridge.stopSpeaking();
      state.speakingMessageId = null;
    }
    updateTtsButton();
    renderMessages();
  });

  voiceBtnEl?.addEventListener('click', async () => {
    await voiceBridge.toggleCapture();
  });

  voiceSlotEl?.addEventListener('click', (e) => {
    if (e.target.id === 'chat-discard-voice-btn') {
      if (state.voiceClip?.url) URL.revokeObjectURL(state.voiceClip.url);
      state.voiceClip = null;
      renderVoiceSlot();
    }
  });

  messagesEl?.addEventListener('click', async (e) => {
    const undoBtn = e.target.closest('.chat-undo-action-btn');
    if (undoBtn) {
      const actionId = undoBtn.dataset.undoActionId;
      if (!actionId) return;
      undoBtn.disabled = true;
      try {
        const res = await apiFetch(`/api/ai/actions/${encodeURIComponent(actionId)}/undo`, {
          method: 'POST',
          body: JSON.stringify({}),
        });
        for (const msg of state.chatMessages) {
          if (Array.isArray(msg.metadata?.executedActions)) {
            for (const act of msg.metadata.executedActions) {
              if (act.actionId === actionId) act.undone = true;
            }
          }
        }
        renderMessages();
        showToast(`Acción deshecha: ${res.summary || 'revertida'}`, { type: 'ok' });
        await onDataChanged({ silentViewRefresh: false });
      } catch (err) {
        undoBtn.disabled = false;
        showToast(err.message, { type: 'err', remediation: err.remediation });
      }
      return;
    }

    const btn = e.target.closest('.chat-tts-msg-btn');
    if (!btn) return;
    const msgId = btn.dataset.msgId;
    if (state.speakingMessageId === msgId) {
      voiceBridge.stopSpeaking();
      state.speakingMessageId = null;
      renderMessages();
      return;
    }
    const msg = state.chatMessages.find((m) => m.id === msgId);
    if (!msg) return;
    state.speakingMessageId = msgId;
    renderMessages();
    voiceBridge.speakText(msg.content, {
      onEnd: () => {
        state.speakingMessageId = null;
        renderMessages();
      },
    });
  });

  saturdaySlotEl?.addEventListener('click', (e) => {
    if (e.target.id === 'chat-open-plan-btn') {
      state.planSubMode = 'week';
      onSwitchView('plan');
    }
  });

  proactiveSlotEl?.addEventListener('click', (e) => {
    if (e.target.id === 'chat-proactive-reply-btn') {
      if (inputEl) {
        inputEl.value = 'Quiero completar los datos pendientes para mi agenda semanal, pregúntame uno por uno.';
        inputEl.focus();
      }
      return;
    }
    if (e.target.id === 'chat-proactive-open-btn') {
      const target = e.target.dataset.targetView || 'spaces';
      onSwitchView(target);
    }
  });

  proposalsSlotEl?.addEventListener('click', async (e) => {
    const applyBtn = e.target.closest('.chat-apply-prop-btn');
    if (applyBtn) {
      try {
        await applyProposal(Number(applyBtn.dataset.propIndex));
      } catch (err) {
        showToast(err.message, { type: 'err', remediation: err.remediation });
      }
      return;
    }

    const discardBtn = e.target.closest('.chat-discard-prop-btn');
    if (discardBtn) {
      const idx = Number(discardBtn.dataset.propIndex);
      const prop = state.copilotQueue[idx];
      if (prop?.id) {
        try {
          await apiFetch(`/api/copilot/proposals/${encodeURIComponent(prop.id)}/reject`, {
            method: 'POST',
          });
        } catch (err) {
          showToast(err.message, { type: 'err', remediation: err.remediation });
          return;
        }
      }
      state.copilotQueue.splice(idx, 1);
      renderProposalsQueue();
    }
  });

  inputEl?.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    if (state.chatEnterToSend) {
      if (!e.shiftKey && !e.isComposing) {
        e.preventDefault();
        formEl?.requestSubmit();
      }
    } else if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      formEl?.requestSubmit();
    }
  });

  formEl?.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (state.copilotSending) return;
    const message = inputEl?.value?.trim();
    if (!message) return;

    state.copilotSending = true;
    if (sendBtnEl) {
      sendBtnEl.disabled = true;
      sendBtnEl.textContent = state.aiConfig?.configured ? 'Pensando...' : 'Enviando...';
    }

    try {
      const referenceDate = todayLocalIso(state.health?.timezone);
      const res = await apiFetch('/api/copilot/chat', {
        method: 'POST',
        body: JSON.stringify({
          conversationId: state.activeConversationId,
          message,
          referenceDate,
          activeView: state.currentView,
        }),
      });

      state.activeConversationId = res.conversationId;
      state.copilotMode = res.mode || 'deterministic_local';
      if (res.aiError && res.mode === 'deterministic_local') {
        showToast(`Ollama no pudo responder (${res.aiError}). Se usó respuesta determinista.`, { type: 'info' });
      }
      if (Array.isArray(res.acceptedProposals) && res.acceptedProposals.length > 0) {
        const existingIds = new Set(state.copilotQueue.map((p) => p.id).filter(Boolean));
        const fresh = res.acceptedProposals.filter((p) => !p.id || !existingIds.has(p.id));
        state.copilotQueue = [...state.copilotQueue, ...fresh];
      }
      if (Array.isArray(res.rejectedProposals) && res.rejectedProposals.length > 0) {
        state.copilotRejected = res.rejectedProposals;
      }
      if (res.weekDraft && !res.weekDraft.error) {
        state.chatWeekDraft = res.weekDraft;
      }

      if (inputEl) inputEl.value = '';
      await refreshConversations();
      if (state.ttsEnabled && res.assistantMessage?.content) {
        state.speakingMessageId = res.assistantMessage.id;
        renderMessages();
        voiceBridge.speakText(res.assistantMessage.content, {
          onEnd: () => {
            state.speakingMessageId = null;
            renderMessages();
          },
        });
      }
      const hasMutations = Boolean(res.weekDraft?.armado_ahora) || (Array.isArray(res.executedActions) && res.executedActions.length > 0);
      await onDataChanged({ silentViewRefresh: !hasMutations });
    } catch (err) {
      showToast(err.message, { type: 'err', remediation: err.remediation });
    } finally {
      state.copilotSending = false;
      if (sendBtnEl) {
        sendBtnEl.disabled = false;
        sendBtnEl.textContent = 'Enviar';
      }
    }
  });

  return {
    init: refreshConversations,
    render: renderAll,
    destroy: () => voiceBridge.destroy(),
  };
}
