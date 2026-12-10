// Validador de bibliotecas de conocimiento externo
// (docs/conocimiento/PROTOCOLO_BIBLIOTECAS.md).
//
// Recibe el contenido YA LEÍDO de los archivos (la lectura vive en
// infrastructure/knowledge/library-files.js) y devuelve errores y avisos en
// español simple. Puro: no lee archivos, no usa reloj ni IA.

import { FORMULA_REGISTRY, metSesion, seriesPorGrupo, sumaComposicion } from './formulas.js';

export const PIECE_STATES = Object.freeze(['borrador', 'por_verificar', 'verificado', 'historico', 'descartado']);
// "propia": datos del autor (por ejemplo, de su trabajo) que no se pueden comprobar
// con fuentes públicas. Ningún nivel bloquea la carga: solo cambia la etiqueta (L-5).
export const CONFIDENCE_LEVELS = Object.freeze(['norma_oficial', 'consenso', 'estimacion', 'propia', 'ficticio']);
export const MIN_SOURCES_FOR_VERIFIED = 2;
export const FICTITIOUS_SOURCE_ID = 'fuente.ficticio_demo';
// Zonas del cuerpo que un ejercicio carga, para excluirlo si hay dolor o lesión.
export const LOAD_ZONES = Object.freeze(['rodilla', 'cadera', 'espalda_baja', 'hombro', 'codo', 'muneca', 'tobillo']);
export const LOAD_LEVELS = Object.freeze(['baja', 'media', 'alta']);

// tipo de pieza → prefijo obligatorio de su id
export const PIECE_PREFIXES = Object.freeze({
  alimento: 'alimento.',
  receta: 'receta.',
  semana_tipo: 'semana.',
  ejercicio: 'ejercicio.',
  musculo: 'musculo.',
  rutina: 'rutina.',
  rutina_semanal: 'rutina.',
  regla_progresion: 'regla.',
  tabla: 'tabla.',
  formula: 'formula.',
  perfil_meta: 'perfil.',
  fuente: 'fuente.',
  guia: 'guia.',
});

const COMPOSITION_TYPES = new Set(['receta', 'rutina', 'rutina_semanal', 'semana_tipo']);
const SOURCE_REQUIRED_TYPES = new Set(['alimento', 'tabla', 'formula']);
const REFERENCE_PATTERN = /^(alimento|receta|semana|ejercicio|musculo|rutina|regla|tabla|formula|perfil|fuente|guia)\.[a-z0-9_]+$/;
const FREE_TEXT_FIELDS = new Set(['id', 'nombre', 'notas', 'nota', 'descripcion', 'expresion_legible', 'implementacion', 'limitaciones', 'decision', 'decision_pendiente']);
const WRITTEN_TOTAL_KEYS = ['aporta', 'energia_kcal', 'proteina_g', 'carbohidratos_g', 'grasa_g', 'fibra_g', 'dinero_centavos', 'calories', 'kcal', 'macros'];
const TABLE_VALUE_KEYS = new Set(['min', 'max', 'valor', 'edad_min', 'edad_max', 'extra_por_hora_ejercicio_ml']);

function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function collectPieces(file, content, pieces, dictionaries) {
  if (isPlainObject(content) && Array.isArray(content.magnitudes)) {
    dictionaries.push({ file, content });
  }
  const walk = (node, parentKey) => {
    if (Array.isArray(node)) {
      node.forEach((item) => walk(item, parentKey));
      return;
    }
    if (!isPlainObject(node)) return;
    const isSource = parentKey === 'fuentes' && typeof node.id === 'string';
    if (typeof node.id === 'string' && (typeof node.tipo === 'string' || isSource)) {
      pieces.push({ file, piece: isSource ? { tipo: 'fuente', ...node } : node });
    }
    for (const [key, value] of Object.entries(node)) {
      if (key === 'magnitudes' || key === 'datos_personales_de_entrada') continue;
      walk(value, key);
    }
  };
  walk(content, null);
}

function collectReferences(node, path, out) {
  if (Array.isArray(node)) {
    node.forEach((item, i) => collectReferences(item, `${path}[${i}]`, out));
  } else if (isPlainObject(node)) {
    for (const [key, value] of Object.entries(node)) {
      if (FREE_TEXT_FIELDS.has(key)) continue;
      collectReferences(value, path ? `${path}.${key}` : key, out);
    }
  } else if (typeof node === 'string' && REFERENCE_PATTERN.test(node)) {
    out.push({ path, ref: node });
  }
}

function sourcesOf(piece) {
  const list = [];
  if (typeof piece.fuente === 'string') list.push(piece.fuente);
  if (Array.isArray(piece.fuentes)) list.push(...piece.fuentes.filter((f) => typeof f === 'string'));
  return [...new Set(list)];
}

function rangesOverlap(a, b) {
  const aMin = a.edad_min ?? Number.NEGATIVE_INFINITY;
  const aMax = a.edad_max ?? Number.POSITIVE_INFINITY;
  const bMin = b.edad_min ?? Number.NEGATIVE_INFINITY;
  const bMax = b.edad_max ?? Number.POSITIVE_INFINITY;
  return aMin <= bMax && bMin <= aMax;
}

function closeEnough(actual, expected, tolerance) {
  if (typeof expected === 'number') {
    return typeof actual === 'number' && Math.abs(actual - expected) <= tolerance;
  }
  if (isPlainObject(expected)) {
    return isPlainObject(actual) && Object.entries(expected).every(([k, v]) => closeEnough(actual[k], v, tolerance));
  }
  return actual === expected;
}

// Lista todas las piezas de los archivos ya leídos (las fuentes reciben tipo
// "fuente" y el diccionario de cantidades tipo "diccionario"). La usan el
// validador y el cargador a la base de datos.
/** Ids de otras piezas que nombra una pieza (ingredientes, músculos, fuentes…). */
export function referencedIds(piece) {
  const out = [];
  collectReferences(piece, '', out);
  return [...new Set(out.map((r) => r.ref))];
}

export function collectLibraryPieces(files = []) {
  const pieces = [];
  const dictionaries = [];
  for (const { archivo, contenido } of files) collectPieces(archivo, contenido, pieces, dictionaries);
  for (const { file, content } of dictionaries) {
    if (typeof content.id === 'string') pieces.push({ file, piece: { tipo: 'diccionario', ...content } });
  }
  return pieces.map(({ file, piece }) => ({ archivo: file, pieza: piece }));
}

/**
 * files: archivos de la biblioteca que se carga.
 * contexto: archivos de OTRAS bibliotecas ya cargadas; sirven para resolver
 * referencias y cantidades, pero no se revisan ni cuentan.
 */
export function validateKnowledgeLibraries(files = [], { contexto = [] } = {}) {
  const errores = [];
  const avisos = [];
  const error = (archivo, pieza, regla, mensaje) => errores.push({ archivo, pieza, regla, mensaje });
  const aviso = (archivo, pieza, regla, mensaje) => avisos.push({ archivo, pieza, regla, mensaje });

  const pieces = [];
  const dictionaries = [];
  for (const { archivo, contenido } of files) collectPieces(archivo, contenido, pieces, dictionaries);
  const contextPieces = [];
  const contextDictionaries = [];
  for (const { archivo, contenido } of contexto) collectPieces(archivo, contenido, contextPieces, contextDictionaries);

  // 1. Diccionario de magnitudes
  const magnitudes = new Set();
  const personalInputs = new Set();
  if (dictionaries.length === 0 && contextDictionaries.length === 0) {
    error(null, null, 'diccionario', 'Falta el diccionario de cantidades (magnitudes.json): sin él no se pueden revisar unidades.');
  }
  for (const { content } of [...dictionaries, ...contextDictionaries]) {
    content.magnitudes.forEach((m) => magnitudes.add(m.id));
    (content.datos_personales_de_entrada ?? []).forEach((d) => personalInputs.add(d.id));
  }

  // 2. Ids únicos y con el prefijo de su tipo
  const byId = new Map();
  for (const { file, piece } of pieces) {
    const prefix = PIECE_PREFIXES[piece.tipo];
    if (!prefix) {
      error(file, piece.id, 'tipo', `Tipo desconocido "${piece.tipo}". Tipos permitidos: ${Object.keys(PIECE_PREFIXES).join(', ')}.`);
    } else if (!piece.id.startsWith(prefix)) {
      error(file, piece.id, 'id', `El id debe empezar con "${prefix}" porque es de tipo ${piece.tipo}.`);
    }
    if (byId.has(piece.id)) {
      error(file, piece.id, 'id_repetido', `El id está repetido (también aparece en ${byId.get(piece.id).file}).`);
    } else {
      byId.set(piece.id, { file, piece });
    }
  }
  const contextById = new Map(contextPieces.map(({ piece }) => [piece.id, piece]));
  for (const { file, piece } of pieces) {
    if (contextById.has(piece.id)) {
      error(file, piece.id, 'otra_biblioteca', 'Este id ya existe en otra biblioteca cargada; usa otro id.');
    }
  }
  const get = (id) => byId.get(id)?.piece ?? contextById.get(id);
  // Una fuente es ficticia si es la de demo o si su ficha dice confianza "ficticio".
  const isFictitious = (fuenteId) => fuenteId === FICTITIOUS_SOURCE_ID || get(fuenteId)?.confianza === 'ficticio';
  const fictitiousPieces = [];

  const stateCount = {};
  const typeCount = {};

  for (const { file, piece } of pieces) {
    const { id, tipo } = piece;
    typeCount[tipo] = (typeCount[tipo] ?? 0) + 1;

    // 3. Sobre: versión, estado, confianza, fuente
    if (tipo !== 'fuente') {
      if (!Number.isInteger(piece.version) || piece.version < 1) {
        error(file, id, 'version', 'Falta "version" (número entero desde 1).');
      }
      if (!PIECE_STATES.includes(piece.estado)) {
        const what = piece.estado === undefined ? 'Falta "estado"; debe ser' : '"estado" debe ser';
        error(file, id, 'estado', `${what} uno de: ${PIECE_STATES.join(', ')}.`);
      } else {
        stateCount[piece.estado] = (stateCount[piece.estado] ?? 0) + 1;
      }
    }
    if (piece.confianza !== undefined && !CONFIDENCE_LEVELS.includes(piece.confianza)) {
      error(file, id, 'confianza', `"confianza" debe ser uno de: ${CONFIDENCE_LEVELS.join(', ')}.`);
    }
    // Origen de los datos: nunca bloquea, solo avisa y cambia la etiqueta (H-38, L-5)
    if (SOURCE_REQUIRED_TYPES.has(tipo) && sourcesOf(piece).length === 0) {
      aviso(file, id, 'fuente', 'No dice de dónde salen sus cifras; la biblioteca se etiqueta "En construcción".');
    }

    // 4. Verificado = al menos 2 fuentes reales con fecha de consulta (si no, se avisa)
    if (piece.estado === 'verificado') {
      const real = sourcesOf(piece).filter((f) => !isFictitious(f));
      if (real.length < MIN_SOURCES_FOR_VERIFIED) {
        aviso(file, id, 'verificado_dos_fuentes', `Dice "verificado" pero tiene ${real.length} fuente(s) confiable(s); para contar como verificada necesita ${MIN_SOURCES_FOR_VERIFIED}.`);
      }
      for (const fuenteId of real) {
        const fuente = get(fuenteId);
        if (fuente && !fuente.fecha_consulta) {
          aviso(file, id, 'verificado_fecha_consulta', `Dice "verificado" pero la fuente ${fuenteId} no tiene fecha de consulta.`);
        }
      }
    }

    // 5. Referencias a otras piezas
    const refs = [];
    collectReferences(piece, '', refs);
    for (const { path, ref } of refs) {
      if (!byId.has(ref) && !contextById.has(ref)) error(file, id, 'referencia', `En "${path}" nombra ${ref}, que no existe.`);
    }

    // 6. Cantidades del diccionario
    for (const block of ['aporta', 'consume']) {
      if (!isPlainObject(piece[block])) continue;
      for (const key of Object.keys(piece[block])) {
        if (magnitudes.size > 0 && !magnitudes.has(key)) {
          error(file, id, 'magnitud', `"${block}.${key}" no está en el diccionario de cantidades.`);
        }
      }
    }
    for (const listName of ['objetivos', 'limites']) {
      for (const item of piece[listName] ?? []) {
        const allowed = magnitudes.has(item.magnitud) || (listName === 'limites' && personalInputs.has(item.magnitud));
        if (magnitudes.size > 0 && !allowed) {
          error(file, id, 'magnitud', `En "${listName}" usa la cantidad "${item.magnitud}", que no está en el diccionario.`);
        }
      }
    }
    if (piece.salida?.magnitud && magnitudes.size > 0 && !magnitudes.has(piece.salida.magnitud)) {
      error(file, id, 'magnitud', `La salida usa la cantidad "${piece.salida.magnitud}", que no está en el diccionario.`);
    }

    // 7. Composiciones: nunca totales escritos a mano
    if (COMPOSITION_TYPES.has(tipo)) {
      for (const key of WRITTEN_TOTAL_KEYS) {
        if (piece[key] !== undefined) {
          error(file, id, 'total_escrito', `Trae "${key}" escrito a mano; las composiciones calculan sus totales desde sus partes.`);
        }
      }
      if (piece.consume?.energia_kcal !== undefined) {
        error(file, id, 'total_escrito', 'Trae "consume.energia_kcal" escrito a mano; el gasto lo calcula la fórmula de MET.');
      }
    }
    if (tipo === 'receta') {
      if (!Array.isArray(piece.ingredientes) || piece.ingredientes.length === 0) {
        error(file, id, 'ingredientes', 'La receta no tiene ingredientes.');
      } else {
        piece.ingredientes.forEach((ing, i) => {
          if (typeof ing?.g !== 'number' || !(ing.g > 0)) error(file, id, 'ingredientes', `El ingrediente ${i + 1} necesita "g" mayor a 0.`);
        });
      }
    }
    if (piece.zonas_carga !== undefined) {
      if (!isPlainObject(piece.zonas_carga)) {
        error(file, id, 'zonas_carga', '"zonas_carga" debe ser un objeto como {"rodilla": "alta"}.');
      } else {
        for (const [zona, nivel] of Object.entries(piece.zonas_carga)) {
          if (!LOAD_ZONES.includes(zona)) {
            error(file, id, 'zonas_carga', `Zona "${zona}" desconocida. Zonas permitidas: ${LOAD_ZONES.join(', ')}.`);
          }
          if (!LOAD_LEVELS.includes(nivel)) {
            error(file, id, 'zonas_carga', `La carga de "${zona}" debe ser: ${LOAD_LEVELS.join(', ')}.`);
          }
        }
      }
    }
    if (tipo === 'alimento' && piece.por !== '100_g' && piece.por !== '100_ml') {
      error(file, id, 'unidad', 'Los alimentos se describen "por": "100_g" o "100_ml".');
    }

    // 8. Tablas: filas sin choques y con min ≤ max
    if (tipo === 'tabla' && Array.isArray(piece.filas)) {
      // Columnas de búsqueda: las de "busca_por" (edad_anios se busca con edad_min/edad_max).
      const lookupKeys = Array.isArray(piece.busca_por) ? piece.busca_por.filter((k) => k !== 'edad_anios') : null;
      const keyOf = (fila) =>
        JSON.stringify(
          (lookupKeys ?? Object.keys(fila).filter((k) => !TABLE_VALUE_KEYS.has(k))).slice().sort().map((k) => [k, fila[k]])
        );
      piece.filas.forEach((fila, i) => {
        for (const k of lookupKeys ?? []) {
          if (fila[k] === undefined) error(file, id, 'tabla_fila', `La fila ${i + 1} no dice "${k}", que la tabla usa para buscar.`);
        }
        if (typeof fila.min === 'number' && typeof fila.max === 'number' && fila.min > fila.max) {
          error(file, id, 'tabla_rango', `La fila ${i + 1} tiene "min" mayor que "max".`);
        }
        for (let j = 0; j < i; j += 1) {
          const otra = piece.filas[j];
          if (keyOf(fila) === keyOf(otra) && rangesOverlap(fila, otra)) {
            error(file, id, 'tabla_choque', `Las filas ${j + 1} y ${i + 1} aplican a la misma persona: el motor no sabría cuál usar.`);
          }
        }
      });
      if (piece.categoria === 'clinica' && !piece.revision_profesional) {
        aviso(file, id, 'clinica', 'Tabla clínica sin revisión profesional: no alimentará el plan (decisión D-5).');
      }
    }

    // 9. Fórmulas: registradas y con casos de prueba que pasan
    if (tipo === 'formula') {
      const fn = FORMULA_REGISTRY[id];
      if (!fn) {
        error(file, id, 'formula_registro', 'Esta fórmula no existe en el registro de código (src/domain/knowledge/formulas.js).');
      } else {
        const declared = typeof piece.implementacion === 'string' ? piece.implementacion.split('#')[1] : null;
        if (declared !== fn.name) {
          error(file, id, 'formula_implementacion', `"implementacion" debe terminar en #${fn.name}.`);
        }
        const casos = Array.isArray(piece.casos_prueba) ? piece.casos_prueba : [];
        if (casos.length === 0) error(file, id, 'formula_casos', 'La fórmula no tiene casos de prueba.');
        casos.forEach((caso, i) => {
          try {
            const actual = runCase(id, caso.entradas ?? {}, get);
            if (!closeEnough(actual, caso.esperado, caso.tolerancia ?? 1e-9)) {
              error(file, id, 'formula_caso', `El caso de prueba ${i + 1} esperaba ${JSON.stringify(caso.esperado)} y dio ${JSON.stringify(actual)}.`);
            }
          } catch (err) {
            error(file, id, 'formula_caso', `El caso de prueba ${i + 1} no se pudo calcular: ${err.message}`);
          }
        });
      }
      if (piece.decision_pendiente) aviso(file, id, 'decision', `Tiene una decisión pendiente: ${piece.decision_pendiente}.`);
    }

    // 10. Avisos de confianza
    if (tipo !== 'fuente' && sourcesOf(piece).some(isFictitious)) fictitiousPieces.push(id);
  }

  if (fictitiousPieces.length > 0) {
    const ejemplos = fictitiousPieces.slice(0, 3).join(', ');
    const resto = fictitiousPieces.length > 3 ? ` y ${fictitiousPieces.length - 3} más` : '';
    aviso(null, null, 'ficticio', `${fictitiousPieces.length} piezas usan una fuente ficticia (${ejemplos}${resto}): la biblioteca se etiqueta "Ficticia".`);
  }

  const porVerificar = (stateCount.por_verificar ?? 0) + (stateCount.borrador ?? 0);
  if (porVerificar > 0) {
    aviso(null, null, 'por_verificar', `${porVerificar} piezas están en borrador o por verificar: se usan, pero el resultado lo indicará (decisión D-4).`);
  }

  return {
    ok: errores.length === 0,
    errores,
    avisos,
    resumen: { archivos: files.length, piezas: pieces.length, por_tipo: typeCount, por_estado: stateCount },
  };
}

// Ejecuta un caso de prueba; si sus entradas nombran piezas, las resuelve.
function runCase(formulaId, entradas, get) {
  const fn = FORMULA_REGISTRY[formulaId];
  if (formulaId === 'formula.suma_composicion_v1' && typeof entradas.receta === 'string') {
    const receta = get(entradas.receta);
    if (!receta) throw new Error(`no existe ${entradas.receta}`);
    const alimentos = new Map();
    for (const ing of receta.ingredientes ?? []) {
      const alimento = get(ing.alimento);
      if (alimento) alimentos.set(ing.alimento, alimento);
    }
    return sumaComposicion({ ingredientes: receta.ingredientes, alimentos });
  }
  if (formulaId === 'formula.series_por_grupo_v1' && typeof entradas.rutina_semanal === 'string') {
    const semana = get(entradas.rutina_semanal);
    if (!semana) throw new Error(`no existe ${entradas.rutina_semanal}`);
    const sesiones = (semana.sesiones ?? []).map((s) => get(s.rutina) ?? { bloques: [] });
    const ejercicios = new Map();
    for (const sesion of sesiones) {
      for (const bloque of sesion.bloques ?? []) {
        const ejercicio = get(bloque.ejercicio);
        if (ejercicio) ejercicios.set(bloque.ejercicio, ejercicio);
      }
    }
    return seriesPorGrupo({ sesiones, ejercicios });
  }
  if (formulaId === 'formula.met_sesion_v1' && typeof entradas.rutina === 'string') {
    const rutina = get(entradas.rutina);
    if (!rutina) throw new Error(`no existe ${entradas.rutina}`);
    const ejercicios = new Map();
    for (const bloque of rutina.bloques ?? []) {
      const ejercicio = get(bloque.ejercicio);
      if (ejercicio) ejercicios.set(bloque.ejercicio, ejercicio);
    }
    return metSesion({ bloques: rutina.bloques, ejercicios });
  }
  return fn(entradas);
}
