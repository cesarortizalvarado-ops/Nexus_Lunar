// Fase D: vistas de mes y quincena calculadas desde las semanas. Un periodo
// que ya terminó se archiva una vez, con huella SHA-256, y desde entonces se
// lee del archivo (no cambia aunque después se edite algo).

import { createHash } from 'node:crypto';
import { withoutMoney } from '../../domain/integration/bridge-contract.js';
import path from 'node:path';
import { monthOutlook, quincenaOutlook } from '../../domain/planning/period-outlook.js';
import { diffPeriodPlan } from '../../domain/planning/period-diff.js';
import { addDaysIso as addDays } from '../../domain/planning/dated-actions.js';
import { ERROR_CODES, NexusError } from '../../shared/errors.js';
import { DEFAULT_PAYDAYS, periodBounds, summarizePeriod, validatePaydays, weekStartsCovering } from '../../domain/planning/periods.js';

const MODULE_ID = 'finance';

export function createPeriodViewService({ persistenceService, systemRepository, weeklyHistoryRepository, nightSessionService, datedActionsService, specializedSpacesService = null, clock }) {
  const db = () => persistenceService.getDatabase();

  function paydays() {
    return systemRepository.findModuleById(MODULE_ID)?.configuration?.paydays ?? [...DEFAULT_PAYDAYS];
  }

  function compute(bounds) {
    const weeks = weekStartsCovering(bounds.desde, bounds.hasta);
    const semanas = weeklyHistoryRepository.listWeekPlans(weeks[0], weeks.at(-1));
    const bloques = weeklyHistoryRepository.listPlannedWithReality(weeks[0], weeks.at(-1));
    const checkins = weeklyHistoryRepository.listCheckins(bounds.desde, bounds.hasta);
    const gastos = weeklyHistoryRepository.expensesByCategory(bounds.desde, bounds.hasta);
    const acciones = datedActionsService ? weeks.flatMap((w) => datedActionsService.planWeek(w).acciones ?? []) : [];
    const energia = [];
    const hoy = clock.todayDate();
    for (const s of semanas) {
      for (let i = 0; i < 7; i += 1) {
        const d = new Date(`${s.week_start}T12:00:00Z`);
        d.setUTCDate(d.getUTCDate() + i);
        const fecha = d.toISOString().slice(0, 10);
        if (fecha < bounds.desde || fecha > bounds.hasta || fecha > hoy) continue;
        const r = nightSessionService.realDay(fecha);
        energia.push({ fecha, estado: r?.libro?.energia_kcal?.estado ?? null });
      }
    }
    return summarizePeriod({ bounds, semanas, bloques, checkins, gastos, acciones, energia });
  }

  function findArchive(clave) {
    const row = db().prepare('SELECT * FROM period_archives WHERE clave = ?').get(clave);
    return row ? { ...JSON.parse(row.resumen_json), archivado: { en: row.archived_at, sha256: row.sha256 } } : null;
  }

  function archive(resumen) {
    const json = JSON.stringify(resumen);
    const sha = createHash('sha256').update(json).digest('hex');
    db().prepare('INSERT OR IGNORE INTO period_archives (clave, tipo, desde, hasta, resumen_json, sha256, archived_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(resumen.clave, resumen.tipo, resumen.desde, resumen.hasta, json, sha, clock.nowIso());
    return findArchive(resumen.clave);
  }

  // Plan fijo: la primera vez que un periodo existe queda guardado y ya no se reescribe
  function findFrozen(clave) {
    const row = db().prepare('SELECT plan_json, created_at FROM period_plans WHERE clave = ?').get(clave);
    return row ? { plan: JSON.parse(row.plan_json), creado: row.created_at } : null;
  }

  function freeze(plan) {
    const json = JSON.stringify(plan);
    db().prepare('INSERT OR IGNORE INTO period_plans (clave, tipo, desde, hasta, plan_json, sha256, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(plan.clave, plan.tipo, plan.desde, plan.hasta, json, createHash('sha256').update(json).digest('hex'), clock.nowIso());
    return findFrozen(plan.clave);
  }

  // Lo que viene en el mes o la quincena. Leer no escribe nada: el plan queda fijo cuando se publica
  // (congelar) y desde entonces solo se avisa lo que cambió. Antes de eso se calcula con tus datos de hoy.
  function outlook({ tipo = 'mes', fecha = null, congelar = false } = {}) {
    const vivo = liveOutlook({ tipo, fecha });
    const fijo = findFrozen(vivo.clave);
    if (fijo) return { ...fijo.plan, fijo: { creado: fijo.creado, cambios: diffPeriodPlan(fijo.plan, vivo) } };
    if (congelar) {
      const guardado = freeze(vivo);
      return { ...guardado.plan, fijo: { creado: guardado.creado, cambios: [] } };
    }
    return { ...vivo, fijo: null };
  }

  function liveOutlook({ tipo = 'mes', fecha = null } = {}) {
    const date = fecha || clock.todayDate();
    let bounds;
    try {
      bounds = periodBounds(tipo, date, paydays());
    } catch (err) {
      throw new NexusError(ERROR_CODES.VALIDATION_ERROR, err.message, { field: 'tipo' });
    }
    const weeks = weekStartsCovering(bounds.desde, bounds.hasta);
    const acciones = datedActionsService ? weeks.flatMap((w) => datedActionsService.planWeek(w).acciones ?? []) : [];
    const hoy = clock.todayDate();
    if (tipo === 'mes') return { tipo, ...monthOutlook({ bounds, acciones, hoy }) };
    const profile = specializedSpacesService?.getSnapshot?.()?.profile ?? {};
    const ingresos = (Array.isArray(profile.employments) ? profile.employments : [])
      .filter((e) => e?.income)
      .map((e) => ({ nombre: e.title ?? 'Trabajo', amount: e.income.amount, frequency: e.income.frequency }));
    return {
      tipo,
      ...quincenaOutlook({
        bounds,
        acciones,
        pagos_fijos: datedActionsService?.readInputs(weeks[0]).pagos_fijos ?? [],
        ingresos,
        presupuesto_comida_semanal_centavos: Number.isInteger(profile.weeklyFoodBudgetMinor) ? profile.weeklyFoodBudgetMinor : null,
        hoy,
      }),
    };
  }

  // R5: publicar mes y quincena (actual y siguiente) en la carpeta del puente,
  // solo con lo que permite la política de salida.
  const pesos = (c) => `$${(c / 100).toLocaleString('es-MX', { maximumFractionDigits: 2 })}`;
  const GENERIC = { pago: 'Pago', pago_vencido: 'Pago vencido', ahorro: 'Ahorro', fecha_importante: 'Fecha importante' };
  function redact(o, allowed) {
    const montos = allowed.has('finanzas.montos');
    const titulos = allowed.has('agenda.titulos');
    // Un título puede traer el monto dentro ("Ahorro CETES: $500"): sin permiso de montos se quita
    const sinDinero = (t) => (montos ? t : withoutMoney(t));
    const ev = (e) => ({ fecha: e.fecha, tipo: e.tipo, titulo: titulos ? sinDinero(e.titulo) ?? GENERIC[e.tipo] : GENERIC[e.tipo], ...(montos && e.monto_centavos !== null ? { monto: e.monto_centavos / 100 } : {}) });
    const base = {
      formato: 'nexus-plan/1',
      alcance: o.tipo === 'mes' ? 'mensual' : 'quincenal',
      desde: o.desde,
      hasta: o.hasta,
      eventos: o.eventos.map(ev),
      nota: 'Plan base calculado por Nexus. Se publica una sola vez y no cambia; es una guía. Lo que pasa de verdad está en NexusLunar/diferencias/.',
    };
    if (o.tipo === 'mes') {
      return { ...base, ...(montos ? { totales: { pagos: o.totales.pagos_centavos / 100, ahorro: o.totales.ahorro_centavos / 100 } } : {}), fechas_importantes: o.totales.fechas_importantes };
    }
    const sinMontos = (a) => `El ${a.fecha} aparta para ${titulos ? sinDinero(a.para) ?? 'un pago' : 'un pago'}${a.vence ? ` (vence el ${a.vence})` : ' (prorrateo anual)'}.`;
    return {
      ...base,
      cobro: { fecha: o.cobro.fecha, ...(montos ? { monto: o.cobro.monto_centavos === null ? null : o.cobro.monto_centavos / 100 } : {}) },
      apartados: o.apartados.map((a) => ({
        fecha: a.fecha,
        para: titulos ? sinDinero(a.para) ?? 'Pago' : 'Pago',
        vence: a.vence,
        tipo: a.tipo,
        ...(montos ? { monto: a.monto_centavos / 100, explicacion: a.explicacion } : { explicacion: sinMontos(a) }),
      })),
      ...(montos
        ? { ahorro: o.ahorro_centavos / 100, comida: o.comida_centavos === null ? null : o.comida_centavos / 100, margen_libre: o.margen_libre_centavos === null ? null : o.margen_libre_centavos / 100 }
        : {}),
      avisos: montos ? o.avisos : o.avisos.filter((x) => !x.includes('$')),
    };
  }
  function markdown(j) {
    const L = [`# ${j.alcance === 'mensual' ? 'Mes' : 'Quincena'} del ${j.desde} al ${j.hasta}`, '', `> ${j.nota}`, ''];
    if (j.cobro) L.push(`**Cobro:** ${j.cobro.fecha}${j.cobro.monto !== undefined ? ` · ${j.cobro.monto === null ? 'sin dato' : pesos(j.cobro.monto * 100)}` : ''}`, '');
    if (j.apartados?.length) {
      L.push('## Apartar', '');
      for (const a of j.apartados) L.push(`- ${a.explicacion}`);
      L.push('');
    }
    if (j.margen_libre !== undefined) L.push(`**Margen libre:** ${j.margen_libre === null ? 'sin dato' : pesos(j.margen_libre * 100)}`, '');
    if (j.eventos.length) {
      L.push('## Fechas', '');
      for (const e of j.eventos) L.push(`- ${e.fecha} · ${e.titulo}${e.monto !== undefined && !String(e.titulo).includes('$') ? ` · ${pesos(e.monto * 100)}` : ''}`);
      L.push('');
    }
    if (j.avisos?.length) {
      L.push('## Avisos', '');
      for (const a of j.avisos) L.push(`- ${a}`);
      L.push('');
    }
    return `${L.join('\n')}\n`;
  }
  // Llave de publicación del periodo que contiene la fecha
  function periodKey(tipo, fecha) {
    const b = periodBounds(tipo, fecha, paydays());
    return tipo === 'mes' ? `mes:${b.desde.slice(0, 7)}` : `quincena:${b.desde}`;
  }

  // Documento de un periodo para publicar (mes o quincena que contiene la fecha)
  function document({ tipo, fecha, allowed }) {
    const j = redact(outlook({ tipo, fecha, congelar: true }), allowed);
    const nombre = tipo === 'mes' ? `mes_${j.desde.slice(0, 7)}` : `quincena_${j.desde}`;
    const carpeta = tipo === 'mes' ? 'mensual' : 'quincenal';
    return {
      key: tipo === 'mes' ? `mes:${j.desde.slice(0, 7)}` : `quincena:${j.desde}`,
      desde: j.desde,
      hasta: j.hasta,
      files: { [`${carpeta}/${nombre}.json`]: `${JSON.stringify(j, null, 2)}\n`, [`${carpeta}/${nombre}.md`]: markdown(j) },
    };
  }

  return {
    paydays,
    outlook,
    isFrozen: (tipo, fecha) => Boolean(findFrozen(periodBounds(tipo, fecha, paydays()).clave)),
    document,
    periodKey,

    setPaydays(list) {
      const errs = validatePaydays(list);
      if (errs.length) throw new NexusError(ERROR_CODES.VALIDATION_ERROR, errs.join(' '), { field: 'paydays' });
      const mod = systemRepository.findModuleById(MODULE_ID);
      if (!mod) throw new NexusError(ERROR_CODES.SERVICE_UNAVAILABLE, 'Módulo de finanzas no registrado.');
      systemRepository.saveModule({ ...mod, configuration: { ...(mod.configuration ?? {}), paydays: list } });
      return { paydays: list };
    },

    // tipo: 'mes' | 'quincena'; fecha: cualquier día del periodo (por defecto hoy)
    getPeriod({ tipo = 'mes', fecha = null } = {}) {
      const date = fecha || clock.todayDate();
      let bounds;
      try {
        bounds = periodBounds(tipo, date, paydays());
      } catch (err) {
        throw new NexusError(ERROR_CODES.VALIDATION_ERROR, err.message, { field: 'tipo' });
      }
      const archivado = findArchive(bounds.clave);
      if (archivado) return archivado;
      const resumen = compute(bounds);
      // Terminó (el último día ya pasó): se archiva tal como quedó
      if (bounds.hasta < clock.todayDate()) return archive(resumen);
      return { ...resumen, archivado: null, en_curso: true };
    },

    verifyArchive(clave) {
      const row = db().prepare('SELECT resumen_json, sha256 FROM period_archives WHERE clave = ?').get(clave);
      if (!row) return { clave, archivado: false };
      return { clave, archivado: true, integro: createHash('sha256').update(row.resumen_json).digest('hex') === row.sha256 };
    },
  };
}
