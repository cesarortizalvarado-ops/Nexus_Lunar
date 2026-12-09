import { execFileSync } from 'node:child_process';
import { ERROR_CODES, NexusError } from '../../shared/errors.js';

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);

function hasBinary(cmd) {
  try {
    execFileSync('which', [cmd], { stdio: 'pipe' });
    return true;
  } catch {
    return false;
  }
}

function normalizeLoopbackTtsEndpoint(rawEndpoint) {
  if (!rawEndpoint || typeof rawEndpoint !== 'string' || !rawEndpoint.trim()) return null;
  let parsed;
  try {
    parsed = new URL(rawEndpoint.trim());
  } catch {
    return null;
  }
  if (!LOOPBACK_HOSTS.has(parsed.hostname.toLowerCase())) {
    return null;
  }
  return rawEndpoint.trim().replace(/\/$/, '');
}

export function createLocalVoiceService({
  config = {},
  fetchFn = globalThis.fetch,
} = {}) {
  const ttsEndpoint = normalizeLoopbackTtsEndpoint(
    config.ttsEndpoint ?? process.env.NEXUS_LUNAR_TTS_ENDPOINT ?? null
  );
  const ttsVoiceModel = config.ttsVoiceModel ?? process.env.NEXUS_LUNAR_TTS_VOICE ?? 'default';

  function getVoiceCapabilities() {
    const hasWhisperCli = hasBinary('whisper-cli') || hasBinary('whisper');
    return {
      stt: {
        localWhisperAvailable: hasWhisperCli,
        browserSpeechAvailableNote: 'El navegador también puede usar SpeechRecognition si está habilitado.',
      },
      tts: {
        externalLocalTtsConfigured: Boolean(ttsEndpoint),
        endpoint: ttsEndpoint,
        voiceModel: ttsVoiceModel,
        supportsCustomClonedVoice: true,
        browserFallbackAvailable: true,
      },
    };
  }

  async function synthesizeSpeech({ text, voiceModel = null } = {}) {
    if (typeof text !== 'string' || !text.trim()) {
      throw new NexusError(ERROR_CODES.VALIDATION_ERROR, 'text es obligatorio en voice.speak.', {
        field: 'text',
      });
    }

    if (!ttsEndpoint) {
      return {
        synthesized: false,
        fallbackBrowserTts: true,
        voiceModel: voiceModel || ttsVoiceModel,
        message: 'Sin servidor TTS neuronal local configurado; usa síntesis del navegador o conecta tu servidor de voz clonada en NEXUS_LUNAR_TTS_ENDPOINT.',
      };
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    try {
      const response = await fetchFn(ttsEndpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: text.trim(),
          voice: voiceModel || ttsVoiceModel,
        }),
        signal: controller.signal,
      });
      if (!response.ok) {
        return {
          synthesized: false,
          fallbackBrowserTts: true,
          error: `TTS_HTTP_${response.status}`,
        };
      }
      const contentType = response.headers.get('content-type') || 'audio/wav';
      const buf = Buffer.from(await response.arrayBuffer());
      return {
        synthesized: true,
        fallbackBrowserTts: false,
        mimeType: contentType,
        audioBase64: buf.toString('base64'),
        voiceModel: voiceModel || ttsVoiceModel,
      };
    } catch (err) {
      return {
        synthesized: false,
        fallbackBrowserTts: true,
        error: err.message,
      };
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    getVoiceCapabilities,
    synthesizeSpeech,
  };
}
