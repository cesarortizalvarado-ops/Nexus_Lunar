// Paso 13 (T-6): cuándo Nexus arma solo el borrador de la semana siguiente.
// Pura: recibe la fecha y hora local y responde qué semana armar (o nada).
export const DEFAULT_AUTO_BUILD_RULES = Object.freeze({ dia_semana: 6, hora: '21:00', rescate_domingo: true });

const addDays = (dateStr, n) => {
  const d = new Date(`${dateStr}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

// local: { date: 'YYYY-MM-DD', time: 'HH:MM', dow: 0..6 }
export function autoBuildTarget(local, rules = DEFAULT_AUTO_BUILD_RULES) {
  const r = { ...DEFAULT_AUTO_BUILD_RULES, ...(rules ?? {}) };
  // Del día del armado a las HH:MM en adelante: la semana que empieza el domingo siguiente
  if (local.dow === r.dia_semana && local.time >= r.hora) {
    const diasAlDomingo = (7 - local.dow) % 7 || 7;
    return { weekStart: addDays(local.date, diasAlDomingo), motivo: `Es ${local.time} del día de armado: se prepara la semana siguiente.` };
  }
  // Rescate: si el equipo estaba apagado, el domingo todavía se arma la semana que empieza hoy
  if (r.rescate_domingo && local.dow === 0) {
    return { weekStart: local.date, motivo: 'El equipo no armó el borrador anoche: se arma hoy domingo.' };
  }
  return null;
}
