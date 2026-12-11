// Catálogo único de bibliotecas (L-1, L-5). Puro: sin base de datos.
//
// Etiqueta: dice lo que la biblioteca DECLARA sobre el origen de sus datos.
// Nunca bloquea; solo informa al importar y en cada espacio.

import { FICTITIOUS_SOURCE_ID, MIN_SOURCES_FOR_VERIFIED } from './library-validator.js';

export const LIBRARY_LABELS = Object.freeze({
  ficticia: { codigo: 'ficticia', texto: 'Ficticia', aviso: 'Tiene datos inventados para probar. No la uses para planear tu vida real.' },
  propia: { codigo: 'propia', texto: 'Datos propios', aviso: 'Sus datos vienen de su autor (por ejemplo, de su trabajo) y no se pueden comprobar con fuentes públicas.' },
  en_construccion: { codigo: 'en_construccion', texto: 'En construcción', aviso: 'Tiene datos en borrador, por verificar o sin fuente. Se puede usar, pero revísala.' },
  verificada: { codigo: 'verificada', texto: 'Verificada', aviso: 'Cada dato declara al menos dos fuentes confiables con fecha de consulta.' },
});

// Espacios de Nexus donde se muestra cada tipo de pieza.
const SPACES_BY_TYPE = Object.freeze({
  alimento: ['nutrition'],
  receta: ['nutrition'],
  semana_tipo: ['nutrition'],
  ejercicio: ['health'],
  musculo: ['health'],
  rutina: ['health'],
  rutina_semanal: ['health'],
  regla_progresion: ['health'],
});

export const KNOWN_SPACES = Object.freeze(['finance', 'health', 'nutrition', 'mental', 'growth', 'learning', 'home_logistics', 'creative', 'career', 'social']);

// R3: etiqueta general de cada biblioteca = el ÁREA DE VIDA a la que pertenece.
// Lista cerrada (sin texto libre, para evitar errores de escritura). Una biblioteca, un área.
// "general" y "agenda" no son espacios del menú: sus bibliotecas se ven en la sección Bibliotecas.
export const LIBRARY_AREAS = Object.freeze({
  general: 'General (la usan varias áreas)',
  agenda: 'Agenda y planeación',
  growth: 'Metas y hábitos',
  finance: 'Finanzas',
  health: 'Salud física',
  nutrition: 'Nutrición',
  mental: 'Salud mental',
  learning: 'Aprendizaje',
  creative: 'Creativo',
  home_logistics: 'Hogar, vehículos y documentos',
  career: 'Trabajo',
  social: 'Vida y relaciones',
});

/** Área más probable según los tipos de pieza (la de más piezas); si no se sabe, "general". */
export function inferLibraryArea(pieceTypes = []) {
  const votes = new Map();
  for (const t of pieceTypes) for (const s of SPACES_BY_TYPE[t] ?? []) votes.set(s, (votes.get(s) ?? 0) + 1);
  if (votes.size === 0) return 'general';
  return [...votes.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0][0];
}

/**
 * Decide el área de una biblioteca.
 * area: la que dice la ficha o eligió el usuario; espacios: ficha vieja (lista).
 * Devuelve { area } o { error }; con fichas viejas de varios espacios, { area, aviso }.
 */
export function resolveLibraryArea({ area = null, espacios = null, pieceTypes = [] } = {}) {
  if (area !== null && area !== undefined && area !== '') {
    if (!Object.hasOwn(LIBRARY_AREAS, area)) return { error: `Área desconocida: "${area}". Usa una de: ${Object.keys(LIBRARY_AREAS).join(', ')}.` };
    return { area };
  }
  const list = Array.isArray(espacios) ? [...new Set(espacios.filter((s) => Object.hasOwn(LIBRARY_AREAS, s)))] : [];
  if (list.length === 1) return { area: list[0] };
  const inferred = inferLibraryArea(pieceTypes);
  if (list.length > 1) {
    const elegida = list.includes(inferred) ? inferred : list[0];
    return { area: elegida, aviso: `La ficha decía varios espacios (${list.join(', ')}); ahora cada biblioteca pertenece a una sola área: ${LIBRARY_AREAS[elegida]}. Puedes cambiarla en Bibliotecas.` };
  }
  return { area: inferred };
}

function sourcesOf(piece) {
  const list = [];
  if (typeof piece.fuente === 'string') list.push(piece.fuente);
  if (Array.isArray(piece.fuentes)) list.push(...piece.fuentes.filter((f) => typeof f === 'string'));
  return [...new Set(list)];
}

const DATA_TYPES_WITHOUT_SOURCE = new Set(['fuente', 'diccionario', 'guia']);

/**
 * pieces: contenidos de las piezas vigentes de UNA biblioteca.
 * documentos: cantidad de "contenido para ti" (textos, listas, medios).
 */
export function computeLibraryLabel(pieces = [], { documentos = 0 } = {}) {
  const byId = new Map(pieces.map((p) => [p.id, p]));
  const isFictitious = (id) => id === FICTITIOUS_SOURCE_ID || byId.get(id)?.confianza === 'ficticio';
  const isOwn = (id) => byId.get(id)?.confianza === 'propia';
  const data = pieces.filter((p) => !DATA_TYPES_WITHOUT_SOURCE.has(p.tipo));

  const fictitious = data.filter((p) => sourcesOf(p).some(isFictitious));
  if (fictitious.length > 0) {
    return { ...LIBRARY_LABELS.ficticia, motivo: `${fictitious.length} de ${data.length} datos usan una fuente ficticia.` };
  }
  const own = data.filter((p) => sourcesOf(p).some(isOwn));
  if (own.length > 0) {
    return { ...LIBRARY_LABELS.propia, motivo: `${own.length} de ${data.length} datos vienen de una fuente propia.` };
  }
  if (data.length === 0) {
    // Biblioteca recién creada: manda el origen que declaró su autor
    const declared = pieces.filter((p) => p.tipo === 'fuente').map((p) => p.confianza);
    if (declared.includes('ficticio')) return { ...LIBRARY_LABELS.ficticia, motivo: 'Su fuente declarada es ficticia.' };
    if (declared.includes('propia')) return { ...LIBRARY_LABELS.propia, motivo: 'Su fuente declarada es propia.' };
    return documentos > 0
      ? { ...LIBRARY_LABELS.propia, motivo: 'Solo tiene contenido escrito por su autor, sin fuentes declaradas.' }
      : { ...LIBRARY_LABELS.en_construccion, motivo: 'Todavía está vacía.' };
  }
  const notVerified = data.filter((p) => {
    if (p.estado !== 'verificado') return true;
    const real = sourcesOf(p).filter((f) => !isFictitious(f));
    return real.length < MIN_SOURCES_FOR_VERIFIED || real.some((f) => byId.has(f) && !byId.get(f).fecha_consulta);
  });
  if (notVerified.length > 0) {
    return { ...LIBRARY_LABELS.en_construccion, motivo: `${notVerified.length} de ${data.length} datos aún no están verificados con dos fuentes.` };
  }
  return { ...LIBRARY_LABELS.verificada, motivo: `Los ${data.length} datos están verificados.` };
}

/** Espacios donde conviene mostrar la biblioteca, según lo que contiene. */
export function inferLibrarySpaces(pieceTypes = []) {
  const spaces = new Set();
  for (const t of pieceTypes) for (const s of SPACES_BY_TYPE[t] ?? []) spaces.add(s);
  return [...spaces];
}

export function normalizeSpaces(spaces) {
  if (!Array.isArray(spaces)) return [];
  return [...new Set(spaces.filter((s) => KNOWN_SPACES.includes(s)))];
}

/** Nombre corto válido para una biblioteca a partir de su título. */
export function slugify(text) {
  const base = String(text ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return base || 'biblioteca';
}

export function countPieceTypes(pieces = []) {
  const out = {};
  for (const p of pieces) out[p.tipo] = (out[p.tipo] ?? 0) + 1;
  return out;
}

// Contenido para ti: tipos y límites (L-2)
export const MEDIA_RULES = Object.freeze({
  imagen: { exts: ['.png', '.jpg', '.jpeg', '.webp', '.gif'], maxMb: 25 },
  video: { exts: ['.mp4', '.webm'], maxMb: 500 },
  archivo: { exts: ['.pdf', '.txt', '.md', '.csv'], maxMb: 50 },
});
export const MIME_BY_EXT = Object.freeze({
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif',
  '.mp4': 'video/mp4', '.webm': 'video/webm', '.pdf': 'application/pdf', '.txt': 'text/plain', '.md': 'text/markdown', '.csv': 'text/csv',
});

export function mediaKindForName(name) {
  const ext = (String(name).match(/\.[^.]+$/)?.[0] ?? '').toLowerCase();
  return Object.entries(MEDIA_RULES).find(([, r]) => r.exts.includes(ext))?.[0] ?? null;
}
