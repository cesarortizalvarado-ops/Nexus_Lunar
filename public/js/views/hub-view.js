// Menú nuevo: «Espacios» y «Transversales» son tarjetas que abren cada pantalla.
// Las imágenes son de la persona (data/imagenes/); sin ellas, la tarjeta va lisa.
import { apiFetch, diaMes, escapeHtml, todayLocalIso } from '../api.js';
import { state } from '../state.js';

const GRUPOS = [
  ['salud', 'Salud', [['health', 'Salud física', 'Ejercicio, citas y molestias', 'salud-fisica'], ['nutrition', 'Nutrición', 'Menú, recetas y despensa', 'nutricion'], ['mental', 'Salud mental', 'Ánimo, sueño y estrés', 'salud-mental']]],
  ['dinero', 'Trabajo y dinero', [['career', 'Trabajo', 'Entregables, clientes y jornadas', 'trabajo'], ['finance', 'Finanzas', 'Cuentas, pagos, ahorro y fiscal', 'finanzas']]],
  ['aprender', 'Aprendizaje', [['learning', 'Aprendizaje', 'Cursos, repasos y notas', 'aprendizaje']]],
  ['casa', 'Casa y personas', [['family_care', 'Familia', 'Cuidados, mascotas y citas', 'familia'], ['home_logistics', 'Hogar', 'Documentos, vehículos y mantenimiento', 'hogar'], ['social', 'Vida y ocio', 'Personas, viajes y ocio', 'vida-y-ocio']]],
];
const TRANSVERSALES = [['growth', 'Proyectos', 'Cruzan varias áreas y avanzan por etapas', 'proyectos', 'projects'], ['growth', 'Metas', 'A dónde vas', 'metas', 'goals'], ['growth', 'Hábitos', 'Lo que haces cada día', 'habitos', 'habits']];
// Estos se pueden esconder en Ajustes
const OPCIONALES = new Set(['learning', 'creative', 'home_logistics', 'career', 'social', 'family_care', 'fiscal']);

let imagenes = new Map();

export async function loadAppearance() {
  const data = await apiFetch('/api/appearance/images').catch(() => null);
  imagenes = new Map((data?.archivos ?? []).map((f) => [f.replace(/\.[^.]+$/, ''), `/imagenes/${f}`]));
  const fondo = imagenes.get('fondo');
  document.body.classList.toggle('con-fondo', Boolean(fondo));
  if (fondo) document.body.style.setProperty('--fondo-imagen', `url("${fondo}")`);
}

const AREAS = ['learning', 'home_logistics', 'career', 'social', 'family_care'];

function tarjeta([vista, nombre, detalle, imagen, seccion], grupo, resumen) {
  const url = imagenes.get(imagen);
  return `<button type="button" class="hub-card grupo-${grupo}${url ? ' con-imagen' : ''}" data-jump-view="${vista}"${seccion ? ` data-growth-section="${seccion}"` : ''}${url ? ` style="--imagen:url('${escapeHtml(url)}')"` : ''}>
    <span class="hub-name">${escapeHtml(nombre)}</span>
    ${resumen ? `<span class="hub-figure">${escapeHtml(resumen[0])}</span><span class="hub-detail">${escapeHtml(resumen[1])}</span>` : `<span class="hub-detail">${escapeHtml(detalle)}</span>`}
  </button>`;
}

// Cada tarjeta muestra un dato propio, tomado de lo que Nexus ya sabe
async function resumenes() {
  const hoy = todayLocalIso(state.health?.timezone);
  const [snap, panorama, finanzas, noche, ...areas] = await Promise.all([
    apiFetch('/api/spaces/snapshot').catch(() => null),
    apiFetch(`/api/dashboard/habits-mood?from=${hoy}&to=${hoy}`).catch(() => null),
    apiFetch('/api/finance/summary').catch(() => null),
    apiFetch(`/api/night/context?date=${hoy}`).catch(() => null),
    ...AREAS.map((a) => apiFetch(`/api/spaces/v2/summary?area=${a}`).catch(() => null)),
  ]);
  const out = {};
  const peso = snap?.latestWeight;
  if (peso) out.health = [`${peso.kg} kg`, peso.date ? `peso del ${diaMes(peso.date)}` : 'último peso'];
  if (noche?.comidas?.length) out.nutrition = [`${noche.comidas.length}`, 'comidas en el menú de hoy'];
  const animo = panorama?.dailyMatrix?.at(-1)?.mood?.mood_score;
  if (animo) out.mental = [`${animo} de 5`, 'ánimo de hoy'];
  const dinero = Object.values(finanzas?.currencies ?? {})[0];
  if (dinero) out.finance = [new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN', maximumFractionDigits: 0 }).format(Number(dinero.available_money)), 'disponible'];
  AREAS.forEach((a, i) => {
    const k = areas[i]?.kpis?.[0];
    if (k) out[a] = [String(k.value), k.label.toLowerCase()];
  });
  return out;
}

export async function renderSpacesHub(contentEl) {
  const activos = new Set(Array.isArray(state.enabledSpaces) ? state.enabledSpaces : []);
  const datos = await resumenes();
  contentEl.innerHTML = GRUPOS.map(([id, titulo, lista]) => {
    const visibles = lista.filter(([v]) => !OPCIONALES.has(v) || activos.has(v));
    return visibles.length ? `<section class="hub-group grupo-${id}"><h2>${escapeHtml(titulo)}</h2><div class="hub-grid">${visibles.map((t) => tarjeta(t, id, datos[t[0]])).join('')}</div></section>` : '';
  }).join('');
}

export function renderTransversalHub(contentEl) {
  contentEl.innerHTML = `<div class="hub-grid alto">${TRANSVERSALES.map((t) => tarjeta(t, 'transversal', null)).join('')}</div>`;
}
