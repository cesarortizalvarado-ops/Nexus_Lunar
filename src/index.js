import { createNexusCore } from './core/nexus-core.js';
import { createCoreHttpServer } from './interfaces/http/http-server.js';

const runtimeTimezone =
  process.env.NEXUS_LUNAR_TIMEZONE ??
  Intl.DateTimeFormat().resolvedOptions().timeZone ??
  'UTC';
const core = createNexusCore({ timezone: runtimeTimezone });
const server = createCoreHttpServer(core);

function runDailyBackup() {
  try {
    const res = core.backupService.ensureDaily();
    if (res.created) console.log(`Respaldo diario automático creado: ${res.backup.id}`);
  } catch (err) {
    console.error(`No se pudo crear el respaldo diario automático: ${err.message}`);
  }
}
const dailyBackupTimer = setInterval(runDailyBackup, 24 * 60 * 60 * 1000);
dailyBackupTimer.unref();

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
const autoBuildTimer = setInterval(runAutoBuild, 15 * 60 * 1000);
autoBuildTimer.unref();

server.listen(core.config.port, core.config.host, () => {
  runDailyBackup();
  runAutoBuild();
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
  clearInterval(dailyBackupTimer);
  clearInterval(autoBuildTimer);
  server.close(() => {
    core.shutdown();
    process.exit(0);
  });
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
