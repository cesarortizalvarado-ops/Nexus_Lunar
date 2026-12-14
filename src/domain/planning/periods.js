// Fase D: vistas de mes y quincena. No son planes nuevos: se calculan desde
// las semanas (plan aprobado + lo que pasó) y, al cerrar el periodo, se
// archivan tal como quedaron. Puro: sin base de datos.

import { DONE_STATUSES, MISSED_STATUSES } from './night-rules.js';

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const pad = (n) => String(n).padStart(2, '0');
const lastDay = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();

export function addDaysIso(date, n) {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

// Días de pago: números 1–28 o "ultimo". Por defecto: 15 y último día del mes.
export const DEFAULT_PAYDAYS = Object.freeze([15, 'ultimo']);

export function validatePaydays(paydays) {
  if (!Array.isArray(paydays) || paydays.length < 1 || paydays.length > 4) return ['Indica de 1 a 4 días de pago.'];
  const errs = [];
  for (const p of paydays) if (p !== 'ultimo' && !(Number.isInteger(p) && p >= 1 && p <= 28)) errs.push(`Día de pago inválido: ${p}. Usa 1 a 28 o "ultimo".`);
  if (new Set(paydays.map(String)).size !== paydays.length) errs.push('Hay días de pago repetidos.');
  return errs;
}

function paydayDate(y, m, p) {
  return `${y}-${pad(m)}-${pad(p === 'ultimo' ? lastDay(y, m) : p)}`;
}

// Fechas de pago de varios meses alrededor de una fecha, ordenadas
function paydaysAround(date, paydays) {
  const [y, m] = date.split('-').map(Number);
  const out = [];
  for (let k = -2; k <= 2; k += 1) {
    const d = new Date(Date.UTC(y, m - 1 + k, 1));
    for (const p of paydays) out.push(paydayDate(d.getUTCFullYear(), d.getUTCMonth() + 1, p));
  }
  return [...new Set(out)].sort();
}

// C3: días de pago entre dos fechas (inclusive)
export function paydaysBetween(desde, hasta, paydays = DEFAULT_PAYDAYS) {
  return paydaysAround(desde, paydays).concat(paydaysAround(hasta, paydays)).filter((d) => d >= desde && d <= hasta).filter((d, i, a) => a.indexOf(d) === i).sort();
}

// Límites del periodo que contiene la fecha.
//   mes:      del día 1 al último
//   quincena: del día siguiente a un pago hasta el siguiente pago (inclusive)
export function periodBounds(tipo, date, paydays = DEFAULT_PAYDAYS) {
  if (!DATE.test(String(date))) throw new Error('Fecha inválida.');
  const [y, m] = date.split('-').map(Number);
  if (tipo === 'mes') return { tipo, desde: `${y}-${pad(m)}-01`, hasta: `${y}-${pad(m)}-${pad(lastDay(y, m))}`, clave: `mes:${y}-${pad(m)}` };
  if (tipo !== 'quincena') throw new Error('tipo debe ser "mes" o "quincena".');
  const fechas = paydaysAround(date, paydays);
  const hasta = fechas.find((f) => f >= date);
  const anterior = [...fechas].reverse().find((f) => f < date) ?? addDaysIso(hasta, -15);
  const desde = addDaysIso(anterior, 1);
  return { tipo, desde, hasta, clave: `quincena:${desde}_${hasta}`, dia_pago: hasta };
}

// Domingos que inician las semanas que tocan el periodo
export function weekStartsCovering(desde, hasta) {
  const d = new Date(`${desde}T12:00:00Z`);
  const first = addDaysIso(desde, -d.getUTCDay());
  const out = [];
  for (let w = first; w <= hasta; w = addDaysIso(w, 7)) out.push(w);
  return out;
}

const pct = (a, b) => (b > 0 ? Math.round((a / b) * 100) : null);
const avg = (xs) => (xs.length ? Math.round((xs.reduce((s, x) => s + x, 0) / xs.length) * 10) / 10 : null);

// Resumen del periodo a partir de lo que ya existe
export function summarizePeriod({ bounds, semanas = [], bloques = [], checkins = [], gastos = [], acciones = [], energia = [] }) {
  const { desde, hasta } = bounds;
  const enRango = bloques.filter((b) => String(b.starts_at).slice(0, 10) >= desde && String(b.starts_at).slice(0, 10) <= hasta && b.kind !== 'sleep' && b.kind !== 'review');
  const porTipo = {};
  let hechos = 0;
  let faltados = 0;
  let sinRegistro = 0;
  for (const b of enRango) {
    const t = (porTipo[b.kind] ??= { planeados: 0, hechos: 0, faltados: 0 });
    t.planeados += 1;
    if (DONE_STATUSES.includes(b.status)) { t.hechos += 1; hechos += 1; }
    else if (MISSED_STATUSES.includes(b.status) && !b.causa_externa) { t.faltados += 1; faltados += 1; }
    else if (!b.status) sinRegistro += 1;
  }
  for (const t of Object.values(porTipo)) t.cumplimiento_pct = pct(t.hechos, t.hechos + t.faltados);
  const ch = checkins.filter((c) => c.date >= desde && c.date <= hasta);
  const totalGasto = gastos.reduce((s, g) => s + Number(g.total_centavos || 0), 0);
  const acc = acciones.filter((a) => a.fecha >= desde && a.fecha <= hasta);
  const en = energia.filter((e) => e.fecha >= desde && e.fecha <= hasta && e.estado && e.estado !== 'sin_datos');
  return {
    ...bounds,
    semanas: semanas.map((s) => ({ semana: s.week_start, estado: s.status })),
    agenda: {
      planeados: enRango.length,
      hechos,
      faltados,
      sin_registro: sinRegistro,
      cumplimiento_pct: pct(hechos, hechos + faltados),
      por_tipo: porTipo,
    },
    descanso: {
      dias_con_registro: ch.length,
      sueno_promedio_h: avg(ch.map((c) => c.sleep_hours).filter((x) => typeof x === 'number')),
      animo_promedio: avg(ch.map((c) => c.mood).filter((x) => typeof x === 'number')),
    },
    comida: {
      dias_con_cuenta: en.length,
      dentro_de_meta: en.filter((e) => e.estado === 'ok').length,
      arriba: en.filter((e) => e.estado === 'sobra').length,
      abajo: en.filter((e) => e.estado === 'falta').length,
    },
    dinero: {
      gasto_total_centavos: totalGasto,
      por_categoria: gastos,
      pagos_y_ahorro: acc.map((a) => ({ fecha: a.fecha, tipo: a.tipo, titulo: a.titulo, monto_centavos: a.monto_centavos ?? null })),
    },
  };
}
