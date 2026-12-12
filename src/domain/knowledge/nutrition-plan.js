import { imc, paceBalance } from './body-metrics.js';
// Plan de nutrición de la semana (paso 5a de docs/pruebas/DEMO40.md, F1.6).
//
// Inteligencia determinista: sin IA, sin base de datos y sin reloj. Recibe las
// piezas de las bibliotecas y los datos personales de la semana, y devuelve:
//   1. metas de la semana, cada una con su origen (fórmula, tabla y fila);
//   2. el menú de 7 días × 5 comidas, a partir de la semana tipo del perfil;
//   3. el libro de cantidades por día y por semana (ok / falta / sobra / sin_datos);
//   4. la lista de compras en gramos crudos con su costo;
//   5. la lista de ajustes hechos, en orden fijo:
//        gustos y repeticiones → porciones → proteína (D-2) → presupuesto.
// Nunca supone un dato: si falta, lo dice (regla 5).

import { recipePreference } from '../personal/piece-preferences.js';
import {
  calibracionGasto,
  gastoBaseDiario,
  kcalSesionMet,
  metSesion,
  metaEnergiaDiaria,
  sumaComposicion,
  tendenciaPeso,
  tmbMifflinStJeor,
} from './formulas.js';
import { lookupTableRow } from './table-lookup.js';

export const WEEK_DAY_NAMES = Object.freeze(['domingo', 'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado']);
// Requisito de producto F1.6: ninguna receta más de 3 veces por semana.
// Sin tope de repeticiones (decisión del 2026-12-11): la semana tipo se respeta
// aunque repita la misma comida los 7 días. Una comida solo cambia por una
// preferencia (nunca / mejor evitar) o por una meta (proteína, presupuesto).
export const PORTION_STEP = 0.05;
const MAX_PROTEIN_SWAPS_PER_DAY = 5;
export const MAX_ENERGY_SWAPS_PER_DAY = 3;
const MAX_BUDGET_SWAPS = 30;
const LEDGER_MAGNITUDES = ['energia_kcal', 'proteina_g', 'fibra_g'];

function addDays(dateStr, days) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

export function ageOn(birthDate, date) {
  const [by, bm, bd] = birthDate.split('-').map(Number);
  const [y, m, d] = date.split('-').map(Number);
  return y - by - (m < bm || (m === bm && d < bd) ? 1 : 0);
}

const roundStep = (value) => Math.round(value / PORTION_STEP) * PORTION_STEP;
const fix = (value) => Number(value.toFixed(4));

export function planNutritionWeek(input) {
  const { piezas, perfil: perfilId, semana_inicio: weekStart, persona, registros_peso: weights = [] } = input;
  const get = (id) => piezas.get(id) ?? null;
  const sinDatos = [];
  const avisos = [];
  const ajustes = [];
  const missing = (dato, motivo) => {
    sinDatos.push({ dato, motivo });
    return { ok: false, semana_inicio: weekStart, perfil: perfilId, sin_datos: sinDatos, avisos, ajustes };
  };

  const perfil = get(perfilId);
  if (!perfil) return missing('perfil', `No existe ${perfilId}.`);
  const tabla = (id) => get(id);
  const edad = ageOn(persona.fecha_nacimiento, weekStart);
  const metas = {};
  const origen = (extra) => ({ ...extra });

  // 1. Peso: tendencia de 7 días; si no hay, el último peso real (marcado)
  const fechaRef = addDays(weekStart, -1);
  const tendencia = tendenciaPeso({ registros: weights, fecha_referencia: fechaRef });
  let peso;
  if (tendencia.tendencia_kg !== null) {
    peso = tendencia.tendencia_kg;
    metas.peso_kg = { valor: peso, origen: origen({ formula: 'formula.tendencia_peso_v1', registros: tendencia.registros_usados }) };
  } else {
    const last = weights
      .filter((r) => r.fecha <= fechaRef && typeof r.peso_kg === 'number')
      .sort((a, b) => (a.fecha < b.fecha ? 1 : -1))[0];
    if (!last) return missing('peso_kg', 'No hay ningún peso registrado.');
    peso = last.peso_kg;
    metas.peso_kg = { valor: peso, origen: origen({ dato: 'ultimo_peso_registrado', fecha: last.fecha }) };
    sinDatos.push({ dato: 'tendencia_peso', motivo: `Sin pesos en los 7 días anteriores; se usa el último registrado (${last.fecha}).` });
  }
  metas.edad_anios = { valor: edad, origen: origen({ dato: 'fecha_nacimiento' }) };

  // 2. Energía
  const tmb = tmbMifflinStJeor({ peso_kg: peso, estatura_cm: persona.estatura_cm, edad_anios: edad, sexo: persona.sexo });
  metas.tmb_kcal = { valor: tmb, origen: origen({ formula: 'formula.tmb_mifflin_st_jeor_v1' }) };
  const factorRow = lookupTableRow(tabla('tabla.factor_vida_diaria'), { nivel_vida_diaria: persona.nivel_vida_diaria });
  if (!factorRow) return missing('factor_vida_diaria', `La tabla no tiene fila para "${persona.nivel_vida_diaria}".`);
  let gastoBase = gastoBaseDiario({ tmb_kcal: tmb, factor_vida_diaria: factorRow.valor });
  metas.gasto_base_kcal = {
    valor: gastoBase,
    origen: origen({ formula: 'formula.gasto_base_diario_v1', tabla: 'tabla.factor_vida_diaria', fila: factorRow }),
  };

  const calibracion = input.calibracion ?? null;
  if (calibracion) {
    const kgRow = lookupTableRow(tabla('tabla.energia_por_kg_cambio'), {});
    if (!kgRow) {
      sinDatos.push({ dato: 'calibracion', motivo: 'Falta la tabla de energía por kg de cambio de peso.' });
    } else if (calibracion.dias < kgRow.dias_minimos_calibracion) {
      avisos.push(`Calibración no aplicada: hay ${calibracion.dias} días de datos y se necesitan ${kgRow.dias_minimos_calibracion}.`);
    } else {
      const gastoReal = calibracionGasto({ ...calibracion, kcal_por_kg: kgRow.valor });
      const estimado = gastoBase;
      gastoBase = gastoReal - (calibracion.kcal_ejercicio_promedio_dia ?? 0);
      metas.gasto_base_kcal = {
        valor: gastoBase,
        estimado_sin_calibrar: estimado,
        origen: origen({ formula: 'formula.calibracion_gasto_v1', tabla: 'tabla.energia_por_kg_cambio', fila: kgRow, dias: calibracion.dias }),
      };
      ajustes.push({
        tipo: 'calibracion_gasto',
        texto: `El gasto base pasó de ${Math.round(estimado)} a ${Math.round(gastoBase)} kcal/día con tu peso y comida reales de ${calibracion.dias} días.`,
      });
    }
  }

  const rutinaSemanalId = input.rutina_semanal ?? perfil.plantillas?.ejercicio;
  const rutinaSemanal = get(rutinaSemanalId);
  if (!rutinaSemanal) return missing('rutina_semanal', `No existe ${rutinaSemanalId}.`);
  const sesiones = rutinaSemanal.sesiones.map((s) => {
    const rutina = get(s.rutina);
    const ejercicios = new Map((rutina.bloques ?? []).map((b) => [b.ejercicio, get(b.ejercicio)]).filter(([, e]) => e));
    const met = metSesion({ bloques: rutina.bloques, ejercicios });
    const kcal = kcalSesionMet({ met, peso_kg: peso, minutos: rutina.consume.tiempo_min, modo: 'neto' });
    return { dia: s.dia, rutina: rutina.id, minutos: rutina.consume.tiempo_min, met, kcal };
  });
  let kcalSesiones = sesiones.reduce((sum, s) => sum + s.kcal, 0);
  metas.kcal_sesiones_semana = {
    valor: kcalSesiones,
    origen: origen({ formula: ['formula.met_sesion_v1', 'formula.kcal_sesion_met_v1'], rutina_semanal: rutinaSemanalId, modo: 'neto' }),
  };

  const objEnergia = perfil.objetivos.find((o) => o.magnitud === 'energia_kcal');
  let balance;
  let balanceOrigen;
  if (typeof objEnergia.ideal === 'number') {
    balance = objEnergia.ideal;
    balanceOrigen = { perfil: perfilId };
  } else {
    const row = lookupTableRow(tabla(objEnergia.tabla), { objetivo: objEnergia.objetivo_tabla });
    if (!row) return missing('balance_energia', `La tabla ${objEnergia.tabla} no tiene fila para "${objEnergia.objetivo_tabla}".`);
    balance = row[objEnergia.usa ?? 'ideal'];
    balanceOrigen = { tabla: objEnergia.tabla, fila: row };
  }
  // C2: ritmo máximo de cambio de peso y, si hay, peso y fecha meta
  {
    const r = paceBalance({ balance, pesoKg: peso, metaKg: persona.peso_meta_kg ?? null, fechaMeta: persona.fecha_meta ?? null, hoy: input.semana_inicio });
    if (r.balance !== balance) {
      ajustes.push({ tipo: 'ritmo_peso', texto: `Balance ${Math.round(balance)} → ${Math.round(r.balance)} kcal/día por el ritmo de cambio de peso.` });
      balance = r.balance;
      balanceOrigen = { ...balanceOrigen, ritmo: r.ritmo, peso_meta_kg: persona.peso_meta_kg ?? null, fecha_meta: persona.fecha_meta ?? null };
    }
    avisos.push(...r.avisos);
  }
  {
    const i = imc(peso, persona.estatura_cm);
    if (i) metas.imc = { valor: i.valor, clase: i.clase, origen: origen({ formula: 'IMC = peso / estatura²', fuente: 'OMS', nota: 'referencia de población, no diagnóstico' }) };
  }
  // K-3: en semana de alivio no hay déficit (mantenimiento); el superávit no cambia
  const carga = input.carga ?? null;
  if (carga?.isRelief) {
    if (balance < 0) {
      ajustes.push({ tipo: 'alivio', texto: `Semana de alivio: sin déficit esta semana (balance ${balance} → 0 kcal/día).` });
      balance = 0;
      balanceOrigen = { ...balanceOrigen, alivio: true };
    }
    // Las sesiones de entrenamiento bajan de volumen en la misma proporción
    const antes = kcalSesiones;
    kcalSesiones *= carga.factor;
    metas.kcal_sesiones_semana = { ...metas.kcal_sesiones_semana, valor: kcalSesiones, sin_alivio: antes, factor_alivio: carga.factor };
  }
  let metaEnergia = metaEnergiaDiaria({ gasto_base_kcal: gastoBase, kcal_sesiones_semana: kcalSesiones, balance_diario: balance });
  const pisoRow = lookupTableRow(tabla('tabla.piso_energia'), { sexo: persona.sexo });
  const piso = Math.max(tmb, pisoRow?.min ?? 0);
  if (metaEnergia < piso) {
    ajustes.push({ tipo: 'piso_energia', texto: `La meta (${Math.round(metaEnergia)} kcal) quedaba bajo el piso; se sube a ${Math.round(piso)} kcal.` });
    metaEnergia = piso;
  }
  const tolerancia = (objEnergia.tolerancia_pct ?? 5) / 100;
  metas.energia_kcal_dia = {
    valor: metaEnergia,
    tolerancia_pct: tolerancia * 100,
    origen: origen({ formula: 'formula.balance_semanal_energia_v1', balance_diario: balance, ...balanceOrigen, piso_kcal: piso }),
  };

  // 3. Proteína, fibra y agua
  const objProteina = perfil.objetivos.find((o) => o.magnitud === 'proteina_g');
  const protRow = lookupTableRow(tabla(objProteina.tabla), { edad_anios: edad, objetivo: objProteina.objetivo_tabla });
  if (!protRow) return missing('proteina', `La tabla ${objProteina.tabla} no tiene fila para ${edad} años y "${objProteina.objetivo_tabla}".`);
  metas.proteina_g_dia = {
    valor: protRow[objProteina.usa ?? 'min'] * peso,
    origen: origen({ tabla: objProteina.tabla, fila: protRow, multiplica_por: 'peso_kg' }),
  };
  const objFibra = perfil.objetivos.find((o) => o.magnitud === 'fibra_g');
  const fibraRow = objFibra ? lookupTableRow(tabla(objFibra.tabla), { edad_anios: edad }) : null;
  metas.fibra_g_dia = fibraRow
    ? { valor: (fibraRow.min * metaEnergia) / 1000, origen: origen({ tabla: objFibra.tabla, fila: fibraRow }) }
    : { valor: null, origen: null };
  const objAgua = perfil.objetivos.find((o) => o.magnitud === 'agua_ml');
  const aguaRow = objAgua ? lookupTableRow(tabla(objAgua.tabla), { edad_anios: edad }) : null;
  metas.agua_ml_dia = aguaRow
    ? { valor: aguaRow.min * peso, extra_por_hora_ejercicio_ml: aguaRow.extra_por_hora_ejercicio_ml ?? 0, origen: origen({ tabla: objAgua.tabla, fila: aguaRow }) }
    : { valor: null, origen: null };
  const presupuesto = persona.presupuesto_comida_semana_centavos ?? null;
  metas.dinero_centavos_semana = { valor: presupuesto, origen: origen({ dato: 'presupuesto_comida_semana' }) };

  // 4. Menú desde la semana tipo, quitando lo que no te gusta y lo que se repite
  const semanaTipoId = input.semana_tipo ?? perfil.plantillas?.comida;
  const semanaTipo = get(semanaTipoId);
  if (!semanaTipo) return missing('semana_tipo', `No existe ${semanaTipoId}.`);
  const recetas = [...piezas.values()].filter((p) => p.tipo === 'receta');
  // Textos para la persona: nombres, no códigos internos (auditoría I-12)
  const rn = (id) => piezas.get(id)?.nombre ?? String(id ?? '').replace(/^receta\./, '').replace(/_/g, ' ');
  const DIA_TXT = { domingo: 'Domingo', lunes: 'Lunes', martes: 'Martes', miercoles: 'Miércoles', jueves: 'Jueves', viernes: 'Viernes', sabado: 'Sábado' };
  const MOM_TXT = { desayuno: 'desayuno', colacion_manana: 'colación de la mañana', comida: 'comida', colacion_tarde: 'colación de la tarde', cena: 'cena' };
  const dt = (d) => DIA_TXT[d] ?? d;
  const mt = (m) => MOM_TXT[m] ?? String(m).replace(/_/g, ' ');
  const alimentos = new Map([...piezas.values()].filter((p) => p.tipo === 'alimento').map((p) => [p.id, p]));
  // R4: preferencias por pieza (las listas viejas de "no me gusta" cuentan como "nunca")
  const prefMap = new Map(Object.entries(persona.preferencias ?? {}).filter(([, n]) => n !== 'neutral'));
  for (const id of [...(persona.alimentos_no_gustan ?? []), ...(persona.recetas_no_gustan ?? [])]) prefMap.set(id, 'nunca');
  const pref = (receta) => recipePreference(receta, prefMap);
  const disliked = (receta) => pref(receta) === 'nunca';
  const avoided = (receta) => pref(receta) === 'evitar';
  const totalsCache = new Map();
  const totalsOf = (id) => {
    if (!totalsCache.has(id)) totalsCache.set(id, sumaComposicion({ ingredientes: get(id).ingredientes, alimentos }));
    return totalsCache.get(id);
  };
  const uses = new Map();
  const use = (id, delta) => uses.set(id, (uses.get(id) ?? 0) + delta);
  // "mejor evitar" solo entra si se pide (no hay otra opción o hace falta para una meta)
  const candidatesFor = (momento, exclude = [], { permitirEvitar = false } = {}) =>
    recetas.filter((r) => r.momento.includes(momento) && !disliked(r) && (permitirEvitar || !avoided(r)) && !exclude.includes(r.id));
  // Favoritas primero, mientras no pasen de 2 usos en la semana
  const rank = (r) => (pref(r) === 'favorita' ? 0 : 1);

  const dias = WEEK_DAY_NAMES.map((nombre, d) => {
    const tipoDia = semanaTipo.asignacion[nombre];
    const comidas = semanaTipo.momentos.map((momento) => {
      const original = semanaTipo.dias_tipo[tipoDia][momento];
      const receta = get(original);
      if (receta && !disliked(receta) && !avoided(receta)) {
        use(original, 1);
        return { momento, receta: original, porcion: 1 };
      }
      const energiaOriginal = receta ? totalsOf(original).energia_kcal ?? 0 : 0;
      const sorter = (a, b) =>
        rank(a) - rank(b) ||
        Math.abs((totalsOf(a.id).energia_kcal ?? 0) - energiaOriginal) - Math.abs((totalsOf(b.id).energia_kcal ?? 0) - energiaOriginal) ||
        a.id.localeCompare(b.id);
      let [elegida] = candidatesFor(momento).sort(sorter);
      const motivo = !receta ? 'no existe en la biblioteca' : disliked(receta) ? 'no te gusta' : 'la marcaste "mejor evitar"';
      // R4: si solo queda algo "mejor evitar", se usa y se avisa
      if (!elegida && receta && avoided(receta)) {
        use(original, 1);
        avisos.push(`${dt(nombre)} · ${mt(momento)}: se dejó ${rn(original)} aunque la marcaste "mejor evitar": no hay otra receta para ese momento.`);
        return { momento, receta: original, porcion: 1 };
      }
      if (!elegida) {
        [elegida] = candidatesFor(momento, [], { permitirEvitar: true }).sort(sorter);
        if (elegida) avisos.push(`${dt(nombre)} · ${mt(momento)}: se usó ${rn(elegida.id)} aunque la marcaste "mejor evitar": no hay otra receta para ese momento.`);
      }
      if (!elegida) {
        avisos.push(`${dt(nombre)} · ${mt(momento)}: no hay receta disponible (${rn(original)}: ${motivo}).`);
        return { momento, receta: null, porcion: 0 };
      }
      use(elegida.id, 1);
      ajustes.push({ tipo: receta && (disliked(receta) || avoided(receta)) ? 'gusto' : 'repeticion', dia: nombre, momento, de: original, a: elegida.id, texto: `${dt(nombre)} · ${mt(momento)}: ${rn(original)} → ${rn(elegida.id)} (${motivo}).` });
      return { momento, receta: elegida.id, porcion: 1, cambio: { de: original, motivo } };
    });
    return { fecha: addDays(weekStart, d), dia: nombre, tipo_dia: tipoDia, comidas };
  });

  // B4 (expertos de Nutrición): lo que caduca en 3 días entra primero al menú.
  // Solo con alimentos de la despensa enlazados a la biblioteca y con fecha.
  const despensa = (input.despensa ?? []).filter((x) => x?.alimento && alimentos.has(x.alimento));
  const limiteCaducidad = addDays(weekStart, 2);
  const porCaducar = despensa.filter((x) => x.vence && x.vence <= limiteCaducidad).sort((a, b) => a.vence.localeCompare(b.vence) || a.alimento.localeCompare(b.alimento));
  const usaAlimento = (recetaId, alimento) => Boolean(recetaId && get(recetaId)?.ingredientes?.some((i) => i.alimento === alimento));
  const caducidad = [];
  for (const item of porCaducar) {
    const nombreAl = alimentos.get(item.alimento)?.nombre ?? item.alimento;
    if (item.vence < weekStart) {
      avisos.push(`${nombreAl} de tu despensa caducó el ${item.vence}: revísalo antes de usarlo; no lo puse en el menú.`);
      continue;
    }
    const diasAntes = dias.filter((dia) => dia.fecha <= item.vence);
    if (diasAntes.some((dia) => dia.comidas.some((c) => usaAlimento(c.receta, item.alimento)))) {
      caducidad.push({ alimento: item.alimento, vence: item.vence, cambio: null });
      continue;
    }
    let hecho = null;
    for (const dia of diasAntes) {
      for (const comida of dia.comidas) {
        const actual = comida.receta ? totalsOf(comida.receta).energia_kcal ?? 0 : 0;
        const [cand] = candidatesFor(comida.momento, comida.receta ? [comida.receta] : [])
          .filter((r) => usaAlimento(r.id, item.alimento))
          .sort((a, b) => rank(a) - rank(b) || Math.abs((totalsOf(a.id).energia_kcal ?? 0) - actual) - Math.abs((totalsOf(b.id).energia_kcal ?? 0) - actual) || a.id.localeCompare(b.id));
        if (!cand) continue;
        const de = comida.receta;
        if (de) use(de, -1);
        use(cand.id, 1);
        comida.receta = cand.id;
        comida.porcion = 1;
        comida.cambio = { de, motivo: `${nombreAl} caduca el ${item.vence}` };
        ajustes.push({ tipo: 'caducidad', dia: dia.dia, momento: comida.momento, de, a: cand.id, texto: `${dt(dia.dia)} · ${mt(comida.momento)}: ${de ? rn(de) : '(vacío)'} → ${rn(cand.id)} (usa ${nombreAl}, que caduca el ${item.vence}).` });
        hecho = { dia: dia.dia, momento: comida.momento, receta: cand.id };
        break;
      }
      if (hecho) break;
    }
    caducidad.push({ alimento: item.alimento, vence: item.vence, cambio: hecho });
    if (!hecho) avisos.push(`${nombreAl} caduca el ${item.vence} y ninguna receta de tu biblioteca para esos días lo usa: úsalo por tu cuenta o agrégale una receta.`);
  }

  // 5. Libro de cantidades y ajustes por día
  const dayTotals = (comidas) => {
    const totals = { energia_kcal: 0, proteina_g: 0, carbohidratos_g: 0, grasa_g: 0, fibra_g: 0, dinero_centavos: 0 };
    for (const c of comidas) {
      if (!c.receta) continue;
      const t = totalsOf(c.receta);
      for (const key of Object.keys(totals)) {
        totals[key] = totals[key] === null || t[key] === null ? null : totals[key] + t[key] * c.porcion;
      }
    }
    return totals;
  };
  const scalePortions = (comidas) => {
    const active = comidas.filter((c) => c.receta);
    if (active.some((c) => totalsOf(c.receta).energia_kcal === null)) return;
    const fixed = new Map();
    for (let iter = 0; iter < 4; iter += 1) {
      const fixedKcal = [...fixed].reduce((s, [c, p]) => s + totalsOf(c.receta).energia_kcal * p, 0);
      const free = active.filter((c) => !fixed.has(c));
      const freeKcal = free.reduce((s, c) => s + totalsOf(c.receta).energia_kcal, 0);
      if (free.length === 0 || freeKcal === 0) break;
      const f = (metaEnergia - fixedKcal) / freeKcal;
      let clamped = false;
      for (const c of free) {
        const range = get(c.receta).porcion_escalable ?? { min: 1, max: 1 };
        const p = Math.min(range.max, Math.max(range.min, f));
        if (p !== f) {
          fixed.set(c, p);
          clamped = true;
        }
        c.porcion = p;
      }
      if (!clamped) break;
    }
    for (const c of active) c.porcion = fix(roundStep(c.porcion));
  };
  const energyOk = (t) => t.energia_kcal !== null && Math.abs(t.energia_kcal - metaEnergia) / metaEnergia <= tolerancia;
  const proteinOk = (t) => t.proteina_g !== null && t.proteina_g >= metas.proteina_g_dia.valor;

  for (const dia of dias) {
    scalePortions(dia.comidas);
    // D-2: si falta proteína, cambiar receta en el mismo momento
    for (let swaps = 0; swaps < MAX_PROTEIN_SWAPS_PER_DAY && !proteinOk(dayTotals(dia.comidas)); swaps += 1) {
      const current = dayTotals(dia.comidas).proteina_g;
      if (current === null) break;
      let best = null;
      // R4: primero sin lo marcado "mejor evitar"; si así no se llega, se permite y se avisa
      for (const permitirEvitar of [false, true]) {
      if (best) break;
      dia.comidas.forEach((comida, index) => {
        if (!comida.receta) return;
        for (const cand of candidatesFor(comida.momento, [comida.receta], { permitirEvitar })) {
          const trial = dia.comidas.map((c, i) => ({ ...c, receta: i === index ? cand.id : c.receta, porcion: 1 }));
          scalePortions(trial);
          const p = dayTotals(trial).proteina_g;
          if (p !== null && p > current && (!best || p > best.protein || (p === best.protein && cand.id < best.cand.id))) {
            best = { index, cand, protein: p };
          }
        }
      });
      }
      if (!best) break;
      if (avoided(best.cand)) avisos.push(`${dt(dia.dia)}: se usó ${rn(best.cand.id)} aunque la marcaste "mejor evitar", para llegar a la proteína.`);
      const comida = dia.comidas[best.index];
      use(comida.receta, -1);
      use(best.cand.id, 1);
      ajustes.push({ tipo: 'cambio_receta_proteina', decision: 'D-2', dia: dia.dia, momento: comida.momento, de: comida.receta, a: best.cand.id, texto: `${dt(dia.dia)}: ${rn(comida.receta)} → ${rn(best.cand.id)} para llegar a la proteína.` });
      comida.cambio = { de: comida.cambio?.de ?? comida.receta, motivo: 'falta proteína (D-2)' };
      comida.receta = best.cand.id;
      dia.comidas.forEach((c) => { c.porcion = 1; });
      scalePortions(dia.comidas);
    }
    // H-62: si ni con las porciones al máximo (o al mínimo) se llega a la energía,
    // cambiar la receta que más acerque el día a la meta, sin perder la proteína
    const gap = (t) => (t.energia_kcal === null ? Infinity : Math.abs(t.energia_kcal - metaEnergia));
    for (let swaps = 0; swaps < MAX_ENERGY_SWAPS_PER_DAY && !energyOk(dayTotals(dia.comidas)); swaps += 1) {
      const before = dayTotals(dia.comidas);
      if (before.energia_kcal === null) break;
      const proteinaAntes = proteinOk(before);
      let best = null;
      for (const permitirEvitar of [false, true]) {
        if (best) break;
        dia.comidas.forEach((comida, index) => {
          if (!comida.receta) return;
          for (const cand of candidatesFor(comida.momento, [comida.receta], { permitirEvitar })) {
            const trial = dia.comidas.map((c, i) => ({ ...c, receta: i === index ? cand.id : c.receta, porcion: 1 }));
            scalePortions(trial);
            const t = dayTotals(trial);
            if (proteinaAntes && !proteinOk(t)) continue;
            const g = gap(t);
            if (g < gap(before) && (!best || g < best.gap || (g === best.gap && cand.id < best.cand.id))) best = { index, cand, gap: g };
          }
        });
      }
      if (!best) break;
      const comida = dia.comidas[best.index];
      const falta = before.energia_kcal < metaEnergia;
      if (avoided(best.cand)) avisos.push(`${dt(dia.dia)}: se usó ${rn(best.cand.id)} aunque la marcaste "mejor evitar", para llegar a la energía.`);
      use(comida.receta, -1);
      use(best.cand.id, 1);
      ajustes.push({ tipo: 'cambio_receta_energia', dia: dia.dia, momento: comida.momento, de: comida.receta, a: best.cand.id, texto: `${dt(dia.dia)}: ${rn(comida.receta)} → ${rn(best.cand.id)} porque ${falta ? 'faltaba' : 'sobraba'} energía aun ajustando porciones.` });
      comida.cambio = { de: comida.cambio?.de ?? comida.receta, motivo: falta ? 'falta energía' : 'sobra energía' };
      comida.receta = best.cand.id;
      dia.comidas.forEach((c) => { c.porcion = 1; });
      scalePortions(dia.comidas);
    }
  }

  // 6. Presupuesto de la semana: cambiar por recetas más baratas sin romper el día
  const weekCost = () => dias.reduce((s, d) => {
    const c = dayTotals(d.comidas).dinero_centavos;
    return s === null || c === null ? null : s + c;
  }, 0);
  const knownCost = () => dias.reduce((s, d) => s + d.comidas.reduce((x, c) => {
    const t = c.receta ? totalsOf(c.receta).dinero_centavos : 0;
    return x + (t ?? 0) * c.porcion;
  }, 0), 0);
  if (presupuesto !== null) {
    for (let swaps = 0; swaps < MAX_BUDGET_SWAPS && knownCost() > presupuesto; swaps += 1) {
      const slots = dias.flatMap((dia) => dia.comidas.map((comida) => ({ dia, comida })))
        .filter(({ comida }) => comida.receta && totalsOf(comida.receta).dinero_centavos !== null)
        .sort((a, b) => totalsOf(b.comida.receta).dinero_centavos * b.comida.porcion - totalsOf(a.comida.receta).dinero_centavos * a.comida.porcion);
      let done = false;
      for (const { dia, comida } of slots) {
        const before = totalsOf(comida.receta).dinero_centavos * comida.porcion;
        const cands = candidatesFor(comida.momento, [comida.receta])
          .filter((r) => totalsOf(r.id).dinero_centavos !== null)
          .sort((a, b) => totalsOf(a.id).dinero_centavos - totalsOf(b.id).dinero_centavos || a.id.localeCompare(b.id));
        for (const cand of cands) {
          const index = dia.comidas.indexOf(comida);
          const trial = dia.comidas.map((c, i) => ({ ...c, receta: i === index ? cand.id : c.receta, porcion: 1 }));
          scalePortions(trial);
          const t = dayTotals(trial);
          const after = totalsOf(cand.id).dinero_centavos * trial[index].porcion;
          if (after < before && proteinOk(t) && energyOk(t)) {
            use(comida.receta, -1);
            use(cand.id, 1);
            ajustes.push({ tipo: 'cambio_receta_presupuesto', dia: dia.dia, momento: comida.momento, de: comida.receta, a: cand.id, texto: `${dt(dia.dia)}: ${rn(comida.receta)} → ${rn(cand.id)} para no pasar el presupuesto.` });
            trial[index].cambio = { de: comida.cambio?.de ?? comida.receta, motivo: 'presupuesto' };
            dia.comidas = trial;
            done = true;
            break;
          }
        }
        if (done) break;
      }
      if (!done) break;
    }
  }

  // 7. Resultado: libro por día, por semana y lista de compras
  const ledger = (valor, meta, tipo) => {
    if (valor === null || meta === null) return { valor, meta, estado: 'sin_datos' };
    if (tipo === 'rango') {
      const estado = Math.abs(valor - meta) / meta <= tolerancia ? 'ok' : valor < meta ? 'falta' : 'sobra';
      return { valor, meta, estado };
    }
    return { valor, meta, estado: valor >= meta ? 'ok' : 'falta' };
  };
  for (const dia of dias) {
    const t = dayTotals(dia.comidas);
    dia.totales = t;
    dia.libro = {
      energia_kcal: ledger(t.energia_kcal, metaEnergia, 'rango'),
      proteina_g: ledger(t.proteina_g, metas.proteina_g_dia.valor, 'minimo'),
      fibra_g: ledger(t.fibra_g, metas.fibra_g_dia.valor, 'minimo'),
    };
    // Auditoría de perfiles (I-6): si un día no llega a la energía ni con las porciones al máximo, se dice
    const e = dia.libro.energia_kcal;
    if (e.estado === 'falta' || e.estado === 'sobra') {
      const pct = Math.round((Math.abs(e.valor - e.meta) / e.meta) * 100);
      avisos.push(`${dt(dia.dia)}: el menú da ${Math.round(e.valor)} kcal, ${pct} % ${e.estado === 'falta' ? 'abajo' : 'arriba'} de tu meta (${Math.round(e.meta)} kcal), aun ajustando porciones. Agrega recetas con ${e.estado === 'falta' ? 'más' : 'menos'} energía para ese día o revisa la meta.`);
    }
    for (const m of LEDGER_MAGNITUDES) {
      if (dia.libro[m].estado === 'sin_datos') {
        const culpables = dia.comidas.filter((c) => c.receta && totalsOf(c.receta)[m] === null).map((c) => c.receta);
        sinDatos.push({ dato: `${dia.dia}.${m}`, motivo: `Sin datos en ${culpables.join(', ')}.` });
      }
    }
  }
  const energiaSemana = dias.reduce((s, d) => (s === null || d.totales.energia_kcal === null ? null : s + d.totales.energia_kcal), 0);
  const costo = weekCost();
  const semana = {
    energia_kcal: ledger(energiaSemana, metaEnergia * 7, 'rango'), // D-3: total de la semana
    dinero_centavos: costo !== null
      ? (presupuesto === null ? { valor: costo, meta: null, estado: 'sin_datos' } : { valor: costo, meta: presupuesto, estado: costo <= presupuesto ? 'ok' : 'sobra' })
      : { valor: null, valor_conocido: knownCost(), meta: presupuesto, estado: 'sin_datos' },
  };
  if (semana.dinero_centavos.estado === 'sin_datos' && semana.dinero_centavos.valor_conocido !== undefined) {
    const sinPrecio = [...new Set(dias.flatMap((d) => d.comidas)
      .filter((c) => c.receta && totalsOf(c.receta).dinero_centavos === null)
      .flatMap((c) => totalsOf(c.receta).sin_datos.filter((s) => s.magnitud === 'dinero_centavos').map((s) => s.alimento)))];
    sinDatos.push({ dato: 'costo_semana', motivo: `Sin precio de ${sinPrecio.join(', ')}; el costo conocido es ${Math.round(semana.dinero_centavos.valor_conocido)} centavos.` });
  }
  if (presupuesto !== null && knownCost() > presupuesto) {
    avisos.push(`El menú se pasa del presupuesto ($${(Math.round(knownCost()) / 100).toFixed(2)} de $${(presupuesto / 100).toFixed(2)}) aun después de cambiar recetas: no se sacrificó la proteína ni la energía.`);
  }

  const compras = new Map();
  for (const dia of dias) {
    for (const c of dia.comidas) {
      if (!c.receta) continue;
      for (const ing of get(c.receta).ingredientes) {
        const item = compras.get(ing.alimento) ?? { alimento: ing.alimento, gramos: 0, recetas: new Set() };
        item.gramos += ing.g * c.porcion;
        item.recetas.add(c.receta);
        compras.set(ing.alimento, item);
      }
    }
  }
  // B4: lo que ya tienes en la despensa se descuenta de la lista de compras
  const enDespensa = new Map(despensa.filter((x) => !(x.vence && x.vence < weekStart)).map((x) => [x.alimento, Math.max(0, Number(x.gramos) || 0)]));
  const de_tu_despensa = [];
  for (const item of compras.values()) {
    const tienes = enDespensa.get(item.alimento) ?? 0;
    if (tienes <= 0) continue;
    const usa = Math.min(tienes, item.gramos);
    de_tu_despensa.push({ alimento: item.alimento, nombre: alimentos.get(item.alimento)?.nombre ?? item.alimento, gramos: Math.round(usa) });
    item.gramos -= usa;
  }
  for (const [k, item] of compras) if (item.gramos <= 0.5) compras.delete(k);
  const lista_compras = [...compras.values()].sort((a, b) => a.alimento.localeCompare(b.alimento)).map((item) => {
    const alimento = alimentos.get(item.alimento);
    const precio = alimento.precio_referencia?.dinero_centavos_por_kg;
    return {
      alimento: item.alimento,
      nombre: alimento.nombre,
      gramos: Math.round(item.gramos),
      piezas: alimento.gramos_por_pieza ? Math.ceil(item.gramos / alimento.gramos_por_pieza) : null,
      rinde_cocido_g: alimento.factor_crudo_a_cocido ? Math.round(item.gramos * alimento.factor_crudo_a_cocido) : null,
      dinero_centavos: typeof precio === 'number' ? Math.round((precio * item.gramos) / 1000) : null,
      precio_fuente: alimento.precio_referencia?.fuente ?? null, // H-5: 'compras_reales' o la fuente de la biblioteca
      recetas: [...item.recetas].sort(),
    };
  });

  return {
    ok: true,
    semana_inicio: weekStart,
    perfil: perfilId,
    metas,
    sesiones,
    dias,
    semana,
    lista_compras,
    de_tu_despensa: de_tu_despensa.sort((a, b) => a.alimento.localeCompare(b.alimento)),
    caducidad,
    ajustes,
    avisos,
    sin_datos: sinDatos,
  };
}
