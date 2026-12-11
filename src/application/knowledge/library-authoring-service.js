// Crear bibliotecas desde cero y llenarlas desde la app (L-2, L-3).
//
// Una biblioteca tiene dos partes:
// - "Datos para Nexus": piezas con unidades (alimentos, recetas, ejercicios) que el
//   motor determinista usa para armar la semana. Se revisan con el mismo validador
//   que las bibliotecas por archivo: si algo no cuadra, no se guarda nada.
// - "Contenido para ti": textos, listas, enlaces, imágenes, videos u otros archivos
//   que explican o enseñan; se pueden relacionar con un dato (por ejemplo, el video
//   de cómo hacer un ejercicio).

import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { ERROR_CODES, NexusError } from '../../shared/errors.js';
import { CONFIDENCE_LEVELS, LOAD_LEVELS, LOAD_ZONES, PIECE_PREFIXES, PIECE_STATES } from '../../domain/knowledge/library-validator.js';
import { MEDIA_RULES, MIME_BY_EXT, normalizeSpaces, resolveLibraryArea, slugify } from '../../domain/knowledge/library-catalog.js';
import { piecesToFiles } from './library-catalog-service.js';

const MEAL_MOMENTS = ['desayuno', 'colacion_am', 'comida', 'colacion_pm', 'cena'];
const LEVELS = ['principiante', 'intermedio', 'avanzado'];
const AUTHOR_STATES = ['borrador', 'por_verificar', 'verificado'];

function bad(message, field = null) {
  return new NexusError(ERROR_CODES.VALIDATION_ERROR, message, field ? { field } : {});
}

function num(value, field, { min = 0, required = true } = {}) {
  if (value === undefined || value === null || value === '') {
    if (required) throw bad(`Falta "${field}".`, field);
    return null;
  }
  const n = Number(value);
  if (!Number.isFinite(n) || n < min) throw bad(`"${field}" debe ser un número mayor o igual a ${min}.`, field);
  return n;
}

function text(value, field, { required = true, max = 200 } = {}) {
  const t = String(value ?? '').trim();
  if (!t && required) throw bad(`Falta "${field}".`, field);
  if (t.length > max) throw bad(`"${field}" es demasiado largo (máximo ${max} caracteres).`, field);
  return t;
}

function idPart(name) {
  return slugify(name).replace(/-/g, '_').slice(0, 60) || 'dato';
}

export function createLibraryAuthoringService({
  persistenceService,
  libraryCatalogService: catalog,
  knowledgeLibraryService,
  knowledgePiecesRepository: piecesRepo,
  transactionService,
  fileStorageService,
  clock,
  baseDictionary = null,
  auditService = null,
}) {
  const db = () => persistenceService.getDatabase();

  function getRow(id) {
    const row = db().prepare('SELECT * FROM knowledge_libraries WHERE id = ?').get(id);
    if (!row) throw new NexusError(ERROR_CODES.NOT_FOUND, `Biblioteca no encontrada: ${id}`, { entity: 'KnowledgeLibrary' });
    return row;
  }

  const allCurrent = () => piecesRepo.listCurrent({});
  const hasDictionary = (exceptSlug = null) => allCurrent().some((r) => r.content.tipo === 'diccionario' && r.library !== exceptSlug);

  function contextFor(slug) {
    const files = [];
    const rest = [];
    for (const r of allCurrent().filter((x) => x.library !== slug)) {
      if (r.content.tipo === 'diccionario') {
        const { tipo, ...dict } = r.content;
        files.push({ archivo: `⟨${r.library}⟩/${r.source_file}`, contenido: dict });
      } else rest.push(r.content);
    }
    if (rest.length) files.push({ archivo: '⟨otras bibliotecas⟩', contenido: { piezas: rest } });
    return files;
  }

  // Vuelve a cargar la biblioteca con un cambio; si algo no cuadra no cambia nada.
  function reload(row, mutateFiles) {
    const slug = row.slug;
    const files = piecesToFiles(piecesRepo.listCurrent({ library: slug }));
    mutateFiles(files);
    if (!files.some((f) => Array.isArray(f.contenido?.magnitudes)) && !hasDictionary(slug)) {
      if (!baseDictionary) throw bad('No hay diccionario de cantidades disponible para revisar unidades.');
      files.push({ archivo: 'magnitudes.json', contenido: baseDictionary });
    }
    const report = knowledgeLibraryService.loadLibrary({ library: slug, archivos: files, contexto: contextFor(slug) });
    if (report.ok) db().prepare('UPDATE knowledge_libraries SET updated_at = ?, version = version + 1 WHERE id = ?').run(clock.nowIso(), row.id);
    return report;
  }

  function uniqueId(prefix, name) {
    const base = `${prefix}${idPart(name)}`;
    let id = base;
    for (let i = 2; piecesRepo.findCurrent(id) || piecesRepo.findVersion(id, 1); i += 1) id = `${base}_${i}`;
    return id;
  }

  function ownFuente(row) {
    return piecesRepo.listCurrent({ library: row.slug }).find((r) => r.content.tipo === 'fuente')?.piece_id ?? null;
  }

  function resolveFuente(row, requested) {
    if (requested) {
      const exists = piecesRepo.findCurrent(requested);
      if (!exists || exists.content.tipo !== 'fuente') throw bad(`La fuente ${requested} no existe.`, 'fuente');
      return requested;
    }
    return ownFuente(row);
  }

  function buildPiece(row, tipo, d) {
    // O-40: cualquier otro tipo (perfil de meta, semana de rutinas, regla…) como JSON.
    // La revisión de la biblioteca decide si es válido; nada inválido se guarda.
    if (tipo === 'avanzado') {
      let piece;
      try {
        piece = JSON.parse(String(d.json ?? ''));
      } catch (err) {
        throw bad(`El JSON no se puede leer: ${err.message}`, 'json');
      }
      if (!piece || typeof piece !== 'object' || Array.isArray(piece)) throw bad('Escribe un solo dato como objeto JSON { ... }.', 'json');
      if (typeof piece.tipo !== 'string' || !piece.tipo) throw bad('El dato necesita "tipo".', 'json');
      if (piece.tipo === 'formula') throw bad('Las fórmulas necesitan código de Nexus: se crean con el equipo técnico. Desde aquí puedes editar su texto y sus casos de prueba.', 'json');
      text(piece.nombre, 'nombre', { max: 120 });
      return { ...piece, id: piece.id || uniqueId(PIECE_PREFIXES[piece.tipo] ?? `${piece.tipo}.`, piece.nombre), version: Number.isInteger(piece.version) ? piece.version : 1 };
    }
    const nombre = text(d.nombre, 'nombre', { max: 120 });
    const estado = AUTHOR_STATES.includes(d.estado) ? d.estado : 'borrador';
    const fuente = resolveFuente(row, d.fuente || null);
    const base = { tipo, nombre, version: 1, estado, ...(fuente ? { fuente } : {}) };
    if (d.notas) base.notas = text(d.notas, 'notas', { required: false, max: 1000 });

    if (tipo === 'alimento') {
      const por = d.por === '100_ml' ? '100_ml' : '100_g';
      const aporta = {
        energia_kcal: num(d.energia_kcal, 'energia_kcal'),
        proteina_g: num(d.proteina_g, 'proteina_g'),
        carbohidratos_g: num(d.carbohidratos_g, 'carbohidratos_g'),
        grasa_g: num(d.grasa_g, 'grasa_g'),
      };
      const fibra = num(d.fibra_g, 'fibra_g', { required: false });
      if (fibra !== null) aporta.fibra_g = fibra;
      const piece = { id: uniqueId('alimento.', nombre), ...base, por, aporta };
      const precio = num(d.precio_por_kg, 'precio_por_kg', { required: false });
      if (precio !== null) piece.precio_referencia = { dinero_centavos_por_kg: Math.round(precio * 100), ...(fuente ? { fuente } : {}) };
      const gpp = num(d.gramos_por_pieza, 'gramos_por_pieza', { required: false, min: 1 });
      if (gpp !== null) piece.gramos_por_pieza = gpp;
      const dias = num(d.dias_refrigerador, 'dias_refrigerador', { required: false });
      if (dias !== null) piece.dias_refrigerador = dias;
      return piece;
    }

    if (tipo === 'receta') {
      const momento = (Array.isArray(d.momento) ? d.momento : [d.momento]).filter((m) => MEAL_MOMENTS.includes(m));
      if (momento.length === 0) throw bad(`Elige al menos un momento: ${MEAL_MOMENTS.join(', ')}.`, 'momento');
      const ingredientes = (d.ingredientes ?? [])
        .filter((i) => i && i.alimento)
        .map((i) => ({ alimento: String(i.alimento), g: num(i.g, 'g de un ingrediente', { min: 0.1 }) }));
      if (ingredientes.length === 0) throw bad('La receta necesita al menos un ingrediente con sus gramos.', 'ingredientes');
      const { fuente: _omit, ...withoutSource } = base; // las recetas calculan sus cifras de sus ingredientes
      return {
        id: uniqueId('receta.', nombre),
        ...withoutSource,
        momento,
        porciones: num(d.porciones ?? 1, 'porciones', { min: 1 }),
        porcion_escalable: { min: 0.75, max: 1.5 },
        ingredientes,
        consume: { tiempo_min: { activo: num(d.tiempo_activo ?? 0, 'tiempo_activo'), pasivo: num(d.tiempo_pasivo ?? 0, 'tiempo_pasivo') } },
        dias_refrigerador: num(d.dias_refrigerador ?? 0, 'dias_refrigerador'),
        apta_preparar_domingo: Boolean(d.apta_preparar_domingo),
      };
    }

    if (tipo === 'ejercicio') {
      const principales = (d.musculos_principales ?? []).filter(Boolean).map(String);
      if (principales.length === 0) throw bad('Elige al menos un músculo principal.', 'musculos_principales');
      const zonas = {};
      for (const [zona, nivel] of Object.entries(d.zonas_carga ?? {})) {
        if (!nivel) continue;
        if (!LOAD_ZONES.includes(zona) || !LOAD_LEVELS.includes(nivel)) throw bad(`Zona o nivel de carga no válido: ${zona} ${nivel}.`, 'zonas_carga');
        zonas[zona] = nivel;
      }
      const met = num(d.met, 'met', { min: 1 });
      return {
        id: uniqueId('ejercicio.', nombre),
        ...base,
        patron: text(d.patron, 'patron', { required: false, max: 40 }) || 'general',
        musculos_principales: principales,
        musculos_complementarios: (d.musculos_complementarios ?? []).filter(Boolean).map(String),
        equipo: String(d.equipo ?? '').split(',').map((x) => x.trim()).filter(Boolean),
        nivel: LEVELS.includes(d.nivel) ? d.nivel : 'principiante',
        met: { valor: met, ...(fuente ? { fuente } : {}), estado },
        zonas_carga: zonas,
        se_mide_en: ['repeticiones'],
      };
    }
    // O-40: rutina (sesión con ejercicios de tus bibliotecas)
    if (tipo === 'rutina') {
      const bloques = (d.bloques ?? [])
        .filter((b) => b && b.ejercicio)
        .map((b) => {
          const bloque = { ejercicio: String(b.ejercicio), series: num(b.series, 'series', { min: 1 }) };
          if (b.segundos) bloque.segundos = String(b.segundos);
          else bloque.repeticiones = text(b.repeticiones || '8-12', 'repeticiones', { max: 20 });
          bloque.descanso_s = num(b.descanso_s ?? 90, 'descanso_s');
          return bloque;
        });
      if (bloques.length === 0) throw bad('La rutina necesita al menos un ejercicio con sus series.', 'bloques');
      const { fuente: _f, ...sinFuente } = base;
      return {
        id: uniqueId('rutina.', nombre),
        ...sinFuente,
        bloques,
        consume: { tiempo_min: num(d.tiempo_min ?? 60, 'tiempo_min', { min: 5 }), fatiga_1a5: num(d.fatiga_1a5 ?? 3, 'fatiga_1a5', { min: 1 }) },
      };
    }

    // O-40: tabla (filas pegadas como CSV con encabezado)
    if (tipo === 'tabla') {
      const lines = String(d.filas_csv ?? '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      if (lines.length < 2) throw bad('Pega la tabla como CSV: una línea de encabezado y al menos una fila.', 'filas_csv');
      const head = lines[0].split(',').map((h) => h.trim());
      if (head.some((h) => !/^[a-z0-9_]+$/.test(h))) throw bad('Los encabezados van en minúsculas, sin espacios ni acentos (ej. edad_min, objetivo, min).', 'filas_csv');
      const filas = lines.slice(1).map((l, i) => {
        const cells = l.split(',').map((c) => c.trim());
        if (cells.length !== head.length) throw bad(`La fila ${i + 2} tiene ${cells.length} columnas y el encabezado ${head.length}.`, 'filas_csv');
        return Object.fromEntries(head.map((h, j) => [h, cells[j] !== '' && Number.isFinite(Number(cells[j])) ? Number(cells[j]) : cells[j]]));
      });
      return {
        id: uniqueId('tabla.', nombre),
        ...base,
        unidad_valor: text(d.unidad_valor, 'unidad_valor', { max: 40 }),
        busca_por: String(d.busca_por ?? '').split(',').map((x) => x.trim()).filter(Boolean),
        si_no_hay_fila: 'sin_datos',
        filas,
      };
    }

    throw bad('Desde la app se pueden crear alimentos, recetas, ejercicios, rutinas y tablas; lo demás como dato avanzado (JSON) o importando un archivo.', 'tipo');
  }

  return {
    // Reglas visibles en la app: qué puede tener una biblioteca (L-3)
    rules() {
      const dict = allCurrent().find((r) => r.content.tipo === 'diccionario')?.content ?? baseDictionary ?? { magnitudes: [] };
      return {
        datos: [
          { tipo: 'alimento', para_que: 'Arma el menú y la lista de compras.', pide: 'Nombre; por cada 100 g o 100 ml: kcal, proteína, carbohidratos y grasa (g); fibra, precio por kg y gramos por pieza son opcionales.' },
          { tipo: 'receta', para_que: 'Opciones del menú en cada momento del día.', pide: 'Nombre, momento (desayuno, colación, comida, cena), ingredientes de tus bibliotecas con sus gramos y minutos de preparación. Sus kcal se calculan solas de sus ingredientes: nunca se escriben a mano.' },
          { tipo: 'ejercicio', para_que: 'Rutinas, series por músculo y kcal de cada sesión.', pide: 'Nombre, músculos principales, MET (intensidad: 3 caminar, 5 pesas moderadas, 8 correr) y zonas del cuerpo que carga (para cambiarlo si te duele algo).' },
          { tipo: 'rutina', para_que: 'Una sesión de entrenamiento que Nexus pone en tu semana.', pide: 'Nombre, ejercicios de tus bibliotecas con sus series y repeticiones (o segundos), descanso, minutos y fatiga (1 a 5).' },
          { tipo: 'tabla', para_que: 'Valores que Nexus busca según tus datos (proteína por kg, series por músculo…).', pide: 'Nombre, unidad del valor, columnas por las que se busca y las filas pegadas como CSV con encabezado.' },
          { tipo: 'avanzado', para_que: 'Perfiles de meta, semanas de rutinas, reglas y otros datos.', pide: 'El dato completo en JSON. Si algo no cuadra no se guarda y Nexus dice por qué. Las fórmulas necesitan código y se crean con el equipo técnico.' },
        ],
        unidades: dict.magnitudes.map((m) => ({ id: m.id, nombre: m.nombre, unidad: m.unidad })),
        estados: { borrador: 'Lo estás armando.', por_verificar: 'Completo, falta revisarlo con fuentes.', verificado: 'Revisado con al menos dos fuentes confiables con fecha.' },
        origen: [
          { id: 'propia', texto: 'Datos propios', explica: 'Tuyos o de tu trabajo; no se pueden comprobar con fuentes públicas.' },
          { id: 'estimacion', texto: 'Estimación', explica: 'Un cálculo aproximado.' },
          { id: 'consenso', texto: 'Consenso', explica: 'Lo que dicen varias fuentes serias.' },
          { id: 'norma_oficial', texto: 'Norma oficial', explica: 'Una norma o tabla oficial.' },
          { id: 'ficticio', texto: 'Ficticio', explica: 'Inventado para probar.' },
        ],
        contenido: [
          { tipo: 'TEXT', texto: 'Texto', explica: 'Explicar un proceso o dar indicaciones.' },
          { tipo: 'LIST', texto: 'Lista', explica: 'Un elemento por renglón (pasos, materiales, consejos).' },
          { tipo: 'LINK', texto: 'Enlace', explica: 'Una dirección web (https://…).' },
          ...Object.entries(MEDIA_RULES).map(([k, r]) => ({ tipo: 'MEDIA', medio: k, texto: k[0].toUpperCase() + k.slice(1), explica: `${r.exts.join(', ')} · hasta ${r.maxMb} MB` })),
        ],
        no_bloquea: 'El origen de los datos nunca impide guardar ni importar: se muestra como etiqueta (Ficticia, Datos propios, En construcción, Verificada).',
        se_rechaza: 'Lo que no cuadra (unidades desconocidas, ingredientes que no existen, números negativos) no se guarda, y Nexus dice por qué.',
        momentos: MEAL_MOMENTS,
        zonas: LOAD_ZONES,
        niveles_carga: LOAD_LEVELS,
        confianza: CONFIDENCE_LEVELS,
        estados_permitidos: AUTHOR_STATES.filter((s) => PIECE_STATES.includes(s)),
      };
    },

    // Datos disponibles en todas las bibliotecas (para elegir ingredientes, músculos y fuentes)
    choices(tipo) {
      return allCurrent()
        .filter((r) => r.content.tipo === tipo)
        .map((r) => ({ id: r.piece_id, nombre: r.content.nombre ?? r.piece_id, biblioteca: r.library, confianza: r.content.confianza ?? null }))
        .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
    },

    createLibrary({ nombre, descripcion = '', area = null, espacios = [], confianza = null, fuenteNombre = '', fuenteEnlace = '' } = {}) {
      const name = text(nombre, 'nombre', { max: 80 });
      // R3: el área sale de una lista cerrada; sin área, la del espacio desde donde se creó
      const decision = resolveLibraryArea({ area, espacios: normalizeSpaces(espacios) });
      if (decision.error) throw bad(decision.error, 'area');
      let slug = slugify(name);
      for (let i = 2; db().prepare('SELECT 1 FROM knowledge_libraries WHERE slug = ?').get(slug) || piecesRepo.listCurrent({ library: slug }).length; i += 1) {
        slug = `${slugify(name).slice(0, 44)}-${i}`;
      }
      if (confianza !== null && confianza !== '' && !CONFIDENCE_LEVELS.includes(confianza)) throw bad('Origen de los datos no válido.', 'confianza');
      const now = clock.nowIso();
      const id = `lib_${slug}`;
      let report = null;
      transactionService.executeAtomicOperation(() => {
        db().prepare(`
          INSERT INTO knowledge_libraries (id, name, description, category, version, status, created_at, updated_at, slug, spaces_json, origin)
          VALUES (?, ?, ?, 'datos', 1, 'ACTIVE', ?, ?, ?, ?, 'creada')
        `).run(id, name, text(descripcion, 'descripcion', { required: false, max: 300 }), now, now, slug, JSON.stringify([decision.area]));
        if (confianza) {
          const fuente = {
            id: `fuente.${idPart(slug)}`,
            nombre: text(fuenteNombre, 'fuenteNombre', { required: false, max: 160 }) || name,
            confianza,
            enlace: String(fuenteEnlace || '').trim() || null,
            fecha_consulta: now.slice(0, 10),
          };
          report = reload({ id, slug }, (files) => files.push({ archivo: 'fuentes.json', contenido: { fuentes: [fuente] } }));
          if (!report.ok) throw bad(report.errores[0]?.mensaje ?? 'No se pudo crear la fuente.');
        }
      });
      auditService?.recordOperation?.({ operation_type: 'knowledge.library.create', entity_type: 'KnowledgeLibrary', entity_id: id, source_id: 'USER_UI', outcome: 'SUCCESS', reason: `Biblioteca creada: ${name}` });
      return catalog.describe(id);
    },

    // Agrega un dato; si no pasa la revisión, no se guarda nada y se dice por qué.
    addPiece(libraryId, { tipo, datos = {} } = {}) {
      const row = getRow(libraryId);
      if (!row.slug) {
        db().prepare('UPDATE knowledge_libraries SET slug = ? WHERE id = ?').run(slugify(row.name) + '-' + randomUUID().slice(0, 6), row.id);
        row.slug = db().prepare('SELECT slug FROM knowledge_libraries WHERE id = ?').get(row.id).slug;
      }
      const piece = buildPiece(row, tipo, datos);
      const report = reload(row, (files) => {
        let target = files.find((f) => f.archivo === 'creadas.json');
        if (!target) {
          target = { archivo: 'creadas.json', contenido: { piezas: [] } };
          files.push(target);
        }
        target.contenido.piezas = [...(target.contenido.piezas ?? []), piece];
      });
      return { guardado: report.ok, pieza: report.ok ? piece : null, errores: report.errores, avisos: report.avisos };
    },

    // O-41: editar un dato sin quitarlo: mismo id, versión siguiente.
    // Con { json } se reemplaza el dato completo (cualquier tipo); con { datos }
    // se usa el formulario de su tipo.
    getPiece(libraryId, pieceId) {
      const row = getRow(libraryId);
      const current = piecesRepo.findCurrent(pieceId);
      if (!current || current.library !== row.slug) throw new NexusError(ERROR_CODES.NOT_FOUND, `El dato ${pieceId} no está en esta biblioteca.`);
      return current.content;
    },

    updatePiece(libraryId, pieceId, { tipo = null, datos = null, json = null } = {}) {
      const row = getRow(libraryId);
      const current = piecesRepo.findCurrent(pieceId);
      if (!current || current.library !== row.slug) throw new NexusError(ERROR_CODES.NOT_FOUND, `El dato ${pieceId} no está en esta biblioteca.`);
      let next;
      if (json !== null && json !== undefined) {
        try {
          next = typeof json === 'string' ? JSON.parse(json) : json;
        } catch (err) {
          throw bad(`El JSON no se puede leer: ${err.message}`, 'json');
        }
        if (!next || typeof next !== 'object' || Array.isArray(next)) throw bad('Escribe el dato como objeto JSON { ... }.', 'json');
      } else {
        next = buildPiece(row, tipo ?? current.content.tipo, datos ?? {});
      }
      if (next.tipo !== current.content.tipo) throw bad(`No se puede cambiar el tipo de un dato (${current.content.tipo} → ${next.tipo}).`, 'tipo');
      next = { ...next, id: pieceId, version: (Number(current.content.version) || 1) + 1 };
      const report = reload(row, (files) => {
        for (const f of files) {
          for (const key of Object.keys(f.contenido)) {
            if (Array.isArray(f.contenido[key])) f.contenido[key] = f.contenido[key].map((p) => (p?.id === pieceId ? next : p));
          }
        }
      });
      return { guardado: report.ok, pieza: report.ok ? next : null, errores: report.errores, avisos: report.avisos };
    },

    removePiece(libraryId, pieceId) {
      const row = getRow(libraryId);
      const current = piecesRepo.findCurrent(pieceId);
      if (!current || current.library !== row.slug) throw new NexusError(ERROR_CODES.NOT_FOUND, `El dato ${pieceId} no está en esta biblioteca.`);
      const report = reload(row, (files) => {
        for (const f of files) {
          for (const key of Object.keys(f.contenido)) {
            if (Array.isArray(f.contenido[key])) f.contenido[key] = f.contenido[key].filter((p) => p?.id !== pieceId);
          }
        }
      });
      if (report.ok) {
        db().prepare("UPDATE knowledge_documents SET metadata_json = json_remove(metadata_json, '$.pieza') WHERE library_id = ? AND json_extract(metadata_json, '$.pieza') = ?").run(row.id, pieceId);
      }
      return { quitado: report.ok, errores: report.errores };
    },

    // Contenido para ti (texto, lista, enlace o archivo multimedia), opcionalmente ligado a un dato
    addContent(libraryId, { tipo, titulo, contenido = '', pieza = null, archivo = null } = {}) {
      const row = getRow(libraryId);
      const title = text(titulo, 'titulo', { max: 160 });
      const metadata = {};
      if (pieza) {
        const p = piecesRepo.findCurrent(pieza);
        if (!p) throw bad(`El dato ${pieza} no existe.`, 'pieza');
        metadata.pieza = pieza;
      }
      let body = String(contenido ?? '');
      let docType = tipo;
      if (tipo === 'LINK') {
        let url;
        try { url = new URL(body.trim()); } catch { throw bad('El enlace debe ser una dirección completa, como https://…', 'contenido'); }
        if (!['http:', 'https:'].includes(url.protocol)) throw bad('El enlace debe empezar con http:// o https://', 'contenido');
        body = url.toString();
      } else if (tipo === 'TEXT' || tipo === 'LIST') {
        body = text(body, 'contenido', { max: 20000 });
      } else if (tipo === 'MEDIA') {
        if (!archivo?.filePath && !archivo?.buffer) throw bad('Elige el archivo a agregar.', 'archivo');
        const ext = path.extname(String(archivo.nombre ?? '')).toLowerCase();
        const kind = Object.entries(MEDIA_RULES).find(([, r]) => r.exts.includes(ext))?.[0];
        if (!kind) throw bad(`Tipo de archivo no permitido (${ext || 'sin extensión'}). Se aceptan: ${Object.values(MEDIA_RULES).flatMap((r) => r.exts).join(', ')}.`, 'archivo');
        const buffer = archivo.buffer ?? fs.readFileSync(archivo.filePath);
        if (buffer.length > MEDIA_RULES[kind].maxMb * 1024 * 1024) throw bad(`El archivo pasa de ${MEDIA_RULES[kind].maxMb} MB.`, 'archivo');
        const stored = fileStorageService.storeFile({ originalName: archivo.nombre, subDir: `bibliotecas/${row.slug ?? row.id}`, content: buffer, mimeType: MIME_BY_EXT[ext] });
        Object.assign(metadata, { file_id: stored.id, medio: kind, mime: MIME_BY_EXT[ext], nombre_archivo: path.basename(archivo.nombre), bytes: buffer.length });
        body = text(contenido, 'contenido', { required: false, max: 2000 });
      } else {
        throw bad('Tipo de contenido no válido: TEXT, LIST, LINK o MEDIA.', 'tipo');
      }
      const now = clock.nowIso();
      const docId = randomUUID();
      db().prepare(`
        INSERT INTO knowledge_documents (id, library_id, category_id, title, description, document_type, content, content_reference, source_id, metadata_json, version, status, created_at, updated_at)
        VALUES (?, ?, NULL, ?, '', ?, ?, NULL, NULL, ?, 1, 'ACTIVE', ?, ?)
      `).run(docId, row.id, title, docType, body, JSON.stringify(metadata), now, now);
      db().prepare('UPDATE knowledge_libraries SET updated_at = ? WHERE id = ?').run(now, row.id);
      return { id: docId, titulo: title, tipo: docType, contenido: body, metadata };
    },

    removeContent(docId) {
      const doc = db().prepare('SELECT * FROM knowledge_documents WHERE id = ?').get(docId);
      if (!doc) throw new NexusError(ERROR_CODES.NOT_FOUND, 'Ese contenido ya no existe.');
      const meta = JSON.parse(doc.metadata_json || '{}');
      db().prepare('DELETE FROM knowledge_document_relations WHERE origin_document_id = ? OR target_document_id = ?').run(docId, docId);
      db().prepare('DELETE FROM knowledge_documents WHERE id = ?').run(docId);
      if (meta.file_id) {
        const f = db().prepare('SELECT location FROM stored_files WHERE id = ?').get(meta.file_id);
        if (f?.location) fs.rmSync(f.location, { force: true });
        db().prepare('DELETE FROM stored_files WHERE id = ?').run(meta.file_id);
      }
      return { quitado: true };
    },

    media(docId) {
      const doc = db().prepare("SELECT * FROM knowledge_documents WHERE id = ? AND document_type = 'MEDIA'").get(docId);
      if (!doc) throw new NexusError(ERROR_CODES.NOT_FOUND, 'Archivo no encontrado.');
      const meta = JSON.parse(doc.metadata_json || '{}');
      const { content: buffer } = fileStorageService.readFileContent(meta.file_id);
      return { buffer, mime: meta.mime ?? 'application/octet-stream', nombre: meta.nombre_archivo ?? 'archivo', medio: meta.medio };
    },
  };
}
