import { ERROR_CODES, NexusError } from '../../shared/errors.js';

export const DEFAULT_OLLAMA_ENDPOINT = 'http://127.0.0.1:11434';
const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);

function isLoopbackHostname(hostname = '') {
  return LOOPBACK_HOSTS.has(String(hostname).trim().toLowerCase());
}

export function normalizeOllamaEndpoint(rawEndpoint, { externalTransmissionAllowed = false } = {}) {
  if (rawEndpoint === undefined || rawEndpoint === null) return null;
  if (typeof rawEndpoint !== 'string') {
    throw new NexusError(ERROR_CODES.VALIDATION_ERROR, 'endpoint de Ollama debe ser una cadena válida.', {
      field: 'endpoint',
    });
  }
  const trimmed = rawEndpoint.trim();
  if (!trimmed) return null;

  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new NexusError(ERROR_CODES.VALIDATION_ERROR, `URL de endpoint Ollama inválida: ${trimmed}`, {
      field: 'endpoint',
      remediation: `Usa una URL local válida, por ejemplo ${DEFAULT_OLLAMA_ENDPOINT}.`,
    });
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new NexusError(ERROR_CODES.VALIDATION_ERROR, `Protocolo no soportado para Ollama: ${parsed.protocol}`, {
      field: 'endpoint',
    });
  }

  if (!externalTransmissionAllowed && !isLoopbackHostname(parsed.hostname)) {
    throw new NexusError(
      ERROR_CODES.PERMISSION_DENIED,
      `SEC-004: Endpoint Ollama no local bloqueado (${parsed.hostname}).`,
      {
        field: 'endpoint',
        statusCode: 403,
        remediation: 'Usa un endpoint loopback (127.0.0.1, localhost o ::1) para mantener el modo local.',
      }
    );
  }

  return parsed.origin;
}

function parseJsonResponseSafely(rawText) {
  if (typeof rawText !== 'string') return rawText;
  const trimmed = rawText.trim();
  if (!trimmed) return {};
  return JSON.parse(trimmed);
}

export function createOllamaRuntimeService({
  config = {},
  systemRepository = null,
  moduleRegistry = null,
  clock = null,
  fetchFn = globalThis.fetch,
} = {}) {
  const nowIso = () => (clock ? clock.nowIso() : new Date().toISOString());
  const externalAllowed = Boolean(config.externalTransmissionAllowed ?? false);

  let cachedState = null;

  function readPersistedOllamaState() {
    if (!systemRepository?.findModuleById) return null;
    try {
      const mod = systemRepository.findModuleById('ai_prepared');
      const saved = mod?.configuration?.ollama;
      if (saved && typeof saved === 'object' && Object.hasOwn(saved, 'enabled')) {
        return saved;
      }
      return null;
    } catch {
      return null;
    }
  }

  function resolveInitialState() {
    const persisted = readPersistedOllamaState();
    if (persisted) {
      return {
        enabled: Boolean(persisted.enabled && persisted.endpoint),
        endpoint: persisted.enabled && persisted.endpoint
          ? normalizeOllamaEndpoint(persisted.endpoint, { externalTransmissionAllowed: externalAllowed })
          : null,
        model: typeof persisted.model === 'string' && persisted.model.trim() ? persisted.model.trim() : null,
        updatedAt: persisted.updatedAt ?? null,
        source: 'persisted',
      };
    }

    const envEndpoint = config.ollamaEndpoint
      ? normalizeOllamaEndpoint(config.ollamaEndpoint, { externalTransmissionAllowed: externalAllowed })
      : null;
    const envModel = typeof config.ollamaModel === 'string' && config.ollamaModel.trim()
      ? config.ollamaModel.trim()
      : null;

    return {
      enabled: Boolean(envEndpoint),
      endpoint: envEndpoint,
      model: envModel,
      updatedAt: null,
      source: envEndpoint ? 'config' : 'unconfigured',
    };
  }

  function getConfig() {
    const persisted = readPersistedOllamaState();
    if (persisted) {
      cachedState = {
        enabled: Boolean(persisted.enabled && persisted.endpoint),
        endpoint: persisted.enabled && persisted.endpoint
          ? normalizeOllamaEndpoint(persisted.endpoint, { externalTransmissionAllowed: externalAllowed })
          : null,
        model: typeof persisted.model === 'string' && persisted.model.trim() ? persisted.model.trim() : null,
        updatedAt: persisted.updatedAt ?? null,
        source: 'persisted',
      };
      return {
        ...cachedState,
        configured: Boolean(cachedState.endpoint),
        defaultEndpoint: DEFAULT_OLLAMA_ENDPOINT,
      };
    }

    if (!cachedState) {
      cachedState = resolveInitialState();
    }
    return {
      ...cachedState,
      configured: Boolean(cachedState.endpoint),
      defaultEndpoint: DEFAULT_OLLAMA_ENDPOINT,
    };
  }

  function persistState(nextState) {
    cachedState = { ...nextState, source: 'persisted' };

    let existingMod = null;
    try {
      existingMod = systemRepository?.findModuleById?.('ai_prepared') ?? null;
    } catch {
      existingMod = null;
    }

    if (existingMod && systemRepository?.saveModule) {
      const nextConfiguration = {
        ...(existingMod.configuration ?? {}),
        ollama: {
          enabled: nextState.enabled,
          endpoint: nextState.endpoint,
          model: nextState.model,
          updatedAt: nextState.updatedAt,
        },
      };
      systemRepository.saveModule({
        ...existingMod,
        capabilities: nextState.enabled
          ? ['ollama_local_translator', 'mcp_tool_loop', 'proposal_drafting']
          : ['contracts_only_no_llm'],
        configuration: nextConfiguration,
      });

      if (moduleRegistry?.getModule) {
        try {
          const inMem = moduleRegistry.getModule('ai_prepared');
          if (inMem && moduleRegistry.registerModule) {
            moduleRegistry.registerModule({
              ...inMem,
              capabilities: nextState.enabled
                ? ['ollama_local_translator', 'mcp_tool_loop', 'proposal_drafting']
                : ['contracts_only_no_llm'],
              configuration: nextConfiguration,
            });
          }
        } catch {
          // Si moduleRegistry aún no ha registrado ai_prepared, SQLite ya conserva el estado.
        }
      }
    }
  }

  function updateConfig({ endpoint, model, enabled } = {}) {
    const current = getConfig();
    const shouldDisable =
      enabled === false ||
      endpoint === null ||
      (typeof endpoint === 'string' && endpoint.trim() === '');

    const nextModel =
      typeof model === 'string' && model.trim()
        ? model.trim()
        : (current.model || (typeof config.ollamaModel === 'string' && config.ollamaModel.trim()) || 'qwen2.5:7b');

    if (shouldDisable) {
      const next = {
        enabled: false,
        endpoint: null,
        model: typeof model === 'string' && model.trim() ? model.trim() : current.model,
        updatedAt: nowIso(),
      };
      persistState(next);
      return getConfig();
    }

    const rawTarget = endpoint !== undefined ? endpoint : (current.endpoint ?? DEFAULT_OLLAMA_ENDPOINT);
    const normalizedEndpoint = normalizeOllamaEndpoint(rawTarget, {
      externalTransmissionAllowed: externalAllowed,
    });

    const next = {
      enabled: true,
      endpoint: normalizedEndpoint,
      model: nextModel,
      updatedAt: nowIso(),
    };
    persistState(next);
    return getConfig();
  }

  async function listModels({ endpoint = null, timeoutMs = 2500 } = {}) {
    const active = getConfig();
    const targetEndpoint = endpoint
      ? normalizeOllamaEndpoint(endpoint, { externalTransmissionAllowed: externalAllowed })
      : (active.endpoint || DEFAULT_OLLAMA_ENDPOINT);

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetchFn(`${targetEndpoint}/api/tags`, {
        method: 'GET',
        signal: controller.signal,
      });
      if (!response.ok) {
        return {
          configured: Boolean(active.endpoint),
          available: false,
          mode: active.endpoint ? 'deterministic_fallback' : 'deterministic_only',
          endpoint: targetEndpoint,
          selectedModel: active.model,
          models: [],
          modelNames: [],
          error: `OLLAMA_HTTP_${response.status}`,
        };
      }

      const data = await response.json();
      const rawModels = Array.isArray(data?.models) ? data.models : [];
      const models = rawModels
        .filter((m) => typeof m?.name === 'string' && m.name.trim())
        .map((m) => ({
          name: m.name.trim(),
          size: Number.isFinite(Number(m.size)) ? Number(m.size) : null,
          modified_at: m.modified_at ?? null,
          family: m.details?.family ?? null,
          parameter_size: m.details?.parameter_size ?? null,
        }));

      return {
        configured: Boolean(active.endpoint),
        available: true,
        mode: active.endpoint ? 'ai_ready' : 'ollama_detected_inactive',
        endpoint: targetEndpoint,
        selectedModel: active.model,
        models,
        modelNames: models.map((m) => m.name),
      };
    } catch (err) {
      return {
        configured: Boolean(active.endpoint),
        available: false,
        mode: active.endpoint ? 'deterministic_fallback' : 'deterministic_only',
        endpoint: targetEndpoint,
        selectedModel: active.model,
        models: [],
        modelNames: [],
        error: err.message,
      };
    } finally {
      clearTimeout(timer);
    }
  }

  async function probeConfigured({ timeoutMs = 2000 } = {}) {
    const active = getConfig();
    if (!active.endpoint) {
      return {
        configured: false,
        available: false,
        mode: 'deterministic_only',
        models: [],
      };
    }
    const probe = await listModels({ endpoint: active.endpoint, timeoutMs });
    return {
      configured: true,
      available: probe.available,
      mode: probe.available ? 'ai_ready' : 'deterministic_fallback',
      endpoint: active.endpoint,
      selectedModel: active.model,
      models: probe.modelNames,
      ...(probe.error ? { error: probe.error } : {}),
    };
  }

  async function listLoadedModels({ endpoint = null, timeoutMs = 2500 } = {}) {
    const active = getConfig();
    const targetEndpoint = endpoint
      ? normalizeOllamaEndpoint(endpoint, { externalTransmissionAllowed: externalAllowed })
      : (active.endpoint || DEFAULT_OLLAMA_ENDPOINT);

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetchFn(`${targetEndpoint}/api/ps`, {
        method: 'GET',
        signal: controller.signal,
      });
      if (!response.ok) {
        return {
          available: false,
          endpoint: targetEndpoint,
          loadedModels: [],
          error: `OLLAMA_HTTP_${response.status}`,
        };
      }
      const data = await response.json();
      const rawModels = Array.isArray(data?.models) ? data.models : [];
      const loadedModels = rawModels
        .filter((m) => typeof m?.name === 'string' && m.name.trim())
        .map((m) => ({
          name: m.name.trim(),
          size: Number.isFinite(Number(m.size)) ? Number(m.size) : null,
          size_vram: Number.isFinite(Number(m.size_vram)) ? Number(m.size_vram) : null,
          expires_at: m.expires_at ?? null,
        }));
      return {
        available: true,
        endpoint: targetEndpoint,
        loadedModels,
      };
    } catch (err) {
      return {
        available: false,
        endpoint: targetEndpoint,
        loadedModels: [],
        error: err.message,
      };
    } finally {
      clearTimeout(timer);
    }
  }

  async function unloadModel({ model, endpoint = null, timeoutMs = 8000 } = {}) {
    if (typeof model !== 'string' || !model.trim()) {
      throw new NexusError(ERROR_CODES.VALIDATION_ERROR, 'model es obligatorio para descargar VRAM.', {
        field: 'model',
      });
    }
    const active = getConfig();
    const targetEndpoint = endpoint
      ? normalizeOllamaEndpoint(endpoint, { externalTransmissionAllowed: externalAllowed })
      : (active.endpoint || DEFAULT_OLLAMA_ENDPOINT);

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetchFn(`${targetEndpoint}/api/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: model.trim(),
          prompt: '',
          stream: false,
          keep_alive: 0,
        }),
        signal: controller.signal,
      });
      return {
        model: model.trim(),
        requested: response.ok,
        status: response.status,
      };
    } catch (err) {
      return {
        model: model.trim(),
        requested: false,
        error: err.message,
      };
    } finally {
      clearTimeout(timer);
    }
  }

  async function unloadLoadedModels({ keepModel = null, endpoint = null, pollTimeoutMs = 15000 } = {}) {
    const targetEndpoint = endpoint
      ? normalizeOllamaEndpoint(endpoint, { externalTransmissionAllowed: externalAllowed })
      : (getConfig().endpoint || DEFAULT_OLLAMA_ENDPOINT);

    const initial = await listLoadedModels({ endpoint: targetEndpoint });
    if (!initial.available) {
      return {
        available: false,
        endpoint: targetEndpoint,
        clean: true,
        unloaded: [],
        remainingLoaded: [],
        error: initial.error || 'Ollama no disponible',
      };
    }

    const normalizedKeep = typeof keepModel === 'string' && keepModel.trim() ? keepModel.trim() : null;
    const toUnload = initial.loadedModels.filter((m) => !normalizedKeep || m.name !== normalizedKeep);
    const unloaded = [];

    for (const entry of toUnload) {
      const res = await unloadModel({ model: entry.name, endpoint: targetEndpoint });
      if (res.requested) unloaded.push(entry.name);
    }

    if (toUnload.length === 0) {
      return {
        available: true,
        endpoint: targetEndpoint,
        clean: true,
        unloaded: [],
        remainingLoaded: initial.loadedModels,
      };
    }

    const deadline = Date.now() + Math.max(500, pollTimeoutMs);
    let latest = await listLoadedModels({ endpoint: targetEndpoint });
    while (latest.available) {
      const blocking = latest.loadedModels.filter((m) => !normalizedKeep || m.name !== normalizedKeep);
      if (blocking.length === 0) {
        return {
          available: true,
          endpoint: targetEndpoint,
          clean: true,
          unloaded,
          remainingLoaded: latest.loadedModels,
        };
      }
      if (Date.now() >= deadline) {
        return {
          available: true,
          endpoint: targetEndpoint,
          clean: false,
          unloaded,
          remainingLoaded: latest.loadedModels,
        };
      }
      await new Promise((resolve) => setTimeout(resolve, 350));
      latest = await listLoadedModels({ endpoint: targetEndpoint });
    }

    return {
      available: false,
      endpoint: targetEndpoint,
      clean: false,
      unloaded,
      remainingLoaded: [],
      error: latest.error || 'Ollama dejó de responder durante la descarga de VRAM',
    };
  }

  async function generateJson({ prompt, model = null, timeoutMs = 180000, keepAlive = '10m' } = {}) {
    const active = getConfig();
    if (!active.endpoint) {
      throw new NexusError(ERROR_CODES.SERVICE_UNAVAILABLE, 'Ollama no está configurado en Nexus Lunar.');
    }
    const resolvedModel = model || active.model || 'qwen2.5:7b';
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetchFn(`${active.endpoint}/api/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: resolvedModel,
          prompt,
          stream: false,
          format: 'json',
          keep_alive: keepAlive,
        }),
        signal: controller.signal,
      });
      if (!response.ok) {
        const errBody = await response.text().catch(() => '');
        throw new Error(`OLLAMA_HTTP_${response.status}${errBody ? `: ${errBody.slice(0, 200)}` : ''}`);
      }
      const data = await response.json();
      return typeof data?.response === 'string' ? parseJsonResponseSafely(data.response) : data;
    } finally {
      clearTimeout(timer);
    }
  }

  async function chat({ messages, tools = [], model = null, format = null, timeoutMs = 300000, keepAlive = '10m' } = {}) {
    const active = getConfig();
    if (!active.endpoint) {
      throw new NexusError(ERROR_CODES.SERVICE_UNAVAILABLE, 'Ollama no está configurado en Nexus Lunar.');
    }
    const resolvedModel = model || active.model || 'qwen2.5:7b';
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const body = {
        model: resolvedModel,
        messages,
        stream: false,
        keep_alive: keepAlive,
      };
      if (Array.isArray(tools) && tools.length > 0) {
        body.tools = tools;
      }
      if (format) {
        body.format = format;
      }
      const response = await fetchFn(`${active.endpoint}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
      if (!response.ok) {
        const errBody = await response.text().catch(() => '');
        throw new Error(`OLLAMA_HTTP_${response.status}${errBody ? `: ${errBody.slice(0, 200)}` : ''}`);
      }
      return await response.json();
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    getConfig,
    updateConfig,
    listModels,
    listLoadedModels,
    unloadModel,
    unloadLoadedModels,
    probeConfigured,
    generateJson,
    chat,
  };
}
