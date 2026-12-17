// R5: planes que miran hacia adelante. Puro: sin base de datos, sin reloj, sin IA.
//
//   Mensual  = vista lejana del mes: pagos y suscripciones, ahorro, cumpleaños
//              y fechas importantes, cada cosa en su día.
//   Quincenal = presupuesto entre un día de pago y el siguiente: cuánto entra,
//              cuánto apartar y para qué (con su fecha), y cuánto queda libre.
//
// La semana usa las mismas acciones con fecha (dated-actions.js), así que lo que
// dice el mes, la quincena y la semana nunca se contradice.
//
// Decisiones:
//   - La quincena se abre con el cobro del día de pago anterior (el día 15 cobras
//     y apartas para lo que vence del 16 al último).
//   - Pagos mensuales, únicos y semanales que vencen dentro de la quincena: se
//     aparta su monto completo el día del cobro.
//   - Pagos anuales: se prorratean; cada quincena aparta 1/24 de su costo, para
//     que el día que vence el dinero ya esté juntado.
//   - Un ingreso que no se conoce queda "sin dato" (null), nunca en cero, y
//     entonces no se calcula el margen libre.

import { addDaysIso, daysBetween, humanDate } from './dated-actions.js';

const EVENT_TYPES = new Set(['pago', 'pago_vencido', 'ahorro', 'fecha']);
const QUINCENAS_POR_ANIO = 24;
const toCents = (amount) => Math.round(Number(amount) * 100);
const pesos = (cents) => `$${(cents / 100).toLocaleString('es-MX', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;

// La semana marca "vencido" lo que no tiene pago registrado. Hacia adelante eso
// solo vale si el vencimiento ya pasó; si no, es el mismo pago visto dos veces.
function eventsInRange(acciones, desde, hasta, hoy = null) {
  const seen = new Set();
  const out = [];
  for (const a of acciones) {
    if (!EVENT_TYPES.has(a.tipo) || a.fecha < desde || a.fecha > hasta) continue;
    if (a.tipo === 'pago_vencido' && (!hoy || !(a.vence < hoy))) continue;
    const key = `${a.tipo}|${a.fecha}|${a.titulo}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      fecha: a.fecha,
      tipo: a.tipo === 'fecha' ? 'fecha_importante' : a.tipo,
      titulo: a.titulo,
      monto_centavos: a.monto_centavos ?? null,
      estimado: a.origen?.estimado === true,
      vence: a.vence ?? null,
      origen: a.origen ?? null,
      explicacion: a.explicacion,
    });
  }
  return out.sort((x, y) => x.fecha.localeCompare(y.fecha) || x.titulo.localeCompare(y.titulo));
}

// Ingreso de la quincena a partir de los empleos del perfil
export function incomeForQuincena(ingresos = [], dias) {
  const partes = [];
  for (const i of ingresos) {
    const amount = Number(i?.amount);
    if (!(amount > 0)) continue;
    const freq = String(i.frequency || 'monthly').toLowerCase();
    let cents;
    let nota;
    if (freq === 'biweekly') { cents = toCents(amount); nota = 'cobro quincenal'; }
    else if (freq === 'monthly') { cents = Math.round(toCents(amount) / 2); nota = 'la mitad del sueldo mensual'; }
    else if (freq === 'weekly') { cents = Math.round((toCents(amount) * dias) / 7); nota = `${dias} días de sueldo semanal`; }
    else continue;
    partes.push({ nombre: i.nombre ?? 'Ingreso', monto_centavos: cents, nota });
  }
  if (partes.length === 0) return { monto_centavos: null, partes };
  return { monto_centavos: partes.reduce((s, p) => s + p.monto_centavos, 0), partes };
}

export function monthOutlook({ bounds, acciones = [], hoy = null }) {
  const eventos = eventsInRange(acciones, bounds.desde, bounds.hasta, hoy);
  const suma = (tipo) => eventos.filter((e) => e.tipo === tipo).reduce((s, e) => s + (e.monto_centavos ?? 0), 0);
  return {
    ...bounds,
    eventos,
    totales: {
      pagos_centavos: suma('pago') + suma('pago_vencido'),
      ahorro_centavos: suma('ahorro'),
      fechas_importantes: eventos.filter((e) => e.tipo === 'fecha_importante').length,
    },
  };
}

export function quincenaOutlook({ bounds, acciones = [], pagos_fijos = [], ingresos = [], presupuesto_comida_semanal_centavos = null, hoy = null }) {
  const { desde, hasta } = bounds;
  const cobro = addDaysIso(desde, -1);
  const dias = daysBetween(desde, hasta) + 1;
  const eventos = eventsInRange(acciones, desde, hasta, hoy);
  const anuales = new Set(pagos_fijos.filter((c) => String(c?.frequency).toLowerCase() === 'annual').map((c) => String(c.name).trim().toLowerCase()));
  const avisos = [];

  // 1. Apartados para pagos que vencen dentro de la quincena (los anuales van prorrateados)
  const apartados = [];
  for (const e of eventos) {
    if (e.tipo !== 'pago' && e.tipo !== 'pago_vencido') continue;
    if (anuales.has(String(e.origen?.nombre ?? '').trim().toLowerCase())) continue;
    const monto = e.monto_centavos ?? 0;
    apartados.push({
      fecha: cobro,
      para: e.titulo.replace(/^Pagar /, ''),
      vence: e.vence ?? e.fecha,
      monto_centavos: monto,
      tipo: e.tipo === 'pago_vencido' ? 'vencido' : 'completo',
      estimado: e.estimado,
      explicacion: `El ${humanDate(cobro)} aparta ${e.estimado ? '≈' : ''}${pesos(monto)}${e.estimado ? ' (monto estimado)' : ''} porque el ${humanDate(e.fecha)} se paga ${e.titulo.replace(/^Pagar /, '')}.`,
    });
  }
  // 2. Prorrateo de pagos anuales
  for (const c of pagos_fijos) {
    if (String(c?.frequency).toLowerCase() !== 'annual' || !(Number(c.amount) > 0)) continue;
    const monto = Math.round(toCents(c.amount) / QUINCENAS_POR_ANIO);
    apartados.push({
      fecha: cobro,
      para: c.name,
      vence: null,
      monto_centavos: monto,
      tipo: 'prorrateo',
      explicacion: `${c.name} cuesta ${pesos(toCents(c.amount))} al año: cada quincena aparta 1/${QUINCENAS_POR_ANIO} (${pesos(monto)}) para tenerlo juntado cuando venza.`,
    });
  }

  const ahorro = eventos.filter((e) => e.tipo === 'ahorro').reduce((s, e) => s + (e.monto_centavos ?? 0), 0);
  const comida = Number.isInteger(presupuesto_comida_semanal_centavos) ? Math.round((presupuesto_comida_semanal_centavos * dias) / 7) : null;
  const ingreso = incomeForQuincena(ingresos, dias);
  const totalApartados = apartados.reduce((s, a) => s + a.monto_centavos, 0);

  let margen = null;
  if (ingreso.monto_centavos === null) {
    avisos.push('No hay ingreso registrado en tu perfil: no se puede calcular cuánto te queda libre.');
  } else {
    margen = ingreso.monto_centavos - totalApartados - ahorro - (comida ?? 0);
    if (comida === null) avisos.push('No hay presupuesto de comida en tu perfil: el margen no lo descuenta.');
    if (margen < 0) avisos.push(`Esta quincena no alcanza: faltan ${pesos(-margen)} para cubrir pagos, ahorro y comida.`);
  }

  return {
    ...bounds,
    cobro: { fecha: cobro, ...ingreso },
    apartados,
    ahorro_centavos: ahorro,
    comida_centavos: comida,
    margen_libre_centavos: margen,
    eventos,
    avisos,
  };
}
