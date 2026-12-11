// Fase F: búsqueda en las bibliotecas con cita de la fuente. Pura y
// determinista (sin IA): el asistente la usa para explicar el plan y debe
// decir de qué biblioteca y de qué fuente sale cada dato.

const fold = (s) => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const STOP = new Set(['de', 'la', 'el', 'los', 'las', 'y', 'en', 'un', 'una', 'para', 'con', 'que', 'por', 'del', 'al', 'a', 'o', 'cuanto', 'cuantas', 'cuantos', 'como', 'es', 'se']);

function tokens(q) {
  return fold(q).split(/[^a-z0-9ñ]+/).filter((t) => t.length > 1 && !STOP.has(t));
}

// Todos los textos de la pieza (con su ruta) y las referencias a fuentes.
function walk(node, pathParts, texts, fuentes) {
  if (node === null || node === undefined) return;
  if (typeof node === 'string') {
    if (/^fuente\.[a-z0-9_.-]+$/.test(node)) fuentes.add(node);
    else texts.push({ ruta: pathParts.join('.'), texto: node });
    return;
  }
  if (typeof node === 'number' || typeof node === 'boolean') {
    texts.push({ ruta: pathParts.join('.'), texto: String(node) });
    return;
  }
  if (Array.isArray(node)) { node.forEach((v, i) => walk(v, [...pathParts, String(i)], texts, fuentes)); return; }
  for (const [k, v] of Object.entries(node)) walk(v, [...pathParts, k], texts, fuentes);
}

const NAME_FIELDS = new Set(['nombre', 'id', 'titulo']);

export function searchLibraryPieces(rows = [], q, { limit = 8, tipo = null } = {}) {
  const terms = tokens(q);
  if (terms.length === 0) return { consulta: q, resultados: [], aviso: 'Escribe qué buscar (por ejemplo, "sentadilla" o "proteína del huevo").' };
  const fuentesById = new Map(rows.filter((r) => r.piece_type === 'fuente' || String(r.piece_id).startsWith('fuente.')).map((r) => [r.piece_id, r.content]));

  const scored = [];
  for (const r of rows) {
    if (tipo && r.piece_type !== tipo) continue;
    if (r.piece_type === 'fuente') continue;
    const texts = [];
    const fuentes = new Set();
    walk(r.content, [], texts, fuentes);
    let score = 0;
    const hits = new Set();
    const matched = [];
    for (const t of texts) {
      const f = fold(t.texto);
      const key = t.ruta.split('.').pop();
      let local = 0;
      for (const term of terms) {
        if (f.includes(term)) { hits.add(term); local += NAME_FIELDS.has(key) ? 5 : 1; }
      }
      if (local > 0) { score += local; if (!NAME_FIELDS.has(key) || key === 'nombre') matched.push(t); }
    }
    if (hits.size === 0) continue;
    score += hits.size * 10; // cubrir más palabras pesa más que repetir una
    const citas = [...fuentes].sort().map((id) => {
      const f = fuentesById.get(id);
      return { id, nombre: f?.nombre ?? id, confianza: f?.confianza ?? 'desconocida', enlace: f?.enlace ?? null };
    });
    const nombre = r.content?.nombre ?? r.piece_id;
    scored.push({
      score,
      pieza: r.piece_id,
      tipo: r.piece_type,
      nombre,
      biblioteca: r.library,
      version: r.version,
      estado: r.state,
      coincidencias: matched.slice(0, 4).map((t) => ({ campo: t.ruta, texto: t.texto.slice(0, 200) })),
      fuentes: citas,
      cita: `${nombre} — biblioteca "${r.library}", ${r.piece_id} v${r.version}${citas.length ? `; fuente: ${citas.map((c) => `${c.nombre} (${c.confianza})`).join(', ')}` : '; sin fuente declarada'}`,
      contenido: r.content,
    });
  }
  scored.sort((a, b) => b.score - a.score || a.pieza.localeCompare(b.pieza));
  return {
    consulta: q,
    resultados: scored.slice(0, Math.max(1, Math.min(25, limit))).map(({ score, ...rest }) => rest),
    total: scored.length,
    instruccion: 'Al responder, cita cada dato con su "cita". Si la fuente es ficticia o está por verificar, dilo.',
  };
}
