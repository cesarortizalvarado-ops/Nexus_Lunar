// Acciones con fecha de la semana (R-08, F1.7, paso 6 de docs/pruebas/DEMO40.md).
//
// Función pura: sin base de datos, sin reloj, sin IA. Nexus nunca paga ni
// invierte; solo coloca el recordatorio en su día (VISION.md).
//
// Decisiones aprobadas:
//   G-2 La regla de ahorro vive en el perfil (savingsRules), con monto,
//       frecuencia semanal y "primer día hábil".
//   G-3 El aviso de pago sale 2 días antes del vencimiento; si ese mismo pago
//       ya se pagó tarde alguna vez, se adelanta esos días de retraso. Lo que ya
//       está pagado no aparece.
//   G-4 Un día de pago que no existe en el mes (31 de febrero) pasa al último
//       día del mes. Si cae en fin de semana se queda en su día.
//   G-5 Las fechas importantes aparecen en su día, sin ocupar horario, con un
//       aviso 7 días antes.

export const DEFAULT_PAYMENT_NOTICE_DAYS = 2;
export const DEFAULT_DATE_NOTICE_DAYS = 7;
export const DEFAULT_WORK_DAYS = Object.freeze([1, 2, 3, 4, 5]);
export const WEEKDAY_NAMES = Object.freeze(['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado']);
const MONTH_NAMES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

const toUtc = (iso) => {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return Date.UTC(y, m - 1, d);
};
const fromUtc = (ms) => new Date(ms).toISOString().slice(0, 10);
export const addDaysIso = (iso, days) => fromUtc(toUtc(iso) + days * 86400000);
export const daysBetween = (a, b) => Math.round((toUtc(b) - toUtc(a)) / 86400000);
const weekdayOf = (iso) => new Date(toUtc(iso)).getUTCDay();
const lastDayOfMonth = (year, month) => new Date(Date.UTC(year, month, 0)).getUTCDate();
const pad = (n) => String(n).padStart(2, '0');

// G-4: si el día no existe en el mes, el último día del mes
export function clampedDate(year, month, day) {
  return `${year}-${pad(month)}-${pad(Math.min(day, lastDayOfMonth(year, month)))}`;
}

export function humanDate(iso) {
  const [, m, d] = iso.split('-').map(Number);
  return `${WEEKDAY_NAMES[weekdayOf(iso)]} ${d} de ${MONTH_NAMES[m - 1]}`;
}

const toCents = (amount) => Math.round(Number(amount) * 100);
const pesos = (cents) => `$${(cents / 100).toLocaleString('es-MX', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;

// Vencimientos de un pago fijo entre dos fechas (inclusive), con la clave de
// periodo que usa el registro de pagos del perfil.
export function commitmentDueDates(commitment, fromIso, toIso) {
  const freq = String(commitment.frequency || 'monthly').toLowerCase();
  const day = Number.isInteger(commitment.dueDayOfMonth) ? commitment.dueDayOfMonth : null;
  const out = [];
  if (freq === 'weekly') {
    const weekday = Number.isInteger(commitment.dueWeekday) ? commitment.dueWeekday : 1;
    for (let iso = fromIso; iso <= toIso; iso = addDaysIso(iso, 1)) {
      if (weekdayOf(iso) === weekday) out.push({ fecha: iso, periodo: isoWeekKey(iso) });
    }
    return out;
  }
  if (day === null) return out;
  const [fy, fm] = fromIso.split('-').map(Number);
  const [ty, tm] = toIso.split('-').map(Number);
  for (let y = fy, m = fm; y < ty || (y === ty && m <= tm); m === 12 ? (y += 1, m = 1) : (m += 1)) {
    const candidates = [];
    if (freq === 'annual') {
      if (Number.isInteger(commitment.dueMonth) && commitment.dueMonth === m) candidates.push({ fecha: clampedDate(y, m, day), periodo: String(y) });
    } else if (freq === 'biweekly') {
      candidates.push({ fecha: clampedDate(y, m, day), periodo: `${y}-${pad(m)}-${day <= 15 ? 'Q1' : 'Q2'}` });
      if (day <= 15) candidates.push({ fecha: clampedDate(y, m, day + 15), periodo: `${y}-${pad(m)}-Q2` });
    } else {
      candidates.push({ fecha: clampedDate(y, m, day), periodo: `${y}-${pad(m)}` });
    }
    for (const c of candidates) if (c.fecha >= fromIso && c.fecha <= toIso) out.push(c);
  }
  return out;
}

export function isoWeekKey(iso) {
  const d = new Date(toUtc(iso));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = Date.UTC(d.getUTCFullYear(), 0, 1);
  const weekNo = Math.ceil(((d - yearStart) / 86400000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${pad(weekNo)}`;
}

const sameName = (a, b) => String(a ?? '').trim().toLowerCase() === String(b ?? '').trim().toLowerCase();

export function datedActionsForWeek(input) {
  const {
    semana_inicio: weekStart,
    pagos_fijos: recurring = [],
    pagos_registrados: payments = [],
    pagos_unicos: oneTime = [],
    reglas_ahorro: savings = [],
    fechas_importantes: dates = [],
    dias_habiles: workDaysInput = null,
    aviso_pago_dias: paymentNotice = DEFAULT_PAYMENT_NOTICE_DAYS,
    aviso_fecha_dias: dateNotice = DEFAULT_DATE_NOTICE_DAYS,
  } = input;
  const weekEnd = addDaysIso(weekStart, 6);
  const inWeek = (iso) => iso >= weekStart && iso <= weekEnd;
  const acciones = [];
  const avisos = [];

  // 1. Pagos fijos
  for (const c of recurring) {
    if (!c?.name || !(Number(c.amount) > 0)) {
      avisos.push(`Pago fijo sin nombre o sin monto: se omite (${JSON.stringify(c)}).`);
      continue;
    }
    const paidOf = payments.filter((p) => sameName(p.commitmentName, c.name));
    const paidPeriods = new Set(paidOf.map((p) => p.periodKey));
    // G-3: días de retraso históricos de este mismo pago
    let maxLate = 0;
    let lateExample = null;
    for (const p of paidOf) {
      const paidDate = String(p.paidAt ?? '').slice(0, 10);
      if (!paidDate) continue;
      const due = commitmentDueDates(c, addDaysIso(paidDate, -40), paidDate).find((d) => d.periodo === p.periodKey);
      if (!due) continue;
      const late = daysBetween(due.fecha, paidDate);
      if (late > maxLate) {
        maxLate = late;
        lateExample = { vencia: due.fecha, pagado: paidDate };
      }
    }
    const lead = Math.max(paymentNotice, maxLate);
    const montoCentavos = toCents(c.amount);
    const origen = { tipo: 'pago_fijo', nombre: c.name, frecuencia: c.frequency ?? 'monthly', ...(c.requiresTrip ? { requiere_ir: true } : {}), ...(c.estimated ? { estimado: true } : {}) };
    const motivoAviso = maxLate > 0
      ? `El aviso sale ${lead} días antes porque una vez se pagó ${maxLate} días tarde (vencía el ${humanDate(lateExample.vencia)}, se pagó el ${humanDate(lateExample.pagado)}).`
      : `El aviso sale ${lead} días antes.`;
    // Vencimientos de esta semana y de los próximos días (su aviso puede caer en esta semana)
    for (const due of commitmentDueDates(c, weekStart, addDaysIso(weekEnd, lead))) {
      if (paidPeriods.has(due.periodo)) continue; // ya pagado: no aparece
      const avisoFecha = addDaysIso(due.fecha, -lead);
      if (inWeek(due.fecha)) {
        acciones.push({
          fecha: due.fecha,
          tipo: 'pago',
          titulo: `Pagar ${c.name}`,
          monto_centavos: montoCentavos,
          vence: due.fecha,
          desde: avisoFecha < weekStart ? weekStart : avisoFecha,
          periodo: due.periodo,
          origen,
          explicacion: `${c.name} (${pesos(montoCentavos)}) vence el ${humanDate(due.fecha)}. ${motivoAviso}`,
        });
      }
      if (inWeek(avisoFecha) && avisoFecha < due.fecha) {
        acciones.push({
          fecha: avisoFecha,
          tipo: 'aviso_pago',
          titulo: `${c.name} vence el ${humanDate(due.fecha)}`,
          monto_centavos: montoCentavos,
          vence: due.fecha,
          periodo: due.periodo,
          origen,
          explicacion: `Aviso: ${c.name} (${pesos(montoCentavos)}) vence el ${humanDate(due.fecha)}; puedes pagarla desde hoy. ${motivoAviso}`,
        });
      }
    }
    // Vencido la semana pasada y sin pago registrado (solo si ya se lleva registro de este pago)
    if (paidOf.length > 0) {
      for (const due of commitmentDueDates(c, addDaysIso(weekStart, -7), addDaysIso(weekStart, -1))) {
        if (paidPeriods.has(due.periodo)) continue;
        acciones.push({
          fecha: weekStart,
          tipo: 'pago_vencido',
          titulo: `Pagar ${c.name} (vencido)`,
          monto_centavos: montoCentavos,
          vence: due.fecha,
          desde: weekStart,
          periodo: due.periodo,
          origen,
          explicacion: `${c.name} (${pesos(montoCentavos)}) venció el ${humanDate(due.fecha)} y no hay pago registrado.`,
        });
      }
    }
  }

  // 2. Pagos únicos con fecha (compromisos económicos pendientes)
  for (const c of oneTime) {
    const due = c?.due_date ? String(c.due_date).slice(0, 10) : null;
    if (!due) continue;
    const montoCentavos = Number.isInteger(c.amount_minor) ? c.amount_minor : toCents(c.amount ?? 0);
    const avisoFecha = addDaysIso(due, -paymentNotice);
    const origen = { tipo: 'pago_unico', id: c.id ?? null, nombre: c.description, ...(c.amount_estimated ? { estimado: true } : {}) };
    if (inWeek(due)) {
      acciones.push({
        fecha: due,
        tipo: 'pago',
        titulo: `Pagar ${c.description}`,
        monto_centavos: montoCentavos,
        vence: due,
        desde: avisoFecha < weekStart ? weekStart : avisoFecha,
        origen,
        explicacion: `${c.description} (${pesos(montoCentavos)}) vence el ${humanDate(due)}.`,
      });
    } else if (due < weekStart) {
      acciones.push({
        fecha: weekStart,
        tipo: 'pago_vencido',
        titulo: `Pagar ${c.description} (vencido)`,
        monto_centavos: montoCentavos,
        vence: due,
        desde: weekStart,
        origen,
        explicacion: `${c.description} (${pesos(montoCentavos)}) venció el ${humanDate(due)} y sigue pendiente.`,
      });
    }
    if (inWeek(avisoFecha) && avisoFecha < due && due > weekEnd) {
      acciones.push({
        fecha: avisoFecha,
        tipo: 'aviso_pago',
        titulo: `${c.description} vence el ${humanDate(due)}`,
        monto_centavos: montoCentavos,
        vence: due,
        origen,
        explicacion: `Aviso: ${c.description} (${pesos(montoCentavos)}) vence el ${humanDate(due)}.`,
      });
    }
  }

  // 3. Ahorro (G-2): primer día hábil de la semana
  const workDays = Array.isArray(workDaysInput) && workDaysInput.length > 0 ? workDaysInput : DEFAULT_WORK_DAYS;
  for (const r of savings) {
    if (!r?.name || !(Number(r.amount) > 0)) {
      avisos.push(`Regla de ahorro sin nombre o sin monto: se omite (${JSON.stringify(r)}).`);
      continue;
    }
    if ((r.frequency ?? 'weekly') !== 'weekly') {
      avisos.push(`Regla de ahorro "${r.name}": solo se entiende la frecuencia semanal por ahora.`);
      continue;
    }
    let fecha = null;
    if (Number.isInteger(r.weekday)) fecha = addDaysIso(weekStart, r.weekday);
    else {
      for (let i = 0; i < 7 && !fecha; i += 1) if (workDays.includes(i)) fecha = addDaysIso(weekStart, i);
    }
    const montoCentavos = toCents(r.amount);
    acciones.push({
      fecha,
      tipo: 'ahorro',
      titulo: `${r.name}: ${pesos(montoCentavos)}`,
      monto_centavos: montoCentavos,
      vence: fecha,
      desde: fecha,
      origen: { tipo: 'regla_ahorro', id: r.id ?? null, nombre: r.name, meta: r.goalId ?? null },
      explicacion: `Según tu regla de ahorro, deposita ${pesos(montoCentavos)} el ${humanDate(fecha)}${Number.isInteger(r.weekday) ? '' : ' (primer día hábil de la semana)'}.`,
    });
  }

  // 4. Fechas importantes (G-5)
  const years = [...new Set([weekStart.slice(0, 4), addDaysIso(weekEnd, dateNotice).slice(0, 4)].map(Number))];
  for (const f of dates) {
    if (f?.status && f.status !== 'ACTIVE') continue;
    const occurrences = f.recurrence === 'ONCE'
      ? (Number.isInteger(f.year) ? [clampedDate(f.year, f.month, f.day)] : [])
      : years.map((y) => clampedDate(y, f.month, f.day));
    for (const fecha of occurrences) {
      const edad = f.category === 'birthday' && Number.isInteger(f.year) && f.recurrence !== 'ONCE' ? Number(fecha.slice(0, 4)) - f.year : null;
      const quien = f.related_person ? ` (${f.related_person})` : '';
      const extra = edad ? `, cumple ${edad} años` : '';
      const origen = { tipo: 'fecha_importante', id: f.id ?? null, categoria: f.category };
      if (inWeek(fecha)) {
        acciones.push({ fecha, tipo: 'fecha', titulo: `${f.title}${quien}`, dia_completo: true, origen, explicacion: `Hoy: ${f.title}${quien}${extra}.` });
      }
      const avisoFecha = addDaysIso(fecha, -dateNotice);
      if (inWeek(avisoFecha)) {
        acciones.push({
          fecha: avisoFecha,
          tipo: 'aviso_fecha',
          titulo: `En ${dateNotice} días: ${f.title}${quien}`,
          dia_completo: true,
          origen,
          explicacion: `Aviso: el ${humanDate(fecha)} es ${f.title}${quien}${extra}.`,
        });
      }
    }
  }

  const orden = { pago_vencido: 0, pago: 1, ahorro: 2, aviso_pago: 3, fecha: 4, aviso_fecha: 5 };
  acciones.sort((a, b) => a.fecha.localeCompare(b.fecha) || orden[a.tipo] - orden[b.tipo] || a.titulo.localeCompare(b.titulo));
  return { semana_inicio: weekStart, semana_fin: weekEnd, acciones, avisos };
}
