// Formato .nexuslib (L-4): UN archivo por biblioteca, para exportar, compartir e importar.
//
// Es un .tar.gz con:
//   biblioteca.json          ficha: formato, versión del formato, nombre, espacios,
//                            etiqueta declarada y la lista de archivos con su SHA-256
//   datos/<archivo>.json     datos para Nexus (piezas del protocolo de bibliotecas)
//   contenido/documentos.json  contenido para ti (textos, listas, guías)
//   medios/<archivo>         imágenes, videos u otros archivos (fase 3)
//
// Al abrir se revisa TODO antes de cargar nada (L-6): rutas permitidas, sin enlaces,
// cada archivo listado existe con su SHA-256, ningún archivo sobra y cada JSON se lee.

import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

export const NEXUSLIB_FORMAT = 'nexuslib';
export const NEXUSLIB_FORMAT_VERSION = 1;
export const NEXUSLIB_EXTENSION = '.nexuslib';
const MAX_ENTRIES = 5000;
const ALLOWED_PATH = /^(biblioteca\.json|datos\/[A-Za-z0-9_.\-/]+\.json|contenido\/documentos\.json|medios\/[A-Za-z0-9_.\-/]+)$/;

function sha256(buf) {
  return createHash('sha256').update(buf).digest('hex');
}

function isSafeRelative(p) {
  return p && !path.isAbsolute(p) && !p.split('/').includes('..') && !p.includes('\\') && !p.includes('\0');
}

/**
 * Arma el archivo .nexuslib dentro de workDir.
 * files: [{ ruta: 'datos/x.json' | 'contenido/documentos.json' | 'medios/...', contenido: Buffer|string }]
 */
export function packNexuslib({ workDir, ficha, files, filename }) {
  const pkg = path.join(workDir, 'paquete');
  fs.mkdirSync(pkg, { recursive: true });
  const archivos = [];
  for (const f of files) {
    if (!ALLOWED_PATH.test(f.ruta) || f.ruta === 'biblioteca.json' || !isSafeRelative(f.ruta)) {
      throw new Error(`Ruta no permitida en una biblioteca: ${f.ruta}`);
    }
    const buf = Buffer.isBuffer(f.contenido) ? f.contenido : Buffer.from(f.contenido, 'utf8');
    const full = path.join(pkg, f.ruta);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, buf);
    archivos.push({ ruta: f.ruta, bytes: buf.length, sha256: sha256(buf) });
  }
  const fullFicha = { formato: NEXUSLIB_FORMAT, version_formato: NEXUSLIB_FORMAT_VERSION, ...ficha, archivos };
  fs.writeFileSync(path.join(pkg, 'biblioteca.json'), JSON.stringify(fullFicha, null, 2));
  const out = path.join(workDir, filename);
  const entries = ['biblioteca.json', ...new Set(archivos.map((a) => a.ruta.split('/')[0]))];
  execFileSync('tar', ['-czf', out, '-C', pkg, ...entries], { stdio: 'pipe' });
  fs.rmSync(pkg, { recursive: true, force: true });
  const buf = fs.readFileSync(out);
  return { filePath: out, filename, size_bytes: buf.length, sha256: sha256(buf), ficha: fullFicha };
}

function walkFiles(root, rel = '') {
  const out = [];
  for (const entry of fs.readdirSync(path.join(root, rel), { withFileTypes: true })) {
    const r = rel ? `${rel}/${entry.name}` : entry.name;
    const st = fs.lstatSync(path.join(root, r));
    if (st.isSymbolicLink()) out.push({ ruta: r, enlace: true });
    else if (st.isDirectory()) out.push(...walkFiles(root, r));
    else if (st.isFile()) out.push({ ruta: r });
    else out.push({ ruta: r, raro: true });
  }
  return out;
}

/**
 * Abre y revisa un .nexuslib. Nunca lanza por un archivo mal hecho: devuelve
 * { ok, errores:[{archivo, mensaje}], ficha, archivos:[{archivo, contenido}], documentos, medios:[{ruta, filePath, bytes}] }.
 */
export function openNexuslib({ filePath, workDir }) {
  const errores = [];
  const fail = (archivo, mensaje) => {
    errores.push({ archivo, pieza: null, regla: 'formato', mensaje });
    return { ok: false, errores, ficha: null, archivos: [], documentos: [], medios: [] };
  };
  let names;
  try {
    names = execFileSync('tar', ['-tzf', filePath], { encoding: 'utf8', stdio: 'pipe', maxBuffer: 16 * 1024 * 1024 })
      .split('\n')
      .map((n) => n.replace(/^\.\//, '').replace(/\/$/, ''))
      .filter(Boolean);
  } catch {
    return fail(null, 'El archivo no es una biblioteca de Nexus (.nexuslib) o está dañado.');
  }
  if (names.length > MAX_ENTRIES) return fail(null, 'La biblioteca tiene demasiados archivos.');
  for (const n of names) {
    if (!isSafeRelative(n)) return fail(n, 'El archivo trae una ruta peligrosa; no se abre.');
  }
  const extractDir = path.join(workDir, 'abierta');
  fs.mkdirSync(extractDir, { recursive: true });
  try {
    execFileSync('tar', ['-xzf', filePath, '-C', extractDir, '--no-same-owner', '--no-same-permissions'], { stdio: 'pipe' });
  } catch {
    return fail(null, 'No se pudo abrir el archivo: está dañado.');
  }
  const present = walkFiles(extractDir);
  for (const f of present) {
    if (f.enlace) return fail(f.ruta, 'El archivo trae un enlace a otro lugar; no se abre.');
    if (f.raro) return fail(f.ruta, 'El archivo trae algo que no es un archivo normal.');
    if (!ALLOWED_PATH.test(f.ruta)) return fail(f.ruta, 'Este archivo no pertenece al formato de bibliotecas de Nexus.');
  }
  const fichaPath = path.join(extractDir, 'biblioteca.json');
  if (!fs.existsSync(fichaPath)) return fail('biblioteca.json', 'Falta la ficha biblioteca.json: no es una biblioteca de Nexus.');
  let ficha;
  try {
    ficha = JSON.parse(fs.readFileSync(fichaPath, 'utf8'));
  } catch {
    return fail('biblioteca.json', 'La ficha biblioteca.json no es JSON válido.');
  }
  if (ficha?.formato !== NEXUSLIB_FORMAT) return fail('biblioteca.json', 'La ficha no dice "formato": "nexuslib".');
  if (!Number.isInteger(ficha.version_formato) || ficha.version_formato > NEXUSLIB_FORMAT_VERSION) {
    return fail('biblioteca.json', `Versión de formato ${ficha.version_formato} no compatible (esta versión de Nexus lee hasta la ${NEXUSLIB_FORMAT_VERSION}). Actualiza Nexus.`);
  }
  if (!Array.isArray(ficha.archivos)) return fail('biblioteca.json', 'La ficha no trae la lista de archivos.');

  // Cada archivo listado existe con su huella; ninguno sobra
  const listed = new Map();
  for (const a of ficha.archivos) {
    if (!a || typeof a.ruta !== 'string' || !ALLOWED_PATH.test(a.ruta) || a.ruta === 'biblioteca.json') {
      return fail('biblioteca.json', `La lista de archivos trae una ruta no válida: ${a?.ruta}`);
    }
    listed.set(a.ruta, a);
  }
  for (const f of present) {
    if (f.ruta !== 'biblioteca.json' && !listed.has(f.ruta)) errores.push({ archivo: f.ruta, pieza: null, regla: 'formato', mensaje: 'Este archivo no está en la ficha: alguien lo agregó a mano.' });
  }
  const archivos = [];
  let documentos = [];
  const medios = [];
  for (const [ruta, a] of listed) {
    const full = path.join(extractDir, ruta);
    if (!fs.existsSync(full)) {
      errores.push({ archivo: ruta, pieza: null, regla: 'formato', mensaje: 'Falta este archivo que la ficha dice traer.' });
      continue;
    }
    const buf = fs.readFileSync(full);
    if (sha256(buf) !== a.sha256) {
      errores.push({ archivo: ruta, pieza: null, regla: 'formato', mensaje: 'El archivo cambió después de exportarse (su huella no coincide): está dañado o se editó a mano.' });
      continue;
    }
    if (ruta.startsWith('medios/')) {
      medios.push({ ruta, filePath: full, bytes: buf.length });
      continue;
    }
    let parsed;
    try {
      parsed = JSON.parse(buf.toString('utf8'));
    } catch (err) {
      errores.push({ archivo: ruta, pieza: null, regla: 'formato', mensaje: `No es JSON válido: ${err.message}` });
      continue;
    }
    if (ruta === 'contenido/documentos.json') documentos = parsed;
    else archivos.push({ archivo: ruta.replace(/^datos\//, ''), contenido: parsed });
  }
  return { ok: errores.length === 0, errores, ficha, archivos, documentos, medios };
}

// Diccionario de cantidades base (kcal, gramos, pesos, minutos…): lo usan las bibliotecas
// creadas desde la app cuando no hay otro diccionario cargado.
export const BASE_MAGNITUDES = Object.freeze(
  JSON.parse(fs.readFileSync(new URL('./magnitudes-base.json', import.meta.url), 'utf8'))
);
