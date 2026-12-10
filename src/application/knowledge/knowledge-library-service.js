// Carga y lectura de bibliotecas del protocolo (docs/conocimiento/PROTOCOLO_BIBLIOTECAS.md)
// en la tabla knowledge_pieces (migración v23).
//
// Reglas de carga:
// 1. Primero se valida todo; con un solo error no se carga nada.
// 2. Todo o nada: la carga va en una sola transacción.
// 3. Una pieza con versión nunca cambia de contenido sin subir de versión: un plan
//    sellado puede nombrarla. La versión anterior se conserva como no vigente.
// 4. Las piezas que desaparecen de la carpeta se retiran (no se borran).
// 5. Un id no puede pertenecer a dos bibliotecas a la vez.

import { createHash } from 'node:crypto';
import { ERROR_CODES, NexusError } from '../../shared/errors.js';
import {
  FICTITIOUS_SOURCE_ID,
  collectLibraryPieces,
  validateKnowledgeLibraries,
} from '../../domain/knowledge/library-validator.js';

function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).sort().map((k) => [k, canonical(value[k])]));
  }
  return value;
}

export function hashPiece(piece) {
  return createHash('sha256').update(JSON.stringify(canonical(piece))).digest('hex');
}

function usesFictitiousSource(piece, fictitiousIds) {
  const sources = [piece.fuente, ...(Array.isArray(piece.fuentes) ? piece.fuentes : [])];
  return sources.some((s) => fictitiousIds.has(s));
}

class LoadAborted extends Error {}

export function createKnowledgeLibraryService({ knowledgePiecesRepository: repo, transactionService, clock }) {
  return {
    // archivos: [{ archivo, contenido }] ya leídos. library: nombre de la carpeta.
    loadLibrary({ library, archivos, allowFictitious = true }) {
      if (typeof library !== 'string' || !/^[a-z0-9][a-z0-9_-]*$/.test(library)) {
        throw new NexusError(ERROR_CODES.VALIDATION_ERROR, 'El nombre de la biblioteca debe usar minúsculas, números, "-" o "_".', { field: 'library' });
      }
      const validation = validateKnowledgeLibraries(archivos);
      const report = {
        ok: false,
        library,
        nuevas: 0,
        nuevas_versiones: 0,
        actualizadas: 0,
        sin_cambios: 0,
        retiradas: 0,
        errores: [...validation.errores],
        avisos: validation.avisos,
      };
      if (!validation.ok) return report;

      const pieces = collectLibraryPieces(archivos);
      const fictitiousIds = new Set(
        pieces.filter(({ pieza }) => pieza.tipo === 'fuente' && pieza.confianza === 'ficticio').map(({ pieza }) => pieza.id)
      );
      fictitiousIds.add(FICTITIOUS_SOURCE_ID);
      if (!allowFictitious) {
        const fictitious = pieces.filter(({ pieza }) => pieza.tipo !== 'fuente' && usesFictitiousSource(pieza, fictitiousIds));
        if (fictitious.length > 0) {
          report.errores.push({
            archivo: null,
            pieza: fictitious[0].pieza.id,
            regla: 'ficticio_en_datos_reales',
            mensaje: `${fictitious.length} piezas usan fuentes ficticias y esta base es de datos reales: no se carga nada.`,
          });
          return report;
        }
      }

      const now = clock.nowIso();
      const error = (archivo, pieza, regla, mensaje) => report.errores.push({ archivo, pieza, regla, mensaje });
      try {
        transactionService.executeAtomicOperation(() => {
          const seen = new Set();
          for (const { archivo, pieza } of pieces) {
            seen.add(pieza.id);
            const versioned = Number.isInteger(pieza.version);
            const row = {
              piece_id: pieza.id,
              version: versioned ? pieza.version : 1,
              piece_type: pieza.tipo,
              state: typeof pieza.estado === 'string' ? pieza.estado : 'sin_estado',
              library,
              source_file: archivo,
              content_json: JSON.stringify(pieza),
              content_hash: hashPiece(pieza),
              loaded_at: now,
            };
            const current = repo.findCurrent(row.piece_id);
            if (!current) {
              if (repo.findVersion(row.piece_id, row.version)) {
                error(archivo, row.piece_id, 'version_retirada', `La versión ${row.version} ya existió y fue retirada; sube la versión para volver a cargarla.`);
              } else {
                repo.insert(row);
                report.nuevas += 1;
              }
            } else if (current.library !== library) {
              error(archivo, row.piece_id, 'otra_biblioteca', `Este id ya pertenece a la biblioteca "${current.library}".`);
            } else if (current.version === row.version) {
              if (current.content_hash === row.content_hash) {
                report.sin_cambios += 1;
              } else if (versioned) {
                error(archivo, row.piece_id, 'contenido_sin_version', `Cambió el contenido pero sigue en la versión ${row.version}: sube "version" para no alterar los planes que ya la usan.`);
              } else {
                repo.replaceContent(row);
                report.actualizadas += 1;
              }
            } else if (current.version < row.version) {
              repo.retire(current.piece_id, current.version, now);
              repo.insert(row);
              report.nuevas_versiones += 1;
            } else {
              error(archivo, row.piece_id, 'version_menor', `La base ya tiene la versión ${current.version}; la carpeta trae la ${row.version}.`);
            }
          }
          for (const current of repo.listCurrent({ library })) {
            if (!seen.has(current.piece_id)) {
              repo.retire(current.piece_id, current.version, now);
              report.retiradas += 1;
            }
          }
          if (report.errores.length > 0) throw new LoadAborted();
        });
      } catch (err) {
        if (!(err instanceof LoadAborted)) throw err;
        report.nuevas = 0;
        report.nuevas_versiones = 0;
        report.actualizadas = 0;
        report.retiradas = 0;
        report.sin_cambios = 0;
        return report;
      }
      report.ok = true;
      return report;
    },

    // Contenido de la pieza vigente, o de una versión exacta (para planes sellados).
    getPiece(pieceId, { version = null } = {}) {
      const row = version === null ? repo.findCurrent(pieceId) : repo.findVersion(pieceId, version);
      return row ? row.content : null;
    },

    listPieces({ tipo = null, library = null } = {}) {
      return repo.listCurrent({ pieceType: tipo, library }).map((r) => r.content);
    },

    listLibraries() {
      return repo.listLibraries();
    },
  };
}
