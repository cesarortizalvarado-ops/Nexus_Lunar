// Resumen matutino (paso 10, F1.11; R-13; decisiones M-1 y M-2). Sin base de
// datos. La inteligencia determinista arma el contenido y una plantilla; la
// IA, si está, solo redacta, y su texto se revisa contra las cifras.

const DAYS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const CHANGE_LABELS = { MOVE: 'movido', REPLACE: 'cambiado', SHORTEN: 'acortado', CANCEL: 'cancelado', ADD: 'agregado' };

export function humanDay(date) {
  const [y, m, d] = date.split('-').map(Number);
  const wd = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return `${DAYS[wd]} ${d} de ${MONTHS[m - 1]}`;
}

export function pesos(centavos) {
  if (typeof centavos !== 'number') return null;
  const value = centavos / 100;
  return `$${value.toLocaleString('en-US', { minimumFractionDigits: value % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;
}

const hhmm = (iso) => String(iso).slice(11, 16);

// M-1: contenido del resumen, en orden
export function buildMorningBrief({ aprobacion_automatica = null, date, items = [], acciones = [], carga = null, molestias = [], sueno = null, pendientes = {} } = {}) {
  // El sueño no se lista como parte del plan del día
  const bloques = items
    .filter((i) => !i.cancelado && i.kind !== 'sleep')
    .map((i) => ({
      id: i.id,
      inicio: hhmm(i.starts_at),
      fin: hhmm(i.ends_at),
      titulo: i.title,
      tipo: i.kind,
      ajustes: (i.ajustes ?? [])
        .filter((a) => a.status !== 'DISCARDED')
        .map((a) => ({ tipo: a.change_type, etiqueta: CHANGE_LABELS[a.change_type] ?? a.change_type, motivo: a.reason, estado: a.status })),
    }));
  const cancelados = items.filter((i) => i.cancelado).map((i) => ({ titulo: i.title, motivo: i.ajustes?.find((a) => a.change_type === 'CANCEL')?.reason ?? '' }));
  const delDia = acciones
    .filter((a) => a.fecha === date)
    .map((a) => ({ tipo: a.tipo, titulo: a.titulo, monto: pesos(a.monto_centavos), explicacion: a.explicacion ?? '' }));
  const facts = {
    ...(aprobacion_automatica ? { aprobacion_automatica: humanDay(aprobacion_automatica) } : {}),
    fecha: date,
    dia: humanDay(date),
    bloques,
    cancelados,
    acciones: delDia,
    alivio: carga?.isRelief ? { carga_pct: Math.round(carga.factor * 100), razones: carga.reasons ?? [] } : null,
    molestias: molestias.filter((m) => m.zona).map((m) => ({ zona: m.zona, intensidad: m.intensidad ?? null })),
    // H-25: dormir poco → sugerencia, nunca un cambio del plan
    sueno_corto:
      typeof sueno?.horas === 'number' && sueno.horas < (sueno.umbral ?? 6)
        ? { horas: sueno.horas, umbral: sueno.umbral ?? 6, con_ejercicio: bloques.some((b) => b.tipo === 'exercise') }
        : null,
    pendientes_de_anoche: {
      sin_registrar: pendientes.sin_registrar ?? [],
      inferencias_sin_revisar: pendientes.inferencias_sin_revisar ?? 0,
    },
  };
  return { facts, texto: renderTemplate(facts) };
}

// Plantilla determinista: lo que se ve sin IA (y la referencia de cifras)
export function renderTemplate(facts) {
  const lines = [`Buenos días. Hoy es ${facts.dia}.`];
  if (facts.aprobacion_automatica) lines.push(`La semana que empieza el ${facts.aprobacion_automatica} se aprobó automáticamente porque no la aprobaste a tiempo.`);
  if (facts.alivio) {
    lines.push(`Esta semana es de alivio (carga al ${facts.alivio.carga_pct} %): ${facts.alivio.razones.join(' ')}`);
  }
  if (facts.bloques.length === 0) {
    lines.push('No hay bloques en el plan de hoy.');
  } else {
    lines.push('Tu plan de hoy:');
    for (const b of facts.bloques) {
      const ajuste = b.ajustes.map((a) => ` (${a.etiqueta}: ${a.motivo})`).join('');
      lines.push(`- ${b.inicio} a ${b.fin}: ${b.titulo}${ajuste}`);
    }
  }
  for (const c of facts.cancelados) lines.push(`- Cancelado: ${c.titulo}${c.motivo ? ` (${c.motivo})` : ''}`);
  if (facts.acciones.length > 0) {
    lines.push('Pagos, ahorro y fechas de hoy:');
    for (const a of facts.acciones) lines.push(`- ${a.titulo}${a.monto ? ` (${a.monto})` : ''}`);
  }
  if (facts.molestias.length > 0) {
    lines.push(`Ojo con: ${facts.molestias.map((m) => m.zona).join(', ')}.`);
  }
  if (facts.sueno_corto) {
    const s = facts.sueno_corto;
    lines.push(
      `Dormiste ${s.horas} h (menos de ${s.umbral} h). ${s.con_ejercicio ? 'Si te sientes cansado, baja la intensidad del ejercicio de hoy' : 'Tómalo con calma hoy'}; tu plan no cambia.`
    );
  }
  const p = facts.pendientes_de_anoche;
  if (p.sin_registrar.length > 0) lines.push(`De ayer quedó sin registrar: ${p.sin_registrar.join(', ')}.`);
  if (p.inferencias_sin_revisar > 0) lines.push(`Tienes ${p.inferencias_sin_revisar} cosa(s) que infirió Nexus por revisar.`);
  return lines.join('\n');
}

// Cifras y horas de un texto, normalizadas ("$6,000" → "6000", "18:00" → "18:00")
export function numericTokens(text) {
  const tokens = String(text ?? '').match(/\d{1,2}:\d{2}|\d[\d,]*(?:\.\d+)?/g) ?? [];
  return new Set(tokens.map((t) => (t.includes(':') ? t.padStart(5, '0') : String(Number(t.replace(/,/g, ''))))));
}

// M-2: la redacción de la IA debe traer todas las cifras y horas de la
// plantilla, y ninguna nueva.
export function checkRedaction(templateText, aiText) {
  const expected = numericTokens(templateText);
  const got = numericTokens(aiText);
  const faltan = [...expected].filter((t) => !got.has(t));
  const sobran = [...got].filter((t) => !expected.has(t));
  return { ok: faltan.length === 0 && sobran.length === 0 && String(aiText ?? '').trim().length > 0, faltan, sobran };
}

export function redactionPrompt(facts, templateText) {
  return [
    'Eres el asistente personal de Nexus Lunar. Redacta el resumen de la mañana en español, cálido y breve (máximo 8 líneas).',
    'Reglas estrictas: usa EXACTAMENTE las mismas horas (formato HH:MM), montos y cifras del resumen base; no agregues ninguna cifra, hora ni fecha nueva; no inventes actividades; no quites ningún bloque ni pago.',
    'Devuelve JSON: {"texto": "..."}.',
    `Resumen base:\n${templateText}`,
    `Datos:\n${JSON.stringify(facts)}`,
  ].join('\n\n');
}
