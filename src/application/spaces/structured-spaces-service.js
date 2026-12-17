import { randomUUID } from 'node:crypto';
import { addDays } from '../../shared/clock.js';
import { detectCrisisSignal } from '../../shared/crisis-guard.js';
import { ERROR_CODES, NexusError } from '../../shared/errors.js';
import {
  getAreaCatalog,
  SPACE_AREA_CATALOG,
  SPACE_CATALOG_VERSION,
  validateSpaceEventInput,
  validateSpaceItemInput,
  validateSpaceLinkInput,
} from '../../domain/spaces/space-catalog.js';

function addMonthsIso(isoDate, months) {
  const [y, m, d] = String(isoDate).split('-').map(Number);
  if (!y || !m || !d) return isoDate;
  const dt = new Date(Date.UTC(y, m - 1 + months, d));
  return dt.toISOString().slice(0, 10);
}

function diffDaysIso(fromIso, toIso) {
  const a = Date.parse(`${String(fromIso).slice(0, 10)}T00:00:00Z`);
  const b = Date.parse(`${String(toIso).slice(0, 10)}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.round((b - a) / 86400000);
}

const FIN_AREA_CAT = Object.freeze({
  creative: 'creativo',
  career: 'laboral',
  learning: 'educacion',
  home_logistics: 'hogar',
  social: 'ocio',
  health_medical: 'salud',
  family_care: 'familia',
  fiscal: 'impuestos',
});

export function createStructuredSpacesService({
  structuredSpacesRepository,
  financialAccountService = null,
  financialTransactionService = null,
  specializedSpacesService = null,
  auditService = null,
  clock = null,
}) {
  const nowIso = () => (clock ? clock.nowIso() : new Date().toISOString());
  const todayDate = () => (clock ? clock.todayDate() : new Date().toISOString().slice(0, 10));

  function getCatalog({ area = null } = {}) {
    if (area) {
      return { version: SPACE_CATALOG_VERSION, areaCatalog: getAreaCatalog(area) };
    }
    return { version: SPACE_CATALOG_VERSION, areas: SPACE_AREA_CATALOG };
  }

  function queryItems({
    area = null,
    kind = null,
    status = null,
    search = null,
    forAiContext = false,
    includeDeleted = false,
    limit = 100,
  } = {}) {
    if (area) getAreaCatalog(area);
    return structuredSpacesRepository.queryItems({
      area,
      kind,
      status,
      excludeSensitive: Boolean(forAiContext),
      includeDeleted: Boolean(includeDeleted),
      search,
      limit,
    });
  }

  function getItem(id) {
    const item = structuredSpacesRepository.findItemById(id);
    if (!item) {
      throw new NexusError(ERROR_CODES.NOT_FOUND, `Elemento no encontrado: ${id}`, { entity: 'SpaceItem' });
    }
    return item;
  }

  function assertValidParentRef(parentId, selfId = null) {
    if (!parentId) return;
    if (selfId && parentId === selfId) {
      throw new NexusError(ERROR_CODES.VALIDATION_ERROR, 'Un elemento no puede ser su propio padre (ciclo directo).', {
        field: 'parent_id',
      });
    }
    const parent = structuredSpacesRepository.findItemById(parentId);
    if (!parent) {
      throw new NexusError(ERROR_CODES.NOT_FOUND, `Elemento padre no encontrado: ${parentId}`, { field: 'parent_id' });
    }
    if (!selfId) return;
    let cursor = parent.parent_id;
    let guard = 0;
    while (cursor && guard < 20) {
      if (cursor === selfId) {
        throw new NexusError(ERROR_CODES.VALIDATION_ERROR, 'Jerarquía cíclica detectada en parent_id.', { field: 'parent_id' });
      }
      cursor = structuredSpacesRepository.findItemById(cursor)?.parent_id ?? null;
      guard += 1;
    }
  }

  // La ganancia de una jornada de app cuenta como ingreso. Sin cuentas en
  // Finanzas la jornada se guarda igual: nada de esto es obligatorio.
  // attrs.ingreso lleva lo ya registrado, para ajustar si la jornada cambia o se quita.
  function syncShiftIncome(item, cuentaPedida) {
    if (item.kind !== 'shift' || !financialTransactionService || !financialAccountService) return item;
    const previo = item.attrs?.ingreso ?? null;
    const debe = item.is_deleted ? 0 : Number(item.amount || 0);
    const diferencia = Math.round((debe - (previo?.monto ?? 0)) * 100) / 100;
    if (!diferencia) return item;
    const cuenta = previo?.cuenta ?? cuentaPedida ?? (financialAccountService.listAccounts({ status: 'ACTIVE' }) || [])[0]?.id;
    if (!cuenta) return item;
    const movimiento = { account_id: cuenta, amount: diferencia, category: FIN_AREA_CAT[item.area] || 'general', description: item.title, occurred_at: `${item.due_date}T12:00:00.000Z` };
    if (previo) financialTransactionService.recordAdjustment({ ...movimiento, occurred_at: nowIso(), reason: 'La jornada se cambió o se quitó' });
    else financialTransactionService.recordIncome(movimiento);
    return structuredSpacesRepository.updateItem({ ...item, attrs: { ...item.attrs, ingreso: { cuenta, monto: debe } } });
  }

  function saveItem(input = {}) {
    const now = nowIso();
    if (input.id) {
      const existing = getItem(input.id);
      if (input.expected_updated_at && existing.updated_at !== input.expected_updated_at) {
        throw new NexusError(
          ERROR_CODES.CONFLICT,
          'Conflicto de concurrencia: el elemento fue modificado después de tu última lectura.',
          { statusCode: 409, field: 'expected_updated_at' }
        );
      }
      const patch = validateSpaceItemInput(
        { ...input, area: existing.area, kind: input.kind ?? existing.kind },
        { isUpdate: true }
      );
      const nextParentId = input.parent_id !== undefined ? patch.parent_id : existing.parent_id;
      if (nextParentId !== existing.parent_id) {
        assertValidParentRef(nextParentId, existing.id);
      }
      const next = {
        ...existing,
        title: patch.title ?? existing.title,
        status: patch.status ?? existing.status,
        priority: input.priority !== undefined ? patch.priority : existing.priority,
        due_date: input.due_date !== undefined ? patch.due_date : existing.due_date,
        end_date: input.end_date !== undefined ? patch.end_date : existing.end_date,
        amount: input.amount !== undefined ? patch.amount : existing.amount,
        currency: input.currency !== undefined ? patch.currency : existing.currency,
        parent_id: nextParentId,
        attrs: patch.attrs ? { ...existing.attrs, ...patch.attrs, ingreso: existing.attrs?.ingreso } : existing.attrs,
        is_sensitive: patch.is_sensitive !== undefined ? Boolean(patch.is_sensitive) : existing.is_sensitive,
        is_deleted: patch.is_deleted !== undefined ? Boolean(patch.is_deleted) : existing.is_deleted,
        updated_at: now,
      };
      const updated = syncShiftIncome(structuredSpacesRepository.updateItem(next), input.account_id);
      auditService?.recordChange({
        entity_type: 'space_item',
        entity_id: updated.id,
        operation_type: 'spacesV2.items.update',
        previous_state: existing,
        new_state: updated,
      });
      const crisisAlert = detectCrisisSignal(`${updated.title} ${updated.attrs?.notes || ''}`, { timezone: clock?.timezone });
      return crisisAlert ? { ...updated, crisisAlert } : updated;
    }

    const norm = validateSpaceItemInput(input, { isUpdate: false });
    if (norm.parent_id) assertValidParentRef(norm.parent_id, null);
    const cat = getAreaCatalog(norm.area);
    const defaultSens = cat.defaultSensitiveKinds?.includes(norm.kind) ? 1 : 0;
    const creado = structuredSpacesRepository.insertItem({
      id: randomUUID(),
      area: norm.area,
      kind: norm.kind,
      title: norm.title,
      status: norm.status,
      priority: norm.priority,
      due_date: norm.due_date,
      end_date: norm.end_date,
      amount: norm.amount,
      currency: norm.currency,
      parent_id: norm.parent_id,
      attrs: { ...(norm.attrs ?? {}), ingreso: undefined },
      is_sensitive: norm.is_sensitive !== undefined ? norm.is_sensitive : defaultSens,
      origin: norm.origin,
      is_deleted: 0,
      created_at: now,
      updated_at: now,
    });
    const item = syncShiftIncome(creado, input.account_id);
    auditService?.recordChange({
      entity_type: 'space_item',
      entity_id: item.id,
      operation_type: 'spacesV2.items.save',
      new_state: item,
    });
    const crisisAlert = detectCrisisSignal(`${item.title} ${item.attrs?.notes || ''}`, { timezone: clock?.timezone });
    return crisisAlert ? { ...item, crisisAlert } : item;
  }

  function logEvent(input = {}) {
    const val = validateSpaceEventInput(input);
    const item = getItem(val.item_id);
    const eventDate = val.event_date || todayDate();
    const createdAt = nowIso();

    const evt = structuredSpacesRepository.insertEvent({
      id: randomUUID(),
      item_id: item.id,
      area: item.area,
      event_type: val.event_type,
      event_date: eventDate,
      value_num: val.value_num,
      unit: val.unit,
      duration_minutes: val.duration_minutes,
      notes: val.notes,
      attrs: {
        ...(val.attrs ?? {}),
        antes: {
          due_date: item.due_date,
          status: item.status,
          last_service_date: item.attrs?.last_service_date ?? null,
          last_contact_date: item.attrs?.last_contact_date ?? null,
        },
      },
      origin: val.origin,
      created_at: createdAt,
    });

    // Actualizaciones derivadas deterministas del elemento padre
    const patchAttrs = {};
    let nextDueDate = item.due_date;
    let nextStatus = item.status;

    if (val.event_type === 'service') {
      patchAttrs.last_service_date = eventDate;
      const recMonths = Number(item.attrs?.recurrence_months || 0);
      if (recMonths > 0) {
        nextDueDate = addMonthsIso(eventDate, recMonths);
      } else if (getAreaCatalog(item.area).kinds?.[item.kind]?.statuses?.includes('completed') && item.kind !== 'course') {
        // Algo que no se repite queda cerrado al hacerlo
        nextStatus = 'completed';
      }
      if (item.status === 'overdue' || item.status === 'pending_renewal') {
        nextStatus = 'active';
      }
    } else if (val.event_type === 'contact') {
      patchAttrs.last_contact_date = eventDate;
    }

    if (Object.keys(patchAttrs).length > 0 || nextDueDate !== item.due_date || nextStatus !== item.status) {
      structuredSpacesRepository.updateItem({
        ...item,
        due_date: nextDueDate,
        status: nextStatus,
        attrs: { ...item.attrs, ...patchAttrs },
        updated_at: createdAt,
      });
    }

    // Enlace opcional automático con Finanzas
    let financeTx = null;
    if (
      (input.recordExpense === true || input.recordIncome === true) &&
      val.value_num > 0 &&
      financialTransactionService &&
      financialAccountService
    ) {
      const targetAccount =
        input.account_id ||
        (financialAccountService.listAccounts({ status: 'ACTIVE' }) || [])[0]?.id ||
        null;
      if (targetAccount) {
        const category = FIN_AREA_CAT[item.area] || 'general';
        if (input.recordIncome === true) {
          financeTx = financialTransactionService.recordIncome({
            account_id: targetAccount,
            amount: val.value_num,
            category,
            description: `${item.title}${val.notes ? ` · ${val.notes}` : ''}`,
            occurred_at: `${eventDate}T12:00:00.000Z`,
          });
        } else {
          financeTx = financialTransactionService.recordExpense({
            account_id: targetAccount,
            amount: val.value_num,
            category,
            description: `${item.title}${val.notes ? ` · ${val.notes}` : ''}`,
            occurred_at: `${eventDate}T12:00:00.000Z`,
          });
        }
        structuredSpacesRepository.insertLink({
          id: `evt-${evt.id}`,
          source_type: 'space_item',
          source_id: item.id,
          target_type: 'financial_transaction',
          target_id: financeTx.id,
          relation: 'finances',
          is_primary: 1,
          created_at: createdAt,
        });
      }
    }

    const evtCrisisAlert = detectCrisisSignal(val.notes, { timezone: clock?.timezone });
    return {
      event: evt,
      updatedItem: structuredSpacesRepository.findItemById(item.id),
      financeTx,
      ...(evtCrisisAlert ? { crisisAlert: evtCrisisAlert } : {}),
    };
  }

  // Quita un registro de un toque y deja el elemento como estaba
  function undoEvent(id) {
    const evt = structuredSpacesRepository.findEventById(id);
    if (!evt) throw new NexusError(ERROR_CODES.NOT_FOUND, 'Ese registro ya no existe.');
    const posterior = structuredSpacesRepository
      .listEvents({ item_id: evt.item_id, limit: 300 })
      .find((e) => e.id !== id && e.created_at > evt.created_at);
    if (posterior) throw new NexusError(ERROR_CODES.CONFLICT, 'Hay registros más nuevos de este elemento; quita primero esos.');
    const item = getItem(evt.item_id);
    const despues = { due_date: item.due_date, status: item.status, attrs: item.attrs };
    const antes = evt.attrs?.antes;
    if (antes) {
      structuredSpacesRepository.updateItem({
        ...item,
        due_date: antes.due_date,
        status: antes.status,
        attrs: { ...item.attrs, last_service_date: antes.last_service_date ?? undefined, last_contact_date: antes.last_contact_date ?? undefined },
        updated_at: nowIso(),
      });
    }
    const link = structuredSpacesRepository.listLinks({ source_id: evt.item_id, relation: 'finances' }).find((l) => l.id === `evt-${id}`);
    if (link) {
      financialTransactionService.voidTransaction(link.target_id);
      structuredSpacesRepository.deleteLink(link.id);
    }
    structuredSpacesRepository.deleteEvent(id);
    auditService?.recordChange({ entity_type: 'space_event', entity_id: id, operation_type: 'spacesV2.events.undo', previous_state: evt });
    // Lo necesario para volver a ponerlo igual si se deshace
    return { id, item_id: evt.item_id, restaurar: { evento: evt, item_despues: despues, enlace: link ?? null } };
  }

  // Deshacer de «quitar un registro»: el registro y el estado del elemento vuelven como estaban
  function restoreEvent({ evento, item_despues: despues, enlace } = {}) {
    if (!evento?.id || structuredSpacesRepository.findEventById(evento.id)) throw new NexusError(ERROR_CODES.CONFLICT, 'Ese registro ya existe o no hay nada que restaurar.');
    const item = getItem(evento.item_id);
    structuredSpacesRepository.insertEvent(evento);
    if (despues) {
      structuredSpacesRepository.updateItem({ ...item, due_date: despues.due_date, status: despues.status, attrs: despues.attrs, updated_at: nowIso() });
    }
    if (enlace) {
      structuredSpacesRepository.insertLink(enlace);
      financialTransactionService.restoreTransaction(enlace.target_id);
    }
    auditService?.recordChange({ entity_type: 'space_event', entity_id: evento.id, operation_type: 'spacesV2.events.restore', new_state: evento });
    return { id: evento.id, item_id: evento.item_id };
  }

  function linkEntity(input = {}) {
    const val = validateSpaceLinkInput(input);
    const link = structuredSpacesRepository.insertLink({
      id: randomUUID(),
      ...val,
      created_at: nowIso(),
    });
    auditService?.recordChange({
      entity_type: 'space_entity_link',
      entity_id: link.id,
      operation_type: 'spacesV2.links.create',
      new_state: link,
    });
    return link;
  }

  function listLinks(filters = {}) {
    return structuredSpacesRepository.listLinks(filters);
  }

  function getLinkedFinanceNet(itemIds) {
    if (!financialTransactionService?.listTransactions || itemIds.length === 0) {
      return { hasLinkedMovements: false, income: 0, expense: 0, net: 0, count: 0 };
    }
    const idSet = new Set(itemIds);
    const allLinks = structuredSpacesRepository
      .listLinks({ relation: 'finances' })
      .filter((l) => idSet.has(l.source_id) && l.target_type === 'financial_transaction');
    if (allLinks.length === 0) {
      return { hasLinkedMovements: false, income: 0, expense: 0, net: 0, count: 0 };
    }
    const txIds = new Set(allLinks.map((l) => l.target_id));
    const txs = (financialTransactionService.listTransactions({}) || []).filter(
      (tx) => txIds.has(tx.id) && tx.status === 'POSTED'
    );
    let income = 0;
    let expense = 0;
    for (const tx of txs) {
      if (tx.transaction_type === 'INCOME') income += Number(tx.amount || 0);
      else if (tx.transaction_type === 'EXPENSE') expense += Number(tx.amount || 0);
      else if (tx.transaction_type === 'ADJUSTMENT' && tx.category === 'reversion_ia') {
        expense = Math.max(0, expense - Number(tx.amount || 0));
      }
    }
    return {
      hasLinkedMovements: txs.length > 0,
      income: Number(income.toFixed(2)),
      expense: Number(expense.toFixed(2)),
      net: Number((income - expense).toFixed(2)),
      count: txs.length,
    };
  }

  function getAreaSummary({ area = null, referenceDate = null } = {}) {
    if (!area) {
      return {
        areas: Object.keys(SPACE_AREA_CATALOG).map((key) => getAreaSummary({ area: key, referenceDate })),
        referenceDate: referenceDate || todayDate(),
      };
    }
    const cat = getAreaCatalog(area);
    const refDate = referenceDate || todayDate();
    const { items } = structuredSpacesRepository.queryItems({ area, limit: 2000 });
    const recentFrom = addDays(refDate, -30);
    const weekFrom = addDays(refDate, -6);
    const in30Days = addDays(refDate, 30);
    const in7Days = addDays(refDate, 7);
    const events = structuredSpacesRepository.listEvents({ area, from: recentFrom, to: refDate, limit: 2000 });

    const finNet = getLinkedFinanceNet(items.map((i) => i.id));
    const TOCA_CON_SERVICIO = ['maintenance', 'obligation', 'asset', 'digital', 'mobility', 'care_task', 'document'];
    const cerrado = ['completed', 'published', 'converted', 'discarded', 'closed', 'cancelled', 'abandoned', 'archived', 'retired'];
    const CIERRE = { piece: 'published', idea: 'converted', opportunity: 'closed' };
    const cierreDe = (i) => {
      const estados = cat.kinds?.[i.kind]?.statuses ?? [];
      const c = CIERRE[i.kind] ?? 'completed';
      return estados.includes(c) ? c : null;
    };
    const needsAttention = [];
    let kpis = [];

    if (area === 'creative') {
      const pieces = items.filter((i) => i.kind === 'piece');
      const ideas = items.filter((i) => i.kind === 'idea');
      const published30 = pieces.filter((p) => {
        if (p.status !== 'published') return false;
        const pubDate = String(p.attrs?.published_at || p.updated_at || '').slice(0, 10);
        return pubDate >= recentFrom && pubDate <= refDate;
      });
      const activePipeline = pieces.filter((p) => p.status === 'in_production' || p.status === 'review' || p.status === 'scheduled');
      const atRisk = pieces.filter(
        (p) => p.due_date && p.due_date <= in7Days && (p.status === 'in_production' || p.status === 'review')
      );
      if (atRisk.length > 0) {
        needsAttention.push({
          severity: 'warn',
          title: `${atRisk.length} pieza(s) vencen en ≤7 días`,
          detail: atRisk.map((p) => p.title).slice(0, 3).join(', '),
        });
      }
      kpis = [
        { label: 'Publicadas en 30 días', value: pieces.length > 0 ? String(published30.length) : 'Sin datos', sub: `${ideas.filter((i) => i.status !== 'discarded').length} idea(s) en banco` },
        { label: 'En camino', value: String(activePipeline.length), sub: `${pieces.filter((p) => p.status === 'review').length} en revisión` },
        {
          label: 'Ganado menos gastado',
          value: finNet.hasLinkedMovements ? `$${finNet.net}` : 'Sin datos',
          sub: finNet.hasLinkedMovements ? `Ing: $${finNet.income} · Gas: $${finNet.expense}` : 'Enlaza movimientos desde Finanzas',
        },
      ];
    } else if (area === 'career') {
      const snap = specializedSpacesService?.getSnapshot?.() ?? null;
      const emps = snap?.profile?.employments || [];
      const weeklyHours = emps.reduce((acc, e) => {
        if (e.type === 'fixed') {
          return (
            acc +
            (e.workingHoursWindows || []).reduce((s, w) => {
              const startH = Number(w.startHour);
              const endH = Number(w.endHour);
              if (!Number.isFinite(startH) || !Number.isFinite(endH)) return s;
              const span = endH >= startH ? endH - startH : 24 - startH + endH;
              return s + Math.max(0, span);
            }, 0)
          );
        }
        return acc + Number(e.targetWeeklyHours || 0);
      }, 0);
      const workItems = items.filter((i) => i.kind === 'work_item');
      const openWork = workItems.filter((i) => i.status !== 'completed' && i.status !== 'archived');
      const opps = items.filter((i) => i.kind === 'opportunity' && i.status !== 'closed' && i.status !== 'archived');
      const achievements = items.filter((i) => i.kind === 'achievement');
      const overdueWork = openWork.filter((i) => i.due_date && i.due_date < refDate);
      if (overdueWork.length > 0) {
        needsAttention.push({
          severity: 'err',
          title: `${overdueWork.length} entregable(s) vencido(s)`,
          detail: overdueWork.map((w) => w.title).slice(0, 3).join(', '),
        });
      }
      kpis = [
        { label: 'Horas de trabajo por semana', value: emps.length > 0 ? `${weeklyHours} h` : 'Sin datos', sub: `${emps.length} fuente(s) laboral(es)` },
        { label: 'Pendientes de trabajo', value: String(openWork.length), sub: `${opps.length} oportunidad(es) · ${achievements.length} logro(s)` },
        { label: 'Ingresos anotados aquí', value: finNet.hasLinkedMovements ? `$${finNet.income}` : 'Sin datos', sub: 'Desde Finanzas' },
      ];
    } else if (area === 'learning') {
      const courses = items.filter((i) => i.kind === 'course');
      const activeCourses = courses.filter((c) => c.status === 'active');
      const notes = items.filter((i) => i.kind === 'atomic_note');
      const weekSessions = events.filter((e) => e.event_type === 'session' && e.event_date >= weekFrom);
      const weekMins = weekSessions.reduce((acc, e) => acc + Number(e.duration_minutes || 0), 0);
      kpis = [
        { label: 'Cursos en marcha', value: String(activeCourses.length), sub: `${courses.length} curso(s) registrados` },
        { label: 'Estudiado en 7 días', value: weekSessions.length > 0 ? `${weekMins} min` : 'Sin datos', sub: `${weekSessions.length} sesión(es) recientes` },
        { label: 'Notas guardadas', value: String(notes.length), sub: 'Conocimiento conectado' },
      ];
    } else if (area === 'home_logistics') {
      const tracked = items.filter((i) => i.due_date && !cerrado.includes(i.status));
      const overdue = tracked.filter((i) => i.due_date < refDate);
      const upcoming = tracked.filter((i) => i.due_date >= refDate && i.due_date <= in30Days);
      if (overdue.length > 0) {
        needsAttention.push({
          severity: 'err',
          title: `${overdue.length} vencimiento(s) atrasado(s)`,
          detail: overdue.map((i) => `${i.title} (${i.due_date})`).slice(0, 3).join(', '),
        });
      }
      if (upcoming.length > 0) {
        needsAttention.push({
          severity: 'warn',
          title: `${upcoming.length} próximo(s) en ≤30 días`,
          detail: upcoming.map((i) => `${i.title} (${i.due_date})`).slice(0, 3).join(', '),
        });
      }
      kpis = [
        { label: 'Vencen en 30 días', value: String(upcoming.length), sub: `Atrasados: ${overdue.length}` },
        { label: 'Cosas registradas', value: String(items.length), sub: `${items.filter((i) => i.kind === 'provider').length} proveedor(es)` },
        { label: 'Gastado aquí', value: finNet.hasLinkedMovements ? `$${finNet.expense}` : 'Sin datos', sub: 'Desde Finanzas' },
      ];
    } else if (area === 'social') {
      const people = items.filter((i) => i.kind === 'person' && i.status === 'active');
      const toContact = people.filter((p) => {
        const freq = Number(p.attrs?.contact_frequency_days || 0);
        const last = p.attrs?.last_contact_date || null;
        return freq > 0 && (!last || diffDaysIso(last, refDate) >= freq);
      });
      const plansUpcoming = items.filter((i) => i.kind === 'plan' && i.due_date && i.due_date >= refDate && i.due_date <= in30Days);
      const leisureActive = items.filter((i) => i.kind === 'leisure' && i.status === 'active');
      if (toContact.length > 0) {
        needsAttention.push({
          severity: 'info',
          title: `${toContact.length} persona(s) por contactar`,
          detail: toContact.map((p) => p.title).slice(0, 3).join(', '),
        });
      }
      kpis = [
        { label: 'Por contactar', value: String(toContact.length), sub: `${people.length} vínculo(s) activos` },
        { label: 'Planes en 30 días', value: String(plansUpcoming.length), sub: 'Siguientes 30 días' },
        { label: 'Viendo o jugando', value: String(leisureActive.length), sub: `${items.filter((i) => i.kind === 'leisure').length} total en lista` },
      ];
    } else if (area === 'family_care') {
      const care = items.filter((i) => i.kind === 'care_task' && i.status !== 'completed');
      const appts = items.filter((i) => i.kind === 'appointment' && i.status === 'scheduled' && i.due_date && i.due_date <= in30Days);
      kpis = [
        { label: 'A tu cuidado', value: String(items.filter((i) => ['dependent', 'pet'].includes(i.kind) && i.status === 'active').length), sub: 'Personas y mascotas' },
        { label: 'Cuidados pendientes', value: String(care.length), sub: 'Vacunas, medicinas, escuela' },
        { label: 'Citas en 30 días', value: String(appts.length), sub: 'Veterinario, escuela, médico' },
      ];
    } else if (area === 'fiscal') {
      const pend = items.filter((i) => i.kind === 'tax_obligation' && i.status !== 'completed');
      const docs = items.filter((i) => i.kind === 'document' && i.due_date && i.due_date <= in30Days);
      const deducible = items.filter((i) => i.kind === 'deductible' && i.status === 'active').reduce((s, i) => s + Number(i.amount ?? 0), 0);
      kpis = [
        { label: 'Trámites pendientes', value: String(pend.length), sub: 'Declaraciones y pagos' },
        { label: 'Documentos que vencen en 30 días', value: String(docs.length), sub: 'e.firma, constancias' },
        { label: 'Gastos deducibles', value: `$${Math.round(deducible).toLocaleString('es-MX')}`, sub: 'Registrados este año' },
      ];
    } else if (area === 'health_medical') {
      const upcomingAppts = items.filter((i) => i.kind === 'medical_appointment' && i.status === 'scheduled' && i.due_date && i.due_date <= in30Days);
      const activeMeds = items.filter((i) => i.kind === 'medication' && i.status === 'active');
      kpis = [
        { label: 'CITAS PRÓXIMAS (30D)', value: String(upcomingAppts.length), sub: 'Agenda preventiva' },
        { label: 'MEDICACIÓN / SUPLEMENTOS', value: String(activeMeds.length), sub: 'Tratamientos activos' },
      ];
    }

    const proximos = [];
    for (const i of items) {
      if (cerrado.includes(i.status) || i.kind === 'shift') continue;
      const base = { id: i.id, kind: i.kind, title: i.title, status: i.status, due_date: i.due_date ?? null, atrasado: Boolean(i.due_date && i.due_date < refDate) };
      const freq = Number(i.attrs?.contact_frequency_days || 0);
      if (i.kind === 'person') {
        const last = i.attrs?.last_contact_date ?? null;
        if (freq > 0 && (!last || diffDaysIso(last, refDate) >= freq)) proximos.push({ ...base, accion: 'contacto', nota: last ? `último: ${last}` : 'sin contacto anotado' });
        // Sin «cada cuántos días»: no se puede saber cuándo toca; se pide el dato
        else if (!(freq > 0)) proximos.push({ ...base, accion: 'dato', nota: 'Falta decir cada cuántos días contactarla (edítala)' });
      } else if (i.kind === 'course') {
        if (i.status === 'active') proximos.push({ ...base, accion: 'sesion', nota: `${Number(i.attrs?.progress_pct || 0)} % de avance` });
      } else if (i.due_date && i.due_date <= in30Days) {
        const servicio = TOCA_CON_SERVICIO.includes(i.kind) && (i.kind !== 'document' || area === 'fiscal' || Number(i.attrs?.recurrence_months) > 0);
        const cierre = cierreDe(i);
        if (servicio) proximos.push({ ...base, accion: 'servicio', nota: null });
        else if (cierre) proximos.push({ ...base, accion: 'hecho', cierre, nota: null });
      } else if (i.kind === 'work_item' && cierreDe(i)) {
        proximos.push({ ...base, accion: 'hecho', cierre: cierreDe(i), nota: null });
      }
    }
    proximos.sort((a, b) => (a.accion === 'dato') - (b.accion === 'dato') || String(a.due_date ?? '9999').localeCompare(String(b.due_date ?? '9999')));

    return {
      proximos: proximos.slice(0, 8),
      porContactar: proximos.filter((p) => p.accion === 'contacto').length,
      area,
      label: cat.label,
      referenceDate: refDate,
      totalItems: items.length,
      kpis,
      needsAttention: needsAttention.slice(0, 3),
      recentEvents: events.filter((e) => items.some((i) => i.id === e.item_id)).slice(0, 12),
      financeSummary: finNet,
    };
  }

  return {
    getCatalog,
    queryItems,
    getItem,
    saveItem,
    logEvent,
    undoEvent,
    restoreEvent,
    linkEntity,
    listLinks,
    getAreaSummary,
  };
}
