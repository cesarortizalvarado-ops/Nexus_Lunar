// Catálogo único de bibliotecas (L-1 a L-6).
//
// - Cada biblioteca vive en knowledge_libraries y dice en qué espacios se muestra.
// - Puede tener "datos para Nexus" (knowledge_pieces.library = slug) y
//   "contenido para ti" (knowledge_documents.library_id = id).
// - Exportar e importar usan un solo archivo .nexuslib.
// - El origen de los datos (ficticio, propio, verificado) nunca bloquea: solo etiqueta.
// - Lo que sí se rechaza es un archivo dañado o con formato incompatible, y en ese
//   caso no se carga nada.

import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { ERROR_CODES, NexusError } from '../../shared/errors.js';
import { collectLibraryPieces, referencedIds, validateKnowledgeLibraries } from '../../domain/knowledge/library-validator.js';
import {
  computeLibraryLabel,
  countPieceTypes,
  inferLibrarySpaces,
  MEDIA_RULES,
  MIME_BY_EXT,
  mediaKindForName,
  normalizeSpaces,
  slugify,
  LIBRARY_AREAS,
  inferLibraryArea,
  resolveLibraryArea,
} from '../../domain/knowledge/library-catalog.js';

export const DOC_TYPES = new Set(['MARKDOWN', 'TEXT', 'JSON', 'CSV', 'LIST', 'LINK', 'MEDIA']);

function parseSpaces(row) {
  try {
    const list = JSON.parse(row.spaces_json ?? '[]');
    if (Array.isArray(list) && list.length > 0) return list;
  } catch {
    /* ficha vieja */
  }
  const legacy = String(row.category || '').split(':')[1];
  return legacy ? [legacy] : [];
}

function pieceName(p) {
  return p.nombre ?? p.titulo ?? p.id;
}

// Reconstruye los archivos de una biblioteca a partir de sus piezas guardadas.
export function piecesToFiles(rows) {
  const byFile = new Map();
  const nestedIds = new Set();
  // Una pieza que vive dentro de otra se exporta solo dentro de su contenedora
  for (const r of rows) {
    const walk = (node, depth) => {
      if (Array.isArray(node)) return node.forEach((n) => walk(n, depth));
      if (!node || typeof node !== 'object') return;
      if (depth > 0 && typeof node.id === 'string' && typeof node.tipo === 'string') nestedIds.add(node.id);
      for (const v of Object.values(node)) walk(v, depth + 1);
    };
    walk(r.content, 0);
  }
  for (const r of rows) {
    if (nestedIds.has(r.piece_id)) continue;
    const file = r.source_file || 'datos.json';
    if (!byFile.has(file)) byFile.set(file, { dictionary: null, fuentes: [], piezas: [] });
    const entry = byFile.get(file);
    if (r.content.tipo === 'diccionario') {
      const { tipo, ...rest } = r.content;
      entry.dictionary = rest;
    } else if (r.content.tipo === 'fuente') entry.fuentes.push(r.content);
    else entry.piezas.push(r.content);
  }
  const files = [];
  for (const [file, e] of byFile) {
    const contenido = { ...(e.dictionary ?? {}) };
    if (e.fuentes.length) contenido.fuentes = e.fuentes;
    if (e.piezas.length) contenido.piezas = e.piezas;
    files.push({ archivo: file, contenido });
  }
  return files;
}

function validateDocuments(docs) {
  const errores = [];
  if (!Array.isArray(docs)) {
    errores.push({ archivo: 'contenido/documentos.json', pieza: null, regla: 'formato', mensaje: 'Debe ser una lista de documentos.' });
    return errores;
  }
  docs.forEach((d, i) => {
    const where = `contenido/documentos.json #${i + 1}`;
    if (!d || typeof d !== 'object') errores.push({ archivo: where, pieza: null, regla: 'formato', mensaje: 'Cada documento debe ser un objeto.' });
    else if (typeof d.titulo !== 'string' || !d.titulo.trim()) errores.push({ archivo: where, pieza: null, regla: 'formato', mensaje: 'Falta "titulo".' });
    else if (d.tipo !== undefined && !DOC_TYPES.has(d.tipo)) errores.push({ archivo: where, pieza: null, regla: 'formato', mensaje: `"tipo" debe ser uno de: ${[...DOC_TYPES].join(', ')}.` });
    else if (d.contenido !== undefined && typeof d.contenido !== 'string') errores.push({ archivo: where, pieza: null, regla: 'formato', mensaje: '"contenido" debe ser texto.' });
  });
  return errores;
}

export function createLibraryCatalogService({
  persistenceService,
  knowledgeLibraryService,
  knowledgePiecesRepository: piecesRepo,
  transactionService,
  clock,
  config,
  nexuslibFiles, // { NEXUSLIB_EXTENSION, openNexuslib, packNexuslib } (infraestructura, inyectada)
  fileStorageService = null,
  auditService = null,
}) {
  const { NEXUSLIB_EXTENSION, openNexuslib, packNexuslib } = nexuslibFiles;
  const db = () => persistenceService.getDatabase();
  const workRoot = () => {
    const dir = path.join(config.tempDir, 'bibliotecas');
    fs.mkdirSync(dir, { recursive: true });
    return dir;
  };
  const newWorkDir = () => fs.mkdtempSync(path.join(workRoot(), 'trabajo-'));
  const workDirFromId = (workId) => {
    if (!/^trabajo-[A-Za-z0-9]+$/.test(String(workId))) throw new NexusError(ERROR_CODES.VALIDATION_ERROR, 'Identificador de trabajo no válido.');
    return path.join(workRoot(), workId);
  };

  // Las bibliotecas de piezas que aún no tienen ficha se registran (cargadas por carpeta o semilla)
  function ensureCatalogRows() {
    const now = clock.nowIso();
    for (const { library } of piecesRepo.listLibraries()) {
      if (db().prepare('SELECT 1 FROM knowledge_libraries WHERE slug = ?').get(library)) continue;
      const types = piecesRepo.listCurrent({ library }).map((r) => r.piece_type);
      db().prepare(`
        INSERT INTO knowledge_libraries (id, name, description, category, version, status, created_at, updated_at, slug, spaces_json, origin)
        VALUES (?, ?, '', 'datos', 1, 'ACTIVE', ?, ?, ?, ?, 'carpeta')
      `).run(`lib_${library}`, library, now, now, library, JSON.stringify([inferLibraryArea(types)]));
    }
  }

  function getRow(id) {
    const row = db().prepare('SELECT * FROM knowledge_libraries WHERE id = ?').get(id);
    if (!row) throw new NexusError(ERROR_CODES.NOT_FOUND, `Biblioteca no encontrada: ${id}`, { entity: 'KnowledgeLibrary' });
    return row;
  }

  function summarize(row) {
    const pieces = row.slug ? piecesRepo.listCurrent({ library: row.slug }).map((r) => r.content) : [];
    const docs = db().prepare("SELECT COUNT(*) AS n FROM knowledge_documents WHERE library_id = ? AND status = 'ACTIVE'").get(row.id).n;
    // R3: una biblioteca, un área (las fichas viejas con varios espacios se resuelven por su contenido)
    const area = resolveLibraryArea({ espacios: parseSpaces(row), pieceTypes: pieces.map((p) => p.tipo) }).area;
    return {
      id: row.id,
      slug: row.slug ?? null,
      nombre: row.name,
      descripcion: row.description ?? '',
      area,
      area_texto: LIBRARY_AREAS[area],
      espacios: [area],
      origen: row.origin ?? 'creada',
      categoria: row.category,
      datos: pieces.filter((p) => !['fuente', 'diccionario'].includes(p.tipo)).length,
      por_tipo: countPieceTypes(pieces),
      documentos: docs,
      etiqueta: computeLibraryLabel(pieces, { documentos: docs }),
      actualizada: row.updated_at,
    };
  }

  // Archivos de las demás bibliotecas: resuelven referencias sin cargarse
  function contextFor(slug) {
    const others = piecesRepo.listCurrent({}).filter((r) => r.library !== slug);
    const files = [];
    const rest = [];
    for (const r of others) {
      if (r.content.tipo === 'diccionario') {
        const { tipo, ...dict } = r.content;
        files.push({ archivo: `⟨${r.library}⟩/${r.source_file}`, contenido: dict });
      } else rest.push(r.content);
    }
    if (rest.length) files.push({ archivo: '⟨otras bibliotecas⟩', contenido: { piezas: rest } });
    return files;
  }

  // Revisa sin cargar nada. source: { filePath } (.nexuslib) o { jsonFiles:[{nombre, contenido}] }
  function readSource(source, workDir) {
    if (source?.filePath) {
      const opened = openNexuslib({ filePath: source.filePath, workDir });
      return {
        errores: opened.errores,
        ficha: opened.ficha ?? {},
        archivos: opened.archivos,
        documentos: opened.documentos ?? [],
        medios: opened.medios ?? [],
      };
    }
    const errores = [];
    const archivos = [];
    for (const f of source?.jsonFiles ?? []) {
      const nombre = String(f?.nombre ?? 'archivo.json');
      if (!nombre.toLowerCase().endsWith('.json')) {
        errores.push({ archivo: nombre, pieza: null, regla: 'formato', mensaje: 'Solo se aceptan archivos .json o una biblioteca .nexuslib.' });
        continue;
      }
      try {
        archivos.push({ archivo: path.basename(nombre), contenido: JSON.parse(String(f.contenido ?? '')) });
      } catch (err) {
        errores.push({ archivo: nombre, pieza: null, regla: 'formato', mensaje: `No es JSON válido: ${err.message}` });
      }
    }
    if (archivos.length === 0 && errores.length === 0) {
      errores.push({ archivo: null, pieza: null, regla: 'formato', mensaje: 'No llegó ningún archivo para importar.' });
    }
    return { errores, ficha: {}, archivos, documentos: [], medios: [] };
  }

  function preview(source, overrides = {}) {
    const workDir = newWorkDir();
    try {
      const read = readSource(source, workDir);
      const nombre = String(overrides.nombre ?? read.ficha.nombre ?? path.parse(String(source?.jsonFiles?.[0]?.nombre ?? 'biblioteca')).name).trim();
      const slug = overrides.slug ?? read.ficha.slug ?? slugify(nombre);
      const errores = [...read.errores];
      const avisos = [];
      if (!/^[a-z0-9][a-z0-9_-]*$/.test(slug)) {
        errores.push({ archivo: 'biblioteca.json', pieza: null, regla: 'formato', mensaje: 'El nombre corto (slug) debe usar minúsculas, números, "-" o "_".' });
      }
      errores.push(...validateDocuments(read.documentos));
      // Contenido multimedia: cada documento MEDIA apunta a un archivo de medios/ que sí viene en el paquete
      const usados = new Set();
      read.documentos.forEach((d, i) => {
        if (d?.tipo !== 'MEDIA') return;
        const ruta = d.metadata?.archivo;
        const where = `contenido/documentos.json #${i + 1}`;
        const medio = read.medios.find((m) => m.ruta === ruta);
        if (!ruta || !medio) errores.push({ archivo: where, pieza: null, regla: 'formato', mensaje: `El archivo multimedia "${ruta ?? '(sin ruta)'}" no viene en la biblioteca.` });
        else if (!mediaKindForName(ruta)) errores.push({ archivo: ruta, pieza: null, regla: 'formato', mensaje: 'Tipo de archivo multimedia no permitido.' });
        else if (medio.bytes > MEDIA_RULES[mediaKindForName(ruta)].maxMb * 1024 * 1024) errores.push({ archivo: ruta, pieza: null, regla: 'formato', mensaje: `Pasa de ${MEDIA_RULES[mediaKindForName(ruta)].maxMb} MB.` });
        else usados.add(ruta);
      });
      for (const m of read.medios) {
        if (!usados.has(m.ruta) && errores.length === 0) avisos.push({ archivo: m.ruta, pieza: null, regla: 'medios', mensaje: 'Este archivo no está ligado a ningún contenido; no se importará.' });
      }
      let pieces = [];
      if (read.archivos.length > 0 && errores.length === 0) {
        const v = validateKnowledgeLibraries(read.archivos, { contexto: contextFor(slug) });
        errores.push(...v.errores);
        avisos.push(...v.avisos);
        pieces = collectLibraryPieces(read.archivos).map(({ pieza }) => pieza);
      }
      if (read.archivos.length === 0 && read.documentos.length === 0 && errores.length === 0) {
        errores.push({ archivo: null, pieza: null, regla: 'formato', mensaje: 'La biblioteca está vacía: no trae datos ni contenido.' });
      }
      const existing = db().prepare('SELECT id, name FROM knowledge_libraries WHERE slug = ?').get(slug) ?? null;
      // O-42: la versión nueva no puede quitar datos que otra biblioteca usa
      if (piecesRepo.listCurrent({ library: slug }).length > 0 && errores.length === 0) {
        const keeps = new Set(pieces.map((x) => x.id));
        for (const dep of dependentsOf(slug, keeps)) {
          errores.push({ archivo: null, pieza: null, regla: 'dependencia', mensaje: `La biblioteca "${dep.biblioteca}" usa datos que esta versión ya no trae: ${dep.usos.slice(0, 3).join('; ')}. Agrégalos de nuevo o cambia esa biblioteca primero.` });
        }
      }
      const etiqueta = computeLibraryLabel(pieces, { documentos: read.documentos.length });
      const declarada = read.ficha.etiqueta?.codigo ?? null;
      if (declarada && declarada !== etiqueta.codigo) {
        avisos.push({ archivo: 'biblioteca.json', pieza: null, regla: 'etiqueta', mensaje: `La ficha dice "${read.ficha.etiqueta.texto ?? declarada}", pero sus datos indican "${etiqueta.texto}". Se muestra "${etiqueta.texto}".` });
      }
      const decision = resolveLibraryArea({ area: overrides.area ?? read.ficha.area ?? null, espacios: overrides.espacios ?? read.ficha.espacios ?? null, pieceTypes: pieces.map((p) => p.tipo) });
      if (decision.error) errores.push({ archivo: 'biblioteca.json', pieza: null, regla: 'area', mensaje: decision.error });
      if (decision.aviso) avisos.push({ archivo: 'biblioteca.json', pieza: null, regla: 'area', mensaje: decision.aviso });
      const area = decision.area ?? 'general';
      return {
        ok: errores.length === 0,
        nombre,
        slug,
        descripcion: String(overrides.descripcion ?? read.ficha.descripcion ?? ''),
        area,
        area_texto: LIBRARY_AREAS[area],
        espacios: [area],
        etiqueta,
        datos: pieces.filter((p) => !['fuente', 'diccionario'].includes(p.tipo)).length,
        por_tipo: countPieceTypes(pieces),
        documentos: read.documentos.length,
        medios: read.medios.length,
        reemplaza: existing ? { id: existing.id, nombre: existing.name } : null,
        errores,
        avisos,
        _read: read,
        _workDir: workDir,
      };
    } catch (err) {
      fs.rmSync(workDir, { recursive: true, force: true });
      throw err;
    } finally {
      // _read guarda los datos en memoria; los medios siguen en workDir solo si se va a importar
      if (!overrides.keepWork) fs.rmSync(workDir, { recursive: true, force: true });
    }
  }

  const publicPreview = ({ _read, _workDir, ...rest }) => rest;

  return {
    catalog({ space = null } = {}) {
      ensureCatalogRows();
      const rows = db().prepare("SELECT * FROM knowledge_libraries WHERE status = 'ACTIVE' ORDER BY name COLLATE NOCASE").all();
      const list = rows.map(summarize);
      return space ? list.filter((l) => l.area === space) : list;
    },

    // R3: cambiar el área de una biblioteca (lista cerrada)
    setArea(id, area) {
      ensureCatalogRows();
      const row = getRow(id);
      const d = resolveLibraryArea({ area });
      if (d.error || !area) throw new NexusError(ERROR_CODES.VALIDATION_ERROR, d.error ?? 'Elige un área.', { field: 'area' });
      db().prepare('UPDATE knowledge_libraries SET spaces_json = ?, updated_at = ? WHERE id = ?').run(JSON.stringify([area]), clock.nowIso(), row.id);
      auditService?.recordOperation?.({ operation_type: 'knowledge.library.area', entity_type: 'KnowledgeLibrary', entity_id: row.id, source_id: 'USER_UI', outcome: 'SUCCESS', reason: `Área de "${row.name}": ${LIBRARY_AREAS[area]}` });
      return summarize(getRow(id));
    },

    areas() {
      return Object.entries(LIBRARY_AREAS).map(([codigo, texto]) => ({ codigo, texto }));
    },

    describe(id) {
      ensureCatalogRows();
      const row = getRow(id);
      const base = summarize(row);
      const pieces = row.slug ? piecesRepo.listCurrent({ library: row.slug }).map((r) => r.content) : [];
      const docs = db()
        .prepare("SELECT id, title, description, document_type, content, metadata_json FROM knowledge_documents WHERE library_id = ? AND status = 'ACTIVE' ORDER BY title COLLATE NOCASE")
        .all(row.id);
      return {
        ...base,
        usada_por: dependentsOf(row.slug),
        piezas: pieces
          .filter((p) => !['diccionario'].includes(p.tipo))
          .map((p) => ({ id: p.id, tipo: p.tipo, nombre: pieceName(p), estado: p.estado ?? null, confianza: p.confianza ?? null })),
        contenido: docs.map((d) => {
          const meta = JSON.parse(d.metadata_json || '{}');
          return {
            id: d.id, titulo: d.title, descripcion: d.description, tipo: d.document_type, contenido: d.content,
            pieza: meta.pieza ?? null, medio: meta.medio ?? null, mime: meta.mime ?? null, nombre_archivo: meta.nombre_archivo ?? null, bytes: meta.bytes ?? null,
          };
        }),
      };
    },

    exportLibrary(id) {
      const row = getRow(id);
      const info = summarize(row);
      const rows = row.slug ? piecesRepo.listCurrent({ library: row.slug }) : [];
      const files = piecesToFiles(rows).map((f) => ({ ruta: `datos/${f.archivo}`, contenido: JSON.stringify(f.contenido, null, 2) }));
      const docs = db()
        .prepare("SELECT title, description, document_type, content, metadata_json FROM knowledge_documents WHERE library_id = ? AND status = 'ACTIVE' ORDER BY created_at")
        .all(row.id)
        .map((d, i) => {
          const metadata = JSON.parse(d.metadata_json || '{}');
          if (d.document_type === 'MEDIA' && metadata.file_id && fileStorageService) {
            const { content } = fileStorageService.readFileContent(metadata.file_id);
            const safe = String(metadata.nombre_archivo ?? 'archivo').replace(/[^A-Za-z0-9_.-]+/g, '_').slice(-80);
            const ruta = `medios/${String(i + 1).padStart(3, '0')}-${safe}`;
            files.push({ ruta, contenido: content });
            delete metadata.file_id;
            metadata.archivo = ruta;
          }
          return {
            titulo: d.title,
            descripcion: d.description,
            tipo: DOC_TYPES.has(d.document_type) ? d.document_type : 'TEXT',
            contenido: d.content ?? '',
            metadata,
          };
        });
      if (docs.length) files.push({ ruta: 'contenido/documentos.json', contenido: JSON.stringify(docs, null, 2) });
      const workDir = newWorkDir();
      const slug = row.slug ?? slugify(row.name);
      const packed = packNexuslib({
        workDir,
        filename: `${slug}${NEXUSLIB_EXTENSION}`,
        files,
        ficha: {
          nombre: row.name,
          slug,
          descripcion: row.description ?? '',
          area: info.area,
          etiqueta: { codigo: info.etiqueta.codigo, texto: info.etiqueta.texto },
          exportada_en: clock.nowIso(),
        },
      });
      auditService?.recordOperation?.({
        operation_type: 'knowledge.library.export', entity_type: 'KnowledgeLibrary', entity_id: row.id,
        source_id: 'USER_UI', outcome: 'SUCCESS', reason: `Biblioteca exportada: ${row.name}`,
      });
      return { workId: path.basename(workDir), filePath: packed.filePath, filename: packed.filename, mimeType: 'application/gzip', size_bytes: packed.size_bytes, sha256: packed.sha256 };
    },

    discardExport(workId) {
      fs.rmSync(workDirFromId(workId), { recursive: true, force: true });
      return { discarded: true };
    },

    inspectImport(source, overrides = {}) {
      return publicPreview(preview(source, overrides));
    },

    importLibrary(source, overrides = {}) {
      const p = preview(source, { ...overrides, keepWork: true });
      try {
        return importPreviewed(p);
      } finally {
        fs.rmSync(p._workDir, { recursive: true, force: true });
      }
    },

    // Borrar exige escribir el nombre exacto de la biblioteca (L-3, H-37).
    deleteLibrary(id, { confirmName } = {}) {
      return deleteRow(getRow(id), confirmName);
    },

    // Para la carga por carpeta (terminal y semillas): registra la ficha
    registerFolderLibrary(slug, { nombre = null, descripcion = '', origen = 'carpeta' } = {}) {
      ensureCatalogRows();
      const row = db().prepare('SELECT id FROM knowledge_libraries WHERE slug = ?').get(slug);
      if (row && nombre) {
        db().prepare('UPDATE knowledge_libraries SET name = ?, description = ?, origin = ?, updated_at = ? WHERE id = ?').run(nombre, descripcion, origen, clock.nowIso(), row.id);
      }
      return row?.id ?? null;
    },
  };

  function storedFilesOf(libId) {
    return db()
      .prepare("SELECT metadata_json FROM knowledge_documents WHERE library_id = ? AND document_type = 'MEDIA'")
      .all(libId)
      .map((d) => JSON.parse(d.metadata_json || '{}').file_id)
      .filter(Boolean);
  }

  // Quita los registros dentro de la transacción; los archivos físicos se borran después de confirmar.
  function dropStoredFiles(ids, pendingRemoval) {
    for (const fid of ids) {
      const f = db().prepare('SELECT location FROM stored_files WHERE id = ?').get(fid);
      if (f?.location) pendingRemoval.push(f.location);
      db().prepare('DELETE FROM stored_files WHERE id = ?').run(fid);
    }
  }
  function removeFiles(list) {
    for (const loc of list) fs.rmSync(loc, { force: true });
  }

  function importPreviewed(p) {
      const result = publicPreview(p);
      if (!p.ok) return { ...result, importada: false };
      const now = clock.nowIso();
      let libId = p.reemplaza?.id ?? null;
      let report = null;
      const toRemove = [];
      const created = [];
      try {
      transactionService.executeAtomicOperation(() => {
        if (p._read.archivos.length > 0) {
          report = knowledgeLibraryService.loadLibrary({ library: p.slug, archivos: p._read.archivos, contexto: contextFor(p.slug) });
          if (!report.ok) throw new NexusError(ERROR_CODES.VALIDATION_ERROR, report.errores[0]?.mensaje ?? 'La biblioteca no se pudo cargar.');
        }
        if (libId) {
          db().prepare('UPDATE knowledge_libraries SET name = ?, description = ?, spaces_json = ?, origin = ?, status = ?, version = version + 1, updated_at = ? WHERE id = ?')
            .run(p.nombre, p.descripcion, JSON.stringify(p.espacios), 'importada', 'ACTIVE', now, libId);
        } else {
          libId = `lib_${p.slug}`;
          if (db().prepare('SELECT 1 FROM knowledge_libraries WHERE id = ?').get(libId)) libId = `lib_${p.slug}_${randomUUID().slice(0, 8)}`;
          db().prepare(`
            INSERT INTO knowledge_libraries (id, name, description, category, version, status, created_at, updated_at, slug, spaces_json, origin)
            VALUES (?, ?, ?, 'datos', 1, 'ACTIVE', ?, ?, ?, ?, 'importada')
          `).run(libId, p.nombre, p.descripcion, now, now, p.slug, JSON.stringify(p.espacios));
        }
        if (p._read.documentos.length > 0) {
          const viejos = storedFilesOf(libId);
          db().prepare('DELETE FROM knowledge_documents WHERE library_id = ?').run(libId);
          dropStoredFiles(viejos, toRemove);
          for (const d of p._read.documentos) {
            if (d.tipo === 'MEDIA') {
              const medio = p._read.medios.find((m) => m.ruta === d.metadata?.archivo);
              if (!fileStorageService) throw new NexusError(ERROR_CODES.VALIDATION_ERROR, 'No se pueden guardar archivos multimedia.');
              const nombre = d.metadata?.nombre_archivo ?? path.basename(medio.ruta);
              const stored = fileStorageService.storeFile({ originalName: nombre, subDir: `bibliotecas/${p.slug}`, content: fs.readFileSync(medio.filePath), mimeType: MIME_BY_EXT[path.extname(medio.ruta).toLowerCase()] });
              created.push(stored.location);
              const { archivo: _ruta, ...meta } = d.metadata ?? {};
              d.metadata = { ...meta, file_id: stored.id, nombre_archivo: nombre, medio: mediaKindForName(medio.ruta), mime: stored.mime_type, bytes: stored.size_bytes };
            }
            db().prepare(`
              INSERT INTO knowledge_documents (id, library_id, category_id, title, description, document_type, content, content_reference, source_id, metadata_json, version, status, created_at, updated_at)
              VALUES (?, ?, NULL, ?, ?, ?, ?, NULL, NULL, ?, 1, 'ACTIVE', ?, ?)
            `).run(randomUUID(), libId, d.titulo.trim(), d.descripcion ?? '', d.tipo ?? 'TEXT', d.contenido ?? '', JSON.stringify(d.metadata ?? {}), now, now);
          }
        }
      });
      } catch (err) {
        removeFiles(created);
        throw err;
      }
      removeFiles(toRemove);
      auditService?.recordOperation?.({
        operation_type: 'knowledge.library.import', entity_type: 'KnowledgeLibrary', entity_id: libId,
        source_id: 'USER_UI', outcome: 'SUCCESS', reason: `Biblioteca importada: ${p.nombre} (${p.etiqueta.texto})`,
      });
      return { ...result, importada: true, id: libId, carga: report ? { nuevas: report.nuevas, nuevas_versiones: report.nuevas_versiones, actualizadas: report.actualizadas, sin_cambios: report.sin_cambios, retiradas: report.retiradas } : null };
  }

  // Otras bibliotecas que usan datos de esta (por ejemplo, una receta con un ingrediente de aquí)
  function dependentsOf(slug, stillPresent = new Set()) {
    if (!slug) return [];
    const own = new Set(piecesRepo.listCurrent({ library: slug }).map((r) => r.piece_id).filter((id) => !stillPresent.has(id)));
    const deps = new Map();
    for (const r of piecesRepo.listCurrent({})) {
      if (r.library === slug) continue;
      const used = referencedIds(r.content).filter((ref) => own.has(ref));
      if (used.length) {
        const name = db().prepare('SELECT name FROM knowledge_libraries WHERE slug = ?').get(r.library)?.name ?? r.library;
        if (!deps.has(name)) deps.set(name, []);
        deps.get(name).push(`${r.content.nombre ?? r.piece_id} usa ${used.join(', ')}`);
      }
    }
    return [...deps].map(([biblioteca, usos]) => ({ biblioteca, usos }));
  }

  function deleteRow(row, confirmName) {
      if (String(confirmName ?? '').trim() !== row.name.trim()) {
        throw new NexusError(ERROR_CODES.PERMISSION_DENIED, `Para borrar escribe el nombre exacto de la biblioteca: ${row.name}`, { field: 'confirmName' });
      }
      const deps = dependentsOf(row.slug);
      if (deps.length) {
        const detalle = deps.map((d) => `${d.biblioteca} (${d.usos.slice(0, 3).join('; ')}${d.usos.length > 3 ? '…' : ''})`).join(' · ');
        throw new NexusError(ERROR_CODES.CONFLICT ?? ERROR_CODES.VALIDATION_ERROR, `No se puede borrar: otras bibliotecas usan sus datos y dejarían de funcionar. ${detalle}. Quita o cambia esos datos primero.`, { details: deps });
      }
      const counts = { datos: 0, documentos: 0 };
      const archivos = storedFilesOf(row.id);
      const toRemove = [];
      transactionService.executeAtomicOperation(() => {
        dropStoredFiles(archivos, toRemove);
        if (row.slug) counts.datos = db().prepare('DELETE FROM knowledge_pieces WHERE library = ?').run(row.slug).changes;
        const docIds = db().prepare('SELECT id FROM knowledge_documents WHERE library_id = ?').all(row.id).map((d) => d.id);
        for (const docId of docIds) {
          db().prepare('DELETE FROM knowledge_document_relations WHERE origin_document_id = ? OR target_document_id = ?').run(docId, docId);
        }
        counts.documentos = db().prepare('DELETE FROM knowledge_documents WHERE library_id = ?').run(row.id).changes;
        db().prepare('DELETE FROM import_jobs WHERE library_id = ?').run(row.id);
        db().prepare('DELETE FROM export_jobs WHERE library_id = ?').run(row.id);
        db().prepare('UPDATE knowledge_categories SET parent_id = NULL WHERE library_id = ?').run(row.id);
        db().prepare('DELETE FROM knowledge_categories WHERE library_id = ?').run(row.id);
        db().prepare('DELETE FROM knowledge_libraries WHERE id = ?').run(row.id);
      });
      removeFiles(toRemove);
      auditService?.recordOperation?.({
        operation_type: 'knowledge.library.delete', entity_type: 'KnowledgeLibrary', entity_id: row.id,
        source_id: 'USER_UI', outcome: 'SUCCESS', reason: `Biblioteca borrada por el usuario: ${row.name} (${counts.datos} datos, ${counts.documentos} documentos)`,
        is_security_event: true,
      });
      return { borrada: true, id: row.id, nombre: row.name, ...counts, archivos: archivos.length };
  }
}
