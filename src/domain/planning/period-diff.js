// Qué cambió desde que se creó el plan de un periodo. Puro. El plan no se
// reescribe: solo se avisa. Compara pagos (por nombre y fecha) y el cobro.

const pesos = (c) => (c === null || c === undefined ? 'sin dato' : `$${(c / 100).toLocaleString('es-MX', { maximumFractionDigits: 2 })}`);

function porClave(lista, clave) {
  const m = new Map();
  for (const x of lista ?? []) m.set(clave(x), x);
  return m;
}

export function diffPeriodPlan(fijo, actual) {
  const cambios = [];
  const evKey = (e) => `${e.tipo}|${e.fecha}|${e.titulo}`;
  const a = porClave(fijo.eventos, evKey);
  const b = porClave(actual.eventos, evKey);
  for (const [k, e] of b) {
    if (!a.has(k)) cambios.push({ tipo: 'nuevo', texto: `Apareció: ${e.titulo} (${e.fecha}${e.monto_centavos !== null && e.monto_centavos !== undefined ? `, ${pesos(e.monto_centavos)}` : ''}).` });
    else if ((a.get(k).monto_centavos ?? null) !== (e.monto_centavos ?? null)) cambios.push({ tipo: 'monto', texto: `${e.titulo}: antes ${pesos(a.get(k).monto_centavos)}, ahora ${pesos(e.monto_centavos)}.` });
  }
  for (const [k, e] of a) if (!b.has(k)) cambios.push({ tipo: 'quitado', texto: `Ya no está en el plan de hoy: ${e.titulo} (${e.fecha}). Puede que ya se pagó.` });
  if (fijo.cobro && actual.cobro && (fijo.cobro.monto_centavos ?? null) !== (actual.cobro.monto_centavos ?? null)) {
    cambios.push({ tipo: 'cobro', texto: `El cobro cambió: antes ${pesos(fijo.cobro.monto_centavos)}, ahora ${pesos(actual.cobro.monto_centavos)}.` });
  }
  return cambios;
}
