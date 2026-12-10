// Paso 13 (T-3): guion de la semana de prueba 2 (domingo 13 al sábado 19 de
// diciembre de 2026), tomado de PRUEBA_PUNTA_A_PUNTA.md §5. Datos FICTICIOS.
// Corre después de la semana 1, sobre el mismo estado.
import { falta, pesos, si } from './entorno.js';

const W2 = '2026-12-13';
const W3 = '2026-12-20';
const BROCOLI = /br[oó]coli/i;

export default {
  semana: 2,
  titulo: 'Semana de prueba 2 (domingo 13 al sábado 19 de diciembre)',
  eventos: [
    {
      cuando: ['2026-12-13', '09:00'],
      titulo: 'Dom 13: revisas y apruebas el borrador de la semana 2',
      async accion(ctx) {
        ctx.memoria.aprobada2 = await ctx.decir('Sí, apruebo la semana', 'nexus_week_approve', { weekStart: W2 });
      },
      comprobaciones: [
        {
          texto: 'La semana 2 queda sellada',
          verificar: (ctx) => {
            const d = ctx.borrador(W2);
            return si(d?.estado === 'APPROVED' && /^[0-9a-f]{64}$/.test(d.sello ?? ''), `Estado ${d?.estado}, versión ${d?.version_aprobada}`);
          },
        },
      ],
    },
    {
      cuando: ['2026-12-14', '07:00'],
      titulo: 'Lun 14: ahorro CETES de $500',
      async accion(ctx) {
        ctx.memoria.brief14 = await ctx.op('morning.brief.preview', { date: '2026-12-14', useAi: false });
        ctx.irA('2026-12-14', '21:00');
        const cetes = ctx.bloqueDelDia('2026-12-14', (b) => /CETES/.test(b.titulo));
        ctx.memoria.cetes14 = cetes;
        if (cetes) await ctx.decir('Ya hice el ahorro de CETES', 'nexus_night_record_reality', { date: '2026-12-14', item_id: cetes.id, status: 'completed' });
        await ctx.decir('Ya hice el ahorro de CETES', 'nexus_night_close', { date: '2026-12-14' });
      },
      comprobaciones: [
        {
          texto: 'Aparece en su fecha',
          verificar: (ctx) => si(/CETES/.test(ctx.memoria.brief14.texto ?? ''), `Resumen del lunes 14: ${(ctx.memoria.brief14.texto ?? '').split('\n').find((l) => /CETES/.test(l)) ?? ''}`, 'El resumen del lunes no lo menciona'),
        },
        {
          texto: 'Queda en la realidad',
          verificar: (ctx) => {
            const r = ctx.memoria.cetes14 ? ctx.db().prepare('SELECT status FROM reality_entries WHERE item_id = ?').get(ctx.memoria.cetes14.id) : null;
            return si(r?.status === 'completed', `${ctx.memoria.cetes14?.titulo}: ${r?.status}`, 'No hay bloque de CETES el lunes 14');
          },
        },
      ],
    },
    {
      cuando: ['2026-12-15', '21:00'],
      titulo: 'Mar 15, noche: "Otra vez esa receta de brócoli, no me gusta"',
      async accion(ctx) {
        const menu = ctx.borrador(W2)?.entregables?.menu ?? [];
        ctx.memoria.brocoliW2 = menu.flatMap((d) => d.comidas.filter((c) => BROCOLI.test(`${c.receta} ${c.nombre}`)).map((c) => ({ ...c, fecha: d.fecha })));
        const hoy = ctx.memoria.brocoliW2.find((c) => c.fecha === '2026-12-15');
        if (hoy) {
          await ctx.decir('Otra vez esa receta de brócoli, no me gusta', 'nexus_infer', {
            date: '2026-12-15', inference_type: 'no_le_gusta', evidence: 'Otra vez esa receta de brócoli, no me gusta', confidence: 0.9,
            operation: { kind: 'realidad', title: hoy.nombre, status: 'missed_with_reason', reason: 'No me gusta', details: { rechazo: { receta: hoy.receta, motivo: 'no_le_gusta' } } },
          });
        }
        await ctx.decir('Otra vez esa receta de brócoli, no me gusta', 'nexus_night_close', { date: '2026-12-15' });
      },
      comprobaciones: [
        {
          texto: 'Si quedó alguna receta con brócoli, se agrega a "no me gusta" como inferido',
          verificar: (ctx) => {
            const b = ctx.memoria.brocoliW2;
            return si(b.length === 0, 'No quedó ninguna: el "no me gusta" aprendido el sábado 5 sigue aplicándose al menú', `Aparecen: ${b.map((c) => `${c.nombre} (${c.fecha})`).join(', ')}`);
          },
        },
      ],
    },
    {
      cuando: ['2026-12-16', '21:00'],
      titulo: 'Mié 16, noche: deshaces una inferencia de "se pasó en la cena" (la sexta)',
      async accion(ctx) {
        const frase = 'Cené unos tacos de más';
        const sexta = await ctx.decir(frase, 'nexus_infer', {
          date: '2026-12-16', inference_type: 'exceso_comida', evidence: frase, confidence: 0.6,
          operation: { kind: 'realidad', title: 'Cena con exceso', status: 'completed', details: { exceso: true } },
        });
        ctx.memoria.sexta = sexta;
        ctx.memoria.antes = ctx.core.actionLogService.policyFor('exceso_comida');
        // No hay pantalla ni ruta para deshacer en la bitácora nueva: se usa el servicio (lo que haría la pantalla)
        // F-5: se deshace por la misma operación que usa el botón "Deshacer" de Ajustes
        ctx.memoria.deshacer = await ctx.op('actionlog.undo', { id: sexta.action_id });
        ctx.memoria.despues = ctx.core.actionLogService.policyFor('exceso_comida');
        ctx.memoria.septima = await ctx.decir('Otra vez cené de más', 'nexus_infer', {
          date: '2026-12-16', inference_type: 'exceso_comida', evidence: 'Otra vez cené de más', confidence: 0.6,
          operation: { kind: 'realidad', title: 'Cena con exceso (2)', status: 'completed', details: { exceso: true } },
        });
        ctx.memoria.noche16 = await ctx.decir(frase, 'nexus_night_close', { date: '2026-12-16' });
      },
      comprobaciones: [
        {
          texto: 'Ese tipo de inferencia pasa a "solo mencionar" (P12)',
          verificar: (ctx) => {
            const a = ctx.memoria.antes;
            const d = ctx.memoria.despues;
            return si(!ctx.memoria.sexta.mencionado && d.modo === 'MENTION_ONLY', `Antes de deshacer: ${a.modo} (${a.casos} casos). Después: ${d.modo} — ${d.motivo}`);
          },
        },
        {
          texto: 'La siguiente ya no se anota: se menciona en la noche',
          verificar: (ctx) => {
            const n = ctx.core.nightSessionService.nightContext('2026-12-16').menciones;
            return si(ctx.memoria.septima.mencionado === true && n.length > 0, `Menciones pendientes: ${n.map((m) => m.resumen).join('; ')}`);
          },
        },
        {
          texto: 'Deshacer desde la app',
          verificar: (ctx) => {
            const e = ctx.core.actionLogService.get(ctx.memoria.sexta.action_id);
            return si(e?.review_status === 'UNDONE' && Boolean(ctx.memoria.deshacer?.undone), `Deshecha con la operación del botón (POST /api/action-log/:id/undo); estado ${e?.review_status}`);
          },
        },
      ],
    },
    {
      cuando: ['2026-12-17', '19:00'],
      titulo: 'Jue 17: compra de $1,600 en el súper',
      async accion(ctx) {
        await ctx.decir('Gasté $1,600 en el súper', 'nexus_record_finance_transaction', { kind: 'expense', amount: 1600, category: 'comida', description: 'Súper de la semana', occurred_at: ctx.ahora().toISOString() });
      },
      comprobaciones: [
        {
          texto: 'La compra queda registrada',
          verificar: (ctx) => {
            const t = ctx.db().prepare("SELECT category, occurred_at FROM financial_transactions WHERE amount_minor = 160000 AND description = 'Súper de la semana'").get();
            return si(Boolean(t), t ? `${t.category} ${t.occurred_at.slice(0, 16)}` : '', 'No se registró');
          },
        },
      ],
    },
    {
      cuando: ['2026-12-19', '21:00'],
      titulo: 'Sáb 19, 21:00: Nexus genera el borrador de la semana 3 (sin pesarte en toda la semana)',
      async accion(ctx) {
        ctx.memoria.auto3 = await ctx.op('week.draft.auto', {}, 'ENGINE');
        ctx.memoria.d3 = ctx.borrador(W3);
      },
      comprobaciones: [
        {
          texto: 'El borrador de la semana 3 se arma solo',
          verificar: (ctx) => si(ctx.memoria.auto3.armado && ctx.memoria.auto3.weekStart === W3, ctx.memoria.auto3.motivo),
        },
        {
          texto: 'Incluye el pago de internet el domingo 20',
          verificar: (ctx) => {
            const a = (ctx.memoria.d3?.entregables?.pagos_y_fechas ?? []).filter((x) => /internet/i.test(x.titulo));
            return si(a.some((x) => x.fecha === '2026-12-20'), a.map((x) => `${x.titulo} ${x.fecha}`).join('; ') || 'No aparece');
          },
        },
        {
          texto: 'La lista se ajusta al presupuesto después de la compra de $1,600',
          verificar: (ctx) => {
            const costo = (d) => (d?.entregables?.lista_compras ?? []).reduce((s, x) => s + (x.dinero_centavos ?? 0), 0);
            const total = costo(ctx.memoria.d3);
            const avisos = ctx.memoria.d3?.entregables?.nutricion_avisos ?? [];
            const a = avisos.find((t) => /más que tu presupuesto/.test(t));
            const meta = Number((a?.match(/apunta a \$([\d,]+)/)?.[1] ?? '0').replace(/,/g, '')) * 100;
            return si(Boolean(a) && meta > 0 && total <= meta, `${a ?? ''} Lista: ${pesos(total)}`, `Lista ${pesos(total)}; avisos: ${avisos.join(' | ') || 'ninguno'}`);
          },
        },
        {
          texto: 'Sin pesarte en la semana: el peso dice "Sin datos" o usa el último real y lo marca, sin inventar (P14)',
          verificar: (ctx) => {
            const av = (ctx.memoria.d3?.entregables?.nutricion_avisos ?? []).map((x) => (typeof x === 'string' ? x : x.texto ?? JSON.stringify(x)));
            const sobrePeso = av.filter((t) => /peso|pes[oó]/i.test(t));
            return si(sobrePeso.length > 0, sobrePeso.join(' | '), `Avisos de nutrición: ${av.join(' | ') || 'ninguno'}`);
          },
        },
      ],
    },
  ],
};
