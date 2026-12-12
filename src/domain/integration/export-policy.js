// Fase B: qué puede salir de la computadora, por destino y por campo.
// Reemplaza la idea de un solo interruptor global para lo que Nexus entrega a
// otros programas (bandeja de salida, clima). Lo que está en NUNCA no se puede
// activar desde ninguna parte: ni el usuario ni la IA.
//
// Decisión del plan: horarios, comidas y ejercicio en forma general; nunca
// salud clínica, finanzas, ánimo, peso ni notas personales.

export const EXPORT_FIELDS = Object.freeze({
  'agenda.horarios': { texto: 'Horas de inicio y fin de cada bloque, con su tipo general (trabajo, ejercicio, comida…)', permitido: true },
  'agenda.titulos': { texto: 'Título de cada bloque del plan del día', permitido: true },
  'menu.comidas': { texto: 'Nombre de la receta de cada comida del menú', permitido: true },
  'ejercicio.sesiones': { texto: 'Nombre de la rutina y minutos de cada sesión', permitido: true },
  'pendientes.titulos': { texto: 'Título de tareas y pendientes del día', permitido: true },
  'ubicacion.ciudad': { texto: 'Coordenadas aproximadas de tu ciudad (para el clima)', permitido: true },
  'salud.clinica': { texto: 'Estudios, diagnósticos y datos clínicos', permitido: false },
  'salud.molestias': { texto: 'Molestias y dolores registrados', permitido: false },
  'bienestar.animo': { texto: 'Ánimo, energía y estrés', permitido: false },
  'cuerpo.peso': { texto: 'Peso y medidas', permitido: false },
  'finanzas.montos': { texto: 'Montos, pagos, ahorro y gastos', permitido: false },
  'finanzas.cuentas': { texto: 'Cuentas y movimientos', permitido: false },
  'notas.personales': { texto: 'Notas, memoria y conversaciones', permitido: false },
});

export const NEVER_EXPORT = Object.freeze(Object.keys(EXPORT_FIELDS).filter((k) => !EXPORT_FIELDS[k].permitido));

export const EXPORT_DESTINATIONS = Object.freeze({
  bandeja_salida: { texto: 'Carpeta de salida para agentes externos (Gemini Tasks, Meta Muse…)', sugeridos: ['agenda.horarios', 'agenda.titulos', 'menu.comidas', 'ejercicio.sesiones'] },
  clima: { texto: 'Servicio de clima (Open-Meteo)', sugeridos: ['ubicacion.ciudad'] },
});

// Decisión del 2026-12-12: la entrega de planes viene ENCENDIDA (automatizar lo
// más posible). Sale a la carpeta que el usuario elige (local o compartida) y
// solo con horarios, títulos, comidas, ejercicio y pendientes; lo que está en
// NUNCA (salud, ánimo, peso, finanzas, notas) sigue sin salir. El clima, que sí
// se conecta a internet, sigue apagado hasta que el usuario lo active.
export const DEFAULT_OUTBOX_FIELDS = Object.freeze(['agenda.horarios', 'agenda.titulos', 'menu.comidas', 'ejercicio.sesiones', 'pendientes.titulos']);

export function defaultExportPolicy() {
  return {
    destinos: Object.fromEntries(Object.keys(EXPORT_DESTINATIONS).map((d) => [d, d === 'bandeja_salida'
      ? { activo: true, campos: [...DEFAULT_OUTBOX_FIELDS] }
      : { activo: false, campos: [] }])),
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
      else if (!EXPORT_FIELDS[campo].permitido) errors.push(`${dest}: ${campo} (${EXPORT_FIELDS[campo].texto}) nunca sale de tu computadora.`);
    }
  }
  return errors;
}

// ¿Puede salir este campo a este destino?
export function allows(policy, destino, campo) {
  if (!EXPORT_FIELDS[campo]?.permitido) return false;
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
