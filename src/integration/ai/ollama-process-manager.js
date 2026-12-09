import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ERROR_CODES, NexusError } from '../../shared/errors.js';
import { DEFAULT_OLLAMA_ENDPOINT, normalizeOllamaEndpoint } from './ollama-runtime-service.js';

const MODULE_DIR = path.dirname(fileURLToPath(import.meta.url));
const WORKSPACE_OLLAMA_MODELS_DIR = path.resolve(MODULE_DIR, '../../../../../ollama/models');

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function resolveModelsDir(config = {}) {
  const candidates = [
    config.ollamaModelsDir,
    process.env.OLLAMA_MODELS,
    path.resolve(process.cwd(), '../../ollama/models'),
    WORKSPACE_OLLAMA_MODELS_DIR,
  ].filter((c) => typeof c === 'string' && c.trim());

  for (const dir of candidates) {
    const resolved = path.resolve(dir);
    try {
      if (fs.existsSync(resolved) && fs.statSync(resolved).isDirectory()) {
        return resolved;
      }
    } catch {
      // Ignorar rutas inaccesibles
    }
  }
  return null;
}

export function createOllamaProcessManager({
  ollamaRuntimeService,
  config = {},
  spawnFn = spawn,
  pollIntervalMs = 250,
  startTimeoutMs = 8000,
} = {}) {
  if (!ollamaRuntimeService) {
    throw new NexusError(ERROR_CODES.VALIDATION_ERROR, 'createOllamaProcessManager requiere ollamaRuntimeService.');
  }

  let childProc = null;
  let lastStderr = '';
  const externalAllowed = Boolean(config.externalTransmissionAllowed ?? false);
  const modelsDir = resolveModelsDir(config);

  function resolveTargetEndpoint(endpoint = null) {
    const active = ollamaRuntimeService.getConfig();
    if (endpoint) {
      return normalizeOllamaEndpoint(endpoint, { externalTransmissionAllowed: externalAllowed });
    }
    return active.endpoint || DEFAULT_OLLAMA_ENDPOINT;
  }

  function isChildAlive() {
    return Boolean(childProc && !childProc.killed && childProc.exitCode === null);
  }

  async function getStatus({ endpoint = null } = {}) {
    const targetEndpoint = resolveTargetEndpoint(endpoint);
    const probe = await ollamaRuntimeService.listModels({ endpoint: targetEndpoint, timeoutMs: 1500 });
    return {
      running: Boolean(probe.available),
      managedByApp: isChildAlive(),
      pid: isChildAlive() ? (childProc.pid ?? null) : null,
      endpoint: probe.endpoint,
      modelsCount: Array.isArray(probe.models) ? probe.models.length : 0,
      modelsDir,
      error: probe.error ?? null,
    };
  }

  async function start({ endpoint = null } = {}) {
    const targetEndpoint = resolveTargetEndpoint(endpoint);
    const existingProbe = await ollamaRuntimeService.listModels({ endpoint: targetEndpoint, timeoutMs: 1500 });
    if (existingProbe.available) {
      return {
        running: true,
        started: false,
        alreadyRunning: true,
        managedByApp: isChildAlive(),
        pid: isChildAlive() ? (childProc.pid ?? null) : null,
        endpoint: existingProbe.endpoint,
        modelsCount: existingProbe.models.length,
        modelsDir,
      };
    }

    if (isChildAlive()) {
      // Proceso hijo ya lanzado previamente; esperar brevemente por si estaba terminando de arrancar
      const deadline = Date.now() + Math.min(startTimeoutMs, 3000);
      while (Date.now() < deadline) {
        const retryProbe = await ollamaRuntimeService.listModels({ endpoint: targetEndpoint, timeoutMs: 1000 });
        if (retryProbe.available) {
          return {
            running: true,
            started: false,
            alreadyRunning: true,
            managedByApp: true,
            pid: childProc.pid ?? null,
            endpoint: targetEndpoint,
            modelsCount: retryProbe.models.length,
            modelsDir,
          };
        }
        await delay(pollIntervalMs);
      }
    }

    const parsedUrl = new URL(targetEndpoint);
    const childEnv = {
      ...process.env,
      OLLAMA_HOST: parsedUrl.host,
      ...(modelsDir ? { OLLAMA_MODELS: modelsDir } : {}),
    };

    lastStderr = '';
    let spawnError = null;
    let exitedEarly = false;
    let exitCode = null;

    const child = spawnFn('ollama', ['serve'], {
      env: childEnv,
      stdio: ['ignore', 'pipe', 'pipe'],
      detached: false,
    });
    childProc = child;

    child.stderr?.on('data', (chunk) => {
      lastStderr = (lastStderr + String(chunk)).slice(-1000);
    });
    child.on('error', (err) => {
      spawnError = err;
      if (childProc === child) childProc = null;
    });
    child.on('exit', (code) => {
      exitedEarly = true;
      exitCode = code;
      if (childProc === child) childProc = null;
    });

    const deadline = Date.now() + startTimeoutMs;
    while (Date.now() < deadline) {
      if (spawnError) {
        throw new NexusError(
          ERROR_CODES.SERVICE_UNAVAILABLE,
          `No se pudo iniciar Ollama (${spawnError.code || spawnError.message}).`,
          {
            remediation: 'Verifica que el binario "ollama" esté instalado y accesible en el PATH.',
          }
        );
      }
      if (exitedEarly) {
        throw new NexusError(
          ERROR_CODES.SERVICE_UNAVAILABLE,
          `Ollama terminó inesperadamente al iniciar (código ${exitCode ?? 'desconocido'}).`,
          {
            details: { stderr: lastStderr || null },
            remediation: 'Revisa que el puerto 11434 no esté bloqueado y ejecuta "ollama serve" para diagnosticar.',
          }
        );
      }

      const probe = await ollamaRuntimeService.listModels({ endpoint: targetEndpoint, timeoutMs: 1000 });
      if (probe.available) {
        return {
          running: true,
          started: true,
          alreadyRunning: false,
          managedByApp: true,
          pid: child.pid ?? null,
          endpoint: targetEndpoint,
          modelsCount: probe.models.length,
          modelsDir,
        };
      }
      await delay(pollIntervalMs);
    }

    throw new NexusError(
      ERROR_CODES.SERVICE_UNAVAILABLE,
      `Ollama no respondió en ${targetEndpoint} dentro de ${Math.round(startTimeoutMs / 1000)}s.`,
      {
        details: { stderr: lastStderr || null },
        remediation: 'Verifica si el servicio local tarda más en cargar o inicia "ollama serve" manualmente.',
      }
    );
  }

  async function stop() {
    if (!isChildAlive()) {
      childProc = null;
      const status = await getStatus();
      if (status.running) {
        return {
          running: true,
          stopped: false,
          managedByApp: false,
          externalProcess: true,
          endpoint: status.endpoint,
          message:
            'Ollama fue iniciado fuera de Nexus Lunar (ej. servicio del sistema o terminal). Detenlo desde tu terminal/systemd o usa el modo determinista.',
        };
      }
      return {
        running: false,
        stopped: false,
        alreadyStopped: true,
        managedByApp: false,
        endpoint: status.endpoint,
      };
    }

    const targetChild = childProc;
    const closed = await new Promise((resolve) => {
      let settled = false;
      const finish = (ok) => {
        if (settled) return;
        settled = true;
        resolve(ok);
      };

      const forceTimer = setTimeout(() => {
        try {
          targetChild.kill('SIGKILL');
        } catch {
          // Ignorar si ya cerró
        }
        finish(true);
      }, 3000);

      targetChild.once('exit', () => {
        clearTimeout(forceTimer);
        finish(true);
      });

      try {
        targetChild.kill('SIGTERM');
      } catch {
        clearTimeout(forceTimer);
        finish(true);
      }
    });

    if (childProc === targetChild) childProc = null;
    const statusAfter = await getStatus();
    return {
      running: statusAfter.running,
      stopped: Boolean(closed && !statusAfter.running),
      managedByApp: false,
      endpoint: statusAfter.endpoint,
    };
  }

  function cleanup() {
    if (!isChildAlive()) {
      childProc = null;
      return;
    }
    try {
      childProc.kill('SIGTERM');
    } catch {
      // Ignorar errores al cerrar
    }
    childProc = null;
  }

  return {
    getStatus,
    start,
    stop,
    cleanup,
  };
}
