// Resumen matutino (paso 10, F1.11; R-13; decisiones M-1 a M-5).
// Junta el plan del día ya ajustado, pagos y fechas, la carga de la semana y
// lo pendiente de anoche. La plantilla siempre existe; la IA solo redacta y
// su texto se revisa (M-2). Se guarda en el registro del día (M-3).

import { createHash } from 'node:crypto';
import { ERROR_CODES, NexusError } from '../../shared/errors.js';
import { buildMorningBrief, checkRedaction, redactionPrompt } from '../../domain/planning/morning-brief.js';
import { activeMolestias, addDaysIso } from '../../domain/planning/night-rules.js';

function weekStartOf(date) {
  const [y, m, d] = date.split('-').map(Number);
  const wd = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return addDaysIso(date, -wd); // la semana va de domingo a sábado
}

export function createMorningBriefService({
  nightSessionService,
  nightRepository,
  datedActionsService = null,
  weekSignalsService = null,
  weekPlanRepository = null,
  ollamaRuntimeService = null,
  actionLogService,
  clock = null,
}) {
  const nowIso = () => (clock ? clock.nowIso() : new Date().toISOString());

  function compute(date) {
    const weekStart = weekStartOf(date);
    const { items } = nightSessionService.planForDate(date);
    const acciones = datedActionsService ? datedActionsService.planWeek(weekStart).acciones : [];
    const carga = weekSignalsService ? weekSignalsService.loadForWeek(weekStart) : null;
    const yesterday = addDaysIso(date, -1);
    // O-45: solo las molestias que siguen (las que la noche marcó "ya no" se van)
    const molestias = activeMolestias([nightRepository.findCheckin(yesterday), nightRepository.findCheckin(date)].filter(Boolean));
    const anoche = nightSessionService.nightContext(yesterday);
    const titles = new Map(anoche.bloques.map((b) => [b.id, b.titulo]));
    // Bloque C: al día siguiente de una aprobación automática, se avisa
    const plan = weekPlanRepository?.findByWeekStart(weekStart);
    const automatica = plan?.approval_origin === 'AUTO' && clock && [date, addDaysIso(date, -1)].includes(clock.formatDate(new Date(plan.approved_at)));
    return buildMorningBrief({
      aprobacion_automatica: automatica ? weekStart : null,
      date,
      items,
      acciones,
      carga,
      molestias,
      // H-25: el sueño de anoche se registra en el día de hoy
      sueno: { horas: nightRepository.findCheckin(date)?.sleep_hours ?? null, umbral: nightSessionService.rules?.().sueno_sugerir_h ?? 6 },
      pendientes: {
        sin_registrar: anoche.sin_registrar.map((id) => titles.get(id) ?? id),
        inferencias_sin_revisar: anoche.inferencias_sin_revisar.length,
      },
    });
  }

  async function redact(facts, texto) {
    const cfg = ollamaRuntimeService?.getConfig ? ollamaRuntimeService.getConfig() : null;
    if (!cfg?.endpoint) return { modo: 'plantilla', motivo: 'Sin IA configurada.' };
    try {
      const out = await ollamaRuntimeService.generateJson({ prompt: redactionPrompt(facts, texto), timeoutMs: 60000 });
      const aiText = typeof out?.texto === 'string' ? out.texto : null;
      const check = checkRedaction(texto, aiText);
      if (!check.ok) {
        const detalle = [check.faltan.length ? `faltan ${check.faltan.join(', ')}` : '', check.sobran.length ? `sobran ${check.sobran.join(', ')}` : ''].filter(Boolean).join('; ');
        return { modo: 'plantilla', motivo: `La IA cambió cifras u horas (${detalle || 'texto vacío'}); se usa la plantilla.` };
      }
      return { modo: 'ia', texto_ia: aiText };
    } catch (err) {
      return { modo: 'plantilla', motivo: `La IA no respondió (${err?.message ?? err}).` };
    }
  }

  return {
    async morningBrief(date, { useAi = true, store = false } = {}) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date ?? ''))) {
        throw new NexusError(ERROR_CODES.VALIDATION_ERROR, 'La fecha debe tener formato AAAA-MM-DD.', { field: 'date' });
      }
      const { facts, texto } = compute(date);
      const hash = createHash('sha256').update(JSON.stringify(facts)).digest('hex').slice(0, 16);

      // M-3: si ya se guardó con estos mismos datos, se devuelve lo guardado
      const saved = nightRepository.findCheckin(date)?.morning_brief_json;
      if (saved) {
        try {
          const prev = JSON.parse(saved);
          if (prev.hash === hash) return { ...prev, desde_guardado: true };
        } catch {
          // guardado ilegible: se recalcula
        }
      }

      const redaccion = useAi ? await redact(facts, texto) : { modo: 'plantilla', motivo: 'IA no solicitada.' };
      const brief = {
        fecha: date,
        hash,
        generado_en: nowIso(),
        datos: facts,
        plantilla: texto,
        modo: redaccion.modo,
        texto: redaccion.modo === 'ia' ? redaccion.texto_ia : texto,
        motivo_plantilla: redaccion.motivo ?? null,
      };
      if (store) {
        actionLogService.record({
          origin: 'ENGINE',
          operation_type: 'morning.brief',
          entity_type: 'daily_checkin',
          entity_id: date,
          summary: `Resumen matutino del ${date} (${brief.modo})`,
        }, () => {
          const current = nightRepository.findCheckin(date);
          nightRepository.upsertCheckin({ ...(current ?? { date, origin: 'ENGINE' }), date, morning_brief_json: JSON.stringify(brief), updated_at: nowIso() });
        });
      }
      return { ...brief, desde_guardado: false };
    },
  };
}
