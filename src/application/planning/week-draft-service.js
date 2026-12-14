// Borrador semanal: armar desde la base, editar por versiones, restricciones,
// aprobar y sellar (paso 11a, F1.12; R-01 a R-04, R-11; decisiones S-1 a S-7).
// La agenda la arma la inteligencia determinista (buildWeekDraft); la IA solo
// pide cambios con herramientas y solo aprueba cuando el usuario se lo pide.

import { randomUUID } from 'node:crypto';
import { ERROR_CODES, NexusError } from '../../shared/errors.js';
import { buildWeekDraft } from './week-builder.js';
import { isLegacySnapshot, verifyLegacySeal } from '../../domain/planning/legacy-seal.js';
import { addItem, diffVersions, moveItem, removeItem, resizeItem, sealSnapshot } from '../../domain/planning/draft-edits.js';

const fromBuilder = (it) => ({
  id: it.id,
  kind: it.kind,
  title: it.title,
  starts_at: it.startsAt,
  ends_at: it.endsAt,
  priority_tier: it.priorityTier ?? 'OPTIONAL',
  flexibility: it.flexibility ?? 'FLEXIBLE',
  source_area: it.sourceArea ?? null,
  source_entity_type: it.sourceEntityType ?? null,
  source_entity_id: it.sourceEntityId ?? null,
  details: { ...(it.details ?? {}), ...(it.demandId ? { demand_id: it.demandId } : {}) },
  explanation: it.explanation ?? '',
});

const toLocked = (it) => ({
  id: it.id,
  demandId: it.details?.demand_id ?? null,
  kind: it.kind,
  title: it.title,
  startsAt: it.starts_at,
  endsAt: it.ends_at,
  priorityTier: it.priority_tier,
  flexibility: 'FIXED',
  sourceArea: it.source_area,
  sourceEntityType: it.source_entity_type,
  sourceEntityId: it.source_entity_id,
  explanation: it.explanation,
  details: it.details,
});

// H-26: con qué peso se calculó el plan de comida (P14: sin inventar)
function pesoUsado(n) {
  const p = n?.metas?.peso_kg;
  if (!p || typeof p.valor !== 'number') return [];
  const o = p.origen ?? {};
  const kg = Math.round(p.valor * 10) / 10;
  if (o.dato === 'ultimo_peso_registrado') {
    return [`Peso usado: ${kg} kg, el último que registraste (${o.fecha}). No hay pesos de los 7 días anteriores: pésate para afinar el plan.`];
  }
  return [`Peso usado: ${kg} kg (tendencia de tus pesos de la última semana).`];
}

function assertWeekStart(weekStart) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(weekStart ?? ''))) {
    throw new NexusError(ERROR_CODES.VALIDATION_ERROR, 'La semana debe indicarse con su domingo (AAAA-MM-DD).', { field: 'weekStart' });
  }
  const [y, m, d] = weekStart.split('-').map(Number);
  if (new Date(Date.UTC(y, m - 1, d)).getUTCDay() !== 0) {
    throw new NexusError(ERROR_CODES.VALIDATION_ERROR, 'La semana va de domingo a sábado: indica el domingo.', { field: 'weekStart' });
  }
}

// Bloque C: lo que detalla el plan queda sellado con él (ingredientes por
// porción y ejercicios ya ajustados por molestias o alivio)
function ingredientesDe(ctx, c) {
  const receta = ctx.getKnowledgePiece?.(c.receta);
  if (!receta?.ingredientes) return {};
  return { ingredientes: receta.ingredientes.map((i) => ({ nombre: ctx.getKnowledgePiece(i.alimento)?.nombre ?? i.alimento, gramos: Math.round(i.g * (c.porcion ?? 1)) })) };
}

function ejerciciosDe(ctx, s) {
  if (!Array.isArray(s.bloques)) return {};
  return { ejercicios: s.bloques.map((b) => ({ id: b.ejercicio, nombre: ctx.getKnowledgePiece?.(b.ejercicio)?.nombre ?? b.ejercicio, series: b.series, repeticiones: b.repeticiones ?? null, reserva: b.reserva ?? null, descanso_s: b.descanso_s ?? null })) };
}

// La lista de sesiones dice el día en que de verdad quedaron en la agenda
const DIAS_SEMANA = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
function withRealDays(entregables, items) {
  const sesiones = entregables.rutina?.sesiones;
  if (!sesiones) return entregables;
  const porRutina = new Map();
  for (const it of items.filter((x) => x.kind === 'exercise').sort((a, b) => a.starts_at.localeCompare(b.starts_at))) {
    const k = it.details?.rutina ?? it.source_entity_id;
    porRutina.set(k, [...(porRutina.get(k) ?? []), DIAS_SEMANA[new Date(`${it.starts_at.slice(0, 10)}T12:00:00Z`).getUTCDay()]]);
  }
  return { ...entregables, rutina: { ...entregables.rutina, sesiones: sesiones.map((s) => ({ ...s, dia: porRutina.get(s.rutina)?.shift() ?? 'sin lugar' })) } };
}

// S-6: entregables separados (R-11)
function deliverablesFrom(ctx, draft, faltantes) {
  const n = ctx.nutritionPlan;
  const t = ctx.trainingPlan;
  return {
    menu: n ? n.dias.map((d) => ({ fecha: d.fecha, dia: d.dia, comidas: d.comidas.map((c) => ({ momento: c.momento, receta: c.receta, nombre: c.nombre ?? ctx.getKnowledgePiece?.(c.receta)?.nombre ?? null, porcion: c.porcion ?? 1, ...ingredientesDe(ctx, c) })) })) : null,
    lista_compras: n ? n.lista_compras : null,
    // B4: lo que se usa de tu despensa y lo que caduca pronto
    de_tu_despensa: n?.de_tu_despensa ?? [],
    caducidad: n?.caducidad ?? [],
    // H-26: siempre se dice con qué peso se calculó y de cuándo es
    nutricion_avisos: n ? [...pesoUsado(n), ...(n.ajustes ?? []).filter((x) => x.tipo === 'calibracion_gasto').map((x) => x.texto), ...(n.avisos ?? [])] : [],
    nutricion_sin_datos: n?.sin_datos ?? [],
    // F-2: metas con las que se compara lo comido de verdad
    nutricion_metas: n
      ? {
          energia_kcal_dia: n.metas.energia_kcal_dia?.valor ?? null,
          proteina_g_dia: n.metas.proteina_g_dia?.valor ?? null,
          fibra_g_dia: n.metas.fibra_g_dia?.valor ?? null,
          tolerancia_pct: n.metas.energia_kcal_dia?.tolerancia_pct ?? 5,
          presupuesto_centavos_semana: n.metas.dinero_centavos_semana?.valor ?? null,
          imc: n.metas.imc ? { valor: n.metas.imc.valor, clase: n.metas.imc.clase } : null,
        }
      : null,
    rutina: t ? { rutina_semanal: t.rutina_semanal, sesiones: t.sesiones.map((s) => ({ dia: s.dia_sugerido, rutina: s.rutina, nombre: s.nombre, minutos: s.minutos, ...ejerciciosDe(ctx, s) })), avisos: t.avisos } : null,
    pagos_y_fechas: draft.actions ?? [],
    carga: draft.load,
    aprendizaje: draft.learning,
    ajustes_por_carga: draft.adjustments ?? [],
    faltantes,
  };
}

export function createWeekDraftService({ weekPlanRepository, weekInputsService, nightRepository, actionLogService, clock = null }) {
  const repo = weekPlanRepository;
  const nowIso = () => (clock ? clock.nowIso() : new Date().toISOString());

  function planOrFail(weekStart) {
    const plan = repo.findByWeekStart(weekStart);
    if (!plan) throw new NexusError(ERROR_CODES.NOT_FOUND, `No hay borrador para la semana del ${weekStart}. Ármalo primero.`, { entity: 'WeekPlan' });
    return plan;
  }

  function draftOrFail(weekStart) {
    const plan = planOrFail(weekStart);
    if (plan.status !== 'DRAFT') {
      throw new NexusError(ERROR_CODES.CONFLICT, 'Esa semana ya está aprobada y sellada: los cambios van al plan del día (R-04).', { entity: 'WeekPlan' });
    }
    return plan;
  }

  function blockedFrom(constraints) {
    return constraints.map((c) => ({ date: c.date, start: c.start, end: c.end, reason: c.reason }));
  }

  function rebuild(weekStart, { summary, origin }) {
    let plan = repo.findByWeekStart(weekStart);
    if (plan && plan.status !== 'DRAFT') {
      throw new NexusError(ERROR_CODES.CONFLICT, 'Esa semana ya está aprobada y sellada: no se vuelve a armar (R-04).');
    }
    const at = nowIso();
    if (!plan) {
      const profile = nightRepository.readProfile() ?? {};
      repo.createPlan({ id: randomUUID(), weekStart, timezone: profile.timezone ?? 'America/Mexico_City', at });
      plan = repo.findByWeekStart(weekStart);
    }
    const locked = plan.current_version > 0
      ? repo.listItems(plan.id, plan.current_version).filter((it) => it.details?.fijado_por_usuario).map(toLocked)
      : [];
    const { ctx, faltantes, manifiesto = null } = weekInputsService.readInputs(weekStart);
    const draft = buildWeekDraft({ ...ctx, timezone: plan.timezone, lockedItems: locked, blocked: blockedFrom(plan.constraints) });
    const version = plan.current_version + 1;
    repo.saveVersion(plan, {
      version,
      items: draft.items.map(fromBuilder),
      origin,
      summary,
      deliverables: { ...deliverablesFrom(ctx, draft, faltantes), avisos_horario: draft.notices ?? [], holgura: draft.capacity ?? null, entradas: manifiesto ? { ...manifiesto, bloques_colocados: draft.items.filter((i) => i.demandId).length, sin_espacio: draft.unplaced.length } : null },
      unplaced: draft.unplaced,
      load: draft.load,
      at,
    });
    return service.getDraft(weekStart);
  }

  function applyEdit(weekStart, fn, origin, keepUnplaced = (lista) => lista) {
    const plan = draftOrFail(weekStart);
    const items = repo.listItems(plan.id, plan.current_version);
    const res = fn(items);
    if (!res.ok) throw new NexusError(ERROR_CODES.CONFLICT, res.motivo, { entity: 'WeekDraft' });
    const prev = repo.getVersion(plan.id, plan.current_version);
    repo.saveVersion(plan, {
      version: plan.current_version + 1,
      items: res.items,
      origin,
      summary: res.resumen,
      deliverables: prev?.deliverables ?? {},
      unplaced: keepUnplaced(prev?.unplaced ?? []),
      load: { factor: plan.load_factor, reasons: plan.load_reasons },
      at: nowIso(),
    });
    return service.getDraft(weekStart);
  }

  const service = {
    buildDraft(weekStart) {
      assertWeekStart(weekStart);
      const existing = repo.findByWeekStart(weekStart);
      return rebuild(weekStart, { summary: existing ? 'Borrador vuelto a armar' : 'Borrador armado', origin: 'ENGINE' });
    },

    getDraft(weekStart, { version = null } = {}) {
      assertWeekStart(weekStart);
      const plan = planOrFail(weekStart);
      const v = version ?? plan.current_version;
      const items = repo.listItems(plan.id, v);
      const meta = repo.getVersion(plan.id, v);
      return {
        plan_id: plan.id,
        semana_inicio: plan.week_start,
        estado: plan.status,
        version: v,
        version_actual: plan.current_version,
        version_aprobada: plan.approved_version ?? null,
        sello: plan.sealed_hash ?? null,
        aprobacion: plan.approval_origin ?? null,
        restricciones: plan.constraints,
        bloques: items,
        entregables: withRealDays(meta?.deliverables ?? {}, items),
        sin_espacio: meta?.unplaced ?? [],
        cambio: meta?.change_summary ?? '',
        diferencias: v > 1 ? diffVersions(repo.listItems(plan.id, v - 1), items) : null,
        versiones: repo.listVersions(plan.id),
      };
    },

    // S-3: ediciones directas (lo que mueves tú queda fijo)
    moveItem(weekStart, { item_id, date = null, start }) {
      return applyEdit(weekStart, (items) => moveItem(items, item_id, { date, start }), actionLogService.resolveOrigin({}));
    },
    resizeItem(weekStart, { item_id, minutes }) {
      return applyEdit(weekStart, (items) => resizeItem(items, item_id, minutes), actionLogService.resolveOrigin({}));
    },
    removeItem(weekStart, { item_id }) {
      return applyEdit(weekStart, (items) => removeItem(items, item_id), actionLogService.resolveOrigin({}));
    },
    // Con demand_id coloca algo que quedó "sin espacio" sin perder de qué era
    addItem(weekStart, input = {}) {
      const id = `usuario-${randomUUID().slice(0, 8)}`;
      if (!input.demand_id) {
        return applyEdit(weekStart, (items) => addItem(items, { ...input, id, link: null }), actionLogService.resolveOrigin({}));
      }
      const plan = draftOrFail(weekStart);
      const meta = repo.getVersion(plan.id, plan.current_version);
      const pendiente = (meta?.unplaced ?? []).find((u) => u.demandId === input.demand_id);
      if (!pendiente) throw new NexusError(ERROR_CODES.NOT_FOUND, 'Eso ya no está en la lista de "sin espacio".', { field: 'demand_id' });
      const [prefijo, entidad] = String(input.demand_id).split(':');
      const rutina = prefijo === 'training' ? (meta?.deliverables?.rutina?.sesiones ?? []).find((s) => s.nombre === pendiente.title)?.rutina ?? null : null;
      const link = {
        demand_id: input.demand_id,
        entity_type: { task: 'personal_task', project: 'personal_project', habit: 'nl_habit', space: 'space_item', goal: 'goal', training: 'knowledge_rutina' }[prefijo] ?? 'user_request',
        entity_id: rutina ?? entidad ?? null,
        area: { habit: 'habits', training: 'exercise' }[prefijo] ?? null,
        rutina,
      };
      return applyEdit(
        weekStart,
        (items) => addItem(items, { ...input, id, title: pendiente.title, kind: pendiente.kind ?? 'task', link }),
        actionLogService.resolveOrigin({}),
        (lista) => lista.filter((u) => u.demandId !== input.demand_id),
      );
    },

    // S-3: restricción → se vuelve a acomodar todo lo no fijado
    setConstraint(weekStart, { date, after = null, before = null, reason = null }) {
      assertWeekStart(weekStart);
      const plan = draftOrFail(weekStart);
      if (!date || (!after && !before)) {
        throw new NexusError(ERROR_CODES.VALIDATION_ERROR, 'Una restricción necesita el día y "después de" o "antes de" una hora.', { field: 'date' });
      }
      const c = { date, start: after ?? '00:00', end: before ?? '24:00', reason: reason ?? (after ? `Nada después de las ${after}` : `Nada antes de las ${before}`) };
      repo.setConstraints(plan.id, [...plan.constraints, c], nowIso());
      return rebuild(weekStart, { summary: `Restricción: ${date} ${c.reason}`, origin: actionLogService.resolveOrigin({}) });
    },

    // Aprueban el usuario (pantalla) o la IA local cuando él se lo pide; sin
    // frase (decisión del 2026-12-13). Los agentes de Drive y lo inferido, no.
    approve(weekStart) {
      assertWeekStart(weekStart);
      const plan = draftOrFail(weekStart);
      const origin = actionLogService.resolveOrigin({});
      if (origin !== 'USER_DIRECT' && origin !== 'USER_REQUEST') {
        throw new NexusError(ERROR_CODES.PERMISSION_DENIED, 'La semana la apruebas tú o la IA local cuando se lo pidas.', { entity: 'WeekPlan' });
      }
      const version = plan.current_version;
      const items = repo.listItems(plan.id, version);
      const meta = repo.getVersion(plan.id, version);
      const { json, hash } = sealSnapshot({ weekStart, version, items, deliverables: meta?.deliverables ?? {} });
      repo.approve(plan.id, { version, hash, snapshotJson: json, at: nowIso() });
      return { semana_inicio: weekStart, version, sello: hash, aprobado_por: origin };
    },

    // Bloque C: si el usuario no la aprobó, se sella sola a la hora programada.
    // NO es una operación registrada: ni la IA, ni MCP, ni la API pueden
    // llamarla; solo el reloj interno (week-auto-build-service).
    autoApprove(weekStart) {
      assertWeekStart(weekStart);
      const plan = draftOrFail(weekStart);
      const version = plan.current_version;
      const items = repo.listItems(plan.id, version);
      if (!items.length) return null;
      const meta = repo.getVersion(plan.id, version);
      const { json, hash } = sealSnapshot({ weekStart, version, items, deliverables: meta?.deliverables ?? {} });
      repo.approve(plan.id, { version, hash, snapshotJson: json, at: nowIso(), origin: 'AUTO' });
      actionLogService.recordToolAction({ toolName: 'week.auto.approve', summary: `La semana del ${weekStart} se aprobó automáticamente porque no la aprobaste antes de la hora límite`, entityType: 'week_plan', entityId: plan.id, origin: 'ENGINE' });
      return { semana_inicio: weekStart, version, sello: hash, automatica: true };
    },

    // Comprueba que lo guardado sigue siendo lo que se selló
    verifySeal(weekStart) {
      assertWeekStart(weekStart);
      const plan = planOrFail(weekStart);
      if (!plan.sealed_hash) return { sellado: false, ok: false, motivo: 'La semana no está aprobada.' };
      // H-33: semana sellada por el motor anterior y copiada por la migración v22
      if (isLegacySnapshot(plan.sealed_snapshot_json)) {
        const legacy = verifyLegacySeal(plan.sealed_snapshot_json, plan.sealed_hash);
        return { sellado: true, ok: legacy.ok, sello: plan.sealed_hash, recalculado: legacy.hash, origen: 'motor_anterior' };
      }
      const items = repo.listItems(plan.id, plan.approved_version);
      const meta = repo.getVersion(plan.id, plan.approved_version);
      const { json, hash } = sealSnapshot({ weekStart, version: plan.approved_version, items, deliverables: meta?.deliverables ?? {} });
      return { sellado: true, ok: hash === plan.sealed_hash && json === plan.sealed_snapshot_json, sello: plan.sealed_hash, recalculado: hash };
    },
  };
  return service;
}
