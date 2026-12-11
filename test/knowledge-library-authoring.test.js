// L-2, L-3: crear bibliotecas desde cero, con datos para Nexus y contenido para ti
// (textos, listas, enlaces, imágenes y videos), y que viajen completas en .nexuslib.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { createNexusCore } from '../src/core/nexus-core.js';
import { createCoreHttpServer } from '../src/interfaces/http/http-server.js';

const FAKE_PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from('imagen ficticia')]);
const FAKE_MP4 = Buffer.from('000000186674797069736f6d video ficticio de prueba', 'utf8');

function withCore(fn) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nl-crear-bib-'));
  const core = createNexusCore({ dataDir: path.join(root, 'data'), backupDir: path.join(root, 'backups'), timezone: 'America/Mexico_City' });
  return Promise.resolve()
    .then(() => fn(core, root))
    .finally(() => {
      core.shutdown();
      fs.rmSync(root, { recursive: true, force: true });
    });
}

test('L-3: crear biblioteca, agregar datos válidos y rechazar los que no cuadran', () =>
  withCore((core) => {
    const a = core.libraryAuthoringService;
    const rules = a.rules();
    assert.ok(rules.unidades.some((u) => u.id === 'energia_kcal'), 'las reglas muestran las unidades que entiende Nexus');
    assert.ok(rules.contenido.some((c) => c.medio === 'video'));

    const lib = a.createLibrary({ nombre: 'Recetas de la oficina (ficticia)', espacios: ['nutrition'], confianza: 'propia', fuenteNombre: 'Comedor del trabajo' });
    assert.equal(lib.etiqueta.codigo, 'propia', 'datos de tu trabajo sin comprobar: "Datos propios", sin bloquear');
    assert.deepEqual(lib.espacios, ['nutrition']);

    const avena = a.addPiece(lib.id, { tipo: 'alimento', datos: { nombre: 'Avena ficticia', energia_kcal: 380, proteina_g: 13, carbohidratos_g: 67, grasa_g: 7, fibra_g: 10, precio_por_kg: 45 } });
    assert.equal(avena.guardado, true, JSON.stringify(avena.errores));
    const leche = a.addPiece(lib.id, { tipo: 'alimento', datos: { nombre: 'Leche ficticia', por: '100_ml', energia_kcal: 50, proteina_g: 3.3, carbohidratos_g: 5, grasa_g: 2 } });
    assert.equal(leche.guardado, true);

    const receta = a.addPiece(lib.id, {
      tipo: 'receta',
      datos: { nombre: 'Avena con leche', momento: ['desayuno'], tiempo_activo: 5, ingredientes: [{ alimento: avena.pieza.id, g: 60 }, { alimento: leche.pieza.id, g: 250 }] },
    });
    assert.equal(receta.guardado, true, JSON.stringify(receta.errores));

    // Lo que no cuadra no se guarda y se explica
    const mala = a.addPiece(lib.id, { tipo: 'receta', datos: { nombre: 'Receta rota', momento: ['cena'], ingredientes: [{ alimento: 'alimento.no_existe', g: 100 }] } });
    assert.equal(mala.guardado, false);
    assert.match(mala.errores[0].mensaje, /no_existe|no existe/i);
    assert.throws(() => a.addPiece(lib.id, { tipo: 'alimento', datos: { nombre: 'Negativo', energia_kcal: -5, proteina_g: 1, carbohidratos_g: 1, grasa_g: 1 } }), /mayor o igual/);

    const detalle = core.libraryCatalogService.describe(lib.id);
    assert.deepEqual(detalle.piezas.filter((p) => p.tipo !== 'fuente').map((p) => p.tipo).sort(), ['alimento', 'alimento', 'receta']);

    // Quitar un dato que usa una receta se rechaza; quitar la receta sí se puede
    assert.equal(a.removePiece(lib.id, avena.pieza.id).quitado, false);
    assert.equal(a.removePiece(lib.id, receta.pieza.id).quitado, true);

    // Ejercicio que usa los músculos de otra biblioteca no existe aún: se rechaza con motivo
    const ej = a.addPiece(lib.id, { tipo: 'ejercicio', datos: { nombre: 'Sentadilla ficticia', met: 5, musculos_principales: ['musculo.inventado'] } });
    assert.equal(ej.guardado, false);
  }));

test('L-2/L-4: contenido para ti (texto, lista, enlace, imagen, video) viaja en .nexuslib y vuelve igual', () =>
  withCore((core, root) => {
    const a = core.libraryAuthoringService;
    const cat = core.libraryCatalogService;
    const lib = a.createLibrary({ nombre: 'Ejercicios en casa (ficticia)', espacios: ['health'], confianza: 'ficticio' });
    const musc = a.addPiece(lib.id, { tipo: 'alimento', datos: { nombre: 'Agua ficticia', por: '100_ml', energia_kcal: 0, proteina_g: 0, carbohidratos_g: 0, grasa_g: 0 } });
    assert.equal(musc.guardado, true);

    a.addContent(lib.id, { tipo: 'TEXT', titulo: 'Cómo calentar', contenido: 'Cinco minutos de movilidad suave.' });
    a.addContent(lib.id, { tipo: 'LIST', titulo: 'Material', contenido: 'Tapete\nBotella de agua' });
    a.addContent(lib.id, { tipo: 'LINK', titulo: 'Guía de ejemplo', contenido: 'https://example.com/guia' });
    assert.throws(() => a.addContent(lib.id, { tipo: 'LINK', titulo: 'Malo', contenido: 'javascript:alert(1)' }), /http/);
    assert.throws(() => a.addContent(lib.id, { tipo: 'MEDIA', titulo: 'Malo', archivo: { nombre: 'virus.exe', buffer: Buffer.from('x') } }), /no permitido/);
    const img = a.addContent(lib.id, { tipo: 'MEDIA', titulo: 'Postura correcta', archivo: { nombre: 'postura.png', buffer: FAKE_PNG }, pieza: musc.pieza.id });
    const vid = a.addContent(lib.id, { tipo: 'MEDIA', titulo: 'Cómo hacerlo', archivo: { nombre: 'como hacerlo.mp4', buffer: FAKE_MP4 } });
    assert.equal(img.metadata.medio, 'imagen');
    assert.equal(vid.metadata.medio, 'video');
    assert.deepEqual(a.media(vid.id).buffer, FAKE_MP4);

    const before = cat.describe(lib.id);
    assert.equal(before.contenido.length, 5);
    assert.equal(before.contenido.find((c) => c.titulo === 'Postura correcta').pieza, musc.pieza.id, 'la imagen queda ligada a su dato');

    const exp = cat.exportLibrary(lib.id);
    const file = path.join(root, exp.filename);
    fs.copyFileSync(exp.filePath, file);
    cat.discardExport(exp.workId);
    const filesDir = path.join(root, 'data', 'files');
    const countFiles = () => (fs.existsSync(filesDir) ? fs.readdirSync(filesDir, { recursive: true }).filter((f) => /\.(png|mp4)$/.test(f)).length : 0);
    assert.equal(countFiles(), 2);

    cat.deleteLibrary(lib.id, { confirmName: lib.nombre });
    assert.equal(countFiles(), 0, 'borrar la biblioteca borra sus imágenes y videos');

    const prev = cat.inspectImport({ filePath: file });
    assert.equal(prev.ok, true, JSON.stringify(prev.errores));
    assert.equal(prev.medios, 2);
    assert.equal(prev.etiqueta.codigo, 'ficticia');
    const imp = cat.importLibrary({ filePath: file });
    assert.equal(imp.importada, true);
    const after = cat.describe(imp.id);
    const strip = (list) => list.map(({ id, ...rest }) => rest).sort((x, y) => x.titulo.localeCompare(y.titulo));
    assert.deepEqual(strip(after.contenido), strip(before.contenido));
    const vid2 = after.contenido.find((c) => c.titulo === 'Cómo hacerlo');
    assert.deepEqual(core.libraryAuthoringService.media(vid2.id).buffer, FAKE_MP4, 'el video vuelve idéntico');
    assert.equal(countFiles(), 2);
  }));

test('L-3: rutas HTTP para crear, agregar y ver medios piden el token de la interfaz', () =>
  withCore(async (core) => {
    const server = createCoreHttpServer(core, { port: 0 });
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    const base = `http://127.0.0.1:${server.address().port}`;
    const tok = { 'x-nexus-ui-token': server.uiSessionToken };
    try {
      const sinToken = await fetch(`${base}/api/knowledge/catalog`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"nombre":"x"}' });
      assert.equal(sinToken.status, 403);
      const created = await (await fetch(`${base}/api/knowledge/catalog`, { method: 'POST', headers: { ...tok, 'content-type': 'application/json' }, body: JSON.stringify({ nombre: 'Mi biblioteca ficticia', espacios: ['growth'] }) })).json();
      const id = created.data.id;
      assert.equal(created.data.etiqueta.codigo, 'en_construccion');
      const bad = await fetch(`${base}/api/knowledge/catalog/${id}/pieces`, { method: 'POST', headers: { ...tok, 'content-type': 'application/json' }, body: JSON.stringify({ tipo: 'receta', datos: { nombre: 'r', momento: ['cena'], ingredientes: [{ alimento: 'alimento.nada', g: 10 }] } }) });
      assert.equal(bad.status, 422);
      const up = await fetch(`${base}/api/knowledge/catalog/${id}/content`, {
        method: 'POST',
        headers: { ...tok, 'content-type': 'application/octet-stream', 'x-nexus-title': encodeURIComponent('Foto ficticia'), 'x-nexus-filename': encodeURIComponent('foto.png') },
        body: FAKE_PNG,
      });
      assert.equal(up.status, 201);
      const doc = (await up.json()).data;
      const media = await fetch(`${base}/api/knowledge/content/${doc.id}/media`);
      assert.equal(media.headers.get('content-type'), 'image/png');
      assert.deepEqual(Buffer.from(await media.arrayBuffer()), FAKE_PNG);
      const del = await fetch(`${base}/api/knowledge/content/${doc.id}`, { method: 'DELETE', headers: tok });
      assert.equal(del.status, 200);
    } finally {
      await new Promise((r) => server.close(r));
    }
  }));

test('L-3: no se borra una biblioteca cuyos datos usa otra (la receta quedaría rota)', () =>
  withCore((core) => {
    const a = core.libraryAuthoringService;
    const base = a.createLibrary({ nombre: 'Base ficticia', confianza: 'ficticio' });
    const arroz = a.addPiece(base.id, { tipo: 'alimento', datos: { nombre: 'Arroz ficticio', energia_kcal: 130, proteina_g: 2.7, carbohidratos_g: 28, grasa_g: 0.3 } });
    const mia = a.createLibrary({ nombre: 'Mis recetas ficticias', confianza: 'propia' });
    assert.equal(a.addPiece(mia.id, { tipo: 'receta', datos: { nombre: 'Arroz solo', momento: ['comida'], ingredientes: [{ alimento: arroz.pieza.id, g: 150 }] } }).guardado, true);
    assert.equal(core.libraryCatalogService.describe(base.id).usada_por[0].biblioteca, 'Mis recetas ficticias');
    assert.throws(() => core.libraryCatalogService.deleteLibrary(base.id, { confirmName: 'Base ficticia' }), /Mis recetas ficticias/);
    core.libraryCatalogService.deleteLibrary(mia.id, { confirmName: 'Mis recetas ficticias' });
    assert.equal(core.libraryCatalogService.deleteLibrary(base.id, { confirmName: 'Base ficticia' }).borrada, true);
  }));

test('O-42: importar una versión nueva que quita un dato usado por otra biblioteca se rechaza', () =>
  withCore((core, root) => {
    const a = core.libraryAuthoringService;
    const cat = core.libraryCatalogService;
    const base = a.createLibrary({ nombre: 'Base ficticia', confianza: 'ficticio' });
    const arroz = a.addPiece(base.id, { tipo: 'alimento', datos: { nombre: 'Arroz ficticio', energia_kcal: 130, proteina_g: 2.7, carbohidratos_g: 28, grasa_g: 0.3 } });
    a.addPiece(base.id, { tipo: 'alimento', datos: { nombre: 'Frijol ficticio', energia_kcal: 120, proteina_g: 8, carbohidratos_g: 20, grasa_g: 0.5 } });
    const exp = cat.exportLibrary(base.id);
    const file = path.join(root, 'base.nexuslib');
    fs.copyFileSync(exp.filePath, file);
    cat.discardExport(exp.workId);
    const mia = a.createLibrary({ nombre: 'Mis recetas ficticias', confianza: 'propia' });
    a.addPiece(mia.id, { tipo: 'receta', datos: { nombre: 'Arroz solo', momento: ['comida'], ingredientes: [{ alimento: arroz.pieza.id, g: 150 }] } });

    // Versión nueva sin el arroz: como .json suelto con el mismo nombre corto
    const sinArroz = { fuentes: [], piezas: [{ id: 'alimento.frijol_ficticio', tipo: 'alimento', nombre: 'Frijol ficticio', version: 1, estado: 'borrador', por: '100_g', aporta: { energia_kcal: 120, proteina_g: 8, carbohidratos_g: 20, grasa_g: 0.5 }, fuente: 'fuente.base_ficticia' }] };
    const fuente = core.knowledgeLibraryService.listPieces({ library: 'base-ficticia' }).find((p) => p.tipo === 'fuente');
    sinArroz.fuentes.push(fuente);
    const magnitudes = fs.readFileSync(path.resolve('docs/conocimiento/plantillas/magnitudes.json'), 'utf8');
    const r = cat.importLibrary({ jsonFiles: [{ nombre: 'magnitudes.json', contenido: magnitudes }, { nombre: 'datos.json', contenido: JSON.stringify(sinArroz) }] }, { nombre: 'Base ficticia', slug: 'base-ficticia' });
    assert.equal(r.importada, false);
    assert.match(r.errores.map((e) => e.mensaje).join(' '), /Mis recetas ficticias/);
    // El archivo completo (con arroz) sí se puede volver a importar
    assert.equal(cat.importLibrary({ filePath: file }).importada, true);
  }));

test('O-40/O-41: rutina, tabla y dato avanzado desde la app; editar sin quitar (misma id, versión siguiente)', () =>
  withCore((core) => {
    const demoDir = path.resolve('conocimiento-demo');
    const archivos = fs.readdirSync(demoDir).filter((f) => f.endsWith('.json')).map((f) => ({ archivo: f, contenido: JSON.parse(fs.readFileSync(path.join(demoDir, f), 'utf8')) }));
    core.knowledgeLibraryService.loadLibrary({ library: 'conocimiento-demo', archivos });
    const a = core.libraryAuthoringService;
    const lib = a.createLibrary({ nombre: 'Entrenamiento propio (ficticia)', espacios: ['health'], confianza: 'ficticio' });

    // Rutina con ejercicios que existen
    const rutina = a.addPiece(lib.id, { tipo: 'rutina', datos: { nombre: 'Sesión corta ficticia', tiempo_min: 30, bloques: [
      { ejercicio: 'ejercicio.puente_gluteo', series: 3, repeticiones: '10-15' },
      { ejercicio: 'ejercicio.plancha', series: 2, segundos: '30-45' },
    ] } });
    assert.equal(rutina.guardado, true, JSON.stringify(rutina.errores));
    assert.equal(rutina.pieza.bloques[1].segundos, '30-45');
    const rota = a.addPiece(lib.id, { tipo: 'rutina', datos: { nombre: 'Rutina rota', bloques: [{ ejercicio: 'ejercicio.no_existe', series: 3 }] } });
    assert.equal(rota.guardado, false, 'un ejercicio que no existe no se guarda');

    // Tabla pegada como CSV
    const tabla = a.addPiece(lib.id, { tipo: 'tabla', datos: { nombre: 'Agua por kg ficticia', unidad_valor: 'ml_por_kg_dia', busca_por: 'objetivo', filas_csv: 'objetivo,min,max\nmantener,30,35\nganar_musculo,35,40' } });
    assert.equal(tabla.guardado, true, JSON.stringify(tabla.errores));
    assert.deepEqual(tabla.pieza.filas[1], { objetivo: 'ganar_musculo', min: 35, max: 40 });
    assert.throws(() => a.addPiece(lib.id, { tipo: 'tabla', datos: { nombre: 'Mala', unidad_valor: 'x', filas_csv: 'Objetivo Mal,min\nx,1' } }), /encabezados/);

    // Dato avanzado: semana de rutinas que usa la rutina creada
    const semana = a.addPiece(lib.id, { tipo: 'avanzado', datos: { json: JSON.stringify({ tipo: 'rutina_semanal', nombre: 'Semana corta ficticia', estado: 'borrador', sesiones: [{ dia: 'lunes', rutina: rutina.pieza.id }], descanso_minimo_mismo_grupo_h: 48 }) } });
    assert.equal(semana.guardado, true, JSON.stringify(semana.errores));
    assert.throws(() => a.addPiece(lib.id, { tipo: 'avanzado', datos: { json: '{"tipo": "formula", "nombre": "x"}' } }), /equipo técnico/);
    assert.throws(() => a.addPiece(lib.id, { tipo: 'avanzado', datos: { json: '{no es json' } }), /no se puede leer/);

    // Editar: misma id, versión siguiente; cambio inválido no se guarda
    const id = rutina.pieza.id;
    const actual = a.getPiece(lib.id, id);
    const editada = a.updatePiece(lib.id, id, { json: { ...actual, nombre: 'Sesión corta ficticia (editada)' } });
    assert.equal(editada.guardado, true, JSON.stringify(editada.errores));
    assert.equal(editada.pieza.id, id);
    assert.equal(editada.pieza.version, actual.version + 1);
    assert.equal(a.getPiece(lib.id, id).nombre, 'Sesión corta ficticia (editada)');
    const mala = a.updatePiece(lib.id, id, { json: { ...actual, bloques: [{ ejercicio: 'ejercicio.no_existe', series: 2, repeticiones: '8' }] } });
    assert.equal(mala.guardado, false);
    assert.equal(a.getPiece(lib.id, id).nombre, 'Sesión corta ficticia (editada)', 'si no cuadra, se queda la versión anterior');
    assert.throws(() => a.updatePiece(lib.id, id, { json: { ...actual, tipo: 'tabla' } }), /cambiar el tipo/);
  }));
