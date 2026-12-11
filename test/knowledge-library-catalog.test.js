// L-1 a L-6, H-37, H-38: catálogo único, exportar/importar .nexuslib, etiquetas y borrar.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { createNexusCore } from '../src/core/nexus-core.js';
import { createCoreHttpServer } from '../src/interfaces/http/http-server.js';
import { readKnowledgeFolder } from '../src/infrastructure/knowledge/library-files.js';
import { computeLibraryLabel } from '../src/domain/knowledge/library-catalog.js';

const demo = readKnowledgeFolder(path.resolve('conocimiento-demo')).archivos;

function withCore(fn) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nl-catalogo-'));
  const core = createNexusCore({ dataDir: path.join(root, 'data'), backupDir: path.join(root, 'backups'), timezone: 'America/Mexico_City' });
  return Promise.resolve()
    .then(() => fn(core, root))
    .finally(() => {
      core.shutdown();
      fs.rmSync(root, { recursive: true, force: true });
    });
}

function hashes(core, slug) {
  return core.knowledgeLibraryService.listPieces({ library: slug }).map((p) => JSON.stringify(p)).sort();
}

function copyOut(exp, root, name) {
  const dest = path.join(root, name ?? exp.filename);
  fs.copyFileSync(exp.filePath, dest);
  return dest;
}

test('L-5: la etiqueta dice lo que declaran los datos y nunca bloquea', () => {
  const fuente = (id, confianza, fecha = '2026-12-01') => ({ id, tipo: 'fuente', confianza, fecha_consulta: fecha });
  const dato = (fuentes, estado = 'verificado') => ({ id: 'alimento.x', tipo: 'alimento', estado, fuentes });
  assert.equal(computeLibraryLabel([fuente('fuente.f', 'ficticio'), dato(['fuente.f'])]).codigo, 'ficticia');
  assert.equal(computeLibraryLabel([fuente('fuente.t', 'propia'), dato(['fuente.t'])]).codigo, 'propia');
  assert.equal(computeLibraryLabel([fuente('fuente.a', 'consenso'), dato(['fuente.a'])]).codigo, 'en_construccion');
  assert.equal(computeLibraryLabel([fuente('fuente.a', 'consenso'), fuente('fuente.b', 'norma_oficial'), dato(['fuente.a', 'fuente.b'])]).codigo, 'verificada');
  assert.equal(computeLibraryLabel([fuente('fuente.a', 'consenso'), fuente('fuente.b', 'consenso', null), dato(['fuente.a', 'fuente.b'])]).codigo, 'en_construccion');
  assert.equal(computeLibraryLabel([], { documentos: 2 }).codigo, 'propia');
});

test('L-1/L-4: exportar → borrar → importar deja la biblioteca igual, con su etiqueta y espacios', () =>
  withCore((core, root) => {
    const svc = core.libraryCatalogService;
    assert.equal(core.knowledgeLibraryService.loadLibrary({ library: 'demo', archivos: demo }).ok, true);
    const [item] = svc.catalog();
    assert.equal(item.slug, 'demo');
    assert.equal(item.etiqueta.codigo, 'ficticia', 'la demo se etiqueta Ficticia, sin bloquearse');
    // R3: una biblioteca, un área (la demo completa tiene más piezas de nutrición)
    assert.equal(item.area, 'nutrition');
    assert.deepEqual(item.espacios, ['nutrition']);
    assert.equal(svc.catalog({ space: 'nutrition' }).length, 1);
    assert.equal(svc.catalog({ space: 'health' }).length, 0, 'ya no aparece en todos los espacios');
    assert.equal(svc.catalog({ space: 'finance' }).length, 0);
    const before = hashes(core, 'demo');

    const exp = svc.exportLibrary(item.id);
    assert.equal(exp.filename, 'demo.nexuslib');
    const saved = copyOut(exp, root);
    svc.discardExport(exp.workId);
    assert.equal(fs.existsSync(exp.filePath), false, 'no queda copia temporal');

    // Borrar exige el nombre exacto
    assert.throws(() => svc.deleteLibrary(item.id, { confirmName: 'otra' }), (e) => e.code === 'PERMISSION_DENIED');
    const del = svc.deleteLibrary(item.id, { confirmName: 'demo' });
    assert.equal(del.borrada, true);
    assert.ok(del.datos > 100);
    assert.equal(svc.catalog().length, 0);
    assert.equal(core.knowledgeLibraryService.listPieces({ library: 'demo' }).length, 0);

    const prev = svc.inspectImport({ filePath: saved });
    assert.equal(prev.ok, true, JSON.stringify(prev.errores));
    assert.equal(prev.etiqueta.codigo, 'ficticia');
    assert.equal(prev.reemplaza, null);

    const imp = svc.importLibrary({ filePath: saved });
    assert.equal(imp.importada, true, JSON.stringify(imp.errores));
    assert.deepEqual(hashes(core, 'demo'), before, 'las piezas vuelven idénticas');
    const again = svc.catalog()[0];
    assert.equal(again.origen, 'importada');
    assert.equal(again.area, 'nutrition');

    // Volver a importar la misma: se reconoce y no duplica
    const twice = svc.importLibrary({ filePath: saved });
    assert.equal(twice.importada, true);
    assert.equal(twice.carga.sin_cambios > 0, true);
    assert.equal(svc.catalog().length, 1);
  }));

test('L-6: un archivo dañado o con formato incompatible se rechaza y no carga nada', () =>
  withCore((core, root) => {
    const svc = core.libraryCatalogService;
    core.knowledgeLibraryService.loadLibrary({ library: 'demo', archivos: demo });
    const exp = svc.exportLibrary(svc.catalog()[0].id);
    const good = copyOut(exp, root, 'buena.nexuslib');
    svc.discardExport(exp.workId);
    svc.deleteLibrary(svc.catalog()[0].id, { confirmName: 'demo' });

    const repack = (mutate, name) => {
      const dir = fs.mkdtempSync(path.join(root, 'edit-'));
      execFileSync('tar', ['-xzf', good, '-C', dir]);
      mutate(dir);
      const out = path.join(root, name);
      execFileSync('tar', ['-czf', out, '-C', dir, ...fs.readdirSync(dir)]);
      return out;
    };
    const expectRejected = (file, pattern) => {
      const r = svc.importLibrary({ filePath: file });
      assert.equal(r.importada, false);
      assert.ok(r.errores.some((e) => pattern.test(e.mensaje)), JSON.stringify(r.errores));
      assert.equal(core.knowledgeLibraryService.listPieces({}).length, 0, 'no se cargó nada');
    };

    // Alguien editó un dato a mano: la huella no coincide
    expectRejected(repack((d) => {
      const f = path.join(d, 'datos', 'nutricion', 'nutricion.json');
      fs.writeFileSync(f, fs.readFileSync(f, 'utf8').replace('"Huevo entero"', '"Huevo editado"'));
    }, 'editada.nexuslib'), /huella no coincide/);
    // Un archivo agregado que no está en la ficha
    expectRejected(repack((d) => fs.writeFileSync(path.join(d, 'datos', 'extra.json'), '{}'), 'extra.nexuslib'), /no está en la ficha/);
    // Sin ficha
    expectRejected(repack((d) => fs.rmSync(path.join(d, 'biblioteca.json')), 'sinficha.nexuslib'), /Falta la ficha/);
    // Formato de una versión futura
    expectRejected(repack((d) => {
      const f = path.join(d, 'biblioteca.json');
      const j = JSON.parse(fs.readFileSync(f, 'utf8'));
      j.version_formato = 99;
      fs.writeFileSync(f, JSON.stringify(j));
    }, 'futura.nexuslib'), /no compatible/);
    // No es una biblioteca
    const junk = path.join(root, 'basura.nexuslib');
    fs.writeFileSync(junk, 'no soy una biblioteca');
    expectRejected(junk, /no es una biblioteca/i);
    // JSON suelto con estructura copiada pero mal hecha: receta que nombra un alimento inexistente
    const NUT = 'nutricion/nutricion.json';
    const bad = JSON.parse(JSON.stringify(demo.find((f) => f.archivo === NUT).contenido));
    bad.recetas[0].ingredientes[0].alimento = 'alimento.no_existe';
    const loose = svc.importLibrary({ jsonFiles: [...demo.filter((f) => f.archivo !== NUT).map((f) => ({ nombre: f.archivo.replace('/', '-'), contenido: JSON.stringify(f.contenido) })), { nombre: 'nutricion.json', contenido: JSON.stringify(bad) }] }, { nombre: 'Copia mal hecha' });
    assert.equal(loose.importada, false);
    assert.ok(loose.errores.some((e) => e.regla === 'referencia'));
    assert.equal(core.knowledgeLibraryService.listPieces({}).length, 0);
    // Un archivo que no es JSON
    const notJson = svc.importLibrary({ jsonFiles: [{ nombre: 'roto.json', contenido: '{ no' }] });
    assert.ok(notJson.errores.some((e) => /No es JSON válido/.test(e.mensaje)));
  }));

test('L-1/H-38: biblioteca propia en JSON sueltos que usa el diccionario de otra biblioteca', () =>
  withCore((core) => {
    const svc = core.libraryCatalogService;
    core.knowledgeLibraryService.loadLibrary({ library: 'demo', archivos: demo });
    const mia = {
      id: 'catalogo.recetas_del_trabajo',
      fuentes: [{ id: 'fuente.manual_del_trabajo', nombre: 'Manual interno del trabajo', confianza: 'propia', fecha_consulta: '2026-12-10' }],
      alimentos: [{ id: 'alimento.salsa_de_la_casa', tipo: 'alimento', nombre: 'Salsa de la casa', version: 1, estado: 'verificado', fuente: 'fuente.manual_del_trabajo', por: '100_g', aporta: { energia_kcal: 40, proteina_g: 1, carbohidratos_g: 7, grasa_g: 1, fibra_g: 2 } }],
    };
    const prev = svc.inspectImport({ jsonFiles: [{ nombre: 'trabajo.json', contenido: JSON.stringify(mia) }] }, { nombre: 'Recetas del trabajo' });
    assert.equal(prev.ok, true, JSON.stringify(prev.errores));
    assert.equal(prev.slug, 'recetas-del-trabajo');
    assert.equal(prev.etiqueta.codigo, 'propia', 'datos del trabajo: se etiquetan, no se bloquean');
    assert.ok(prev.avisos.some((a) => a.regla === 'verificado_dos_fuentes'));
    const imp = svc.importLibrary({ jsonFiles: [{ nombre: 'trabajo.json', contenido: JSON.stringify(mia) }] }, { nombre: 'Recetas del trabajo' });
    assert.equal(imp.importada, true, JSON.stringify(imp.errores));
    const item = svc.catalog().find((l) => l.slug === 'recetas-del-trabajo');
    assert.equal(item.etiqueta.texto, 'Datos propios');
    assert.deepEqual(item.espacios, ['nutrition']);
  }));

test('HTTP: catálogo, exportar con token, revisar e importar el archivo y borrar con el nombre', () =>
  withCore(async (core) => {
    core.knowledgeLibraryService.loadLibrary({ library: 'demo', archivos: demo });
    const server = createCoreHttpServer(core);
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    const base = `http://127.0.0.1:${server.address().port}`;
    const tok = { 'x-nexus-ui-token': server.uiSessionToken };
    try {
      const list = await (await fetch(`${base}/api/knowledge/catalog?space=nutrition`)).json();
      assert.equal(list.data.length, 1);
      const id = list.data[0].id;
      assert.equal((await fetch(`${base}/api/knowledge/catalog/${id}/export`, { method: 'POST' })).status, 403);
      const exp = await fetch(`${base}/api/knowledge/catalog/${id}/export`, { method: 'POST', headers: tok });
      assert.equal(exp.status, 200);
      assert.equal(exp.headers.get('x-nexus-filename'), 'demo.nexuslib');
      const bytes = Buffer.from(await exp.arrayBuffer());

      const noName = await fetch(`${base}/api/knowledge/catalog/${id}`, { method: 'DELETE', headers: tok });
      assert.equal(noName.status, 403);
      const del = await fetch(`${base}/api/knowledge/catalog/${id}`, { method: 'DELETE', headers: { ...tok, 'x-nexus-confirm': 'demo' } });
      assert.equal(del.status, 200);

      const bin = { ...tok, 'content-type': 'application/octet-stream' };
      const ins = await (await fetch(`${base}/api/knowledge/catalog/inspect`, { method: 'POST', headers: bin, body: bytes })).json();
      assert.equal(ins.data.ok, true);
      assert.equal(ins.data.etiqueta.texto, 'Ficticia');
      const imp = await (await fetch(`${base}/api/knowledge/catalog/import`, { method: 'POST', headers: bin, body: bytes })).json();
      assert.equal(imp.data.importada, true);
      const after = await (await fetch(`${base}/api/knowledge/catalog`)).json();
      assert.equal(after.data.length, 1);
      assert.deepEqual(fs.readdirSync(path.join(core.config.tempDir, 'bibliotecas')), [], 'no quedan copias temporales');
    } finally {
      await new Promise((r) => server.close(r));
    }
  }));
