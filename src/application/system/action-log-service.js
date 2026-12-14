// Bitácora de acciones con origen, deshacer genérico y papelera
// (paso 8, F1.9; R-15, R-16, R-18; decisiones L-1 a L-5).
//
// - Todo cambio auditado queda en la bitácora con su origen (L-5). El origen
//   sale del contexto que fija el despachador; fuera de él es SYSTEM.
// - Deshacer usa la foto de la fila antes y después del cambio: no hace falta
//   una función de deshacer por herramienta. Solo para las entidades de
//   UNDOABLE_ENTITIES (L-2); lo demás queda anotado "aún no disponible".
// - Deshacer una creación manda la fila a la papelera (L-1). Vaciar la
//   papelera no existe aquí: es exclusivo del usuario, como la purga.
// - Solo se deshace en orden: si hubo cambios después, se pide deshacer esos
//   primero (L-3).

import { randomUUID } from 'node:crypto';
import { ERROR_CODES, NexusError } from '../../shared/errors.js';
import { DEFAULT_POLICY_RULES, POLICY_LABELS, policyForStats, statsByType } from '../../domain/actions/inference-policy.js';
import {
  INFERENCE_TYPES,
  INFERRED_ORIGINS,
  ORIGIN_LABELS,
  explainUndoBlocked,
  originFromSource,
  undoBlockers,
  validateActionEntry,
} from '../../domain/actions/action-log-rules.js';

const NOT_AVAILABLE = 'Deshacer aún no disponible para este tipo de cambio.';

function canonical(value) {
  if (value === null || value === undefined) return null;
  if (typeof value === 'string') {
    const t = value.trim();
    if ((t.startsWith('{') && t.endsWith('}')) || (t.startsWith('[') && t.endsWith(']'))) {
      try {
        return canonical(JSON.parse(t));
      } catch {
        return value;
      }
    }
    return value;
  }
  if (Array.isArray(value)) return value.map(canonical);
  if (typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).sort().map((k) => [k, canonical(value[k])]));
  }
  return value;
}

const sameValue = (a, b) => JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));

export function rowsEqual(a, b) {
  if (!a || !b) return !a && !b;
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const k of keys) if (!sameValue(a[k], b[k])) return false;
  return true;
}

// Convierte el objeto que audita un servicio a columnas de su tabla.
function objectToRow(obj, columns) {
  if (!obj || typeof obj !== 'object') return null;
  const row = {};
  for (const col of columns) {
    let v;
    if (Object.hasOwn(obj, col)) v = obj[col];
    else if (col.endsWith('_json') && Object.hasOwn(obj, col.slice(0, -5))) v = obj[col.slice(0, -5)];
    else continue;
    if (v === undefined) continue;
    if (typeof v === 'boolean') v = v ? 1 : 0;
    else if (v !== null && typeof v === 'object') v = JSON.stringify(v);
    row[col] = v;
  }
  return row;
}

// `currentOperationContext` lo inyecta el núcleo (el contexto vive en src/core)
export function createActionLogService({
  actionLogRepository,
  auditService = null,
  transactionService = null,
  clock = null,
  currentOperationContext = () => null,
  // Paso 12: reglas de la política (tabla de la biblioteca). Sin modos forzados (2026-12-12)
  getPolicyRules = () => null,
}) {
  const repo = actionLogRepository;
  const nowIso = () => (clock ? clock.nowIso() : new Date().toISOString());
  let suppress = 0; // mientras la propia bitácora escribe, el observador no duplica
  const atomic = (fn) => (transactionService ? transactionService.executeAtomicOperation(fn) : fn());

  function quiet(fn) {
    suppress += 1;
    try {
      return fn();
    } finally {
      suppress -= 1;
    }
  }

  function originFields(ctx, overrides = {}) {
    const origin = overrides.origin ?? originFromSource(ctx?.source, ctx?.origin);
    const inference = INFERRED_ORIGINS.includes(origin) ? (overrides.inference ?? ctx?.inference ?? {}) : {};
    return {
      origin,
      inference_type: inference.type ?? null,
      confidence: inference.confidence ?? null,
      evidence: inference.evidence ?? null,
      conversation_id: overrides.conversation_id ?? ctx?.conversation_id ?? null,
      model: overrides.model ?? ctx?.model ?? null,
    };
  }

  function appendChecked(entry) {
    const errors = validateActionEntry(entry);
    if (errors.length > 0) {
      throw new NexusError(ERROR_CODES.VALIDATION_ERROR, `Bitácora: ${errors.join(' ')}`, { entity: 'ActionLog' });
    }
    return repo.append(entry);
  }

  function entityLabel(entityType) {
    return repo.entity(entityType)?.label ?? entityType;
  }

  function describe(operationType, entityType, state) {
    const name = state?.name ?? state?.title ?? state?.date ?? null;
    return `${operationType} · ${entityLabel(entityType)}${name ? `: ${name}` : ''}`;
  }

  // Observador de auditService.recordChange (cambios hechos por los servicios)
  function onAuditChange(audit) {
    if (suppress > 0) return;
    const ctx = currentOperationContext();
    const meta = repo.entity(audit.entity_type);
    let before = null;
    let after = null;
    let undoable = false;
    let note = NOT_AVAILABLE;
    if (meta) {
      after = repo.readRow(audit.entity_type, audit.entity_id);
      const prev = audit.raw_previous_state;
      const next = audit.raw_new_state;
      if (!prev && next && after) {
        undoable = true; // creación: deshacer = mandar a la papelera
        note = null;
      } else if (prev && next && after) {
        // Solo si el objeto auditado corresponde fielmente a la fila guardada
        const columns = repo.columnsOf(meta.table);
        const mappedNext = objectToRow(next, columns);
        const faithful = Object.entries(after).every(([c, v]) => v === null || (Object.hasOwn(mappedNext, c) && sameValue(mappedNext[c], v)));
        if (faithful) {
          before = { ...after, ...objectToRow(prev, columns) };
          undoable = true;
          note = null;
        } else {
          note = 'No se pudo tomar la foto exacta de antes del cambio.';
        }
      } else if (!next) {
        note = 'Era un borrado: no se puede deshacer desde la bitácora.';
      }
    }
    const fields = originFields(ctx);
    appendChecked({
      occurred_at: audit.occurred_at,
      ...fields,
      operation_type: audit.operation_type,
      entity_type: audit.entity_type,
      entity_id: audit.entity_id,
      summary: audit.reason || describe(audit.operation_type, audit.entity_type, audit.raw_new_state ?? audit.raw_previous_state),
      audit_record_id: audit.id,
      before,
      after,
      undoable,
      undo_note: note,
    });
    if (ctx) ctx.logged = true;
  }

  // H-29: deshacer, revisar y recuperar escriben (o cambian) su propia entrada;
  // el despachador no debe anotar además una entrada genérica sin deshacer
  function markLogged() {
    const ctx = currentOperationContext();
    if (ctx) ctx.logged = true;
  }

  // Operación sin cambio detallado auditado (la anota el despachador)
  function logOperation({ ctx, entityType, entityId }) {
    const fields = originFields(ctx);
    appendChecked({
      occurred_at: nowIso(),
      ...fields,
      operation_type: ctx.operation_type,
      entity_type: entityType,
      entity_id: entityId,
      summary: ctx.operation_type,
      undoable: false,
      undo_note: NOT_AVAILABLE,
    });
    ctx.logged = true;
  }

  // Paso 12 (I-1, I-5): modo para el siguiente caso de un tipo de inferencia
  function policyFor(type) {
    const stats = statsByType(repo.listInferred())[type] ?? {};
    return policyForStats(stats, getPolicyRules() ?? DEFAULT_POLICY_RULES);
  }

  return {
    onAuditChange,
    logOperation,
    policyFor,

    // Política de todos los tipos del catálogo (para Ajustes)
    inferencePolicy() {
      const stats = statsByType(repo.listInferred());
      const rules = getPolicyRules() ?? DEFAULT_POLICY_RULES;
      return Object.entries(INFERENCE_TYPES).map(([tipo, descripcion]) => {
        const p = policyForStats(stats[tipo] ?? {}, rules);
        return { tipo, descripcion, ...p, etiqueta: POLICY_LABELS[p.modo] };
      });
    },

    listMentions(options) {
      return repo.listMentions(options);
    },

    // I-2/I-6: el usuario dice "sí, anótalo" (CONFIRMED) o "no" (DISMISSED)
    resolveMention(actionId, state) {
      if (!['CONFIRMED', 'DISMISSED'].includes(state)) {
        throw new NexusError(ERROR_CODES.VALIDATION_ERROR, 'Una mención se confirma (CONFIRMED) o se descarta (DISMISSED).');
      }
      const entry = repo.find(actionId);
      if (!entry || entry.policy_mode !== 'MENTION_ONLY') throw new NexusError(ERROR_CODES.NOT_FOUND, 'No existe esa mención en la bitácora.');
      if (entry.mention_state !== 'PENDING') throw new NexusError(ERROR_CODES.CONFLICT, 'Esa mención ya se resolvió.');
      repo.setMentionState(actionId, state, nowIso());
      return repo.find(actionId);
    },

    // Origen que tendrá un cambio hecho ahora (para guardarlo también en la fila)
    resolveOrigin(spec = {}) {
      const ctx = currentOperationContext();
      return spec.origin ?? (ctx ? originFields(ctx).origin : 'USER_DIRECT');
    },

    // Cambio hecho por código nuevo (sesión nocturna, herramientas de la IA):
    // toma la foto exacta antes y después. `mutate` puede devolver { entity_id }.
    record(spec, mutate) {
      if (!repo.entity(spec.entity_type)) {
        throw new NexusError(ERROR_CODES.VALIDATION_ERROR, `La bitácora no sabe deshacer '${spec.entity_type}'.`, { field: 'entity_type' });
      }
      // Sin origen explícito, manda el contexto de la operación (L-5); fuera de él, el usuario
      const ctx = currentOperationContext();
      const fields = originFields(ctx, {
        origin: spec.origin ?? (ctx ? undefined : 'USER_DIRECT'),
        inference: spec.inference_type ? { type: spec.inference_type, confidence: spec.confidence, evidence: spec.evidence } : undefined,
        conversation_id: spec.conversation_id,
        model: spec.model,
      });
      // Paso 12 (I-4): toda inferencia consulta la política antes de cambiar datos
      const policy = INFERRED_ORIGINS.includes(fields.origin) && fields.inference_type ? policyFor(fields.inference_type) : null;
      if (policy?.modo === 'MENTION_ONLY') {
        const id = appendChecked({
          occurred_at: nowIso(),
          ...fields,
          operation_type: spec.operation_type,
          entity_type: spec.entity_type,
          entity_id: spec.entity_id ?? null,
          summary: spec.summary,
          undoable: false,
          undo_note: 'Solo se mencionó: no cambió ningún dato.',
          policy_mode: 'MENTION_ONLY',
          mention_state: 'PENDING',
          mention_replay: spec.replay ?? null,
        });
        if (ctx) ctx.logged = true;
        return { action_id: id, entity_id: null, origin: fields.origin, result: null, mentioned: true, policy };
      }
      return atomic(() => quiet(() => {
        const before = spec.entity_id !== undefined && spec.entity_id !== null ? repo.readRow(spec.entity_type, spec.entity_id) : null;
        const result = mutate();
        const entityId = String(result?.entity_id ?? spec.entity_id);
        const after = repo.readRow(spec.entity_type, entityId);
        let companion = null;
        if (spec.companion) {
          const c = spec.companion;
          const prevId = c.findId();
          const previous = prevId ? repo.readRow(c.entity_type, prevId) : null;
          c.mutate();
          const id2 = c.findId();
          companion = { entity_type: c.entity_type, entity_id: id2, before: previous, after: repo.readRow(c.entity_type, id2) };
        }
        const audit = auditService?.recordChange({
          entity_type: spec.entity_type,
          entity_id: entityId,
          operation_type: spec.operation_type,
          previous_state: before,
          new_state: after,
          source_id: spec.origin ?? 'NIGHT_SESSION',
        });
        const id = appendChecked({
          occurred_at: nowIso(),
          ...fields,
          operation_type: spec.operation_type,
          entity_type: spec.entity_type,
          entity_id: entityId,
          summary: spec.summary,
          audit_record_id: audit?.id ?? null,
          before,
          after,
          undoable: true,
          policy_mode: policy?.modo ?? null,
        });
        if (companion) repo.setCompanion(id, { companion });
        if (ctx) ctx.logged = true;
        return { action_id: id, entity_id: entityId, origin: fields.origin, result, mentioned: false, policy };
      }));
    },

    // O-13/O-19: el asistente (y la bóveda de tickets) registran aquí su
    // acción. Si el despachador ya anotó el cambio sobre esa entidad, se une a
    // esa misma línea; si no, se crea una. `compensation_op` es la operación
    // que lo deshace cuando no se puede reponer la fila (un gasto, un enlace).
    recordToolAction({ toolName, summary, entityType = 'record', entityId = null, since = null, compensationOp = null, compensationPayload = null, origin = null, conversationId = null, model = null, note = null } = {}) {
      // La nota dice qué aplicación lo pidió y con qué palabras
      const noted = (id) => { if (note) repo.annotate(id, note); return repo.find(id); };
      if (typeof toolName !== 'string' || !toolName.trim()) {
        throw new NexusError(ERROR_CODES.VALIDATION_ERROR, 'toolName es obligatorio.', { field: 'toolName' });
      }
      const text = typeof summary === 'string' && summary.trim() ? summary.trim() : `Acción ${toolName}`;
      const existing = entityId !== null && entityId !== undefined && since ? repo.findLatestForEntity(entityType, entityId, since) : null;
      if (existing) {
        if (compensationOp && !existing.undoable) repo.setCompensation(existing.id, { op: compensationOp, payload: compensationPayload, toolName, summary: text });
        else repo.setToolName(existing.id, toolName);
        return noted(existing.id);
      }
      const ctx = currentOperationContext();
      const fields = originFields(ctx, { origin: origin ?? undefined, conversation_id: conversationId ?? undefined, model: model ?? undefined });
      const id = appendChecked({
        occurred_at: nowIso(),
        ...fields,
        operation_type: `tool.${toolName}`,
        entity_type: entityType || 'record',
        entity_id: entityId === null || entityId === undefined ? null : String(entityId),
        summary: text,
        undoable: Boolean(compensationOp),
        undo_note: compensationOp ? null : NOT_AVAILABLE,
      });
      if (compensationOp) repo.setCompensation(id, { op: compensationOp, payload: compensationPayload, toolName });
      else repo.setToolName(id, toolName);
      return noted(id);
    },

    // Deshacer que también sabe ejecutar la operación inversa (asíncrono porque
    // pasa por el despachador). Si la entrada repone filas, usa undo() normal.
    async undoAny(actionId, { origin = 'USER_DIRECT', executeOperationAsync = null } = {}) {
      const entry = repo.find(actionId);
      if (!entry) throw new NexusError(ERROR_CODES.NOT_FOUND, 'No existe esa acción en la bitácora.', { entity: 'ActionLog' });
      if (!entry.compensation_op) return this.undo(actionId, { origin });
      if (entry.review_status === 'UNDONE') throw new NexusError(ERROR_CODES.CONFLICT, 'Esa acción ya estaba deshecha.');
      if (typeof executeOperationAsync !== 'function') throw new NexusError(ERROR_CODES.SERVICE_UNAVAILABLE, 'No hay despachador para deshacer esta acción.');
      const resp = await executeOperationAsync({ operation_type: entry.compensation_op, payload: entry.compensation_payload ?? {}, source: { actor_type: 'USER', actor_id: 'undo-ui' } });
      if (!resp.success) {
        const err = resp.errors?.[0];
        throw new NexusError(err?.code ?? ERROR_CODES.OPERATION_FAILED, err?.description ?? `No se pudo deshacer con ${entry.compensation_op}.`, { details: err });
      }
      const at = nowIso();
      repo.setReview(entry.id, 'UNDONE', at);
      const undoId = appendChecked({
        occurred_at: at,
        origin,
        operation_type: 'action.undo',
        entity_type: entry.entity_type,
        entity_id: entry.entity_id,
        summary: `Deshecho: ${entry.summary}`,
        review_status: 'KEPT',
        reviewed_at: at,
        undoable: false,
        undo_note: 'Se deshizo con su operación inversa; para rehacerlo, vuelve a hacer el cambio.',
        undo_of: entry.id,
      });
      return { undone: entry.id, undo_entry: undoId, compensation: entry.compensation_op, result: resp.result };
    },

    undo(actionId, { origin = 'USER_DIRECT' } = {}) {
      markLogged();
      const entry = repo.find(actionId);
      if (!entry) throw new NexusError(ERROR_CODES.NOT_FOUND, 'No existe esa acción en la bitácora.', { entity: 'ActionLog' });
      if (entry.review_status === 'UNDONE') throw new NexusError(ERROR_CODES.CONFLICT, 'Esa acción ya estaba deshecha.');
      if (entry.undo_of) throw new NexusError(ERROR_CODES.CONFLICT, 'Esto ya es un deshacer; para rehacerlo, vuelve a hacer el cambio.');
      if (!entry.undoable) throw new NexusError(ERROR_CODES.CONFLICT, entry.undo_note || NOT_AVAILABLE);
      const blockers = undoBlockers(entry, repo.listLaterForEntity(entry));
      if (blockers.length > 0) {
        throw new NexusError(ERROR_CODES.CONFLICT, explainUndoBlocked(blockers), { details: { blockers: blockers.map((b) => b.id) } });
      }
      const current = repo.readRow(entry.entity_type, entry.entity_id);
      if (!rowsEqual(current, entry.after)) {
        throw new NexusError(ERROR_CODES.CONFLICT, 'No se puede deshacer: eso cambió por fuera de la bitácora después de esta acción.');
      }
      const companion = entry.compensation_payload?.companion ?? null;
      if (companion && !rowsEqual(repo.readRow(companion.entity_type, companion.entity_id), companion.after)) {
        throw new NexusError(ERROR_CODES.CONFLICT, 'No se puede deshacer: la marca del hábito cambió después de esta acción.');
      }
      return atomic(() => quiet(() => {
        const at = nowIso();
        let trashId = null;
        if (!entry.before) {
          trashId = randomUUID();
          repo.insertTrash({
            id: trashId,
            entity_type: entry.entity_type,
            entity_id: entry.entity_id,
            table_name: repo.entity(entry.entity_type).table,
            row: current,
            summary: entry.summary,
            action_log_id: entry.id,
            trashed_at: at,
          });
          try {
            repo.deleteRow(entry.entity_type, entry.entity_id);
          } catch (err) {
            throw new NexusError(ERROR_CODES.CONFLICT, `No se puede deshacer: otros datos dependen de esto (${err?.message ?? err}).`);
          }
        } else if (!entry.after) {
          repo.insertRow(entry.entity_type, entry.before);
        } else {
          repo.updateRow(entry.entity_type, entry.before);
        }
        if (companion) {
          if (companion.before) repo.updateRow(companion.entity_type, companion.before);
          else repo.deleteRow(companion.entity_type, companion.entity_id);
        }
        repo.setReview(entry.id, 'UNDONE', at);
        const audit = auditService?.recordChange({
          entity_type: entry.entity_type,
          entity_id: entry.entity_id,
          operation_type: 'action.undo',
          previous_state: current,
          new_state: entry.before,
          source_id: origin,
          reason: `Deshacer ${entry.id}`,
        });
        const undoId = appendChecked({
          occurred_at: at,
          origin,
          operation_type: 'action.undo',
          entity_type: entry.entity_type,
          entity_id: entry.entity_id,
          summary: `Deshecho: ${entry.summary}${trashId ? ' (en la papelera)' : ''}`,
          audit_record_id: audit?.id ?? null,
          review_status: 'KEPT',
          reviewed_at: at,
          before: current,
          after: entry.before,
          undoable: false,
          undo_note: 'Para rehacer, vuelve a hacer el cambio o recupéralo de la papelera.',
          undo_of: entry.id,
        });
        return { undone: entry.id, undo_entry: undoId, trash_item_id: trashId };
      }));
    },

    // El usuario revisa algo (sobre todo lo inferido): lo deja o lo cambió
    review(actionId, status) {
      markLogged();
      if (!['KEPT', 'MODIFIED'].includes(status)) {
        throw new NexusError(ERROR_CODES.VALIDATION_ERROR, 'Revisar acepta KEPT (lo dejo) o MODIFIED (lo cambié); para quitarlo usa deshacer.');
      }
      const entry = repo.find(actionId);
      if (!entry) throw new NexusError(ERROR_CODES.NOT_FOUND, 'No existe esa acción en la bitácora.');
      if (entry.review_status === 'UNDONE') throw new NexusError(ERROR_CODES.CONFLICT, 'Esa acción ya está deshecha.');
      repo.setReview(actionId, status, nowIso());
      return repo.find(actionId);
    },

    list({ inferredOnly = false, origin = null, inferenceType = null, reviewStatus = null, entityType = null, from = null, to = null, limit = 100 } = {}) {
      const origins = inferredOnly ? [...INFERRED_ORIGINS] : origin ? [origin] : null;
      return repo
        .list({ origins, inferenceType, reviewStatus, entityType, from, to, limit })
        .map((e) => ({ ...e, origin_label: ORIGIN_LABELS[e.origin] ?? e.origin }));
    },

    get(actionId) {
      return repo.find(actionId);
    },

    listTrash(options) {
      return repo.listTrash(options);
    },

    restoreFromTrash(trashId, { origin = 'USER_DIRECT' } = {}) {
      markLogged();
      const item = repo.findTrash(trashId);
      if (!item) throw new NexusError(ERROR_CODES.NOT_FOUND, 'No existe eso en la papelera.');
      if (item.restored_at) throw new NexusError(ERROR_CODES.CONFLICT, 'Eso ya se recuperó de la papelera.');
      if (repo.readRow(item.entity_type, item.entity_id)) {
        throw new NexusError(ERROR_CODES.CONFLICT, 'Ya existe un registro con ese mismo id; no se puede recuperar encima.');
      }
      return atomic(() => quiet(() => {
        const at = nowIso();
        repo.insertRow(item.entity_type, item.row);
        repo.markTrashRestored(trashId, at);
        const audit = auditService?.recordChange({
          entity_type: item.entity_type,
          entity_id: item.entity_id,
          operation_type: 'trash.restore',
          previous_state: null,
          new_state: item.row,
          source_id: origin,
        });
        const id = appendChecked({
          occurred_at: at,
          origin,
          operation_type: 'trash.restore',
          entity_type: item.entity_type,
          entity_id: item.entity_id,
          summary: `Recuperado de la papelera: ${item.summary}`,
          audit_record_id: audit?.id ?? null,
          before: null,
          after: repo.readRow(item.entity_type, item.entity_id),
          undoable: true,
        });
        return { action_id: id, entity_id: item.entity_id };
      }));
    },
  };
}
