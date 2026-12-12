// Bloque C: todo viene encendido de fábrica. Lo llama el servidor al arrancar y
// solo toca lo que nunca se ha configurado: lo que apagas se queda apagado.
// El clima y lo que sale en tus planes ya vienen encendidos en la política de
// salida (domain/integration/export-policy.js).

import { DEFAULT_OLLAMA_ENDPOINT } from '../integration/ai/ollama-runtime-service.js';

export function applyFactoryDefaults(core) {
  const activados = [];
  if (core.ollamaRuntimeService.getConfig().source === 'unconfigured') {
    core.ollamaRuntimeService.updateConfig({ endpoint: DEFAULT_OLLAMA_ENDPOINT, enabled: true });
    activados.push('la IA local (Ollama)');
  }
  const nuevos = core.exportPolicyService.offerNewFields();
  if (nuevos.includes('ubicacion.ip')) activados.push('la ubicación por internet para el clima');
  if (nuevos.includes('bienestar.cuestionarios')) activados.push('los cuestionarios y checks en tus planes');
  if (core.driveBackupService.applyDefault()) activados.push('el respaldo semanal a Drive');
  return activados;
}
