import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createNexusCore } from '../src/core/nexus-core.js';
import { readKnowledgeFolder } from '../src/infrastructure/knowledge/library-files.js';
import { isRealDataDir } from '../scripts/cargar-conocimiento.js';

// Solo bibliotecas FICTICIAS (conocimiento-demo y plantillas del protocolo).
const repoRoot = process.cwd();
const demo = readKnowledgeFolder(path.join(repoRoot, 'conocimiento-demo')).archivos;
const plantillas = readKnowledgeFolder(path.join(repoRoot, 'docs', 'conocimiento', 'plantillas')).archivos;
const copy = () => structuredClone(demo);
const fileOf = (files, name) => files.find((f) => f.archivo === name).contenido;

function withCore(fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-k-loader-'));
  const core = createNexusCore({ dataDir: dir, backupDir: path.join(dir, 'backups') });
  try {
    return fn(core, core.knowledgeLibraryService);
  } finally {
    core.shutdown();
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
const countPieces = (core) =>
  core.persistenceService.getReadDatabase().prepare('SELECT COUNT(*) AS n FROM knowledge_pieces').get().n;

test('cargador — v23 crea knowledge_pieces y reality_entries.details_json', () => {
  withCore((core) => {
    const db = core.persistenceService.getReadDatabase();
    assert.equal(core.persistenceService.getSchemaVersion(), 23);
    const column = db.prepare('PRAGMA table_info(reality_entries)').all().find((c) => c.name === 'details_json');
    assert.equal(column.dflt_value, "'{}'");
  });
});

test('cargador — carga la biblioteca demo y una segunda carga no cambia nada', () => {
  withCore((core, service) => {
    const first = service.loadLibrary({ library: 'conocimiento-demo', archivos: demo });
    assert.equal(first.ok, true, JSON.stringify(first.errores));
    assert.ok(first.nuevas > 130);
    const second = service.loadLibrary({ library: 'conocimiento-demo', archivos: demo });
    assert.equal(second.sin_cambios, first.nuevas);
    assert.equal(second.nuevas + second.nuevas_versiones + second.retiradas, 0);

    assert.equal(service.getPiece('receta.tacos_pollo').ingredientes.length, 5);
    assert.equal(service.getPiece('fuente.ficticio_demo').confianza, 'ficticio');
    assert.equal(service.getPiece('diccionario.magnitudes').tipo, 'diccionario');
    assert.equal(service.listPieces({ tipo: 'perfil_meta' }).length, 3);
    assert.deepEqual(service.listLibraries(), [{ library: 'conocimiento-demo', pieces: first.nuevas }]);
    assert.equal(service.getPiece('receta.no_existe'), null);
  });
});

test('cargador — con un error de validación no carga nada', () => {
  withCore((core, service) => {
    const files = copy();
    fileOf(files, 'nutricion.json').recetas[0].energia_kcal = 500;
    const result = service.loadLibrary({ library: 'conocimiento-demo', archivos: files });
    assert.equal(result.ok, false);
    assert.ok(result.errores.some((e) => e.regla === 'total_escrito'));
    assert.equal(countPieces(core), 0);
  });
});

test('cargador — cambiar el contenido sin subir la versión se rechaza y no se carga nada más', () => {
  withCore((core, service) => {
    service.loadLibrary({ library: 'conocimiento-demo', archivos: demo });
    const before = countPieces(core);
    const files = copy();
    const nutricion = fileOf(files, 'nutricion.json');
    nutricion.recetas[0].ingredientes[0].g = 150; // mismo número de versión
    nutricion.alimentos.push({ ...nutricion.alimentos[0], id: 'alimento.huevo_de_codorniz', nombre: 'Huevo de codorniz' });
    const result = service.loadLibrary({ library: 'conocimiento-demo', archivos: files });
    assert.equal(result.ok, false);
    assert.equal(result.errores[0].regla, 'contenido_sin_version');
    assert.equal(countPieces(core), before, 'todo o nada: el alimento nuevo tampoco entró');
    assert.equal(service.getPiece('receta.huevo_frijoles_tortilla').ingredientes[0].g, 100);
  });
});

test('cargador — una versión nueva conserva la anterior para los planes sellados', () => {
  withCore((core, service) => {
    service.loadLibrary({ library: 'conocimiento-demo', archivos: demo });
    const files = copy();
    const receta = fileOf(files, 'nutricion.json').recetas[0];
    receta.version = 2;
    receta.ingredientes[0].g = 150;
    const result = service.loadLibrary({ library: 'conocimiento-demo', archivos: files });
    assert.equal(result.ok, true, JSON.stringify(result.errores));
    assert.equal(result.nuevas_versiones, 1);
    assert.equal(service.getPiece('receta.huevo_frijoles_tortilla').ingredientes[0].g, 150);
    assert.equal(service.getPiece('receta.huevo_frijoles_tortilla', { version: 1 }).ingredientes[0].g, 100);

    receta.version = 1;
    const older = service.loadLibrary({ library: 'conocimiento-demo', archivos: files });
    assert.equal(older.errores[0].regla, 'version_menor');
  });
});

test('cargador — lo que desaparece de la carpeta se retira, no se borra', () => {
  withCore((core, service) => {
    service.loadLibrary({ library: 'conocimiento-demo', archivos: demo });
    const files = copy();
    const nutricion = fileOf(files, 'nutricion.json');
    nutricion.recetas = nutricion.recetas.filter((r) => r.id !== 'receta.tostadas_sardina');
    const result = service.loadLibrary({ library: 'conocimiento-demo', archivos: files });
    assert.equal(result.ok, true, JSON.stringify(result.errores));
    assert.equal(result.retiradas, 1);
    assert.equal(service.getPiece('receta.tostadas_sardina'), null);
    assert.equal(service.getPiece('receta.tostadas_sardina', { version: 1 }).nombre, 'Tostadas de sardina');
  });
});

test('cargador — un id no puede estar en dos bibliotecas, y lo ficticio no entra a datos reales', () => {
  withCore((core, service) => {
    service.loadLibrary({ library: 'conocimiento-demo', archivos: demo });
    const other = service.loadLibrary({ library: 'plantillas', archivos: plantillas });
    assert.equal(other.ok, false);
    assert.ok(other.errores.every((e) => e.regla === 'otra_biblioteca'));
  });
  withCore((core, service) => {
    const real = service.loadLibrary({ library: 'conocimiento-demo', archivos: demo, allowFictitious: false });
    assert.equal(real.errores[0].regla, 'ficticio_en_datos_reales');
    assert.equal(countPieces(core), 0);
  });
  assert.equal(isRealDataDir(path.join(repoRoot, 'data')), true);
  assert.equal(isRealDataDir(path.join(repoRoot, 'data', 'real')), true);
  assert.equal(isRealDataDir(path.join(repoRoot, 'data-demo40')), false);
});

test('cargador — comando npm conocimiento:cargar en una base temporal', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-k-cli-'));
  try {
    const env = { ...process.env, NEXUS_LUNAR_DATA_DIR: dir, NEXUS_LUNAR_BACKUP_DIR: path.join(dir, 'backups') };
    const script = path.join(repoRoot, 'scripts', 'cargar-conocimiento.js');
    const ok = spawnSync(process.execPath, [script, 'conocimiento-demo'], { cwd: repoRoot, env, encoding: 'utf8' });
    assert.equal(ok.status, 0, ok.stdout + ok.stderr);
    assert.match(ok.stdout, /✅ Nuevas: \d+/);
    const missing = spawnSync(process.execPath, [script], { cwd: repoRoot, env, encoding: 'utf8' });
    assert.equal(missing.status, 1);
    assert.match(missing.stdout, /Falta la carpeta/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
