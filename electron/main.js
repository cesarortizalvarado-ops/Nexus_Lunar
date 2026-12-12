// E1–E4: Nexus Lunar en su propia ventana (Electron).
//
// La ventana solo muestra la interfaz de siempre (public/). El motor sigue
// siendo `node src/index.js` con el Node.js del sistema (v24, por node:sqlite):
// Electron lo arranca como proceso hijo, espera /health y abre la ventana.
// Al cerrar la ventana, el motor se apaga limpio (SIGINT, igual que Ctrl+C).
//
// Seguridad:
// - la ventana no tiene acceso a Node (contextIsolation, sandbox, sin nodeIntegration);
// - solo navega dentro de http://127.0.0.1:<puerto>; los enlaces externos se abren
//   en el navegador del sistema;
// - solo puede haber una ventana de Nexus abierta;
// - permisos del navegador negados, salvo el micrófono para la voz local.

import { app, BrowserWindow, dialog, ipcMain, shell, session } from 'electron';
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.NEXUS_LUNAR_PORT || 4318);
const ORIGIN = `http://127.0.0.1:${PORT}`;

let server = null; // proceso del motor, solo si lo arrancamos nosotros
let win = null;
let quitting = false;

// Node.js del sistema: NEXUS_NODE, el del PATH, o el más nuevo de nvm (v24 o más)
function findNode() {
  if (process.env.NEXUS_NODE) return process.env.NEXUS_NODE;
  try {
    const p = execFileSync('sh', ['-c', 'command -v node'], { encoding: 'utf8' }).trim();
    if (p) return p;
  } catch { /* sin node en el PATH */ }
  const nvm = path.join(os.homedir(), '.nvm', 'versions', 'node');
  if (fs.existsSync(nvm)) {
    const versions = fs.readdirSync(nvm)
      .filter((v) => Number(v.replace(/^v/, '').split('.')[0]) >= 24)
      .sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));
    for (const v of versions) {
      const bin = path.join(nvm, v, 'bin', 'node');
      if (fs.existsSync(bin)) return bin;
    }
  }
  return null;
}

async function isUp() {
  try {
    const r = await fetch(`${ORIGIN}/health`, { signal: AbortSignal.timeout(1500) });
    return r.ok;
  } catch {
    return false;
  }
}

async function waitUntilUp(ms) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await isUp()) return true;
    if (server && server.exitCode !== null) return false;
    await new Promise((r) => setTimeout(r, 250));
  }
  return false;
}

function startServer() {
  const node = findNode();
  if (!node) throw new Error('No encontré Node.js 24. Instálalo o indica su ruta en NEXUS_NODE.');
  // El registro va en la carpeta de datos que esté en uso (la real o una de prueba)
  const dataDir = path.resolve(ROOT, process.env.NEXUS_LUNAR_DATA_DIR || 'data');
  fs.mkdirSync(path.join(dataDir, 'logs'), { recursive: true });
  const log = fs.openSync(path.join(dataDir, 'logs', 'motor.log'), 'a');
  server = spawn(node, ['src/index.js'], {
    cwd: ROOT,
    env: { ...process.env, NEXUS_LUNAR_PORT: String(PORT) },
    stdio: ['ignore', log, log],
  });
  server.on('exit', (code) => {
    const fueInesperado = !quitting;
    server = null;
    if (fueInesperado) {
      dialog.showErrorBox('Nexus Lunar', `El motor se detuvo (código ${code}). Revisa logs/motor.log en tu carpeta de datos.`);
      app.quit();
    }
  });
}

function stopServer() {
  return new Promise((resolve) => {
    if (!server) return resolve();
    const s = server;
    const timer = setTimeout(() => { s.kill('SIGKILL'); }, 8000);
    s.once('exit', () => { clearTimeout(timer); resolve(); });
    s.kill('SIGINT');
  });
}

function isInside(url) {
  try {
    return new URL(url).origin === ORIGIN;
  } catch {
    return false;
  }
}

function createWindow() {
  win = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 900,
    minHeight: 600,
    title: 'Nexus Lunar',
    backgroundColor: '#0d0b14',
    autoHideMenuBar: true,
    icon: fs.existsSync(path.join(ROOT, 'public', 'icon.png')) ? path.join(ROOT, 'public', 'icon.png') : undefined,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
      // Solo expone el selector de carpetas (electron/preload.cjs)
      preload: path.join(ROOT, 'electron', 'preload.cjs'),
    },
  });
  win.removeMenu();

  // Solo dentro de Nexus; lo de fuera va al navegador del sistema
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/i.test(url) && !isInside(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (!isInside(url)) {
      e.preventDefault();
      if (/^https?:/i.test(url)) shell.openExternal(url);
    }
  });

  win.loadURL(ORIGIN);
  win.on('closed', () => { win = null; });
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (win) {
      if (win.isMinimized()) win.restore();
      win.focus();
    }
  });

  // Selector de carpeta para la entrega de planes; solo desde la página de Nexus
  ipcMain.handle('nexus:elegir-carpeta', async (event, opciones = {}) => {
    if (!win || event.sender !== win.webContents || !isInside(event.senderFrame?.url ?? '')) return null;
    const r = await dialog.showOpenDialog(win, {
      title: opciones?.titulo || 'Elige dónde guardar tus planes',
      defaultPath: os.homedir(),
      properties: ['openDirectory', 'createDirectory'],
    });
    return r.canceled || !r.filePaths?.[0] ? null : r.filePaths[0];
  });

  app.whenReady().then(async () => {
    session.defaultSession.setPermissionRequestHandler((wc, permission, cb) => {
      cb(permission === 'media' && isInside(wc.getURL()));
    });
    session.defaultSession.setPermissionCheckHandler((wc, permission, origin) => permission === 'media' && origin === ORIGIN);

    try {
      if (!(await isUp())) {
        startServer();
        if (!(await waitUntilUp(20000))) throw new Error('El motor no respondió a tiempo. Revisa logs/motor.log en tu carpeta de datos.');
      }
      createWindow();
    } catch (err) {
      dialog.showErrorBox('Nexus Lunar', err.message);
      quitting = true;
      await stopServer();
      app.quit();
    }
  });

  app.on('window-all-closed', () => app.quit());

  app.on('before-quit', (e) => {
    if (server && !quitting) {
      e.preventDefault();
      quitting = true;
      stopServer().then(() => app.quit());
    }
  });
}
