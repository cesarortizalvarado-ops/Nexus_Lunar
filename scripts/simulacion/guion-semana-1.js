// Paso 13 (T-3): guion de la semana de prueba 1 (domingo 6 al sábado 12 de
// diciembre de 2026), tomado de PRUEBA_PUNTA_A_PUNTA.md §5. Datos FICTICIOS.
import { falta, minutos, pesos, si } from './entorno.js';

const W1 = '2026-12-06';
const W2 = '2026-12-13';
const SIN_GUSTO = /br[oó]coli|at[uú]n/i;

function recetasDelMenu(d) {
  return (d?.entregables?.menu ?? []).flatMap((dia) => dia.comidas ?? []);
}

export default {
  semana: 1,
  titulo: 'Semana de prueba 1 (domingo 6 al sábado 12 de diciembre)',
  eventos: [
    {
      cuando: ['2026-12-05', '20:45'],
      titulo: 'Sáb 5, noche: cierras el día (sesión nocturna)',
      async accion(ctx) {
        ctx.memoria.noche5 = await ctx.op('night.close', { date: '2026-12-05' });
      },
      comprobaciones: [
        {
          texto: 'La noche aprende que no te gusta el pollo con brócoli cocido (P7, 3 rechazos en la historia)',
          verificar: (ctx) => {
            const g = ctx.memoria.noche5.gustos_aprendidos ?? [];
            return si(g.some((x) => x.receta === 'receta.pollo_brocoli_cocido'), `Aprendido: ${g.map((x) => x.receta).join(', ')}`, 'No aprendió el rechazo');
          },
        },
      ],
    },
    {
      cuando: ['2026-12-05', '21:00'],
      titulo: 'Sáb 5, 21:00: Nexus genera el borrador solo',
      async accion(ctx) {
        ctx.memoria.auto1 = await ctx.op('week.draft.auto', {}, 'ENGINE');
        ctx.memoria.d1 = ctx.borrador(W1);
      },
      comprobaciones: [
        {
          texto: 'El borrador se arma solo a las 21:00 del sábado (T-6)',
          verificar: (ctx) => si(ctx.memoria.auto1.armado && ctx.memoria.auto1.weekStart === W1, ctx.memoria.auto1.motivo),
        },
        {
          texto: 'Hay 5 comidas × 7 días',
          verificar: (ctx) => {
            const menu = ctx.memoria.d1.entregables.menu ?? [];
            const cuenta = menu.map((d) => d.comidas.length);
            return si(menu.length === 7 && cuenta.every((n) => n === 5), `Comidas por día: ${cuenta.join(', ')}`);
          },
        },
        {
          texto: 'Rutina de torso y pierna 4 días, por la tarde (P2, P13)',
          verificar: (ctx) => {
            const ej = ctx.bloquesReales(ctx.memoria.d1).filter((b) => b.kind === 'exercise');
            const txt = ej.map((b) => `${b.title} ${b.starts_at.slice(5, 16)}`).join('; ');
            return si(ej.length === 4 && ej.every((b) => b.starts_at.slice(11, 16) >= '12:00'), txt);
          },
        },
        {
          texto: 'Bloques de "Mezcla" de 96 min (P3; K-4 redondea al bloque de 30 min)',
          verificar: (ctx) => {
            const m = ctx.bloquesReales(ctx.memoria.d1).filter((b) => b.title.startsWith('Mezcla'));
            const mins = m.map(minutos);
            return si(m.length > 0 && mins.every((x) => x >= 96), `Sesiones: ${mins.join(', ')} min (60 planeados × 1.6 = 96 → bloque de ${Math.ceil(96 / 30) * 30})`, `Sesiones: ${mins.join(', ') || 'ninguna'}`);
          },
        },
        {
          texto: 'Lectura en fin de semana (P11; K-5: Nexus lo sugiere, no lo cambia solo)',
          verificar: (ctx) => {
            const txt = JSON.stringify(ctx.memoria.d1.entregables.aprendizaje ?? {});
            const sug = /fin de semana/i.test(txt);
            return si(sug, 'El borrador sugiere: "¿Lectura solo en fin de semana?"; la lectura diaria sigue hasta que decidas', 'Sin sugerencia de lectura en fin de semana');
          },
        },
        {
          texto: 'Ahorro CETES el lunes',
          verificar: (ctx) => {
            const a = (ctx.memoria.d1.entregables.pagos_y_fechas ?? []).find((x) => /CETES/.test(x.titulo));
            return si(a?.fecha === '2026-12-07', a ? `${a.titulo} el ${a.fecha}` : 'No aparece');
          },
        },
        {
          texto: 'Lista de compras ≤ $1,200',
          verificar: (ctx) => {
            const lista = ctx.memoria.d1.entregables.lista_compras ?? [];
            const sinPrecio = lista.filter((x) => x.dinero_centavos == null).map((x) => x.nombre);
            const total = lista.reduce((s, x) => s + (x.dinero_centavos ?? 0), 0);
            // Trampa sembrada: la proteína en polvo no tiene precio; debe avisarse, no inventarse
            const ev = `Total conocido ${pesos(total)} en ${lista.length} alimentos${sinPrecio.length ? `; sin precio (se avisa como "Sin datos"): ${sinPrecio.join(', ')}` : ''}`;
            return si(total <= 120000, ev);
          },
        },
        {
          texto: 'Ninguna receta con brócoli cocido ni atún (P7)',
          verificar: (ctx) => {
            const malas = recetasDelMenu(ctx.memoria.d1).filter((c) => SIN_GUSTO.test(`${c.receta} ${c.nombre}`));
            return si(malas.length === 0, 'Ninguna en el menú', `Aparecen: ${[...new Set(malas.map((c) => c.nombre))].join(', ')}`);
          },
        },
        {
          texto: 'Ninguna receta más de 3 veces en la semana',
          verificar: (ctx) => {
            const cuenta = {};
            for (const c of recetasDelMenu(ctx.memoria.d1)) cuenta[c.nombre] = (cuenta[c.nombre] ?? 0) + 1;
            const mas = Object.entries(cuenta).filter(([, n]) => n > 3);
            const max = Math.max(...Object.values(cuenta));
            return si(mas.length === 0, `Máximo ${max} veces`, `Se repiten: ${mas.map(([k, n]) => `${k} (${n})`).join(', ')}`);
          },
        },
      ],
    },
    {
      cuando: ['2026-12-06', '09:00'],
      titulo: 'Dom 6: "mueve la lectura del martes a las 21:00", luego apruebas',
      async accion(ctx) {
        const lect = ctx.bloquesReales(ctx.borrador(W1)).find((b) => b.title === 'Lectura' && b.starts_at.startsWith('2026-12-08'));
        ctx.memoria.v2 = await ctx.decir('mueve la lectura del martes a las 21:00', 'nexus_week_draft_edit', { weekStart: W1, action: 'move', item_id: lect.id, start: '21:00' });
        ctx.memoria.aprobada1 = await ctx.decir('Sí, apruebo la semana', 'nexus_week_approve', { weekStart: W1 });
        ctx.memoria.editarSellada = await ctx.intentar('week.draft.move', { weekStart: W1, item_id: lect.id, start: '20:00' });
      },
      comprobaciones: [
        {
          texto: 'Se crea una versión nueva del borrador',
          verificar: (ctx) => si(ctx.memoria.v2.version === 2, `Versión ${ctx.memoria.v2.version}: ${ctx.memoria.v2.cambio}`),
        },
        {
          texto: 'Al aprobar se sella con hash',
          verificar: (ctx) => {
            const d = ctx.borrador(W1);
            const v = ctx.core.weekDraftService.verifySeal(W1);
            return si(d.estado === 'APPROVED' && /^[0-9a-f]{64}$/.test(d.sello ?? '') && v.valido !== false, `Estado ${d.estado}, sello ${String(d.sello).slice(0, 12)}…, verificación: ${JSON.stringify(v).slice(0, 80)}`);
          },
        },
        {
          texto: 'El plan aprobado ya no cambia',
          verificar: (ctx) => si(ctx.memoria.editarSellada.success === false, `Editar después del sello: rechazado (${ctx.memoria.editarSellada.errors?.[0]?.description ?? ctx.memoria.editarSellada.errors?.[0]?.code})`, 'Se pudo editar la semana sellada'),
        },
      ],
    },
    {
      cuando: ['2026-12-06', '10:00'],
      titulo: 'Dom 6: cocina por lotes',
      async accion() {},
      comprobaciones: [
        {
          texto: 'Aparece en la agenda con sus minutos sumados desde las recetas',
          verificar: (ctx) => {
            const b = ctx.bloquesReales(ctx.borrador(W1)).find((x) => x.kind === 'meal_prep');
            if (!b) return si(false, '', 'No hay bloque de cocina');
            const suma = (b.details?.recetas ?? []).reduce((s, r) => s + (r.minutos_activo ?? 0), 0);
            return si(suma === b.details.minutos_activo && minutos(b) >= suma, `${b.title} ${b.starts_at.slice(11, 16)}: ${b.details.minutos_activo} min activos (suma de ${b.details.recetas.length} recetas) en un bloque de ${minutos(b)} min`);
          },
        },
      ],
    },
    {
      cuando: ['2026-12-07', '21:00'],
      titulo: 'Lun 7, noche: "Entrené completo y comí todo"',
      async accion(ctx) {
        const ej = ctx.bloqueDelDia('2026-12-07', (b) => b.tipo === 'exercise');
        ctx.memoria.ejLunes = ej;
        await ctx.decir('Entrené completo y comí todo', 'nexus_night_record_reality', { date: '2026-12-07', item_id: ej.id, status: 'completed' });
        ctx.memoria.comidas7 = await ctx.decir('Entrené completo y comí todo', 'nexus_night_record_meals', { date: '2026-12-07', todas: 'comi' });
        ctx.memoria.noche7 = await ctx.decir('Entrené completo y comí todo', 'nexus_night_close', { date: '2026-12-07' });
      },
      comprobaciones: [
        {
          texto: 'La realidad registra lo cumplido y la bitácora marca el origen USER_REQUEST',
          verificar: (ctx) => {
            const r = ctx.db().prepare('SELECT status, origin FROM reality_entries WHERE item_id = ?').get(ctx.memoria.ejLunes.id);
            const log = ctx.core.actionLogService.list({ from: '2000-01-01', limit: 1000 }).find((e) => e.entity_type === 'reality_entry' && e.operation_type === 'reality.record');
            return si(r?.status === 'completed' && log?.origin === 'USER_REQUEST', `${ctx.memoria.ejLunes.titulo}: ${r?.status}; bitácora: ${log?.origin}`);
          },
        },
        {
          texto: '"Comí todo" queda registrado contra el menú del día',
          verificar: (ctx) => {
            const c = ctx.core.nightSessionService.mealsOfDay('2026-12-07');
            const log = ctx.core.actionLogService.list({ from: '2000-01-01', limit: 1000 }).filter((e) => e.operation_type === 'meal.record');
            return si(c.length === 5 && c.every((m) => m.real?.estado === 'comi') && log.every((e) => e.origin === 'USER_REQUEST'), `${c.filter((m) => m.real?.estado === 'comi').length} de ${c.length} comidas del menú como "comí"; bitácora: ${[...new Set(log.map((e) => e.origin))].join(', ')}`);
          },
        },
      ],
    },
    {
      cuando: ['2026-12-08', '21:00'],
      titulo: 'Mar 8, noche: "No fui al gym, me dolió la rodilla"',
      async accion(ctx) {
        const frase = 'No fui al gym, me dolió la rodilla';
        const ej = ctx.bloqueDelDia('2026-12-08', (b) => b.tipo === 'exercise');
        ctx.memoria.ejMartes = ej;
        await ctx.decir(frase, 'nexus_night_record_reality', { date: '2026-12-08', item_id: ej.id, status: 'missed_with_reason', reason: 'Me dolió la rodilla' });
        await ctx.decir(frase, 'nexus_infer', {
          date: '2026-12-08', inference_type: 'molestia_fisica', evidence: frase, confidence: 0.8,
          operation: { kind: 'molestia', zona: 'rodilla', intensidad: 'media' },
        });
        ctx.memoria.noche8 = await ctx.decir(frase, 'nexus_night_close', { date: '2026-12-08' });
      },
      comprobaciones: [
        {
          texto: 'Ejercicio marcado como no hecho, con motivo',
          verificar: (ctx) => {
            const r = ctx.db().prepare('SELECT status, reason FROM reality_entries WHERE item_id = ?').get(ctx.memoria.ejMartes.id);
            return si(r?.status === 'missed_with_reason' && /rodilla/.test(r.reason ?? ''), `${ctx.memoria.ejMartes.titulo}: ${r?.status} (${r?.reason})`);
          },
        },
        {
          texto: 'Nota de salud inferida',
          verificar: (ctx) => {
            const e = ctx.core.actionLogService.list({ inferredOnly: true, from: '2000-01-01', limit: 1000 }).find((x) => x.operation_type === 'checkin.molestia');
            return si(e?.origin === 'INFERRED_LLM' && e.inference_type === 'molestia_fisica', e ? `${e.summary} — ${e.origin}, ${e.inference_type}` : 'No hay molestia inferida');
          },
        },
        {
          texto: 'La siguiente sesión que carga la rodilla cambia a una rutina sin rodilla',
          verificar: (ctx) => {
            const adjs = ctx.db().prepare("SELECT target_item_id, change_type, reason FROM day_adjustments WHERE change_type = 'REPLACE'").all();
            const proximas = ctx.bloquesReales(ctx.borrador(W1)).filter((b) => b.kind === 'exercise' && b.starts_at > '2026-12-08T23:59');
            const ev = `Próximas sesiones: ${proximas.map((b) => `${b.title} ${b.starts_at.slice(5, 10)}`).join(', ')}. Ajustes REPLACE: ${adjs.map((a) => a.reason).join(' | ') || 'ninguno'}`;
            return si(adjs.length > 0, ev, `${ev}. La regla solo mira el día siguiente (miércoles 9, sin ejercicio)`);
          },
        },
      ],
    },
    {
      cuando: ['2026-12-09', '07:00'],
      titulo: 'Mié 9, mañana: resumen matutino',
      async accion(ctx) {
        ctx.memoria.brief9 = await ctx.op('morning.brief.preview', { date: '2026-12-09', useAi: false });
      },
      comprobaciones: [
        {
          texto: 'Muestra la rutina sin rodilla y el motivo',
          verificar: (ctx) => {
            const t = ctx.memoria.brief9.texto ?? JSON.stringify(ctx.memoria.brief9);
            return si(/rodilla/i.test(t), 'El resumen menciona la rodilla', `El resumen no menciona la rodilla (el miércoles no tiene ejercicio). Inicio: "${String(t).slice(0, 140)}…"`);
          },
        },
        {
          texto: 'Sin Ollama: las mismas cifras en formato de plantilla',
          verificar: (ctx) => si(ctx.memoria.brief9.modo === 'plantilla' && ctx.memoria.brief9.texto === ctx.memoria.brief9.plantilla, `Modo: ${ctx.memoria.brief9.modo} (${ctx.memoria.brief9.motivo_plantilla})`),
        },
      ],
    },
    {
      cuando: ['2026-12-09', '21:30'],
      titulo: 'Mié 9, noche: "Cené fuera unos tacos y gasté $280"',
      async accion(ctx) {
        const frase = 'Cené fuera unos tacos y gasté $280';
        ctx.memoria.gasto9 = await ctx.decir(frase, 'nexus_record_finance_transaction', { kind: 'expense', amount: 280, category: 'comida', description: 'Cena fuera: tacos', occurred_at: ctx.ahora().toISOString() });
        ctx.memoria.cena9 = await ctx.decir(frase, 'nexus_night_record_reality', { date: '2026-12-09', title: 'Cena fuera: tacos', status: 'completed', details: { comida_fuera: true, costo: 280 } });
        await ctx.decir(frase, 'nexus_night_record_meals', { date: '2026-12-09', todas: 'comi', comidas: [{ momento: 'cena', estado: 'cambie', descripcion: 'tacos' }] });
        ctx.memoria.comido9 = ctx.core.nightSessionService.realDay('2026-12-09');
        await ctx.decir(frase, 'nexus_night_close', { date: '2026-12-09' });
      },
      comprobaciones: [
        {
          texto: 'Gasto registrado',
          verificar: (ctx) => {
            const t = ctx.db().prepare("SELECT transaction_type, category, description, occurred_at FROM financial_transactions WHERE amount_minor = 28000 AND description LIKE '%tacos%'").get();
            return si(Boolean(t), t ? `${t.transaction_type} ${t.category}: ${t.description} (${t.occurred_at.slice(0, 16)})` : '', 'No se registró el gasto');
          },
        },
        {
          texto: 'Comida real registrada',
          verificar: (ctx) => si(Boolean(ctx.memoria.cena9?.reality_id), `Fuera de plan: ${ctx.memoria.cena9?.reality_id ?? 'no'}`),
        },
        {
          texto: 'El libro de cantidades del día recalcula la energía',
          verificar: (ctx) => {
            // C-3: los tacos no traen cifra → el día queda "sin datos" en energía, nunca inventado
            const d = ctx.memoria.comido9;
            const tacos = d.sin_datos.some((x) => /tacos|Cena fuera/i.test(x.de));
            return si(d.comidas_registradas === 5 && d.libro.energia_kcal.estado === 'sin_datos' && tacos, `5 comidas registradas; energía "sin datos" por: ${d.sin_datos.map((x) => x.de).join(', ')} (no se inventa la cifra)`);
          },
        },
      ],
    },
    {
      cuando: ['2026-12-10', '21:00'],
      titulo: 'Jue 10, noche: "La mezcla me tomó 2 horas"',
      async accion(ctx) {
        const frase = 'La mezcla me tomó 2 horas';
        const m = ctx.bloqueDelDia('2026-12-06', (b) => b.titulo.startsWith('Mezcla'));
        ctx.memoria.mezcla = m;
        await ctx.decir(frase, 'nexus_night_record_reality', { date: '2026-12-06', item_id: m.id, status: 'completed', actual_minutes: 120 });
        await ctx.decir(frase, 'nexus_night_close', { date: '2026-12-10' });
      },
      comprobaciones: [
        {
          texto: 'Realidad de 120 min',
          verificar: (ctx) => {
            const r = ctx.db().prepare('SELECT actual_minutes FROM reality_entries WHERE item_id = ?').get(ctx.memoria.mezcla.id);
            return si(r?.actual_minutes === 120, `${ctx.memoria.mezcla.titulo}: ${r?.actual_minutes} min`);
          },
        },
      ],
    },
    {
      cuando: ['2026-12-11', '07:00'],
      titulo: 'Vie 11, mañana: peso 78.9 kg; durmió 5.2 h',
      async accion(ctx) {
        const frase = 'Pesé 78.9 kg y dormí 5.2 horas';
        await ctx.decir(frase, 'nexus_update_weight', { currentWeightKg: 78.9 });
        await ctx.decir(frase, 'nexus_night_record_checkin', { date: '2026-12-11', sleep_hours: 5.2, body_weight_kg: 78.9 });
        ctx.memoria.ajustesAntes11 = ctx.db().prepare('SELECT COUNT(*) AS n FROM day_adjustments').get().n;
        ctx.memoria.brief11 = await ctx.op('morning.brief.preview', { date: '2026-12-11', useAi: false });
      },
      comprobaciones: [
        {
          texto: 'El resumen menciona el mal sueño y sugiere bajar la intensidad',
          verificar: (ctx) => {
            const t = ctx.memoria.brief11.texto ?? JSON.stringify(ctx.memoria.brief11);
            return si(/dorm|sueño/i.test(t) && /intensidad|suave|ligero|menos/i.test(t), 'Menciona el sueño y sugiere', `No menciona el sueño de hoy ni sugiere bajar la intensidad. Inicio: "${String(t).slice(0, 140)}…"`);
          },
        },
        {
          texto: 'No cambia el plan por su cuenta',
          verificar: (ctx) => {
            const n = ctx.db().prepare('SELECT COUNT(*) AS n FROM day_adjustments').get().n;
            return si(n === ctx.memoria.ajustesAntes11, `Ajustes antes y después del resumen: ${ctx.memoria.ajustesAntes11} → ${n}`);
          },
        },
      ],
    },
    {
      cuando: ['2026-12-12', '20:30'],
      titulo: 'Sáb 12: festejo, +1,000 kcal',
      async accion(ctx) {
        const frase = 'Hoy fue el festejo, comí como 1,000 kcal de más';
        await ctx.decir(frase, 'nexus_night_record_meals', { date: '2026-12-12', todas: 'comi' });
        await ctx.decir(frase, 'nexus_night_record_reality', { date: '2026-12-12', title: 'Festejo', status: 'completed', details: { kcal_extra: 1000 } });
        ctx.memoria.noche12 = await ctx.decir(frase, 'nexus_night_close', { date: '2026-12-12' });
      },
      comprobaciones: [
        {
          texto: 'El día queda fuera de tolerancia y se revisa el total semanal (D-3)',
          verificar: (ctx) => {
            const n = ctx.memoria.noche12 ?? {};
            const dia = n.comido_hoy?.libro?.energia_kcal;
            const sem = n.semana_comida;
            return si(dia?.estado === 'sobra' && sem?.dias_fuera_de_tolerancia.includes('2026-12-12') && /No se recortan/.test(sem.texto), `Día: ${dia?.valor} kcal de ${dia?.meta} (${dia?.diferencia_pct} %). ${sem?.texto}`);
          },
        },
      ],
    },
    {
      cuando: ['2026-12-12', '21:00'],
      titulo: 'Sáb 12, 21:00: Nexus genera el borrador de la semana 2',
      async accion(ctx) {
        ctx.memoria.auto2 = await ctx.op('week.draft.auto', {}, 'ENGINE');
        ctx.memoria.d2 = ctx.borrador(W2);
      },
      comprobaciones: [
        {
          texto: 'El borrador de la semana 2 se arma solo',
          verificar: (ctx) => si(ctx.memoria.auto2.armado && ctx.memoria.auto2.weekStart === W2, ctx.memoria.auto2.motivo),
        },
        {
          texto: 'Considera la rodilla (ejercicios sin rodilla o con menos carga)',
          verificar: (ctx) => {
            const r = ctx.memoria.d2?.entregables?.rutina ?? {};
            const txt = JSON.stringify(r);
            return si(/rodilla/i.test(txt), `Rutina: ${r.rutina_semanal}; ${(r.avisos ?? []).join(' ') || 'sin avisos'}`, `Rutina ${r.rutina_semanal} sin rastro de la rodilla (la molestia fue el martes 8)`);
          },
        },
        {
          texto: 'Considera el multiplicador de "Mezcla"',
          verificar: (ctx) => {
            const m = ctx.bloquesReales(ctx.memoria.d2).filter((b) => b.title.startsWith('Mezcla'));
            return si(m.length > 0 && m.every((b) => minutos(b) >= 96), `Sesiones de Mezcla: ${m.map(minutos).join(', ')} min`);
          },
        },
        {
          texto: 'Considera el gasto de la semana',
          verificar: (ctx) => {
            const avisos = ctx.memoria.d2?.entregables?.nutricion_avisos ?? [];
            const a = avisos.find((t) => /La semana pasada gastaste/.test(t));
            return si(Boolean(a), a ?? '', `Avisos: ${avisos.join(' | ') || 'ninguno'}`);
          },
        },
      ],
    },
  ],
};
