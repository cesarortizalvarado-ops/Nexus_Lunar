#!/usr/bin/env node
// Bibliotecas por terminal (L-3, L-4). Lo mismo que el apartado "📚 Bibliotecas" de cada espacio.
//
//   npm run biblioteca -- lista
//   npm run biblioteca -- exportar <slug> <carpeta destino>
//   npm run biblioteca -- importar <archivo.nexuslib | archivo.json ...> [--nombre "Mi biblioteca"] [--espacios nutrition,health]
//   npm run biblioteca -- borrar <slug> --confirmar <slug>
//
// El origen de los datos (ficticio, propio, verificado) nunca bloquea: se muestra como etiqueta.
// Un archivo dañado o con formato incompatible se rechaza y no se carga nada.

import fs from 'node:fs';
import path from 'node:path';
import { createNexusCore } from '../src/core/nexus-core.js';

const args = process.argv.slice(2);
const [cmd, ...rest] = args;
const flag = (name) => {
  const i = rest.indexOf(name);
  return i >= 0 ? rest[i + 1] : null;
};
const positional = rest.filter((a, i) => !a.startsWith('--') && !(i > 0 && rest[i - 1].startsWith('--')));

function show(e) {
  return `${[e.archivo, e.pieza].filter(Boolean).join(' · ')}${e.archivo || e.pieza ? ': ' : ''}${e.mensaje}`;
}

const core = createNexusCore({});
try {
  const svc = core.libraryCatalogService;
  const bySlug = (slug) => svc.catalog().find((l) => l.slug === slug || l.nombre === slug);
  if (cmd === 'lista') {
    for (const l of svc.catalog()) console.log(`${l.slug ?? l.id}  ·  ${l.nombre}  ·  ${l.etiqueta.texto}  ·  espacios: ${l.espacios.join(', ') || '—'}`);
  } else if (cmd === 'exportar' && positional[0] && positional[1]) {
    const lib = bySlug(positional[0]);
    if (!lib) throw new Error(`No existe la biblioteca ${positional[0]}.`);
    const exp = svc.exportLibrary(lib.id);
    const dest = path.resolve(positional[1]);
    fs.mkdirSync(dest, { recursive: true });
    const out = path.join(dest, exp.filename);
    fs.copyFileSync(exp.filePath, out);
    svc.discardExport(exp.workId);
    console.log(`✅ Exportada en ${out} (${lib.etiqueta.texto})`);
  } else if (cmd === 'importar' && positional.length > 0) {
    const files = positional.map((p) => path.resolve(p));
    const source = files.length === 1 && files[0].endsWith('.nexuslib')
      ? { filePath: files[0] }
      : { jsonFiles: files.map((f) => ({ nombre: path.basename(f), contenido: fs.readFileSync(f, 'utf8') })) };
    const overrides = {};
    if (flag('--nombre')) overrides.nombre = flag('--nombre');
    if (flag('--espacios')) overrides.espacios = flag('--espacios').split(',');
    const r = svc.importLibrary(source, overrides);
    if (!r.importada) {
      for (const e of r.errores) console.log(`❌ ${show(e)}`);
      console.log('\nNo se cargó nada.');
      process.exitCode = 1;
    } else {
      console.log(`✅ "${r.nombre}" importada · Etiqueta: ${r.etiqueta.texto} — ${r.etiqueta.motivo}`);
      for (const a of r.avisos) console.log(`⚠️  ${show(a)}`);
    }
  } else if (cmd === 'borrar' && positional[0]) {
    const lib = bySlug(positional[0]);
    if (!lib) throw new Error(`No existe la biblioteca ${positional[0]}.`);
    if (flag('--confirmar') !== positional[0]) {
      console.log(`Para borrar repite el nombre: npm run biblioteca -- borrar ${positional[0]} --confirmar ${positional[0]}`);
      console.log('Si quieres conservarla, primero: npm run biblioteca -- exportar <slug> <carpeta>');
      process.exitCode = 2;
    } else {
      const r = svc.deleteLibrary(lib.id, { confirmName: lib.nombre });
      console.log(`✅ Borrada "${r.nombre}" (${r.datos} datos, ${r.documentos} documentos).`);
    }
  } else {
    console.log('Uso:\n  npm run biblioteca -- lista\n  npm run biblioteca -- exportar <slug> <carpeta>\n  npm run biblioteca -- importar <archivo.nexuslib | archivo.json ...> [--nombre "..."] [--espacios nutrition,health]\n  npm run biblioteca -- borrar <slug> --confirmar <slug>');
    process.exitCode = 2;
  }
} catch (err) {
  console.error(`❌ ${err.message}`);
  process.exitCode = 1;
} finally {
  core.shutdown();
}
