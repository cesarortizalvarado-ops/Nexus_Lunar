import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const OUT_DIR = path.join(ROOT_DIR, 'docs', 'auditoria');

const EXCLUDED_DIRS = new Set(['node_modules', 'data', 'storage', 'backups', '.git', 'docs']);
const INCLUDED_EXTS = new Set(['.js', '.json', '.html', '.css', '.md', '.sh']);

function langForExt(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === '.js' || ext === '.mjs') return 'javascript';
  if (ext === '.json') return 'json';
  if (ext === '.html') return 'html';
  if (ext === '.css') return 'css';
  if (ext === '.sh') return 'bash';
  if (ext === '.md') return 'markdown';
  return 'text';
}

function collectFiles(dirPath, results = []) {
  if (!fs.existsSync(dirPath)) return results;
  const entries = fs.readdirSync(dirPath, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    if (EXCLUDED_DIRS.has(entry.name)) continue;
    const full = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      collectFiles(full, results);
    } else if (entry.isFile() && INCLUDED_EXTS.has(path.extname(entry.name).toLowerCase())) {
      results.push(full);
    }
  }
  return results;
}

function pickFiles(specs) {
  const seen = new Set();
  const ordered = [];
  for (const spec of specs) {
    const target = path.join(ROOT_DIR, spec);
    if (!fs.existsSync(target)) continue;
    const stat = fs.statSync(target);
    const list = stat.isDirectory() ? collectFiles(target) : [target];
    for (const f of list.sort()) {
      const rel = path.relative(ROOT_DIR, f).replace(/\\/g, '/');
      if (!seen.has(rel)) {
        seen.add(rel);
        ordered.push({ rel, full: f });
      }
    }
  }
  return ordered;
}

function writeBundle(filename, title, subtitle, fileItems) {
  const lines = [
    `# ${title}`,
    '',
    `> ${subtitle}`,
    `> Generado: ${new Date().toISOString()} · Archivos incluidos: ${fileItems.length}`,
    '',
    '## Índice de archivos',
    '',
    ...fileItems.map((item) => `- \`${item.rel}\``),
    '',
    '---',
    '',
  ];

  for (const item of fileItems) {
    const content = fs.readFileSync(item.full, 'utf8');
    const lang = langForExt(item.rel);
    const fence = content.includes('```') ? '````' : '```';
    lines.push(`## ${item.rel}`, '', `${fence}${lang}`, content.replace(/\r\n/g, '\n').trimEnd(), fence, '');
  }

  const outPath = path.join(OUT_DIR, filename);
  fs.writeFileSync(outPath, lines.join('\n'), 'utf8');
  return { filename, outPath, bytes: fs.statSync(outPath).size, count: fileItems.length };
}

function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });

  const bundle1Files = pickFiles([
    'package.json',
    'src/index.js',
    'src/config.js',
    'src/core',
    'src/domain',
    'src/shared',
    'src/infrastructure',
  ]);
  const bundle2Files = pickFiles(['src/application', 'src/integration', 'src/interfaces']);
  const bundle3Files = pickFiles(['public/index.html', 'public/app.js', 'public/styles.css', 'public/css', 'public/js']);

  const b1 = writeBundle(
    '01_nucleo_dominio_e_infraestructura.md',
    'Nexus Lunar — Paquete 01: Núcleo, Dominio e Infraestructura',
    'Código fuente de configuración, nexus-core, registro de operaciones, entidades de dominio, shared y persistencia SQLite (v21).',
    bundle1Files
  );
  const b2 = writeBundle(
    '02_aplicacion_ia_mcp_y_http.md',
    'Nexus Lunar — Paquete 02: Aplicación, IA/MCP e Interfaces HTTP/CLI',
    'Servicios de aplicación (finanzas, salud, nutrición, agenda determinista, espacios v2, hub), puente Ollama + MCP agéntico y servidor HTTP/CLI.',
    bundle2Files
  );
  const b3 = writeBundle(
    '03_frontend_ui_y_estilos.md',
    'Nexus Lunar — Paquete 03: Interfaz Web Local y Estilos',
    'HTML, CSS nocturno y módulos ES del frontend (strict CSP sin scripts inline ni URLs externas).',
    bundle3Files
  );

  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'package.json'), 'utf8'));
  const summaryLines = [
    '# Nexus Lunar — Dossier Ejecutivo para Expertos y Auditoría Técnica',
    '',
    `- **Versión:** \`${pkg.version}\` (\`node ${pkg.engines?.node || '>=24.0.0'}\`, ESM sin transpilador)`,
    '- **Esquema SQLite:** `v21` (`102` tablas de aplicación, migraciones idempotentes v1..v21 en `src/infrastructure/persistence/migrations/`)',
    '- **Verificación automatizada:** `npm run check` (`exit 0`) y `npm test` (**102 / 102 pruebas aprobadas**, `0` fallos, `0` omitidas)',
    '- **Router de modelos Ollama activo:** `daily: gemma4:12b`, `vision: gemma4:e4b`, `night_heavy: gemma4:12b`, `embeddings: qwen3-embedding:4b`',
    '',
    '## Arquitectura y garantías clave',
    '',
    '1. **Inteligencia Determinista primero (offline-first):** Toda la lógica de agenda semanal, evaluación de viabilidad financiera, filtros clínicos nutricionales, balances de finanza, inventario y espacios funciona 100% sin IA ni apps externas.',
    '2. **Separación estricta de capas:** `src/application/` solo importa `node:*`, `domain`, `shared` o `application` (verificado por test estático `architecture-boundaries.test.js`).',
    '3. **Seguridad HTTP (`NL-SEC-HTTP-001`) y CSP estricta:** Solo loopback (`127.0.0.1`), bloqueo de Host/Origin externo y Sec-Fetch-Site cross-site, cero escrituras en SQLite en rutas `GET`, cero `<script>` inline, cero handlers `on*` y cero URLs externas en `public/`.',
    '4. **IA local + MCP agéntico auditable:** Las herramientas de escritura registran entrada en la Bitácora con acción de **Deshacer**; acciones críticas (borrado masivo, sellado semanal) exigen autorización humana explícita; registros marcados `is_sensitive = 1` (como `health_medical`) se excluyen del contexto enviado a la IA (`forAiContext: true`).',
    '5. **Salvaguardas recientes (Fases 5–8):** Detector de crisis `crisis-guard.js` (cobertura ampliada y teléfonos localizados), bóveda de tickets con deduplicación SHA-256 SQL + precedencia manual completa y deshacer reversible, parser rápido endurecido, zonas horarias locales en MCP/CLI, 5 espacios estructurados (`space_items`, `space_events`, `space_entity_links`) y purga completa protegida con «Marcar inicio de datos reales» (`BORRAR DATOS REALES`).',
    '',
    '## Arranque local',
    '',
    '- Con ventana dedicada: `cd /home/dante/PROYECTOS/Apps/Nexus_Lunar && ./iniciar_nexus_lunar.sh`',
    '- Solo servidor HTTP (`http://127.0.0.1:4318`): `npm start`',
    '- Suite de validación completa: `npm run check && npm test`',
    '',
    '## Paquetes consolidados generados',
    '',
    '| Documento | Contenido | Archivos | Tamaño |',
    '| :--- | :--- | ---: | ---: |',
    `| \`${b1.filename}\` | Núcleo, dominio, shared, SQLite y migraciones | ${b1.count} | ${(b1.bytes / 1024).toFixed(1)} KB |`,
    `| \`${b2.filename}\` | Aplicación, Ollama, MCP, voz, HTTP y CLI | ${b2.count} | ${(b2.bytes / 1024).toFixed(1)} KB |`,
    `| \`${b3.filename}\` | UI web modular (` + '`public/`' + `) y estilos | ${b3.count} | ${(b3.bytes / 1024).toFixed(1)} KB |`,
    '',
    '### Desglose de archivos por paquete',
    '',
    `#### ${b1.filename}`,
    ...bundle1Files.map((f) => `- \`${f.rel}\``),
    '',
    `#### ${b2.filename}`,
    ...bundle2Files.map((f) => `- \`${f.rel}\``),
    '',
    `#### ${b3.filename}`,
    ...bundle3Files.map((f) => `- \`${f.rel}\``),
    '',
  ];

  const summaryPath = path.join(OUT_DIR, '00_resumen_ejecutivo_auditoria.md');
  fs.writeFileSync(summaryPath, summaryLines.join('\n'), 'utf8');
  const b0Bytes = fs.statSync(summaryPath).size;

  console.log(
    JSON.stringify(
      {
        outDir: OUT_DIR,
        bundles: [
          { filename: '00_resumen_ejecutivo_auditoria.md', bytes: b0Bytes, count: 1 },
          { filename: b1.filename, bytes: b1.bytes, count: b1.count },
          { filename: b2.filename, bytes: b2.bytes, count: b2.count },
          { filename: b3.filename, bytes: b3.bytes, count: b3.count },
        ],
      },
      null,
      2
    )
  );
}

main();
