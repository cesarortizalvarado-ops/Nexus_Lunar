// C3 (síntesis de expertos §6): reglas de cada espacio de vida. Pura.
// Recibe los datos ya leídos y la semana; devuelve demandas (para colocar),
// anclajes (con hora fija) y avisos. Nunca inventa datos: si falta algo, no
// genera nada o lo avisa. Ninguna regla cambia tus datos.
//
// Datos opcionales que lee de cada elemento de espacio (attrs):
//   Aprendizaje  unidad terminada: completadoEl (o la fecha del último evento)
//                curso con examen: examen (YYYY-MM-DD)
//   Creativo     pieza: etapa sin cambio desde updated_at
//   Hogar        trámite: due_date y diasTramite (cuánto tarda)
//   Relaciones   persona: cumpleanos (MM-DD o YYYY-MM-DD)
//                salida/viaje: due_date y tipo 'viaje'
//   Salud        cita: due_date (y hora)

import { makeDemand } from './demand-contract.js';

export const SPACE_RULES = Object.freeze({
  repasosDias: [1, 3, 7, 14, 30],
  examenSinTemasNuevosDias: 7,
  maxProyectosCreativos: 3,
  etapaAtoradaDias: 14,
  avisoTramiteDias: [90, 30, 7],
  avisoFiscalDias: [60, 30, 7],
  declaracionAnual: '04-30', // personas físicas (SAT); cámbialo si cambia la fecha
  cumpleanosAvisoDias: 7,
  viajePreparacionDias: [14, 7, 2],
  citaAvisoDias: [14, 2],
  actividadMinSemana: 150, // OMS 2020: moderada + 2 × vigorosa
  fuerzaDiasSemana: 2, // OMS
  maxHabitosNuevos: 3,
  habitosNuevosDias: 30,
  animoBajo: 2,
  animoBajoDias: 3,
  jornadaLegalHorasSemana: 48, // jornada vigente; cámbiala si la ley cambia
});

const addDays = (date, n) => {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const dow = (date) => new Date(`${date}T12:00:00Z`).getUTCDay();
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const between = (d, a, b) => d >= a && d <= b;
const daysBetween = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);
const attrsOf = (it) => it.attrs ?? (typeof it.attrs_json === 'string' ? (() => { try { return JSON.parse(it.attrs_json); } catch { return {}; } })() : {});
const src = (it) => ({ area: it.area, entityType: 'space_item', entityId: String(it.id) });
const OPEN_CREATIVE = new Set(['in_production', 'review', 'scheduled', 'active']);

/** Pendientes y avisos que salen de los elementos de los espacios, según los expertos. */
export function spaceRuleDemands({ items = [], weekStart, rules = SPACE_RULES }) {
  const weekEnd = addDays(weekStart, 6);
  const demands = [];
  const avisos = [];
  const live = items.filter((it) => !it.is_deleted);

  // Aprendizaje: repasos a 1, 3, 7, 14 y 30 días de terminar una unidad
  for (const it of live.filter((x) => x.area === 'learning' && x.kind === 'unit' && x.status === 'completed')) {
    const a = attrsOf(it);
    const fin = DATE.test(String(a.completadoEl ?? '')) ? a.completadoEl : it.ultimo_evento ?? null;
    if (!DATE.test(String(fin ?? ''))) continue;
    const fechas = rules.repasosDias.map((d) => addDays(fin, d)).filter((d) => between(d, weekStart, weekEnd));
    for (const f of fechas) {
      demands.push(makeDemand({
        id: `review:${it.id}:${f}`, kind: 'learning', title: `Repaso: ${it.title}`, source: src(it),
        minutesPerWeek: 30, sessionsPerWeek: 1, session: { min: 30, ideal: 30, max: 30 }, notBefore: f, onlyDays: [dow(f)],
        priorityTier: 'IMPORTANT',
        explanation: `Repaso espaciado (1, 3, 7, 14 y 30 días): terminaste "${it.title}" el ${fin}.`,
        details: { espacio: 'learning', repaso_de: fin },
      }));
    }
  }
  // Aprendizaje: la última semana antes de un examen es solo de repaso
  for (const it of live.filter((x) => x.area === 'learning' && ['course', 'unit'].includes(x.kind) && x.status !== 'completed')) {
    const examen = attrsOf(it).examen;
    if (!DATE.test(String(examen ?? ''))) continue;
    const dias = daysBetween(weekStart, examen);
    if (dias < 0 || dias > rules.examenSinTemasNuevosDias + 6) continue;
    if (examen <= addDays(weekEnd, rules.examenSinTemasNuevosDias)) {
      avisos.push(`Aprendizaje: el examen de "${it.title}" es el ${examen}. La última semana es solo de repaso: no agendes temas nuevos.`);
    }
  }

  // Creativo: máximo 3 proyectos activos; una pieza atorada más de 14 días pide destrabar
  const creativos = live.filter((x) => x.area === 'creative' && ['piece', 'creative_project'].includes(x.kind) && OPEN_CREATIVE.has(x.status));
  if (creativos.length > rules.maxProyectosCreativos) {
    avisos.push(`Creativo: tienes ${creativos.length} proyectos activos; lo recomendado es hasta ${rules.maxProyectosCreativos} a la vez. Pausa alguno para avanzar mejor.`);
  }
  for (const it of creativos.filter((x) => x.kind === 'piece')) {
    const desde = String(it.ultimo_evento ?? it.updated_at ?? '').slice(0, 10);
    if (!DATE.test(desde)) continue;
    const dias = daysBetween(desde, weekStart);
    if (dias <= rules.etapaAtoradaDias) continue;
    demands.push(makeDemand({
      id: `unstick:${it.id}:${weekStart}`, kind: 'creative', title: `Destrabar: ${it.title}`, source: src(it),
      minutesPerWeek: 30, sessionsPerWeek: 1, session: { min: 30, ideal: 30, max: 30 }, priorityTier: 'COMPLEMENTARY', energy: 'high',
      explanation: `"${it.title}" lleva ${dias} días sin avanzar; un bloque corto para destrabarla.`,
      details: { espacio: 'creative', dias_sin_avance: dias },
    }));
  }

  // Hogar (90, 30 y 7 días) y Fiscal (60, 30 y 7 días): avisos de vencimiento, con lo que tarda el trámite
  const RENOVABLES = [
    { area: 'home_logistics', kinds: ['obligation'], label: 'Hogar', dias: rules.avisoTramiteDias },
    { area: 'fiscal', kinds: ['document', 'tax_obligation'], label: 'Fiscal', dias: rules.avisoFiscalDias },
  ];
  for (const r of RENOVABLES) {
    for (const it of live.filter((x) => x.area === r.area && r.kinds.includes(x.kind) && !['completed', 'archived'].includes(x.status))) {
      if (!DATE.test(String(it.due_date ?? ''))) continue;
      const dias = daysBetween(weekStart, it.due_date);
      const tarda = Number(attrsOf(it).diasTramite ?? 0);
      const umbral = r.dias.find((u) => dias <= u && dias > u - 7);
      if (tarda > 0 && dias >= 0 && dias <= tarda) {
        avisos.push(`${r.label}: "${it.title}" vence el ${it.due_date} y el trámite tarda unos ${tarda} días: empieza ya.`);
      } else if (umbral !== undefined && dias >= 0) {
        avisos.push(`${r.label}: "${it.title}" vence el ${it.due_date} (en ${dias} días)${tarda ? `; el trámite tarda unos ${tarda} días` : ''}.`);
      }
    }
  }
  // Fiscal: si usas el espacio Fiscal, la declaración anual avisa 60, 30 y 7 días antes
  if (live.some((x) => x.area === 'fiscal')) {
    for (const year of new Set([weekStart.slice(0, 4), weekEnd.slice(0, 4)])) {
      const fecha = `${year}-${rules.declaracionAnual}`;
      const yaRegistrada = live.some((x) => x.area === 'fiscal' && x.kind === 'tax_obligation' && x.due_date === fecha);
      const dias = daysBetween(weekStart, fecha);
      if (!yaRegistrada && rules.avisoFiscalDias.some((u) => dias <= u && dias > u - 7)) {
        avisos.push(`Fiscal: la declaración anual vence el ${fecha} (en ${dias} días). Junta tus constancias y deducibles.`);
      }
    }
  }

  // Relaciones: cumpleaños (aviso 7 días antes y bloque corto el mismo día)
  for (const it of live.filter((x) => ((x.area === 'social' && x.kind === 'person') || (x.area === 'family_care' && ['dependent', 'pet'].includes(x.kind))) && x.status !== 'archived')) {
    const c = String(attrsOf(it).cumpleanos ?? '');
    const md = /^\d{4}-\d{2}-\d{2}$/.test(c) ? c.slice(5) : /^\d{2}-\d{2}$/.test(c) ? c : null;
    if (!md) continue;
    for (const year of [weekStart.slice(0, 4), weekEnd.slice(0, 4), addDays(weekEnd, rules.cumpleanosAvisoDias).slice(0, 4)]) {
      const fecha = `${year}-${md}`;
      if (between(fecha, weekStart, weekEnd)) {
        demands.push(makeDemand({
          id: `bday:${it.id}:${fecha}`, kind: 'social', title: `Felicitar a ${it.title}`, source: src(it),
          minutesPerWeek: 30, sessionsPerWeek: 1, session: { min: 30, ideal: 30, max: 30 }, onlyDays: [dow(fecha)], notBefore: fecha, dueDate: fecha,
          priorityTier: 'IMPORTANT', explanation: `Hoy es el cumpleaños de ${it.title}.`, details: { espacio: 'social', cumpleanos: fecha },
        }));
      } else if (between(fecha, addDays(weekEnd, 1), addDays(weekEnd, rules.cumpleanosAvisoDias))) {
        avisos.push(`${it.area === 'family_care' ? 'Familia' : 'Relaciones'}: el cumpleaños de ${it.title} es el ${fecha}.`);
      }
    }
  }
  // Relaciones: preparar un viaje 14, 7 y 2 días antes
  for (const it of live.filter((x) => x.area === 'social' && x.kind === 'plan' && ['planning', 'confirmed'].includes(x.status))) {
    if (attrsOf(it).tipo !== 'viaje' || !DATE.test(String(it.due_date ?? ''))) continue;
    for (const d of rules.viajePreparacionDias) {
      const f = addDays(it.due_date, -d);
      if (!between(f, weekStart, weekEnd)) continue;
      demands.push(makeDemand({
        id: `trip:${it.id}:${d}`, kind: 'admin', title: `Preparar viaje: ${it.title} (faltan ${d} días)`, source: src(it),
        minutesPerWeek: 30, sessionsPerWeek: 1, session: { min: 30, ideal: 30, max: 30 }, onlyDays: [dow(f)], notBefore: f,
        priorityTier: 'IMPORTANT', explanation: `El viaje es el ${it.due_date}; la preparación va 14, 7 y 2 días antes.`, details: { espacio: 'social', viaje: it.due_date },
      }));
    }
  }

  // Salud y Familia: citas 14 y 2 días antes, con el traslado
  for (const it of live.filter((x) => ((x.area === 'health_medical' && x.kind === 'medical_appointment') || (x.area === 'family_care' && x.kind === 'appointment')) && x.status === 'scheduled')) {
    if (!DATE.test(String(it.due_date ?? ''))) continue;
    const dias = daysBetween(weekStart, it.due_date);
    for (const d of rules.citaAvisoDias) {
      if (dias >= d && dias < d + 7) {
        const nombre = it.is_sensitive ? 'Cita' + (it.area === 'health_medical' ? ' médica' : '') : it.title;
        avisos.push(`${it.area === 'family_care' ? 'Familia' : 'Salud'}: ${nombre} el ${it.due_date} (en ${dias} días). Considera el traslado.`);
        break;
      }
    }
  }

  return { demands, avisos };
}

/** Pendientes fijos de la semana que piden los expertos: revisión, plan de quincena, compras y cocina por lote. */
export function routineDemands({ weekStart, paydays = [], hasMenu = false }) {
  const weekEnd = addDays(weekStart, 6);
  const demands = [];
  const sys = (id) => ({ area: 'planning', entityType: 'routine', entityId: id });
  demands.push(makeDemand({
    id: `routine:review:${weekStart}`, kind: 'admin', title: 'Revisión de la semana: metas y dinero', source: sys('weekly_review'),
    minutesPerWeek: 30, sessionsPerWeek: 1, session: { min: 30, ideal: 30, max: 30 }, onlyDays: [0], priorityTier: 'COMPLEMENTARY',
    explanation: 'Revisión semanal de metas (20 min) y de gastos (20 min), el domingo.',
  }));
  for (const p of paydays.filter((d) => between(d, weekStart, weekEnd))) {
    demands.push(makeDemand({
      id: `routine:payday:${p}`, kind: 'admin', title: 'Plan de la quincena', source: sys('payday'),
      minutesPerWeek: 30, sessionsPerWeek: 1, session: { min: 30, ideal: 30, max: 30 }, onlyDays: [dow(p)], notBefore: p, dueDate: p,
      priorityTier: 'IMPORTANT', explanation: `Hoy es día de pago (${p}): reparte el dinero de la quincena.`,
    }));
  }
  if (hasMenu) {
    demands.push(makeDemand({
      id: `routine:shopping:${weekStart}`, kind: 'admin', title: 'Compras de la semana', source: sys('shopping'),
      minutesPerWeek: 60, sessionsPerWeek: 1, session: { min: 60, ideal: 60, max: 60 }, preferredDays: [0, 6], preferredParts: ['morning'], priorityTier: 'IMPORTANT',
      explanation: 'Una compra por semana con la lista del menú.',
    }));
    demands.push(makeDemand({
      id: `routine:batch:${weekStart}`, kind: 'admin', title: 'Preparar comidas por lote', source: sys('batch'),
      minutesPerWeek: 90, sessionsPerWeek: 1, session: { min: 90, ideal: 90, max: 90 }, preferredDays: [0], preferredParts: ['afternoon'], priorityTier: 'COMPLEMENTARY',
      explanation: 'Cocinar por lote una vez a la semana para tener las comidas listas.',
    }));
  }
  return demands;
}

/** Avisos de bienestar, actividad, hábitos y trabajo. */
export function wellbeingNotices({ weekStart, checkins = [], habits = [], training = null, workHoursWeek = 0, hasWork = false, rules = SPACE_RULES }) {
  const avisos = [];
  // Salud mental: ánimo ≤ 2 tres días seguidos → sugerencia (tú decides)
  const ultimos = checkins.filter((c) => typeof c.mood === 'number').sort((a, b) => a.date.localeCompare(b.date)).slice(-rules.animoBajoDias);
  if (ultimos.length === rules.animoBajoDias && ultimos.every((c) => c.mood <= rules.animoBajo)) {
    avisos.push(`Tu ánimo estuvo en ${rules.animoBajo} o menos ${rules.animoBajoDias} días seguidos. Si quieres, quita o mueve un 20 % de lo flexible esta semana y aparta un rato para hablar con alguien de confianza. Tú decides; no cambié nada. Si sientes que no puedes más, busca ayuda: Línea de la Vida 800 911 2000 (México, 24 h).`);
  }
  // Hábitos: máximo 3 nuevos a la vez
  const nuevos = habits.filter((h) => DATE.test(String(h.created_at ?? '').slice(0, 10)) && daysBetween(String(h.created_at).slice(0, 10), weekStart) <= rules.habitosNuevosDias);
  if (nuevos.length > rules.maxHabitosNuevos) {
    avisos.push(`Empezaste ${nuevos.length} hábitos en los últimos ${rules.habitosNuevosDias} días; lo recomendado es hasta ${rules.maxHabitosNuevos} a la vez para que se mantengan.`);
  }
  // Salud física: 150 min de actividad y 2 días de fuerza por semana (OMS)
  if (training?.sesiones?.length) {
    const min = training.sesiones.reduce((s, x) => s + Number(x.minutos ?? 0), 0);
    const fuerza = training.sesiones.filter((x) => x.tipo !== 'cardio').length;
    if (min < rules.actividadMinSemana) avisos.push(`Actividad: tu rutina suma ${min} min esta semana; lo recomendado son al menos ${rules.actividadMinSemana} (OMS). Caminar también cuenta.`);
    if (fuerza < rules.fuerzaDiasSemana) avisos.push(`Actividad: tu rutina tiene ${fuerza} día(s) de fuerza; lo recomendado son al menos ${rules.fuerzaDiasSemana} (OMS).`);
  }
  // Trabajo: horas contra la jornada legal y aguinaldo
  if (workHoursWeek > rules.jornadaLegalHorasSemana) {
    avisos.push(`Trabajo: tu horario suma ${workHoursWeek} h por semana, más que la jornada legal de ${rules.jornadaLegalHorasSemana} h. Las horas extra se pagan aparte.`);
  }
  const weekEnd = addDays(weekStart, 6);
  const year = weekStart.slice(0, 4);
  if (hasWork && between(`${year}-12-20`, weekStart, addDays(weekEnd, 7))) {
    avisos.push(`Trabajo: el aguinaldo se paga a más tardar el 20 de diciembre. Si no llega, pregunta en tu trabajo.`);
  }
  return avisos;
}
