import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { readKnowledgeFolder } from '../src/infrastructure/knowledge/library-files.js';
import { validateKnowledgeLibraries } from '../src/domain/knowledge/library-validator.js';

// Solo plantillas FICTICIAS del protocolo; las bibliotecas "rotas" son copias alteradas a propósito.
const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const templatesDir = path.join(repoRoot, 'docs', 'conocimiento', 'plantillas');
const base = readKnowledgeFolder(templatesDir);

function copy() {
  return structuredClone(base.archivos);
}
function fileOf(files, name) {
  return files.find((f) => f.archivo === name).contenido;
}
function rules(result) {
  return result.errores.map((e) => e.regla);
}
function errorFor(result, regla, pieza) {
  return result.errores.find((e) => e.regla === regla && (!pieza || e.pieza === pieza));
}
// H-38: el origen de los datos nunca bloquea; se avisa y cambia la etiqueta
function avisoFor(result, regla, pieza) {
  return result.avisos.find((e) => e.regla === regla && (!pieza || e.pieza === pieza));
}

test('validador — las plantillas de ejemplo pasan sin errores', () => {
  assert.deepEqual(base.erroresLectura, []);
  const result = validateKnowledgeLibraries(base.archivos);
  assert.deepEqual(result.errores, []);
  assert.equal(result.ok, true);
  assert.ok(result.resumen.piezas >= 50);
  assert.ok(result.avisos.some((a) => a.regla === 'por_verificar'));
});

test('validador — una receta con kcal escritas a mano es un error', () => {
  const files = copy();
  fileOf(files, 'nutricion.ejemplo.json').recetas[0].energia_kcal = 620;
  const result = validateKnowledgeLibraries(files);
  assert.equal(result.ok, false);
  assert.match(errorFor(result, 'total_escrito', 'receta.huevo_frijoles_tortilla').mensaje, /escrito a mano/);
});

test('validador — referencias rotas, cantidades inventadas, ids repetidos y prefijos equivocados', () => {
  const files = copy();
  const nutricion = fileOf(files, 'nutricion.ejemplo.json');
  nutricion.recetas[1].ingredientes[0].alimento = 'alimento.no_existe';
  nutricion.alimentos[0].aporta.vitamina_magica_g = 3;
  nutricion.alimentos.push({ ...nutricion.alimentos[1] });
  fileOf(files, 'ejercicio.ejemplo.json').ejercicios[0].id = 'sentadilla_sin_prefijo';

  const result = validateKnowledgeLibraries(files);
  assert.match(errorFor(result, 'referencia', 'receta.avena_platano').mensaje, /alimento\.no_existe/);
  assert.match(errorFor(result, 'magnitud', 'alimento.huevo_entero').mensaje, /vitamina_magica_g/);
  assert.ok(errorFor(result, 'id_repetido', 'alimento.pechuga_pollo_cruda'));
  assert.ok(errorFor(result, 'id', 'sentadilla_sin_prefijo'));
});

test('validador — "verificado" sin dos fuentes confiables con fecha solo avisa, no bloquea (H-38)', () => {
  const files = copy();
  const alimento = fileOf(files, 'nutricion.ejemplo.json').alimentos[0];
  alimento.estado = 'verificado';

  // una sola fuente
  let result = validateKnowledgeLibraries(files);
  assert.equal(result.ok, true);
  assert.ok(avisoFor(result, 'verificado_dos_fuentes', 'alimento.huevo_entero'));

  // dos fuentes, pero una es la ficticia: no cuenta
  delete alimento.fuente;
  alimento.fuentes = ['fuente.usda_fdc', 'fuente.ficticio_demo'];
  result = validateKnowledgeLibraries(files);
  assert.ok(avisoFor(result, 'verificado_dos_fuentes', 'alimento.huevo_entero'));

  // dos fuentes reales sin fecha de consulta
  alimento.fuentes = ['fuente.usda_fdc', 'fuente.smae'];
  result = validateKnowledgeLibraries(files);
  assert.equal(result.avisos.filter((a) => a.regla === 'verificado_fecha_consulta').length, 2);

  // dos fuentes reales con fecha: válido
  for (const fuente of fileOf(files, 'fuentes.ejemplo.json').fuentes) fuente.fecha_consulta = '2026-12-01';
  result = validateKnowledgeLibraries(files);
  assert.equal(result.ok, true, JSON.stringify(result.errores));
  assert.equal(result.avisos.some((a) => a.regla.startsWith('verificado_')), false);
});

test('validador — una fuente con confianza "ficticio" nunca cuenta para verificado', () => {
  const files = copy();
  fileOf(files, 'fuentes.ejemplo.json').fuentes.push(
    { id: 'fuente.otra_inventada', nombre: 'Inventada', confianza: 'ficticio', fecha_consulta: '2026-12-01' },
    { id: 'fuente.real_de_prueba', nombre: 'Real', confianza: 'consenso', fecha_consulta: '2026-12-01' }
  );
  const alimento = fileOf(files, 'nutricion.ejemplo.json').alimentos[0];
  alimento.estado = 'verificado';
  delete alimento.fuente;
  alimento.fuentes = ['fuente.real_de_prueba', 'fuente.otra_inventada'];
  assert.match(avisoFor(validateKnowledgeLibraries(files), 'verificado_dos_fuentes', 'alimento.huevo_entero').mensaje, /tiene 1/);
});

test('validador — zonas de carga con zona o nivel desconocidos', () => {
  const files = copy();
  const ejercicio = fileOf(files, 'ejercicio.ejemplo.json').ejercicios[0];
  ejercicio.zonas_carga = { rodilla: 'alta' };
  assert.equal(validateKnowledgeLibraries(files).ok, true);
  ejercicio.zonas_carga = { oreja: 'alta', hombro: 'muchisima' };
  const result = validateKnowledgeLibraries(files);
  assert.equal(result.errores.filter((e) => e.regla === 'zonas_carga').length, 2);
});

test('validador — una fila de tabla sin la columna de búsqueda es un error', () => {
  const files = copy();
  const tabla = fileOf(files, 'tablas.ejemplo.json').tablas.find((t) => t.id === 'tabla.factor_vida_diaria');
  delete tabla.filas[0].nivel_vida_diaria;
  assert.match(errorFor(validateKnowledgeLibraries(files), 'tabla_fila', 'tabla.factor_vida_diaria').mensaje, /nivel_vida_diaria/);
});

test('validador — un caso de prueba de fórmula que no cuadra es un error', () => {
  const files = copy();
  const formulas = fileOf(files, 'formulas.ejemplo.json').formulas;
  formulas.find((f) => f.id === 'formula.tmb_mifflin_st_jeor_v1').casos_prueba[0].esperado = 1500;
  formulas.find((f) => f.id === 'formula.series_por_grupo_v1').casos_prueba[0].esperado['musculo.pecho'] = 99;
  formulas.push({ ...formulas[0], id: 'formula.inventada_v1' });

  const result = validateKnowledgeLibraries(files);
  assert.match(errorFor(result, 'formula_caso', 'formula.tmb_mifflin_st_jeor_v1').mensaje, /esperaba 1500/);
  assert.ok(errorFor(result, 'formula_caso', 'formula.series_por_grupo_v1'));
  assert.ok(errorFor(result, 'formula_registro', 'formula.inventada_v1'));
});

test('validador — filas de tabla que chocan y falta del diccionario', () => {
  const files = copy();
  const tabla = fileOf(files, 'tablas.ejemplo.json').tablas.find((t) => t.id === 'tabla.proteina_g_por_kg');
  tabla.filas.push({ edad_min: 40, edad_max: 70, objetivo: 'ganar_musculo', min: 1.8, max: 2.0 });
  let result = validateKnowledgeLibraries(files);
  assert.match(errorFor(result, 'tabla_choque', 'tabla.proteina_g_por_kg').mensaje, /misma persona/);

  result = validateKnowledgeLibraries(files.filter((f) => f.archivo !== 'magnitudes.json'));
  assert.ok(errorFor(result, 'diccionario'));
});

test('validador — lectura de carpetas y comando npm con mensajes en español', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-conocimiento-'));
  try {
    for (const { archivo, contenido } of base.archivos) {
      fs.writeFileSync(path.join(tmp, archivo), JSON.stringify(contenido));
    }
    fs.writeFileSync(path.join(tmp, 'roto.json'), '{ "id": "biblioteca.rota", ');

    const leido = readKnowledgeFolder(tmp);
    assert.equal(leido.erroresLectura.length, 1);
    assert.match(leido.erroresLectura[0].mensaje, /No es JSON válido/);
    assert.match(readKnowledgeFolder(path.join(tmp, 'no-existe')).erroresLectura[0].mensaje, /no existe/);

    const script = path.join(repoRoot, 'scripts', 'validar-conocimiento.js');
    const ok = spawnSync(process.execPath, [script], { cwd: repoRoot, encoding: 'utf8' });
    assert.equal(ok.status, 0, ok.stdout + ok.stderr);
    assert.match(ok.stdout, /Sin errores/);

    const roto = spawnSync(process.execPath, [script, tmp], { cwd: repoRoot, encoding: 'utf8' });
    assert.equal(roto.status, 1);
    assert.match(roto.stdout, /❌ roto\.json: No es JSON válido/);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
