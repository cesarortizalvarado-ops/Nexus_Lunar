// C1 (síntesis de expertos §3 y §5): reglas generales de la agenda.
// Pura: recibe bloques y cifras, devuelve avisos. Nexus avisa y propone; nunca
// quita ni cambia nada por su cuenta.
//
// - Sueño protegido: al menos 7 h (AASM 2015).
// - Carga máxima planeada: 75 % de las horas disponibles; lo demás es holgura.
//   Lo complementario y opcional no pasa de ese tope; lo esencial e importante sí.
// - Semana con carga arriba de 90 %: aviso y propuesta de qué quitar.
// - Margen entre lugares distintos: 15 min más el traslado declarado.
// - La noche: máximo 8 preguntas, por excepción.

export const AGENDA_RULES = Object.freeze({
  suenoMinHoras: 7,
  cargaMax: 0.75,
  cargaAviso: 0.9,
  margenLugaresMin: 15,
  nocheMaxPreguntas: 8,
  // B3: hora de los avisos puntuales (pagos y ahorro), que no ocupan tiempo
  horaAvisos: '10:00',
  // B4: aviso de pausa de 10 min tras estas horas seguidas de trabajo o estudio
  pausaTrasHoras: 6,
});

// Causas en lista corta para lo que no se hizo
export const CAUSAS_NO_HECHO = Object.freeze(['cansancio', 'imprevisto', 'faltó tiempo', 'no quise', 'enfermedad', 'otro']);

// Tiers que respetan el tope de carga (lo esencial e importante puede pasarlo)
export const CAPPED_TIERS = new Set(['COMPLEMENTARY', 'OPTIONAL']);

const toMin = (hhmm) => Number(String(hhmm).slice(0, 2)) * 60 + Number(String(hhmm).slice(3, 5));
const minutesBetween = (a, b) => (Date.parse(`${b}Z`) - Date.parse(`${a}Z`)) / 60000;
const hhmm = (iso) => String(iso).slice(11, 16);
const fmtH = (min) => `${Math.round((min / 60) * 10) / 10} h`;

export function sleepWindowMinutes(sleep = {}) {
  const start = toMin(sleep.start || '23:00');
  const end = toMin(sleep.end || '06:00');
  return start >= end ? 1440 - start + end : end - start;
}

// Sábado y domingo usan su propio horario si lo hay
export function sleepFor(date, sleep = null, weekend = null) {
  const day = new Date(`${date}T12:00:00Z`).getUTCDay();
  return weekend && (day === 0 || day === 6) ? weekend : sleep;
}

// Avisos de sueño: el horario de siempre debajo de 7 h, y los días en que un
// evento real lo recortó por debajo de 7 h.
export function sleepNotices({ sleep = null, weekend = null, items = [], dates = [], rules = AGENDA_RULES } = {}) {
  const out = [];
  const minMin = rules.suenoMinHoras * 60;
  for (const [nombre, h] of [['de sueño', sleep], ['de sueño del fin de semana', weekend]]) {
    if (h && sleepWindowMinutes(h) < minMin) {
      out.push(`Tu horario ${nombre} (${h.start}–${h.end}) da ${fmtH(sleepWindowMinutes(h))}; lo recomendado son al menos ${rules.suenoMinHoras} h. Nexus no lo cambia: ajústalo en tu perfil si quieres.`);
    }
  }
  for (const date of dates) {
    const usual = sleepWindowMinutes(sleepFor(date, sleep, weekend) || {});
    const total = items
      .filter((it) => it.kind === 'sleep' && String(it.startsAt).startsWith(date))
      .reduce((s, it) => s + minutesBetween(it.startsAt, it.endsAt), 0);
    if (total > 0 && total < Math.min(usual, minMin) - 1) {
      out.push(`El ${date} solo quedan ${fmtH(total)} de sueño por un evento; procura recuperar descanso ese día o el siguiente.`);
    }
  }
  return out;
}

// Carga de la semana: lo planeado de tus pendientes contra las horas libres.
// Arriba de 90 % avisa y propone qué quitar (lo de menor prioridad), sin quitarlo.
const TIER_RANK = { OPTIONAL: 0, COMPLEMENTARY: 1, IMPORTANT: 2, ESSENTIAL: 3 };
export function loadSummary({ disponibles = 0, items = [], rules = AGENDA_RULES } = {}) {
  const planned = items.filter((it) => it.demandId);
  const planeadas = planned.reduce((s, it) => s + minutesBetween(it.startsAt, it.endsAt), 0);
  const porcentaje = disponibles > 0 ? Math.round((planeadas / disponibles) * 100) : 0;
  let aviso = null;
  if (disponibles > 0 && planeadas / disponibles > rules.cargaAviso) {
    const sobra = planeadas - rules.cargaAviso * disponibles;
    const porTitulo = new Map();
    for (const it of planned) {
      const k = it.title;
      const prev = porTitulo.get(k) ?? { title: k, rank: TIER_RANK[it.priorityTier] ?? 1, min: 0 };
      prev.min += minutesBetween(it.startsAt, it.endsAt);
      porTitulo.set(k, prev);
    }
    const candidatos = [...porTitulo.values()].filter((c) => c.rank < 3).sort((a, b) => a.rank - b.rank || b.min - a.min || a.title.localeCompare(b.title));
    const propuesta = [];
    let quitado = 0;
    for (const c of candidatos) {
      if (quitado >= sobra) break;
      propuesta.push(c.title);
      quitado += c.min;
    }
    aviso = `Tu semana va al ${porcentaje} % de tus horas libres (arriba de ${Math.round(rules.cargaAviso * 100)} %): casi no queda holgura para imprevistos.${propuesta.length ? ` Si quieres aligerarla, podrías quitar o mover: ${propuesta.join(', ')}.` : ''} No quité nada.`;
  }
  return { disponibles_min: Math.round(disponibles), planeadas_min: Math.round(planeadas), porcentaje, tope_pct: Math.round(rules.cargaMax * 100), aviso };
}

// Margen entre bloques en lugares distintos: 15 min más el traslado declarado
export function placeMarginNotices({ items = [], rules = AGENDA_RULES } = {}) {
  const out = [];
  const withPlace = items
    .filter((it) => it.kind !== 'day_note' && it.kind !== 'sleep')
    .sort((a, b) => String(a.startsAt).localeCompare(String(b.startsAt)));
  for (let i = 1; i < withPlace.length; i += 1) {
    const a = withPlace[i - 1];
    const b = withPlace[i];
    if (String(a.startsAt).slice(0, 10) !== String(b.startsAt).slice(0, 10)) continue;
    const la = a.details?.lugar;
    const lb = b.details?.lugar;
    if (!la || !lb || la.trim().toLowerCase() === lb.trim().toLowerCase()) continue;
    const need = rules.margenLugaresMin + Number(b.details?.traslado_min ?? 0);
    const gap = minutesBetween(a.endsAt, b.startsAt);
    if (gap < need) {
      out.push(`${String(b.startsAt).slice(0, 10)}: entre ${a.title} (${la}, termina ${hhmm(a.endsAt)}) y ${b.title} (${lb}, empieza ${hhmm(b.startsAt)}) hay ${Math.max(0, gap)} min; deja al menos ${need} min para el traslado.`);
    }
  }
  return out;
}

// La noche por excepción: lo planeado cuenta como hecho y solo se pregunta lo
// distinto, en orden de importancia, con un máximo de 8 preguntas.
export function nightQuestions(ctx = {}, rules = AGENDA_RULES) {
  const q = [];
  for (const m of ctx.menciones ?? []) q.push({ tipo: 'mencion', ref: m.id, texto: m.resumen });
  for (const m of ctx.molestias_por_confirmar ?? []) q.push({ tipo: 'molestia', ref: m.zona, texto: m.pregunta });
  for (const a of ctx.ajustes_por_confirmar ?? []) q.push({ tipo: 'ajuste', ref: a.id, texto: `¿Pasó esto?: ${a.motivo}` });
  for (const d of ctx.destacadas ?? []) q.push({ tipo: 'inferencia', ref: d.id, texto: `Anoté esto sin que me lo dijeras: ${d.resumen}. ¿Lo dejo?` });
  const pendientes = new Set(ctx.sin_registrar ?? []);
  const importantes = (ctx.bloques ?? []).filter((b) => pendientes.has(b.id) && ['ESSENTIAL', 'IMPORTANT'].includes(b.prioridad));
  if (importantes.length) q.push({ tipo: 'bloques', ref: importantes.map((b) => b.id), texto: `¿Algo de lo planeado no salió como esperabas? (${importantes.map((b) => b.titulo).join(', ')}). Si no dices nada, cuenta como hecho.` });
  const comidasSinDato = (ctx.comidas ?? []).filter((c) => !c.real);
  if (comidasSinDato.length) q.push({ tipo: 'comidas', ref: null, texto: '¿Comiste lo del menú? Si cambió algo, dime qué.' });
  const reg = ctx.registro_del_dia ?? {};
  if (reg.sleep_hours == null) q.push({ tipo: 'sueno', ref: null, texto: '¿Cuántas horas dormiste anoche?' });
  if (reg.mood == null) q.push({ tipo: 'animo', ref: null, texto: '¿Cómo estuvo tu ánimo hoy, del 1 al 5?' });
  return { preguntas: q.slice(0, rules.nocheMaxPreguntas), omitidas: Math.max(0, q.length - rules.nocheMaxPreguntas) };
}
