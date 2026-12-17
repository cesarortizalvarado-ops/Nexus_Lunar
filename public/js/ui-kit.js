// Piezas comunes de la interfaz: iconos de línea y estados vacíos que dicen qué hacer.
import { escapeHtml } from './api.js';

const TRAZOS = {
  agenda: '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/>',
  habito: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  aviso: '<path d="M12 4l9 16H3z"/><path d="M12 10v4M12 17.2v.1"/>',
  dinero: '<rect x="3" y="6" width="18" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/>',
  tarea: '<rect x="5" y="4" width="14" height="16" rx="2"/><path d="M9 9h6M9 13h6"/>',
  comida: '<path d="M7 4v8a2 2 0 002 2v6M11 4v8M7 8h4M17 4c-2 2-2.5 5-2 8h2v8"/>',
  salud: '<path d="M12 20s-7-4.4-7-10a4 4 0 017-2.6A4 4 0 0119 10c0 5.6-7 10-7 10z"/>',
  libro: '<path d="M5 4h4v16H5zM11 4h3v16h-3zM16 5l3.5-.8 2 15.4-3.5.6z"/>',
  lista: '<path d="M8 6h12M8 12h12M8 18h12M4 6h.1M4 12h.1M4 18h.1"/>',
  mas: '<path d="M12 5v14M5 12h14"/>',
};

export function icono(nombre, clase = '') {
  return `<svg class="ui-icon ${clase}" viewBox="0 0 24 24" aria-hidden="true">${TRAZOS[nombre] ?? TRAZOS.lista}</svg>`;
}

// Estado vacío: qué falta y el siguiente paso. accion = { texto, vista } (vista de data-jump-view) o { texto, atributos }
export function vacio({ icon = 'lista', titulo, texto = '', accion = null }) {
  const boton = accion
    ? `<button type="button" class="btn btn-secondary btn-sm" ${accion.vista ? `data-jump-view="${escapeHtml(accion.vista)}"` : (accion.atributos ?? '')}>${escapeHtml(accion.texto)}</button>`
    : '';
  return `<div class="empty-hint">${icono(icon)}<div><strong>${escapeHtml(titulo)}</strong>${texto ? `<small>${escapeHtml(texto)}</small>` : ''}${boton}</div></div>`;
}

// Título de tarjeta con icono de línea
export const tituloConIcono = (nombre, texto) => `<h3 class="title-icon">${icono(nombre)}<span>${escapeHtml(texto)}</span></h3>`;
