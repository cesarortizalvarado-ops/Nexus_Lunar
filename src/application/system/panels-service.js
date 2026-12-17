// Paneles de los bocetos: cada uno se calcula una sola vez aquí, solo con datos que ya existen en
// Nexus (lectura pura, no escribe). La pantalla y la IA leen las mismas cifras.
//   dinero · cuidado · fiscal · desperdicio · ayuda · aciertos · proyectos_quincena

import { addDays, formatDateInTimeZone } from '../../shared/clock.js';
import { periodBounds, DEFAULT_PAYDAYS } from '../../domain/planning/periods.js';
import { ERROR_CODES, NexusError } from '../../shared/errors.js';

const r2 = (n) => Math.round(n * 100) / 100;
// Último día real del mes (febrero, meses de 30 días…)
const ultimoDia = (mes) => { const d = new Date(Date.UTC(Number(mes.slice(0, 4)), Number(mes.slice(5, 7)), 0)); return d.toISOString().slice(0, 10); };
const media = (xs) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null);

// Gastos que suelen poder deducirse en la declaración anual de una persona física.
// Orientación general por categoría; las reglas cambian: se confirma con el contador.
export const DEDUCIBLES = Object.freeze({
  salud: { rubro: 'Honorarios médicos, dentales y hospitalarios', categorias: ['salud', 'medico', 'médico', 'dentista', 'hospital', 'consulta'] },
  educacion: { rubro: 'Colegiaturas (según el nivel educativo)', categorias: ['educacion', 'educación', 'colegiatura', 'escuela'] },
  seguros: { rubro: 'Primas de seguros de gastos médicos', categorias: ['seguros', 'seguro', 'poliza', 'póliza'] },
  donativos: { rubro: 'Donativos a organizaciones autorizadas', categorias: ['donativos', 'donativo'] },
  hipoteca: { rubro: 'Intereses reales de crédito hipotecario', categorias: ['hipoteca', 'intereses_hipotecarios'] },
  retiro: { rubro: 'Aportaciones voluntarias de retiro', categorias: ['retiro', 'afore'] },
  transporte_escolar: { rubro: 'Transporte escolar obligatorio', categorias: ['transporte_escolar'] },
});

export const GUIA_REGIMENES = Object.freeze([
  { regimen: 'Sueldos y salarios', que_guardar: ['Constancia anual de sueldos', 'Facturas de gastos médicos, colegiaturas y seguros', 'Comprobantes de donativos y de aportaciones de retiro'] },
  { regimen: 'Servicios profesionales o actividad empresarial', que_guardar: ['Facturas emitidas y recibidas del negocio', 'Declaraciones y pagos provisionales', 'Los mismos comprobantes personales de la declaración anual'] },
  { regimen: 'RESICO (persona física)', que_guardar: ['Facturas emitidas (el impuesto se calcula sobre ingresos cobrados)', 'Declaraciones mensuales', 'Comprobantes personales si presentas declaración anual'] },
]);
const AVISO_FISCAL = 'Es orientación general, no asesoría fiscal. Las reglas cambian: confírmalo con tu contador.';

export function createPanelsService({ persistenceService, financialAccountService, periodViewService = null, clock }) {
  const db = () => persistenceService.getReadDatabase();
  const tz = () => clock.timezone ?? 'UTC';
  const hoy = (fecha) => fecha || clock.todayDate();
  const fechaLocal = (iso) => formatDateInTimeZone(iso, tz());

  // Movimientos publicados entre dos fechas locales (se pide un día de más por lado y se corta por fecha local)
  function movimientos(desde, hasta) {
    const rows = db().prepare("SELECT t.transaction_type AS tipo, t.amount_minor AS monto, t.occurred_at, t.category AS categoria, t.description AS descripcion, a.spendable AS gastable FROM financial_transactions t JOIN financial_accounts a ON a.id = t.account_id WHERE t.status = 'POSTED' AND t.currency = 'MXN' AND t.occurred_at >= ? AND t.occurred_at <= ? ORDER BY t.occurred_at")
      .all(addDays(desde, -1), `${addDays(hasta, 1)}T23:59:59.999Z`);
    return rows.map((r) => ({ ...r, fecha: fechaLocal(r.occurred_at), monto: r.monto / 100 })).filter((r) => r.fecha >= desde && r.fecha <= hasta);
  }

  function dinero(fecha) {
    const d = hoy(fecha);
    const mes = d.slice(0, 7);
    const del = movimientos(`${mes}-01`, ultimoDia(mes));
    // Lo que entra o sale de una cuenta de ahorro o inversión no es ingreso ni gasto: es ahorro
    const ingreso = r2(del.filter((m) => m.tipo === 'INCOME' && m.gastable).reduce((s, m) => s + m.monto, 0));
    const gasto = r2(del.filter((m) => m.tipo === 'EXPENSE' && m.gastable).reduce((s, m) => s + m.monto, 0));
    const aportado = r2(del.filter((m) => m.tipo === 'INCOME' && !m.gastable).reduce((s, m) => s + m.monto, 0));
    const tres = movimientos(addDays(d, -90), d).filter((m) => m.tipo === 'EXPENSE' && m.gastable);
    const gastoMensual = tres.length ? r2(tres.reduce((s, m) => s + m.monto, 0) / 3) : null;
    const cuentas = (financialAccountService.listAccounts({ status: 'ACTIVE' }) ?? []).filter((c) => !c.spendable && c.currency === 'MXN')
      .map((c) => ({ nombre: c.name, tipo: c.account_type === 'INVESTMENT' ? 'inversion' : 'ahorro', saldo: financialAccountService.getAccountBalance(c.id).calculated_balance }));
    const ahorrado = r2(cuentas.filter((c) => c.tipo === 'ahorro').reduce((s, c) => s + c.saldo, 0));
    const invertido = r2(cuentas.filter((c) => c.tipo === 'inversion').reduce((s, c) => s + c.saldo, 0));
    return {
      mes,
      ahorro_del_mes: { ingreso, gasto, aportado_a_ahorro_e_inversion: aportado, tasa_pct: ingreso > 0 ? Math.round(((ingreso - gasto) / ingreso) * 100) : null },
      colchon: { ahorrado, gasto_mensual_promedio: gastoMensual, meses: gastoMensual > 0 && cuentas.some((c) => c.tipo === 'ahorro') ? r2(ahorrado / gastoMensual) : null },
      inversiones: { total: invertido, cuentas: cuentas.filter((c) => c.tipo === 'inversion') },
      nota: cuentas.length ? null : 'Para ver tu colchón y tus inversiones, crea una cuenta que no sea de gasto (ahorro o inversión).',
    };
  }

  function cuidado(fecha) {
    const d = hoy(fecha);
    const mes = d.slice(0, 7);
    const gastos = movimientos(`${d.slice(0, 4)}-01-01`, d).filter((m) => m.tipo === 'EXPENSE' && m.categoria === 'familia');
    const items = db().prepare("SELECT title, attrs_json, status FROM space_items WHERE area = 'family_care' AND kind = 'emergency_contact' AND is_deleted = 0 AND status != 'archived' ORDER BY title").all();
    return {
      gasto_mes: r2(gastos.filter((m) => m.fecha.startsWith(mes)).reduce((s, m) => s + m.monto, 0)),
      gasto_anio: r2(gastos.reduce((s, m) => s + m.monto, 0)),
      movimientos: gastos.slice(-5).reverse().map((m) => ({ fecha: m.fecha, monto: m.monto, descripcion: m.descripcion })),
      contactos_de_emergencia: items.map((i) => ({ nombre: i.title, dato: JSON.parse(i.attrs_json || '{}').notes ?? '' })),
    };
  }

  function fiscal(fecha) {
    const d = hoy(fecha);
    const anio = d.slice(0, 4);
    const todos = movimientos(`${anio}-01-01`, d);
    const rubroDe = (cat) => Object.values(DEDUCIBLES).find((x) => x.categorias.includes(String(cat ?? '').toLowerCase()));
    const sugeridos = new Map();
    for (const m of todos.filter((x) => x.tipo === 'EXPENSE')) {
      const rubro = rubroDe(m.categoria);
      if (!rubro) continue;
      const cur = sugeridos.get(rubro.rubro) ?? { rubro: rubro.rubro, total: 0, movimientos: 0 };
      cur.total = r2(cur.total + m.monto);
      cur.movimientos += 1;
      sugeridos.set(rubro.rubro, cur);
    }
    return {
      anio,
      posibles_deducibles: [...sugeridos.values()].sort((a, b) => b.total - a.total),
      guia_por_regimen: GUIA_REGIMENES,
      aviso: AVISO_FISCAL,
      // Todo el año, listo para entregar al contador
      para_el_contador: todos.map((m) => ({ fecha: m.fecha, tipo: m.tipo === 'INCOME' ? 'ingreso' : m.tipo === 'EXPENSE' ? 'gasto' : m.tipo.toLowerCase(), monto: m.monto, categoria: m.categoria ?? '', descripcion: m.descripcion ?? '', posible_deducible: m.tipo === 'EXPENSE' && rubroDe(m.categoria) ? rubroDe(m.categoria).rubro : '' })),
    };
  }

  function desperdicio(fecha) {
    const d = hoy(fecha);
    const mes = d.slice(0, 7);
    const compras = db().prepare("SELECT COALESCE(SUM(total_amount_minor), 0) AS t FROM purchases WHERE status != 'CANCELLED' AND substr(purchase_date, 1, 7) = ?").get(mes).t / 100;
    const filas = db().prepare('SELECT p.name AS nombre, i.quantity AS cantidad, i.unit AS unidad, i.expires_on AS caduca, p.reference_price_minor AS precio FROM inventories i JOIN products p ON p.id = i.product_id WHERE i.expires_on IS NOT NULL AND i.quantity > 0 ORDER BY i.expires_on').all();
    const valor = (f) => r2((f.cantidad * (f.precio ?? 0)) / 100);
    const caducados = filas.filter((f) => f.caduca < d).map((f) => ({ nombre: f.nombre, cantidad: f.cantidad, unidad: f.unidad, caduco: f.caduca, valor: valor(f) }));
    const pronto = filas.filter((f) => f.caduca >= d && f.caduca <= addDays(d, 3)).map((f) => ({ nombre: f.nombre, cantidad: f.cantidad, unidad: f.unidad, caduca: f.caduca }));
    const perdido = r2(caducados.reduce((s, f) => s + f.valor, 0));
    return { mes, compras_del_mes: r2(compras), caducados, valor_caducado: perdido, desperdicio_pct: compras > 0 ? Math.round((perdido / compras) * 100) : null, por_caducar_en_3_dias: pronto };
  }

  // Qué hábitos van junto con tus mejores días. Es una comparación, no una causa.
  function ayuda(fecha) {
    const d = hoy(fecha);
    const desde = addDays(d, -60);
    const animo = new Map(db().prepare('SELECT entry_date, mood_score FROM mood_entries WHERE entry_date >= ? AND entry_date <= ?').all(desde, d).map((r) => [r.entry_date, r.mood_score]));
    const habitos = db().prepare("SELECT id, name FROM nl_habits WHERE status = 'ACTIVE'").all();
    const hallazgos = [];
    for (const h of habitos) {
      const marcas = new Map(db().prepare('SELECT scheduled_date, status FROM nl_habit_occurrences WHERE habit_id = ? AND scheduled_date >= ? AND scheduled_date <= ?').all(h.id, desde, d).map((r) => [r.scheduled_date, r.status]));
      const con = [];
      const sin = [];
      for (const [dia, score] of animo) {
        const est = marcas.get(dia);
        if (est === 'COMPLETED') con.push(score);
        else if (est === 'MISSED') sin.push(score);
      }
      if (con.length < 4 || sin.length < 4) continue;
      const dif = r2(media(con) - media(sin));
      if (Math.abs(dif) >= 0.5) hallazgos.push({ habito: h.name, animo_con: r2(media(con)), animo_sin: r2(media(sin)), diferencia: dif, dias_con: con.length, dias_sin: sin.length });
    }
    hallazgos.sort((a, b) => b.diferencia - a.diferencia);
    return { dias_con_animo: animo.size, ayudan: hallazgos.filter((h) => h.diferencia > 0).slice(0, 3), nota: hallazgos.length ? 'Es una comparación de tus días, no prueba que un hábito cause el ánimo.' : 'Aún no hay suficientes días con ánimo y hábito marcados (se necesitan al menos 4 de cada lado).' };
  }

  function aciertos(fecha) {
    const d = hoy(fecha);
    const rows = db().prepare("SELECT e.value_num AS valor, e.event_date AS fecha, e.attrs_json, i.title AS curso FROM space_events e JOIN space_items i ON i.id = e.item_id WHERE e.area = 'learning' AND e.event_type = 'metric' AND e.unit = 'aciertos' AND e.event_date <= ? ORDER BY e.event_date").all(d);
    const temas = new Map();
    for (const r of rows) {
      const tema = JSON.parse(r.attrs_json || '{}').tema || 'Sin tema';
      const clave = `${r.curso}|${tema}`;
      const t = temas.get(clave) ?? { curso: r.curso, tema, valores: [] };
      t.valores.push(r.valor);
      temas.set(clave, t);
    }
    const lista = [...temas.values()].map((t) => ({ curso: t.curso, tema: t.tema, intentos: t.valores.length, ultimo_pct: t.valores.at(-1), promedio_pct: Math.round(media(t.valores)) })).sort((a, b) => a.promedio_pct - b.promedio_pct);
    return { temas: lista, por_repasar: lista.filter((t) => t.promedio_pct < 70) };
  }

  function proyectosQuincena(fecha) {
    const d = hoy(fecha);
    const b = periodBounds('quincena', d, periodViewService?.paydays?.() ?? [...DEFAULT_PAYDAYS]);
    const semanas = (Date.parse(`${b.hasta}T12:00:00Z`) - Date.parse(`${b.desde}T12:00:00Z`)) / 86400000 / 7 + 1 / 7;
    const proyectos = db().prepare("SELECT id, name, status, stages_json, current_stage, hours_per_week FROM personal_projects WHERE status IN ('ACTIVE','PLANNING')").all();
    return {
      desde: b.desde,
      hasta: b.hasta,
      proyectos: proyectos.map((p) => {
        let etapas = [];
        try { etapas = JSON.parse(p.stages_json ?? '[]'); } catch { etapas = []; }
        const hechas = db().prepare("SELECT completed_at FROM personal_tasks WHERE project_id = ? AND status = 'COMPLETED' AND completed_at IS NOT NULL").all(p.id).filter((t) => { const f = fechaLocal(t.completed_at); return f >= b.desde && f <= b.hasta; }).length;
        const abiertas = db().prepare("SELECT COUNT(*) AS n FROM personal_tasks WHERE project_id = ? AND status NOT IN ('COMPLETED','CANCELLED','ARCHIVED')").get(p.id).n;
        const etapa = etapas.length ? Math.min(Number.isInteger(p.current_stage) ? p.current_stage : 0, etapas.length - 1) : null;
        return {
          proyecto: p.name,
          estado: p.status,
          etapa: etapa === null ? null : { actual: etapa + 1, de: etapas.length, nombre: etapas[etapa], avance_pct: Math.round((etapa / etapas.length) * 100) },
          horas_apartadas_quincena: p.hours_per_week ? r2(p.hours_per_week * semanas) : null,
          tareas_hechas_en_la_quincena: hechas,
          tareas_abiertas: abiertas,
        };
      }),
    };
  }

  const PANELES = { dinero, cuidado, fiscal, desperdicio, ayuda, aciertos, proyectos_quincena: proyectosQuincena };

  return {
    ids: Object.keys(PANELES),
    get(id, { fecha = null } = {}) {
      if (!id) return { paneles: Object.keys(PANELES) };
      if (!PANELES[id]) throw new NexusError(ERROR_CODES.VALIDATION_ERROR, `Panel desconocido: "${id}". Los hay: ${Object.keys(PANELES).join(', ')}.`, { field: 'id' });
      return { id, ...PANELES[id](fecha) };
    },
  };
}
