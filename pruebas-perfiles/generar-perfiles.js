import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const profiles = JSON.parse(fs.readFileSync(path.join(root, 'perfiles.json'), 'utf8'));

for (const profile of profiles) {
  const dir = path.join(root, profile.slug);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'perfil.json'), `${JSON.stringify(profile, null, 2)}\n`);
  const dates = profile.skipHistoryDates ? `\n- Ventana deliberada sin registros: ${profile.skipHistoryDates.from} a ${profile.skipHistoryDates.to} (10 días).` : '';
  const body = [
    `# ${profile.nombre}`,
    '',
    `**Escenario ficticio:** ${profile.descripcion}`,
    '',
    `## Casos incluidos`,
    '',
    ...(profile.features ?? []).map((f) => `- ${f}`),
    `- Biblioteca separada y etiquetada como ficticia; alimento sin precio y ejercicio sin equipo.${dates}`,
    '- Historia del 1 al 28 de marzo de 2026, seguida por borradores y ciclos completos del 29 de marzo al 11 de abril de 2026.',
    '- Los registros, horarios, nombres y cantidades son inventados; no son datos ni recomendaciones de personas reales.',
    '',
    '## Reproducir',
    '',
    'Desde la raíz del repositorio:',
    '',
    `\`\`\`bash\nnpm run conocimiento:validar -- pruebas-perfiles/${profile.slug}/bibliotecas\nNEXUS_LUNAR_DATA_DIR=pruebas-perfiles/${profile.slug}/datos NEXUS_LUNAR_BACKUP_DIR=pruebas-perfiles/${profile.slug}/respaldos npm run conocimiento:cargar -- pruebas-perfiles/${profile.slug}/bibliotecas\nnode pruebas-perfiles/${profile.slug}/sembrar.js --reuse\n\`\`\``,
    '',
    'El script de siembra usa solo operaciones del núcleo y reinicia exclusivamente la carpeta `datos/` de este perfil si se ejecuta sin `--reuse`. La carpeta `datos/` y `respaldos/` se mantienen fuera de Git; los borradores y resultados JSON sí quedan versionados.',
    ''
  ].join('\n');
  fs.writeFileSync(path.join(dir, 'PERFIL.md'), body);
  fs.writeFileSync(path.join(dir, 'sembrar.js'), `import fs from 'node:fs';\nimport path from 'node:path';\nimport { fileURLToPath } from 'node:url';\nimport { ejecutarPerfil } from '../comun.js';\nconst dir = path.dirname(fileURLToPath(import.meta.url));\nconst perfil = JSON.parse(fs.readFileSync(path.join(dir, 'perfil.json'), 'utf8'));\nconst resultado = await ejecutarPerfil(perfil);\nconsole.log(\`${'${resultado.perfil}'}: \${resultado.semanas.length} semanas, \${resultado.hallazgos.length} hallazgos.\`);\n`);
}

const ignore = `**/datos/\n**/respaldos/\n`;
fs.writeFileSync(path.join(root, '.gitignore'), ignore);
console.log(`Scripts y fichas generados: ${profiles.length} perfiles.`);
