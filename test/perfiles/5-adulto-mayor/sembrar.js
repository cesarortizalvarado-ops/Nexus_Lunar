import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ejecutarPerfil } from '../comun.js';
const dir = path.dirname(fileURLToPath(import.meta.url));
const perfil = JSON.parse(fs.readFileSync(path.join(dir, 'perfil.json'), 'utf8'));
const resultado = await ejecutarPerfil(perfil);
console.log(`${resultado.perfil}: ${resultado.semanas.length} semanas, ${resultado.hallazgos.length} hallazgos.`);
