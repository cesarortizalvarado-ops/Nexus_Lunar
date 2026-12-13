// Menú nuevo: «Espacios» y «Transversales» son tarjetas que abren cada pantalla.
// Las imágenes son de la persona (data/imagenes/); sin ellas, la tarjeta va lisa.
import { apiFetch, escapeHtml } from '../api.js';
import { state } from '../state.js';

const GRUPOS = [
  ['salud', 'Salud', [['health', 'Salud física', 'Ejercicio, citas y molestias', 'salud-fisica'], ['nutrition', 'Nutrición', 'Menú, recetas y despensa', 'nutricion'], ['mental', 'Salud mental', 'Ánimo, sueño y estrés', 'salud-mental']]],
  ['dinero', 'Trabajo y dinero', [['career', 'Trabajo', 'Entregables, clientes y jornadas', 'trabajo'], ['finance', 'Finanzas', 'Cuentas, pagos y ahorro', 'finanzas'], ['fiscal', 'Fiscal', 'Declaraciones y deducibles', 'fiscal'], ['creative', 'Creativo', 'Piezas, ideas y canales', 'creativo']]],
  ['aprender', 'Aprendizaje', [['learning', 'Aprendizaje', 'Cursos, repasos y notas', 'aprendizaje']]],
  ['casa', 'Casa y personas', [['family_care', 'Familia', 'Cuidados, mascotas y citas', 'familia'], ['home_logistics', 'Hogar', 'Documentos, vehículos y mantenimiento', 'hogar'], ['social', 'Vida y ocio', 'Personas, viajes y ocio', 'vida-y-ocio']]],
];
const TRANSVERSALES = [['growth', 'Proyectos', 'Cruzan varias áreas y avanzan por etapas', 'proyectos'], ['growth', 'Metas', 'A dónde vas', 'metas'], ['growth', 'Hábitos', 'Lo que haces cada día', 'habitos']];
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

function tarjeta([vista, nombre, detalle, imagen], grupo) {
  const url = imagenes.get(imagen);
  return `<button type="button" class="hub-card grupo-${grupo}${url ? ' con-imagen' : ''}" data-jump-view="${vista}"${url ? ` style="--imagen:url('${escapeHtml(url)}')"` : ''}>
    <span class="hub-name">${escapeHtml(nombre)}</span>
    <span class="hub-detail">${escapeHtml(detalle)}</span>
  </button>`;
}

export function renderSpacesHub(contentEl) {
  const activos = new Set(Array.isArray(state.enabledSpaces) ? state.enabledSpaces : []);
  contentEl.innerHTML = GRUPOS.map(([id, titulo, lista]) => {
    const visibles = lista.filter(([v]) => !OPCIONALES.has(v) || activos.has(v));
    return visibles.length ? `<section class="hub-group grupo-${id}"><h2>${escapeHtml(titulo)}</h2><div class="hub-grid">${visibles.map((t) => tarjeta(t, id)).join('')}</div></section>` : '';
  }).join('');
}

export function renderTransversalHub(contentEl) {
  contentEl.innerHTML = `<div class="hub-grid alto">${TRANSVERSALES.map((t) => tarjeta(t, 'transversal')).join('')}</div>`;
}
