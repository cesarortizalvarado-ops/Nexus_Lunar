// Lectura de bibliotecas de conocimiento desde una carpeta de archivos JSON.
// Solo lee: la validación vive en src/domain/knowledge/library-validator.js.

import fs from 'node:fs';
import path from 'node:path';

function listJsonFiles(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...listJsonFiles(full));
    else if (entry.isFile() && entry.name.endsWith('.json')) out.push(full);
  }
  return out.sort();
}

// Devuelve { archivos: [{ archivo, contenido }], erroresLectura: [{ archivo, mensaje }] }.
// `archivo` es la ruta relativa a la carpeta, para mensajes legibles.
export function readKnowledgeFolder(dir) {
  const root = path.resolve(dir);
  if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) {
    return { archivos: [], erroresLectura: [{ archivo: dir, mensaje: 'La carpeta no existe.' }] };
  }
  const archivos = [];
  const erroresLectura = [];
  for (const full of listJsonFiles(root)) {
    const archivo = path.relative(root, full);
    try {
      archivos.push({ archivo, contenido: JSON.parse(fs.readFileSync(full, 'utf8')) });
    } catch (err) {
      erroresLectura.push({ archivo, mensaje: `No es JSON válido: ${err.message}` });
    }
  }
  return { archivos, erroresLectura };
}
