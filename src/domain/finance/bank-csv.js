// Fase E: leer el estado de cuenta de un banco exportado en CSV. Puro.
// Acepta coma, punto y coma o tabulador; fecha AAAA-MM-DD o DD/MM/AAAA;
// montos con signo, entre paréntesis o en columnas separadas de cargo/abono.
// Nada se adivina en silencio: una fila que no se entiende se reporta.

const strip = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase();

const HEADERS = {
  fecha: ['fecha', 'date', 'fecha operacion', 'fecha de operacion', 'fecha movimiento', 'dia'],
  descripcion: ['descripcion', 'concepto', 'description', 'detalle', 'movimiento', 'referencia'],
  monto: ['monto', 'importe', 'amount', 'cantidad'],
  cargo: ['cargo', 'cargos', 'retiro', 'retiros', 'debito', 'debit', 'egreso'],
  abono: ['abono', 'abonos', 'deposito', 'depositos', 'credito', 'credit', 'ingreso'],
};

// Palabras → categoría (las de comida coinciden con las que usa la agenda, F-4)
export const BANK_CATEGORY_RULES = Object.freeze([
  ['comida', ['walmart', 'soriana', 'chedraui', 'bodega aurrera', 'superama', 'la comer', 'heb', 'costco', 'sams', 'oxxo', 'super', 'mercado']],
  ['restaurantes', ['restaurante', 'tacos', 'starbucks', 'uber eats', 'rappi', 'didi food']],
  ['servicios', ['cfe', 'telmex', 'izzi', 'totalplay', 'megacable', 'telcel', 'agua', 'gas natural']],
  ['transporte', ['uber', 'didi', 'gasolina', 'pemex', 'metro', 'caseta']],
  ['salud', ['farmacia', 'similares', 'hospital', 'laboratorio', 'consultorio']],
  ['vivienda', ['renta', 'hipoteca', 'mantenimiento']],
]);

export function categorize(descripcion) {
  const d = strip(descripcion);
  for (const [cat, words] of BANK_CATEGORY_RULES) if (words.some((w) => d.includes(w))) return cat;
  return 'sin_categoria';
}

function detectDelimiter(line) {
  const counts = { ';': 0, ',': 0, '\t': 0 };
  let q = false;
  for (const ch of line) {
    if (ch === '"') q = !q;
    else if (!q && ch in counts) counts[ch] += 1;
  }
  return Object.entries(counts).sort((a, b) => b[1] - a[1])[0][1] > 0 ? Object.entries(counts).sort((a, b) => b[1] - a[1])[0][0] : ',';
}

export function parseDelimited(text, delim) {
  const rows = [];
  let row = [];
  let field = '';
  let q = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (q) {
      if (ch === '"' && text[i + 1] === '"') { field += '"'; i += 1; }
      else if (ch === '"') q = false;
      else field += ch;
    } else if (ch === '"') q = true;
    else if (ch === delim) { row.push(field); field = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i += 1;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else field += ch;
  }
  row.push(field);
  rows.push(row);
  return rows;
}

export function parseDate(v) {
  const s = String(v ?? '').trim();
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return valid(+m[1], +m[2], +m[3]);
  m = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})$/);
  if (m) return valid(m[3].length === 2 ? 2000 + +m[3] : +m[3], +m[2], +m[1]);
  return null;
}
function valid(y, mo, d) {
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
  return dt.toISOString().slice(0, 10);
}

// "$1,234.56" · "-1,234.56" · "(1,234.56)" · "1.234,56" → número con signo
export function parseAmount(v) {
  let s = String(v ?? '').trim();
  if (!s) return null;
  let neg = false;
  if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1, -1); }
  s = s.replace(/[$\s]|mxn/gi, '');
  if (s.startsWith('-')) { neg = !neg; s = s.slice(1); }
  if (s.endsWith('-')) { neg = !neg; s = s.slice(0, -1); }
  if (/^\d{1,3}(\.\d{3})*,\d{1,2}$/.test(s) || /^\d+,\d{1,2}$/.test(s)) s = s.replace(/\./g, '').replace(',', '.');
  else s = s.replace(/,/g, '');
  if (!/^\d+(\.\d+)?$/.test(s)) return NaN;
  const n = Number(s);
  return neg ? -n : n;
}

export function parseBankCsv(text) {
  const clean = String(text ?? '').replace(/^﻿/, '');
  const firstLine = clean.split(/\r?\n/).find((l) => l.trim()) ?? '';
  const delim = detectDelimiter(firstLine);
  const rows = parseDelimited(clean, delim).filter((r) => r.some((c) => c.trim()));
  if (rows.length < 2) return { ok: false, motivo: 'El archivo no tiene filas de movimientos.' };
  const header = rows[0].map(strip);
  const col = {};
  for (const [k, names] of Object.entries(HEADERS)) {
    const i = header.findIndex((h) => names.includes(h));
    if (i >= 0) col[k] = i;
  }
  if (col.fecha === undefined) return { ok: false, motivo: `No encontré la columna de fecha. Encabezados: ${rows[0].join(' | ')}` };
  if (col.monto === undefined && col.cargo === undefined && col.abono === undefined) {
    return { ok: false, motivo: `No encontré columnas de monto, cargo o abono. Encabezados: ${rows[0].join(' | ')}` };
  }
  const movimientos = [];
  const errores = [];
  rows.slice(1).forEach((r, i) => {
    const linea = i + 2;
    const fecha = parseDate(r[col.fecha]);
    if (!fecha) { errores.push({ linea, motivo: `Fecha que no entiendo: "${r[col.fecha] ?? ''}"` }); return; }
    let monto;
    if (col.monto !== undefined) monto = parseAmount(r[col.monto]);
    else {
      const cargo = parseAmount(r[col.cargo]);
      const abono = parseAmount(r[col.abono]);
      if ((cargo && Number.isNaN(cargo)) || (abono && Number.isNaN(abono))) monto = NaN;
      else monto = (abono ? Math.abs(abono) : 0) - (cargo ? Math.abs(cargo) : 0);
    }
    if (monto === null || Number.isNaN(monto)) { errores.push({ linea, motivo: 'Monto que no entiendo.' }); return; }
    if (monto === 0) { errores.push({ linea, motivo: 'Monto en cero; se omite.' }); return; }
    const descripcion = String(r[col.descripcion] ?? '').trim().slice(0, 200);
    movimientos.push({ linea, fecha, descripcion, tipo: monto < 0 ? 'EXPENSE' : 'INCOME', monto: Math.round(Math.abs(monto) * 100) / 100, categoria: monto < 0 ? categorize(descripcion) : 'ingreso' });
  });
  return { ok: true, delimitador: delim === '\t' ? 'tabulador' : delim, columnas: Object.fromEntries(Object.entries(col).map(([k, i]) => [k, rows[0][i]])), movimientos, errores };
}
