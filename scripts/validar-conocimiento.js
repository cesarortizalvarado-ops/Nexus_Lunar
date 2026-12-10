#!/usr/bin/env node
// Revisa una carpeta de bibliotecas de conocimiento y explica los problemas en español.
// Uso:  npm run conocimiento:validar                  (revisa las plantillas de ejemplo)
//       npm run conocimiento:validar -- otra/carpeta  (revisa otra carpeta)

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readKnowledgeFolder } from '../src/infrastructure/knowledge/library-files.js';
import { validateKnowledgeLibraries } from '../src/domain/knowledge/library-validator.js';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dir = process.argv[2] ? path.resolve(process.argv[2]) : path.join(repoRoot, 'docs', 'conocimiento', 'plantillas');

const { archivos, erroresLectura } = readKnowledgeFolder(dir);
const result = validateKnowledgeLibraries(archivos);
const where = (item) => [item.archivo, item.pieza].filter(Boolean).join(' · ');

console.log(`Carpeta revisada: ${path.relative(process.cwd(), dir) || '.'}`);
console.log(`Archivos: ${archivos.length} · Piezas: ${result.resumen.piezas}`);
const estados = Object.entries(result.resumen.por_estado).map(([k, v]) => `${k} ${v}`).join(', ');
if (estados) console.log(`Estados: ${estados}`);
console.log('');

for (const e of erroresLectura) console.log(`❌ ${e.archivo}: ${e.mensaje}`);
for (const e of result.errores) console.log(`❌ ${where(e)}: ${e.mensaje}`);
for (const a of result.avisos) console.log(`⚠️  ${where(a) ? `${where(a)}: ` : ''}${a.mensaje}`);

const totalErrores = erroresLectura.length + result.errores.length;
console.log('');
if (totalErrores === 0) {
  console.log(`✅ Sin errores (${result.avisos.length} avisos).`);
} else {
  console.log(`Se encontraron ${totalErrores} errores y ${result.avisos.length} avisos.`);
  process.exitCode = 1;
}
