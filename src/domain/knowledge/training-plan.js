// Plan de entrenamiento de la semana (paso 5b de docs/pruebas/DEMO40.md, F1.6).
//
// Inteligencia determinista y pura. A partir del perfil de meta y de las
// bibliotecas decide:
//   1. la rutina semanal (la del perfil; si hay dolor en una zona, la alterna
//      del perfil o, si esa también la carga, cambia ejercicio por ejercicio);
//   2. las series efectivas por músculo contra la tabla (ok / falta / sobra, o
//      pausado_por_dolor si ningún ejercicio de la biblioteca lo trabaja sin
//      cargar la zona con molestia);
//   3. el descanso mínimo entre sesiones que comparten músculo;
//   4. la intensidad (repeticiones, reserva y descanso) del objetivo;
//   5. la parte del día preferida, aprendida de cuándo sí entrenaste (P2).

import { metSesion, seriesPorGrupo } from './formulas.js';
import { lookupTableRow } from './table-lookup.js';

const DAY_INDEX = Object.freeze({ domingo: 0, lunes: 1, martes: 2, miercoles: 3, jueves: 4, viernes: 5, sabado: 6 });
export const DAY_PARTS_ORDER = Object.freeze(['morning', 'afternoon', 'evening']);
// Mínimo de sesiones registradas en una parte del día para confiar en su tasa.
export const MIN_SESSIONS_FOR_PREFERENCE = 6;

function loadsZone(ejercicio, zonas, niveles) {
  return zonas.some((z) => niveles.includes(ejercicio?.zonas_carga?.[z]));
}

export function planTrainingWeek(input) {
  const { piezas, perfil: perfilId, persona = {}, molestias = [], historial_ejercicio: historial = [] } = input;
  const get = (id) => piezas.get(id) ?? null;
  const ajustes = [];
  const avisos = [];
  const perfil = get(perfilId);
  if (!perfil) return { ok: false, sin_datos: [{ dato: 'perfil', motivo: `No existe ${perfilId}.` }] };
  const nivel = persona.nivel_entrenamiento ?? 'principiante';
  const reglaDolor = perfil.entrenamiento?.si_hay_dolor ?? { excluye_zonas_carga: ['media', 'alta'] };
  const nivelesExcluidos = reglaDolor.excluye_zonas_carga ?? ['media', 'alta'];
  const zonas = [...new Set(molestias.map((m) => m.zona))];

  // 1. Rutina semanal
  const baseId = input.rutina_semanal ?? perfil.plantillas?.ejercicio;
  const loadsAny = (rutinaSemanal) =>
    rutinaSemanal.sesiones.some((s) => get(s.rutina).bloques.some((b) => loadsZone(get(b.ejercicio), zonas, nivelesExcluidos)));
  let rutinaSemanal = get(baseId);
  if (!rutinaSemanal) return { ok: false, sin_datos: [{ dato: 'rutina_semanal', motivo: `No existe ${baseId}.` }] };
  let sesionesRutinas = rutinaSemanal.sesiones.map((s) => ({ dia: s.dia, rutina: get(s.rutina) }));

  if (zonas.length > 0 && loadsAny(rutinaSemanal)) {
    const alterna = reglaDolor.usa ? get(reglaDolor.usa) : null;
    if (alterna && !loadsAny(alterna)) {
      ajustes.push({ tipo: 'rutina_por_dolor', de: rutinaSemanal.id, a: alterna.id, texto: `Por molestia en ${zonas.join(', ')} se usa ${alterna.nombre}.` });
      rutinaSemanal = alterna;
      sesionesRutinas = alterna.sesiones.map((s) => ({ dia: s.dia, rutina: get(s.rutina) }));
    } else {
      // Cambio ejercicio por ejercicio: mismo músculo principal, sin cargar la zona
      const ejercicios = [...piezas.values()].filter((p) => p.tipo === 'ejercicio');
      sesionesRutinas = sesionesRutinas.map(({ dia, rutina }) => {
        const bloques = [];
        for (const bloque of rutina.bloques) {
          const ej = get(bloque.ejercicio);
          if (!loadsZone(ej, zonas, nivelesExcluidos)) {
            bloques.push(bloque);
            continue;
          }
          const sustituto = ejercicios
            .filter((e) => !loadsZone(e, zonas, nivelesExcluidos) && e.musculos_principales.some((m) => ej.musculos_principales.includes(m)))
            .sort((a, b) => Number(b.patron === ej.patron) - Number(a.patron === ej.patron) || a.id.localeCompare(b.id))[0];
          if (sustituto) {
            bloques.push({ ...bloque, ejercicio: sustituto.id });
            ajustes.push({ tipo: 'ejercicio_por_dolor', dia, de: ej.id, a: sustituto.id, texto: `${dia}: ${ej.nombre} → ${sustituto.nombre} (molestia en ${zonas.join(', ')}).` });
          } else {
            ajustes.push({ tipo: 'ejercicio_por_dolor', dia, de: ej.id, a: null, texto: `${dia}: se quita ${ej.nombre}; no hay sustituto que no cargue ${zonas.join(', ')}.` });
          }
        }
        return { dia, rutina: { ...rutina, bloques, ajustada_por_dolor: true } };
      });
    }
  }

  // R4: un ejercicio "nunca" se cambia por otro del mismo músculo (o se quita);
  // uno "mejor evitar" se cambia si hay sustituto, y si no se deja con aviso.
  const prefs = new Map(Object.entries(persona.preferencias ?? {}).filter(([, n]) => n !== 'neutral'));
  if (prefs.size > 0) {
    const ejercicios = [...piezas.values()].filter((p) => p.tipo === 'ejercicio');
    const malo = (id) => prefs.get(id) === 'nunca' || prefs.get(id) === 'evitar';
    sesionesRutinas = sesionesRutinas.map(({ dia, rutina }) => {
      if (!rutina.bloques.some((b) => malo(b.ejercicio))) return { dia, rutina };
      const bloques = [];
      for (const bloque of rutina.bloques) {
        const nivel = prefs.get(bloque.ejercicio);
        const ej = get(bloque.ejercicio);
        if (!malo(bloque.ejercicio) || !ej) {
          bloques.push(bloque);
          continue;
        }
        const texto = nivel === 'nunca' ? 'nunca' : 'mejor evitar';
        const sustituto = ejercicios
          .filter((e) => e.id !== ej.id && !malo(e.id) && !loadsZone(e, zonas, nivelesExcluidos) && e.musculos_principales.some((m) => ej.musculos_principales.includes(m)))
          .sort((a, b) =>
            Number(prefs.get(b.id) === 'favorita') - Number(prefs.get(a.id) === 'favorita') ||
            Number(b.patron === ej.patron) - Number(a.patron === ej.patron) ||
            a.id.localeCompare(b.id))[0];
        if (sustituto) {
          bloques.push({ ...bloque, ejercicio: sustituto.id });
          ajustes.push({ tipo: 'ejercicio_por_preferencia', dia, de: ej.id, a: sustituto.id, texto: `${dia}: ${ej.nombre} → ${sustituto.nombre} (lo marcaste "${texto}").` });
        } else if (nivel === 'nunca') {
          ajustes.push({ tipo: 'ejercicio_por_preferencia', dia, de: ej.id, a: null, texto: `${dia}: se quita ${ej.nombre} (lo marcaste "nunca"); no hay otro ejercicio para el mismo músculo.` });
        } else {
          bloques.push(bloque);
          avisos.push(`${dia}: se dejó ${ej.nombre} aunque lo marcaste "mejor evitar": no hay otro ejercicio para el mismo músculo.`);
        }
      }
      return { dia, rutina: { ...rutina, bloques } };
    });
  }

  // K-3: semana de alivio → mismos días, menos series (mínimo 1 por ejercicio)
  const carga = input.carga ?? null;
  if (carga?.isRelief) {
    sesionesRutinas = sesionesRutinas.map(({ dia, rutina }) => {
      const bloques = rutina.bloques.map((b) => ({ ...b, series: Math.max(1, Math.round(b.series * carga.factor)) }));
      const antes = rutina.bloques.reduce((s, b) => s + b.series, 0);
      const despues = bloques.reduce((s, b) => s + b.series, 0);
      const minutos = typeof rutina.consume?.tiempo_min === 'number'
        ? Math.max(15, Math.ceil((rutina.consume.tiempo_min * despues) / antes / 5) * 5)
        : rutina.consume?.tiempo_min;
      return { dia, rutina: { ...rutina, bloques, consume: { ...rutina.consume, tiempo_min: minutos }, ajustada_por_alivio: true } };
    });
    ajustes.push({ tipo: 'alivio', factor: carga.factor, texto: `Semana de alivio: mismos días, series al ${Math.round(carga.factor * 100)} %.` });
  }

  // 2. Sesiones con su MET y sus músculos
  const ejerciciosMap = new Map([...piezas.values()].filter((p) => p.tipo === 'ejercicio').map((e) => [e.id, e]));
  const sesiones = sesionesRutinas.map(({ dia, rutina }) => {
    const principales = new Set();
    for (const b of rutina.bloques) get(b.ejercicio).musculos_principales.forEach((m) => principales.add(m));
    return {
      dia_sugerido: dia,
      rutina: rutina.id,
      nombre: rutina.nombre,
      minutos: rutina.consume?.tiempo_min ?? null,
      fatiga_1a5: rutina.consume?.fatiga_1a5 ?? null,
      met: metSesion({ bloques: rutina.bloques, ejercicios: ejerciciosMap }),
      bloques: rutina.bloques,
      musculos_principales: [...principales].sort(),
      ajustada_por_dolor: Boolean(rutina.ajustada_por_dolor),
      ajustada_por_alivio: Boolean(rutina.ajustada_por_alivio),
    };
  });

  // 3. Series por músculo contra la tabla
  const conteo = get(perfil.entrenamiento?.regla_progresion)?.conteo_estimulo;
  const series = seriesPorGrupo({ sesiones: sesiones.map((s) => ({ bloques: s.bloques })), ejercicios: ejerciciosMap, conteo });
  const tablaSeries = get('tabla.series_semanales_por_grupo');
  const musculos = [...piezas.values()].filter((p) => p.tipo === 'musculo');
  const seriesPorMusculo = {};
  const sinCargaPosible = (musculoId) =>
    [...ejerciciosMap.values()].some((e) => e.musculos_principales.includes(musculoId) && !loadsZone(e, zonas, nivelesExcluidos));
  for (const m of musculos) {
    const fila = lookupTableRow(tablaSeries, { tamano_musculo: m.tamano, nivel });
    const valor = series[m.id] ?? 0;
    let estado = !fila ? 'sin_datos' : valor < fila.min ? 'falta' : valor > fila.max ? 'sobra' : 'ok';
    if (estado === 'falta' && zonas.length > 0 && !sinCargaPosible(m.id)) estado = 'pausado_por_dolor';
    seriesPorMusculo[m.id] = { valor, min: fila?.min ?? null, max: fila?.max ?? null, estado };
  }
  const faltan = Object.entries(seriesPorMusculo).filter(([, v]) => v.estado === 'falta').map(([id, v]) => `${id} (${v.valor} de ${v.min})`);
  if (faltan.length > 0) {
    avisos.push(carga?.isRelief
      ? `Semana de alivio: series por debajo de la tabla a propósito en ${faltan.join(', ')}.`
      : `La rutina se queda corta de series en: ${faltan.join(', ')}.`);
  }
  const enPausa = Object.entries(seriesPorMusculo).filter(([, v]) => v.estado === 'pausado_por_dolor').map(([id]) => id);
  if (enPausa.length > 0) avisos.push(`En pausa mientras dure la molestia en ${zonas.join(', ')}: ${enPausa.join(', ')}.`);

  // 4. Descanso mínimo entre sesiones que comparten músculo (días sugeridos)
  const recuperacion = lookupTableRow(get('tabla.frecuencia_y_recuperacion'), { nivel });
  const descansoMinH = recuperacion?.descanso_min_h ?? rutinaSemanal.descanso_minimo_mismo_grupo_h ?? null;
  const descanso = [];
  if (descansoMinH !== null) {
    for (let i = 0; i < sesiones.length; i += 1) {
      for (let j = i + 1; j < sesiones.length; j += 1) {
        const compartidos = sesiones[i].musculos_principales.filter((m) => sesiones[j].musculos_principales.includes(m));
        const horas = (DAY_INDEX[sesiones[j].dia_sugerido] - DAY_INDEX[sesiones[i].dia_sugerido]) * 24;
        if (compartidos.length > 0 && Math.abs(horas) < descansoMinH) {
          descanso.push({ entre: [sesiones[i].dia_sugerido, sesiones[j].dia_sugerido], horas: Math.abs(horas), minimo_h: descansoMinH, musculos: compartidos });
        }
      }
    }
  } else {
    avisos.push('Sin datos de descanso mínimo entre sesiones.');
  }

  // 5. Intensidad del objetivo
  const intensidadRef = perfil.entrenamiento?.intensidad;
  const intensidad = intensidadRef
    ? lookupTableRow(get(intensidadRef.tabla), { objetivo_entrenamiento: intensidadRef.objetivo_tabla })
    : null;

  // 6. Parte del día preferida según el historial (P2)
  const porParte = Object.fromEntries(DAY_PARTS_ORDER.map((p) => [p, { total: 0, cumplidas: 0 }]));
  for (const h of historial) {
    if (!porParte[h.parte]) continue;
    porParte[h.parte].total += 1;
    if (h.cumplido) porParte[h.parte].cumplidas += 1;
  }
  const confiables = DAY_PARTS_ORDER.filter((p) => porParte[p].total >= MIN_SESSIONS_FOR_PREFERENCE)
    .map((p) => ({ parte: p, tasa: porParte[p].cumplidas / porParte[p].total }))
    .sort((a, b) => b.tasa - a.tasa);
  let preferencia = { parte: null, motivo: 'Sin historial suficiente: se coloca donde haya espacio.' };
  if (confiables.length > 0) {
    const best = confiables[0];
    const pct = (x) => `${Math.round(x * 100)} %`;
    // El texto va en español para el usuario; la clave interna sigue igual
    const nombre = { morning: 'la mañana', afternoon: 'la tarde', evening: 'la noche' };
    const otras = confiables.slice(1).map((c) => `${nombre[c.parte] ?? c.parte} ${pct(c.tasa)}`).join(', ');
    preferencia = { parte: best.parte, tasa: best.tasa, motivo: `Cumpliste ${pct(best.tasa)} en ${nombre[best.parte] ?? best.parte}${otras ? ` (contra ${otras})` : ''}.` };
  }

  return {
    ok: true,
    perfil: perfilId,
    rutina_semanal: rutinaSemanal.id,
    nivel,
    sesiones,
    series: seriesPorMusculo,
    descanso_minimo_h: descansoMinH,
    descanso_insuficiente: descanso,
    intensidad,
    preferencia_horario: preferencia,
    ajustes,
    avisos,
  };
}
