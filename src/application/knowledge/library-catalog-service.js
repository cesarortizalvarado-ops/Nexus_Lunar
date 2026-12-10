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
import { collectLibraryPieces, validateKnowledgeLibraries } from '../../domain/knowledge/library-validator.js';
import {
  computeLibraryLabel,
  countPieceTypes,
  inferLibrarySpaces,
  normalizeSpaces,
  slugify,
} from '../../domain/knowledge/library-catalog.js';

const DOC_TYPES = new Set(['MARKDOWN', 'TEXT', 'JSON', 'CSV', 'LIST', 'LINK', 'MEDIA']);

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
function piecesToFiles(rows) {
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
      const types = [...new Set(piecesRepo.listCurrent({ library }).map((r) => r.piece_type))];
      db().prepare(`
        INSERT INTO knowledge_libraries (id, name, description, category, version, status, created_at, updated_at, slug, spaces_json, origin)
        VALUES (?, ?, '', 'datos', 1, 'ACTIVE', ?, ?, ?, ?, 'carpeta')
      `).run(`lib_${library}`, library, now, now, library, JSON.stringify(inferLibrarySpaces(types)));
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
    return {
      id: row.id,
      slug: row.slug ?? null,
      nombre: row.name,
      descripcion: row.description ?? '',
      espacios: parseSpaces(row),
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
      const etiqueta = computeLibraryLabel(pieces, { documentos: read.documentos.length });
      const declarada = read.ficha.etiqueta?.codigo ?? null;
      if (declarada && declarada !== etiqueta.codigo) {
        avisos.push({ archivo: 'biblioteca.json', pieza: null, regla: 'etiqueta', mensaje: `La ficha dice "${read.ficha.etiqueta.texto ?? declarada}", pero sus datos indican "${etiqueta.texto}". Se muestra "${etiqueta.texto}".` });
      }
      const espacios = normalizeSpaces(overrides.espacios ?? read.ficha.espacios ?? []);
      return {
        ok: errores.length === 0,
        nombre,
        slug,
        descripcion: String(overrides.descripcion ?? read.ficha.descripcion ?? ''),
        espacios: espacios.length ? espacios : inferLibrarySpaces(pieces.map((p) => p.tipo)),
        etiqueta,
        datos: pieces.filter((p) => !['fuente', 'diccionario'].includes(p.tipo)).length,
        por_tipo: countPieceTypes(pieces),
        documentos: read.documentos.length,
        medios: read.medios.length,
        reemplaza: existing ? { id: existing.id, nombre: existing.name } : null,
        errores,
        avisos,
        _read: read,
      };
    } catch (err) {
      fs.rmSync(workDir, { recursive: true, force: true });
      throw err;
    } finally {
      // _read guarda archivos ya leídos en memoria; los medios se copian en la fase 3
      if (!overrides.keepWork) fs.rmSync(workDir, { recursive: true, force: true });
    }
  }

  const publicPreview = ({ _read, ...rest }) => rest;

  return {
    catalog({ space = null } = {}) {
      ensureCatalogRows();
      const rows = db().prepare("SELECT * FROM knowledge_libraries WHERE status = 'ACTIVE' ORDER BY name COLLATE NOCASE").all();
      const list = rows.map(summarize);
      return space ? list.filter((l) => l.espacios.includes(space)) : list;
    },

    describe(id) {
      ensureCatalogRows();
      const row = getRow(id);
      const base = summarize(row);
      const pieces = row.slug ? piecesRepo.listCurrent({ library: row.slug }).map((r) => r.content) : [];
      const docs = db()
        .prepare("SELECT id, title, description, document_type, content FROM knowledge_documents WHERE library_id = ? AND status = 'ACTIVE' ORDER BY title COLLATE NOCASE")
        .all(row.id);
      return {
        ...base,
        piezas: pieces
          .filter((p) => !['diccionario'].includes(p.tipo))
          .map((p) => ({ id: p.id, tipo: p.tipo, nombre: pieceName(p), estado: p.estado ?? null, confianza: p.confianza ?? null })),
        contenido: docs.map((d) => ({ id: d.id, titulo: d.title, descripcion: d.description, tipo: d.document_type, contenido: d.content })),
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
        .map((d) => ({
          titulo: d.title,
          descripcion: d.description,
          tipo: DOC_TYPES.has(d.document_type) ? d.document_type : 'TEXT',
          contenido: d.content ?? '',
          metadata: JSON.parse(d.metadata_json || '{}'),
        }));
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
          espacios: info.espacios,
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
      const p = preview(source, overrides);
      const result = publicPreview(p);
      if (!p.ok) return { ...result, importada: false };
      const now = clock.nowIso();
      let libId = p.reemplaza?.id ?? null;
      let report = null;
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
          db().prepare('DELETE FROM knowledge_documents WHERE library_id = ?').run(libId);
          for (const d of p._read.documentos) {
            db().prepare(`
              INSERT INTO knowledge_documents (id, library_id, category_id, title, description, document_type, content, content_reference, source_id, metadata_json, version, status, created_at, updated_at)
              VALUES (?, ?, NULL, ?, ?, ?, ?, NULL, NULL, ?, 1, 'ACTIVE', ?, ?)
            `).run(randomUUID(), libId, d.titulo.trim(), d.descripcion ?? '', d.tipo ?? 'TEXT', d.contenido ?? '', JSON.stringify(d.metadata ?? {}), now, now);
          }
        }
      });
      auditService?.recordOperation?.({
        operation_type: 'knowledge.library.import', entity_type: 'KnowledgeLibrary', entity_id: libId,
        source_id: 'USER_UI', outcome: 'SUCCESS', reason: `Biblioteca importada: ${p.nombre} (${p.etiqueta.texto})`,
      });
      return { ...result, importada: true, id: libId, carga: report ? { nuevas: report.nuevas, nuevas_versiones: report.nuevas_versiones, actualizadas: report.actualizadas, sin_cambios: report.sin_cambios, retiradas: report.retiradas } : null };
    },

    // Borrar exige escribir el nombre exacto de la biblioteca (L-3, H-37).
    deleteLibrary(id, { confirmName } = {}) {
      const row = getRow(id);
      if (String(confirmName ?? '').trim() !== row.name.trim()) {
        throw new NexusError(ERROR_CODES.PERMISSION_DENIED, `Para borrar escribe el nombre exacto de la biblioteca: ${row.name}`, { field: 'confirmName' });
      }
      const counts = { datos: 0, documentos: 0 };
      transactionService.executeAtomicOperation(() => {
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
      auditService?.recordOperation?.({
        operation_type: 'knowledge.library.delete', entity_type: 'KnowledgeLibrary', entity_id: row.id,
        source_id: 'USER_UI', outcome: 'SUCCESS', reason: `Biblioteca borrada por el usuario: ${row.name} (${counts.datos} datos, ${counts.documentos} documentos)`,
        is_security_event: true,
      });
      return { borrada: true, id: row.id, nombre: row.name, ...counts };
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
}
