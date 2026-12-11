import { createNexusCore } from './core/nexus-core.js';
import { createCoreHttpServer } from './interfaces/http/http-server.js';

const runtimeTimezone =
  process.env.NEXUS_LUNAR_TIMEZONE ??
  Intl.DateTimeFormat().resolvedOptions().timeZone ??
  'UTC';
const core = createNexusCore({ timezone: runtimeTimezone });
// O-46: en la app real, todo cambio de datos por HTTP exige el token de la ventana
// (salvo las rutas de otros programas locales, ver MACHINE_MUTATION_ROUTES).
const server = createCoreHttpServer(core, { requireUiToken: true });

// R-1: Nexus ya no hace respaldos automáticos. El usuario respalda desde
// Ajustes → Respaldos y guarda el archivo donde quiera.

// Paso 13 (T-6): el sábado por la noche Nexus arma solo el borrador de la semana siguiente
async function runAutoBuild() {
  try {
    const res = await core.executeOperationAsync({ operation_type: 'week.draft.auto', payload: {}, source: { actor_type: 'ENGINE' } });
    if (res.success && res.result?.armado) console.log(`Borrador de la semana ${res.result.weekStart} armado automáticamente.`);
    else if (!res.success) console.error(`No se pudo armar el borrador automático: ${JSON.stringify(res.errors)}`);
  } catch (err) {
    console.error(`No se pudo armar el borrador automático: ${err.message}`);
  }
}
// Fase C: si el usuario eligió carpeta de puente, se revisa la entrada y,
// si la bandeja de salida está activa, se actualiza el plan en salida/.
async function runBridge() {
  try {
    const st = core.bridgeService.status();
    if (!st.carpeta || !st.disponible) return;
    const res = await core.executeOperationAsync({ operation_type: 'bridge.process', payload: {}, source: { actor_type: 'SYSTEM', source_id: 'bridge-ticker' } });
    if (res.success && res.result.archivos) console.log(`Puente: ${res.result.archivos} archivo(s) leído(s) de entrada/.`);
    if (core.exportPolicyService.get().politica.destinos.bandeja_salida?.activo) {
      // R2: planes en NexusLunar/planes/ (solo reescribe lo que cambió)
      await core.executeOperationAsync({ operation_type: 'bridge.publish', payload: {}, source: { actor_type: 'SYSTEM', source_id: 'bridge-ticker' } });
      // Versión 1: plan en salida/ solo si la carpeta la usa
      await core.executeOperationAsync({ operation_type: 'bridge.export.v1', payload: { dias: 3 }, source: { actor_type: 'SYSTEM', source_id: 'bridge-ticker' } });
    }
  } catch (err) {
    console.error(`Puente: ${err.message}`);
  }
}
// Fase E: el clima se consulta cada 3 horas, solo si el usuario lo activó
async function runWeather() {
  try {
    const w = core.weatherService.forecast({});
    if (!w.activo) return;
    if (w.actualizado_en && Date.now() - Date.parse(w.actualizado_en) < 3 * 60 * 60 * 1000) return;
    await core.weatherService.refresh();
  } catch (err) {
    console.error(`Clima: ${err.message}`);
  }
}
// Respaldo semanal a Drive: al aprobar una semana nueva; si no hubo internet, reintenta
async function runDriveBackup() {
  try {
    const r = await core.driveBackupService.tick();
    if (r.creado || r.hecho) console.log(`Respaldo a Drive: ${r.hecho ? `subido (${r.archivo})` : r.motivo}`);
  } catch (err) {
    console.error(`Respaldo a Drive: ${err.message}`);
  }
}
const autoBuildTimer = setInterval(() => { runAutoBuild(); runBridge(); runWeather(); runDriveBackup(); }, 15 * 60 * 1000);
autoBuildTimer.unref();

server.listen(core.config.port, core.config.host, () => {
  runAutoBuild();
  runBridge();
  runWeather();
  runDriveBackup();
  const version = core.systemService.getVersion();
  console.log(`Nexus Lunar ${version.version} activo en http://${core.config.host}:${core.config.port}`);
  console.log(`Base de datos: ${core.persistenceService.getDbPath()} (esquema v${version.schema_version})`);
  console.log(`Respaldos: ${core.config.backupDir}`);
  console.log(
    core.config.ollamaEndpoint
      ? `Modo: Local + Ollama configurado (${core.config.ollamaModel}). Pulsa Ctrl+C para detener.`
      : 'Modo: Local / Offline determinista. Pulsa Ctrl+C para detener.'
  );
});

function shutdown() {
  clearInterval(autoBuildTimer);
  server.close(() => {
    core.shutdown();
    process.exit(0);
  });
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
