// Fase B: qué puede salir de la computadora, por destino y por campo.
//
// Decisión del 2026-12-12 (bloque C): en los planes puede salir TODO (montos,
// peso, IMC, calorías, salud, ánimo, molestias), encendido de fábrica; el
// usuario apaga lo que le moleste. Eso vale solo para la carpeta de planes: el
// servicio de clima, que es de un tercero, recibe únicamente la ubicación.

export const EXPORT_FIELDS = Object.freeze({
  'agenda.horarios': { texto: 'Horas de inicio y fin de cada bloque, con su tipo general (trabajo, ejercicio, comida…)' },
  'agenda.titulos': { texto: 'Título de cada bloque del plan' },
  'menu.comidas': { texto: 'Menú: recetas, porciones e ingredientes, y lista de compras' },
  'ejercicio.sesiones': { texto: 'Rutina: ejercicios, series, repeticiones y descansos' },
  'pendientes.titulos': { texto: 'Título de tareas y pendientes' },
  'salud.clinica': { texto: 'Estudios, diagnósticos y datos clínicos' },
  'salud.molestias': { texto: 'Molestias y dolores registrados' },
  'bienestar.animo': { texto: 'Ánimo, energía, estrés y sueño' },
  'bienestar.cuestionarios': { texto: 'Cuestionarios de salud mental y tus checks diarios' },
  'cuerpo.peso': { texto: 'Peso, IMC y metas de calorías' },
  'finanzas.montos': { texto: 'Montos, pagos, ahorro y gastos' },
  'finanzas.cuentas': { texto: 'Cuentas y movimientos' },
  'notas.personales': { texto: 'Notas de la noche y del día' },
  'ubicacion.ciudad': { texto: 'Tu ciudad y sus coordenadas aproximadas (para el clima)' },
  'ubicacion.ip': { texto: 'Tu dirección de internet (IP), para saber en qué ciudad estás' },
});

const PLAN_FIELDS = Object.freeze(Object.keys(EXPORT_FIELDS).filter((k) => !k.startsWith('ubicacion.')));

export const EXPORT_DESTINATIONS = Object.freeze({
  bandeja_salida: { texto: 'Carpeta de tus planes (la leen Gemini Tasks, Meta Muse…)', admite: PLAN_FIELDS, sugeridos: PLAN_FIELDS },
  clima: { texto: 'Clima (Open-Meteo) y ubicación por internet (ipapi.co)', admite: Object.freeze(['ubicacion.ciudad', 'ubicacion.ip']), sugeridos: Object.freeze(['ubicacion.ciudad', 'ubicacion.ip']) },
});

export const DEFAULT_OUTBOX_FIELDS = PLAN_FIELDS;

export function defaultExportPolicy() {
  return {
    destinos: Object.fromEntries(Object.keys(EXPORT_DESTINATIONS).map((d) => [d, { activo: true, campos: [...EXPORT_DESTINATIONS[d].admite] }])),
  };
}

export function validateExportPolicy(policy) {
  const errors = [];
  const destinos = policy?.destinos ?? {};
  for (const [dest, conf] of Object.entries(destinos)) {
    if (!EXPORT_DESTINATIONS[dest]) { errors.push(`Destino desconocido: ${dest}.`); continue; }
    if (typeof conf?.activo !== 'boolean') errors.push(`${dest}: "activo" debe ser sí o no.`);
    for (const campo of conf?.campos ?? []) {
      if (!EXPORT_FIELDS[campo]) errors.push(`${dest}: campo desconocido ${campo}.`);
      else if (!EXPORT_DESTINATIONS[dest].admite.includes(campo)) errors.push(`${dest}: ${campo} (${EXPORT_FIELDS[campo].texto}) no se envía a este destino.`);
    }
  }
  return errors;
}

// ¿Puede salir este campo a este destino?
export function allows(policy, destino, campo) {
  if (!EXPORT_DESTINATIONS[destino]?.admite.includes(campo)) return false;
  const conf = policy?.destinos?.[destino];
  return Boolean(conf?.activo && (conf.campos ?? []).includes(campo));
}

// Deja solo los campos permitidos de un paquete { campo: valor }
export function filterExport(policy, destino, paquete = {}) {
  const datos = {};
  const omitidos = [];
  for (const [campo, valor] of Object.entries(paquete)) {
    if (allows(policy, destino, campo)) datos[campo] = valor;
    else omitidos.push(campo);
  }
  return { datos, omitidos };
}
