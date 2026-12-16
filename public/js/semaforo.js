// Semáforo: siempre icono de línea y palabra, para no depender solo del color.
import { escapeHtml } from './api.js';

const TRAZOS = {
  bien: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  atencion: '<path d="M12 4l9 16H3z"/><path d="M12 10v4M12 17.2v.1"/>',
  mal: '<circle cx="12" cy="12" r="9"/><path d="M8.5 8.5l7 7M15.5 8.5l-7 7"/>',
};

export function semaforo(nivel, palabra) {
  return `<span class="semaforo semaforo-${nivel}"><svg viewBox="0 0 24 24" aria-hidden="true">${TRAZOS[nivel]}</svg>${escapeHtml(palabra)}</span>`;
}

// Un tope (presupuesto, carga): hasta 84 % va bien, 85–99 % atención, 100 % o más pasado
export const nivelDeTope = (razon) => (razon >= 1 ? ['mal', 'Pasado'] : razon >= 0.85 ? ['atencion', 'Cerca del tope'] : ['bien', 'Dentro']);
