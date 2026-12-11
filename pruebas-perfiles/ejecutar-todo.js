import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ejecutarPerfil } from './comun.js';

const root = path.dirname(fileURLToPath(import.meta.url));
const profiles = JSON.parse(fs.readFileSync(path.join(root, 'perfiles.json'), 'utf8'));
const outputs = [];
for (const profile of profiles) {
  const result = await ejecutarPerfil(profile, { reuse: process.argv.includes('--reuse') });
  outputs.push(result);
  console.log(`${result.perfil}: ${result.semanas.length} semanas; ${result.hallazgos.length} hallazgos; ${result.operations.thrown} excepciones.`);
}
await import('./generar-informe.js');
