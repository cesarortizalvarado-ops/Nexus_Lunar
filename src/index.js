import { createNexusCore } from './core/nexus-core.js';
import { createCoreHttpServer } from './interfaces/http/http-server.js';
import { atriumSocketPath, startAtriumSocket } from './interfaces/mcp/atrium-socket.js';
import { applyFactoryDefaults } from './core/factory-defaults.js';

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

// Bloque C: cada minuto se revisa si ya es hora de aprobar o publicar algo; lo
// que se quedó pendiente (equipo apagado o Nexus cerrado) se hace al encender.
let ticking = false;
async function runPlans() {
  if (ticking) return;
  ticking = true;
  try {
    const r = await core.runScheduledTick({ log: (m) => console.error(m) });
    if (r.borrador?.armado) console.log(`Borrador de la semana ${r.borrador.weekStart} armado automáticamente.`);
    for (const a of r.aprobadas ?? []) console.log(`Semana del ${a.semana_inicio} aprobada automáticamente.`);
    if (r.entrada?.archivos) console.log(`Puente: ${r.entrada.archivos} archivo(s) leído(s) de entrada/.`);
    if (r.publicado?.escritos?.length) console.log(`Planes escritos: ${r.publicado.escritos.length} archivo(s).`);
  } finally {
    ticking = false;
  }
}
// Fase E: el clima se consulta cada 3 horas, solo si el usuario lo activó
async function runWeather() {
  // Las pruebas que arrancan el servidor real no consultan servicios externos
  if (process.env.NEXUS_LUNAR_SIN_RED) return;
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
// Planes y archivos vencidos: salen de la computadora a una carpeta que solo está en Drive
async function runPlanArchive() {
  if (process.env.NEXUS_LUNAR_SIN_RED) return;
  try {
    const r = await core.planArchiveService.tick();
    if (r.movidos.length) console.log(`Vencidos movidos a Drive: ${r.movidos.length} archivo(s).`);
    else if (r.motivo?.startsWith('No se pudo') || r.motivo?.startsWith('Falta')) console.error(r.motivo);
  } catch (err) {
    console.error(`Vencidos: ${err.message}`);
  }
}
try {
  const activados = applyFactoryDefaults(core);
  if (activados.length) console.log(`Encendido de fábrica: ${activados.join(' y ')}.`);
} catch (err) {
  console.error(`Encendido de fábrica: ${err.message}`);
}
const planTimer = setInterval(() => { runPlans(); }, 60 * 1000);
planTimer.unref();
const autoBuildTimer = setInterval(() => { runWeather(); runDriveBackup(); runPlanArchive(); }, 15 * 60 * 1000);
autoBuildTimer.unref();

let atrium = null;
server.listen(core.config.port, core.config.host, () => {
  const socket = atriumSocketPath();
  if (socket) {
    startAtriumSocket(core, socket)
      .then((s) => { atrium = s; console.log(s ? `Puerta local para Atrium: ${socket}` : 'La puerta de Atrium la atiende otra Nexus abierta.'); })
      .catch((err) => console.error(`Puerta de Atrium: ${err.message}`));
  }
  runPlans().finally(() => { runDriveBackup(); runPlanArchive(); });
  runWeather();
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
  clearInterval(planTimer);
  atrium?.close();
  server.close(() => {
    core.shutdown();
    process.exit(0);
  });
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
