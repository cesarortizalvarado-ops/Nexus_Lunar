// Paso 13 (T-1, T-2): entorno del simulador de semanas.
// Siembra la persona FICTICIA Demo 40 en una carpeta temporal (nunca data/),
// controla un reloj ficticio y "dice" las frases del guion llamando a las
// mismas herramientas que pediría el asistente (sin depender de Ollama).
import { createNexusCore } from '../../src/core/nexus-core.js';
import { createNexusMcpServer } from '../../src/integration/mcp/nexus-mcp-server.js';
import { localDateTimeToUtcIso } from '../../src/shared/clock.js';
import { seedDemo40Database } from '../seed-demo-40.js';

export const TZ = 'America/Mexico_City';

export function crearEntorno({ dataDir, backupDir }) {
  seedDemo40Database({ dataDir, backupDir });
  let now = new Date(localDateTimeToUtcIso('2026-12-05', '12:00', TZ));
  // Sin endpoint de Ollama: el simulador siempre da lo mismo
  const core = createNexusCore({ dataDir, backupDir, timezone: TZ, nowFn: () => now, ollamaEndpoint: null });
  // La simulación prueba el flujo de la IA con todas las áreas en automático; la confirmación de Finanzas tiene su propia prueba
  core.ecosystemHubService.updateAiPermissions({ finance: 'auto_capture_with_undo' });
  const mcp = createNexusMcpServer({ core });

  const ctx = {
    core,
    mcp,
    memoria: {},
    ahora: () => now,
    irA(fecha, hora) {
      now = new Date(localDateTimeToUtcIso(fecha, hora, TZ));
    },
    // Lo que el asistente pediría al oír la frase del usuario
    async decir(frase, tool, args = {}) {
      const r = await mcp.callTool(tool, args, { userMessage: frase });
      return r?.result ?? r;
    },
    async op(operation_type, payload = {}, actor = 'USER') {
      const r = await core.executeOperationAsync({ operation_type, payload, source: { actor_type: actor } });
      if (!r.success) throw new Error(`${operation_type}: ${r.errors?.map((e) => e.description ?? e.message ?? e.code).join('; ')}`);
      return r.result;
    },
    async intentar(operation_type, payload = {}, actor = 'USER') {
      return core.executeOperationAsync({ operation_type, payload, source: { actor_type: actor } });
    },
    borrador(weekStart) {
      try {
        return core.weekDraftService.getDraft(weekStart);
      } catch {
        return null;
      }
    },
    bloquesReales(d) {
      return (d?.bloques ?? []).filter((b) => !b.id.startsWith('fill-') && !b.id.startsWith('anchor-'));
    },
    // Bloque del plan aprobado de un día (lo que ve la noche)
    bloqueDelDia(fecha, pred) {
      return core.nightSessionService.nightContext(fecha).bloques.find(pred) ?? null;
    },
    db: () => core.persistenceService.getDatabase(),
    cerrar() {
      core.shutdown();
    },
  };
  return ctx;
}

// Resultados de una comprobación
export const si = (cond, evidencia, siFalla = evidencia) => (cond ? { estado: 'ok', evidencia } : { estado: 'falla', evidencia: siFalla });
export const falta = (evidencia) => ({ estado: 'falta', evidencia });
export const minutos = (b) => (new Date(`${b.ends_at}Z`) - new Date(`${b.starts_at}Z`)) / 60000;
export const pesos = (centavos) => `$${(centavos / 100).toLocaleString('es-MX', { maximumFractionDigits: 0 })}`;
