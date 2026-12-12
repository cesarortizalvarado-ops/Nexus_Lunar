// Bloque C (C5): lo que espera tu aprobación no se queda para siempre. Al
// vencer el plazo se cierra SIN aplicar nada, queda en la bitácora y Nexus no
// aprende de ello (no es un "no" tuyo).
//
// Nunca vencen: la cuarentena del puente y la Bandeja de Entrada (son datos
// tuyos), los ajustes del plan del día (ya aplican), la purga y restaurar un
// respaldo (nunca son automáticos).

export const EXPIRY_HOURS = Object.freeze({ mencion: 48, propuesta: 7 * 24, trabajo_nocturno: 7 * 24 });

export function createPendingExpiryService({ actionLogService, aiRepository, memoryService, clock }) {
  const olderThan = (iso, hours) => iso && clock.now().getTime() - new Date(iso).getTime() > hours * 3600 * 1000;
  const log = (summary, entityType, entityId) => actionLogService.recordToolAction({ toolName: 'pending.expire', summary, entityType, entityId, origin: 'SYSTEM' });

  return {
    run() {
      let menciones = 0;
      let propuestas = 0;
      let trabajos = 0;
      for (const m of actionLogService.listMentions({ state: 'PENDING' })) {
        if (!olderThan(m.occurred_at, EXPIRY_HOURS.mencion)) continue;
        actionLogService.resolveMention(m.id, 'DISMISSED');
        log(`Venció sin respuesta (no se anotó): ${m.summary}`, 'mention', m.id);
        menciones += 1;
      }
      for (const p of aiRepository.listProposals({ status: 'PROPOSED', limit: 500 })) {
        if (!olderThan(p.created_at, EXPIRY_HOURS.propuesta)) continue;
        aiRepository.updateProposalStatus(p.id, 'REJECTED', clock.nowIso());
        log(`Venció sin respuesta (no se registró) la propuesta: ${p.explanation || p.operation_type}`, 'ai_proposal', p.id);
        propuestas += 1;
      }
      for (const job of memoryService.searchMemory({ origin: 'AI_QUEUE_JOB', limit: 500 }) ?? []) {
        const c = job.context ?? {};
        if (c.jobStatus !== 'COMPLETED' || (c.reviewStatus ?? 'PENDING_REVIEW') !== 'PENDING_REVIEW') continue;
        if (!olderThan(c.completedAt ?? job.recorded_at, EXPIRY_HOURS.trabajo_nocturno)) continue;
        memoryService.updateMemory(job.id, { context: { ...c, reviewStatus: 'EXPIRED', reviewedAt: clock.nowIso() } }, { reason: 'Archivado: venció el plazo de revisión' });
        log(`Se archivó sin revisar: ${c.title ?? 'tarea de fondo'}`, 'morning_review', job.id);
        trabajos += 1;
      }
      return { menciones, propuestas, trabajos };
    },
  };
}
