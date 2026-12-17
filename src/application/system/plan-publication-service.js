// Bloque C: publica cada plan UNA sola vez. Si la llave ya está guardada, solo
// vuelve a escribir los archivos que falten o que alguien haya cambiado, con el
// contenido original; nunca vuelve a calcularlo.

import fs from 'node:fs';
import path from 'node:path';
import { dayDocuments, weekDocuments } from '../../domain/integration/plan-documents.js';
import { duePeriods, weekStartOf } from '../../domain/planning/plan-slots.js';
import { addDaysIso } from '../../domain/planning/periods.js';

export function createPlanPublicationService({
  publishedPlansRepository,
  weekPlanRepository,
  nightSessionService,
  periodViewService,
  exportPolicyService,
  knowledgeLibraryService = null,
  persistenceService,
  getSchedule = () => null,
  clock,
}) {
  function allowedFields() {
    const pol = exportPolicyService.get().politica.destinos.bandeja_salida;
    if (!pol?.activo) return null;
    return new Set(pol.campos.filter((c) => exportPolicyService.allows('bandeja_salida', c)));
  }

  function localNow() {
    const now = clock.now();
    return { date: clock.formatDate(now), time: clock.formatTime(now).slice(0, 5), dow: clock.dayOfWeek(now) };
  }

  // Deja en disco exactamente lo publicado
  function writeFiles(dir, files) {
    const escritos = [];
    for (const [rel, content] of Object.entries(files)) {
      const file = path.join(dir, rel);
      if (fs.existsSync(file) && fs.readFileSync(file, 'utf8') === content) continue;
      fs.mkdirSync(path.dirname(file), { recursive: true });
      const tmp = `${file}.tmp-${process.pid}`;
      fs.writeFileSync(tmp, content, 'utf8');
      fs.renameSync(tmp, file);
      escritos.push(rel);
    }
    return escritos;
  }

  function publishOnce(dir, key, tipo, render) {
    let row = publishedPlansRepository.find(key);
    if (!row) {
      const d = render();
      row = publishedPlansRepository.insert({ key, tipo, desde: d.desde, hasta: d.hasta, files: d.files, at: clock.nowIso() });
    }
    return writeFiles(dir, row.files);
  }

  // Guía humana de una pieza de biblioteca (pasos de una receta, técnica de un ejercicio)
  function guideFor(pieceId) {
    const db = persistenceService.getDatabase();
    const rows = db.prepare("SELECT content, metadata_json FROM knowledge_documents WHERE status = 'ACTIVE' AND document_type <> 'MEDIA' AND (metadata_json LIKE ? OR content LIKE ?)")
      .all(`%"${pieceId}"%`, `%${pieceId}%`);
    const texts = rows.filter((r) => {
      let meta = {};
      try { meta = JSON.parse(r.metadata_json || '{}'); } catch { meta = {}; }
      const explica = /^explica:\s*\[([^\]]*)\]/m.exec(r.content ?? '')?.[1]?.split(',').map((x) => x.trim()) ?? [];
      return meta.pieza === pieceId || explica.includes(pieceId);
    });
    return texts.map((r) => String(r.content).replace(/^---[\s\S]*?---\s*/, '').replace(/^explica:.*$/m, '').replace(/^#+ /gm, '**').trim()).filter(Boolean).join('\n\n') || null;
  }

  // Completa el detalle que las semanas armadas antes del bloque C no guardaban
  function withDetail(entregables) {
    const piece = (id) => { try { return knowledgeLibraryService?.getPiece(id) ?? null; } catch { return null; } };
    const ingredientes = (c) => c.ingredientes ?? (piece(c.receta)?.ingredientes ?? []).map((i) => ({ nombre: piece(i.alimento)?.nombre ?? i.alimento, gramos: Math.round(i.g * (c.porcion ?? 1)) }));
    const ejercicios = (s) => s.ejercicios ?? (piece(s.rutina)?.bloques ?? []).map((b) => ({ id: b.ejercicio, nombre: piece(b.ejercicio)?.nombre ?? b.ejercicio, series: b.series, repeticiones: b.repeticiones, reserva: b.reserva, descanso_s: b.descanso_s }));
    return {
      ...entregables,
      menu: entregables.menu?.map((d) => ({ ...d, comidas: d.comidas.map((c) => ({ ...c, nombre: c.nombre ?? piece(c.receta)?.nombre ?? c.receta, ingredientes: ingredientes(c) })) })) ?? null,
      rutina: entregables.rutina ? { ...entregables.rutina, sesiones: entregables.rutina.sesiones.map((s) => ({ ...s, ejercicios: ejercicios(s) })) } : null,
    };
  }

  function guidesOf(entregables) {
    const collect = (pairs) => {
      const seen = new Map();
      for (const [id, nombre] of pairs) if (id && !seen.has(id)) { const texto = guideFor(id); if (texto) seen.set(id, { nombre, texto }); }
      return [...seen.values()];
    };
    return {
      recetas: collect((entregables.menu ?? []).flatMap((d) => d.comidas.map((c) => [c.receta, c.nombre]))),
      ejercicios: collect((entregables.rutina?.sesiones ?? []).flatMap((s) => (s.ejercicios ?? []).map((e) => [e.id, e.nombre]))),
    };
  }

  function approvedWeek(weekStart) {
    const plan = weekPlanRepository.findByWeekStart(weekStart);
    return plan?.approved_version ? plan : null;
  }

  // La semana y sus 7 días se publican juntos
  function publishWeek(dir, weekStart, allowed) {
    const plan = approvedWeek(weekStart);
    if (!plan) return [];
    const dias = Array.from({ length: 7 }, (_, i) => addDaysIso(weekStart, i));
    let cache = null;
    const data = () => {
      if (cache) return cache;
      const entregables = withDetail(weekPlanRepository.getVersion(plan.id, plan.approved_version)?.deliverables ?? {});
      const porDia = new Map(dias.map((f) => [f, nightSessionService.planForDate(f).approved ?? []]));
      cache = {
        entregables,
        porDia,
        aprobacion: { automatica: plan.approval_origin === 'AUTO', fecha: clock.formatDate(new Date(plan.approved_at)), version: plan.approved_version },
      };
      return cache;
    };
    const escritos = [];
    escritos.push(...publishOnce(dir, `semana:${weekStart}`, 'semana', () => {
      const { entregables, porDia, aprobacion } = data();
      return { desde: weekStart, hasta: dias[6], files: weekDocuments({ weekStart, items: [...porDia.values()].flat(), entregables, aprobacion, allowed, guias: guidesOf(entregables) }) };
    }));
    for (const fecha of dias) {
      escritos.push(...publishOnce(dir, `diario:${fecha}`, 'diario', () => {
        const { entregables, porDia, aprobacion } = data();
        return { desde: fecha, hasta: fecha, files: dayDocuments({ fecha, items: porDia.get(fecha), entregables, aprobacion, allowed }) };
      }));
    }
    return escritos;
  }

  return {
    // Fija la quincena y el mes que corren (y los siguientes el último día), con o sin carpeta de Drive
    freezeDue() {
      const local = localNow();
      const fijados = [];
      for (const { tipo, fecha } of duePeriods(local, getSchedule(), periodViewService.paydays())) {
        const antes = periodViewService.isFrozen(tipo, fecha);
        periodViewService.outlook({ tipo, fecha, congelar: true });
        if (!antes) fijados.push(periodViewService.periodKey(tipo, fecha));
      }
      return { fijados };
    },
    // root: carpeta compartida. Publica lo que ya toca y no se ha publicado.
    publishDue(root) {
      const allowed = allowedFields();
      if (!allowed) return { publicado: false, motivo: 'La salida de planes está apagada (Ajustes → "Qué sale de tu computadora").' };
      if (!allowed.has('agenda.horarios')) return { publicado: false, motivo: 'La política de salida no permite horarios.' };
      const dir = path.join(root, 'NexusLunar', 'planes');
      const local = localNow();
      const escritos = [];
      const actual = weekStartOf(local.date);
      // La semana que corre y la siguiente, en cuanto estén aprobadas
      for (const ws of [actual, addDaysIso(actual, 7)]) escritos.push(...publishWeek(dir, ws, allowed));
      for (const { tipo, fecha } of duePeriods(local, getSchedule(), periodViewService.paydays())) {
        const probe = periodViewService.periodKey(tipo, fecha);
        const row = publishedPlansRepository.find(probe);
        if (row) { escritos.push(...writeFiles(dir, row.files)); continue; }
        const d = periodViewService.document({ tipo, fecha, allowed });
        escritos.push(...publishOnce(dir, d.key, tipo, () => d));
      }
      return { publicado: true, escritos };
    },

    list: () => publishedPlansRepository.list(),
  };
}
