// Reglas puras para eventos que llegan de fuera de Nexus.

import { createHash } from 'node:crypto';

// JSON estable (llaves ordenadas) para que el mismo contenido dé la misma huella
export function stableJson(value) {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).sort().map((k) => `${JSON.stringify(k)}:${stableJson(value[k])}`).join(',')}}`;
  }
  return JSON.stringify(value ?? null);
}

export const sha256 = (text) => createHash('sha256').update(String(text)).digest('hex');

// Id del evento: el que trae, o uno derivado de su contenido (así el mismo
// evento reenviado sin id también se reconoce como repetido).
export function eventIdFor(source, item = {}) {
  const given = typeof item.event_id === 'string' ? item.event_id.trim() : '';
  if (given) return `${source}:${given}`.slice(0, 200);
  return `${source}:sha256:${sha256(stableJson({ type: item.type ?? null, recordedAt: item.recordedAt ?? item.occurred_at ?? null, payload: item.payload ?? null }))}`;
}
