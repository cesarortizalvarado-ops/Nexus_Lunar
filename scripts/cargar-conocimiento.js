#!/usr/bin/env node
// Carga una carpeta de bibliotecas a la base de datos de Nexus (tabla knowledge_pieces).
// Primero la valida: con un solo error no carga nada.
//
// Uso:  npm run conocimiento:cargar -- carpeta
//       NEXUS_LUNAR_DATA_DIR=data-demo40 npm run conocimiento:cargar -- conocimiento-demo
//
// El origen de los datos (ficticio, propio, verificado) no bloquea: solo cambia la
// etiqueta que se muestra en cada espacio (H-38). Para compartir una biblioteca usa
// npm run conocimiento:exportar.

import path from 'node:path';
import { createNexusCore } from '../src/core/nexus-core.js';
import { readKnowledgeFolder } from '../src/infrastructure/knowledge/library-files.js';

export function loadKnowledgeFolderIntoNexus({ folder, dataDir, backupDir, library = null }) {
  const { archivos, erroresLectura } = readKnowledgeFolder(folder);
  const name = library ?? path.basename(path.resolve(folder));
  if (erroresLectura.length > 0) {
    return { ok: false, library: name, errores: erroresLectura.map((e) => ({ ...e, regla: 'lectura' })), avisos: [] };
  }
  const core = createNexusCore({ dataDir, ...(backupDir ? { backupDir } : {}) });
  try {
    const report = core.knowledgeLibraryService.loadLibrary({ library: name, archivos, contexto: [] });
    if (report.ok) {
      core.libraryCatalogService.registerFolderLibrary(name);
      const item = core.libraryCatalogService.catalog().find((l) => l.slug === name);
      report.etiqueta = item?.etiqueta ?? null;
    }
    return report;
  } finally {
    core.shutdown();
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const folder = process.argv[2];
  if (!folder) {
    console.log('Falta la carpeta. Ejemplo: npm run conocimiento:cargar -- conocimiento-demo');
    process.exit(1);
  }
  const dataDir = path.resolve(process.env.NEXUS_LUNAR_DATA_DIR ?? './data');
  const r = loadKnowledgeFolderIntoNexus({ folder, dataDir, backupDir: process.env.NEXUS_LUNAR_BACKUP_DIR });
  const where = (e) => [e.archivo, e.pieza].filter(Boolean).join(' · ');
  const shown = path.relative(process.cwd(), dataDir);
  console.log(`Biblioteca: ${r.library} → base en ${shown && !shown.startsWith('..') ? shown : dataDir}`);
  for (const e of r.errores) console.log(`❌ ${where(e) ? `${where(e)}: ` : ''}${e.mensaje}`);
  if (!r.ok) {
    console.log('\nNo se cargó nada. Corrige los errores y vuelve a intentar.');
    process.exitCode = 1;
  } else {
    console.log(`✅ Nuevas: ${r.nuevas} · Nuevas versiones: ${r.nuevas_versiones} · Actualizadas: ${r.actualizadas} · Sin cambios: ${r.sin_cambios} · Retiradas: ${r.retiradas}`);
    if (r.etiqueta) console.log(`🏷️  Etiqueta: ${r.etiqueta.texto} — ${r.etiqueta.motivo}`);
    for (const a of r.avisos) console.log(`⚠️  ${a.mensaje}`);
  }
}
