// Fase E: actividad física y uso de la computadora desde archivos exportados.
// Puro. No hay conexión: el usuario exporta el archivo y lo sube.
//
//  - Google Fit (Google Takeout → Fit → "Métricas de actividad diarias"):
//    CSV con fecha y columnas de pasos, minutos de movimiento, distancia, kcal.
//    También sirve un CSV simple "fecha,pasos" exportado de Health Connect o
//    de otra app.
//  - ActivityWatch: exportación JSON de un bucket (eventos con duración);
//    se suman los minutos por día y las apps más usadas.

import { parseDate, parseDelimited } from '../finance/bank-csv.js';

const strip = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase();

const COLS = {
  fecha: ['fecha', 'date', 'dia', 'day'],
  pasos: ['recuento de pasos', 'step count', 'pasos', 'steps'],
  minutos_activos: ['recuento de minutos de movimiento', 'move minutes count', 'minutos activos', 'minutos de movimiento', 'active minutes'],
  distancia_m: ['distancia (m)', 'distance (m)', 'distancia'],
  kcal: ['calorias (kcal)', 'calories (kcal)', 'kcal', 'calorias'],
};

export function parseFitCsv(text) {
  const clean = String(text ?? '').replace(/^﻿/, '');
  const delim = (clean.split(/\r?\n/)[0].match(/;/g) ?? []).length > (clean.split(/\r?\n/)[0].match(/,/g) ?? []).length ? ';' : ',';
  const rows = parseDelimited(clean, delim).filter((r) => r.some((c) => c.trim()));
  if (rows.length < 2) return { ok: false, motivo: 'El archivo no tiene días.' };
  // "minutos_activos" y "minutos activos" valen igual
  const header = rows[0].map((h) => strip(h).replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim());
  const col = {};
  for (const [k, names] of Object.entries(COLS)) {
    const i = header.findIndex((h) => names.includes(h));
    if (i >= 0) col[k] = i;
  }
  if (col.fecha === undefined) return { ok: false, motivo: `No encontré la columna de fecha. Encabezados: ${rows[0].join(' | ')}` };
  if (col.pasos === undefined && col.minutos_activos === undefined) return { ok: false, motivo: 'No encontré pasos ni minutos de movimiento.' };
  const dias = [];
  const errores = [];
  const num = (v) => {
    const s = String(v ?? '').trim().replace(/,/g, '');
    if (!s) return null;
    const n = Number(s);
    return Number.isFinite(n) && n >= 0 ? Math.round(n) : NaN;
  };
  rows.slice(1).forEach((r, i) => {
    const fecha = parseDate(r[col.fecha]);
    if (!fecha) { errores.push({ linea: i + 2, motivo: `Fecha que no entiendo: "${r[col.fecha] ?? ''}"` }); return; }
    const d = { fecha };
    for (const k of ['pasos', 'minutos_activos', 'distancia_m', 'kcal']) {
      if (col[k] === undefined) continue;
      const v = num(r[col[k]]);
      if (Number.isNaN(v)) { errores.push({ linea: i + 2, motivo: `${k}: número inválido.` }); return; }
      d[k] = v;
    }
    if (d.pasos > 150000) { errores.push({ linea: i + 2, motivo: `Pasos fuera de rango (${d.pasos}).` }); return; }
    dias.push(d);
  });
  return { ok: true, dias, errores };
}

// ActivityWatch: { buckets: { id: { events: [{ timestamp, duration, data: { app } }] } } } o una lista de eventos
// localDate: convierte un instante a la fecha local del usuario (inyectada)
export function parseActivityWatch(doc, { localDate = (ms) => new Date(ms).toISOString().slice(0, 10) } = {}) {
  let events = [];
  if (Array.isArray(doc)) events = doc;
  else if (doc?.buckets && typeof doc.buckets === 'object') events = Object.values(doc.buckets).flatMap((b) => b?.events ?? []);
  else if (Array.isArray(doc?.events)) events = doc.events;
  else return { ok: false, motivo: 'No reconozco el archivo de ActivityWatch (falta "buckets" o "events").' };
  const porDia = new Map();
  let validos = 0;
  for (const e of events) {
    const t = Date.parse(e?.timestamp);
    const dur = Number(e?.duration);
    if (!Number.isFinite(t) || !Number.isFinite(dur) || dur <= 0 || dur > 24 * 3600) continue;
    const fecha = localDate(t);
    const app = String(e?.data?.app ?? e?.data?.title ?? 'otra').slice(0, 60);
    const d = porDia.get(fecha) ?? { fecha, segundos: 0, apps: {} };
    d.segundos += dur;
    d.apps[app] = (d.apps[app] ?? 0) + dur;
    porDia.set(fecha, d);
    validos += 1;
  }
  if (!validos) return { ok: false, motivo: 'El archivo no trae eventos con duración.' };
  const dias = [...porDia.values()].sort((a, b) => a.fecha.localeCompare(b.fecha)).map((d) => ({
    fecha: d.fecha,
    minutos_computadora: Math.round(d.segundos / 60),
    apps: Object.entries(d.apps).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([app, s]) => ({ app, minutos: Math.round(s / 60) })),
  }));
  return { ok: true, dias };
}
