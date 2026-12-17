// Paneles de los bocetos. Las cifras las calcula el motor (GET /api/panels); aquí solo se dibujan.
// Si falta un dato, el panel dice cómo llenarlo en lugar de quedar vacío.
import { apiFetch, escapeHtml, showToast } from '../api.js';

const MXN = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' });
const pesos = (n) => (n === null || n === undefined ? 'sin dato' : MXN.format(n));
const cifra = (t, v, s = '') => `<div class="stat-box"><span>${t}</span><strong>${v}</strong>${s ? `<small>${s}</small>` : ''}</div>`;
const tarjeta = (titulo, sub, cuerpo) => `<article class="card"><div class="card-head"><div><h3>${titulo}</h3>${sub ? `<small>${sub}</small>` : ''}</div></div>${cuerpo}</article>`;
const fila = (a, b = '') => `<div class="list-row"><span style="flex:1;">${a}</span>${b ? `<small>${b}</small>` : ''}</div>`;
const vacio = (t) => `<small class="muted">${t}</small>`;

let ultimoContador = null;

const DIBUJOS = {
  dinero: (p) => tarjeta('Cómo está tu dinero', 'El ahorro y las inversiones van aparte de lo que gastas.', `
    <div class="stats-grid">
      ${cifra('AHORRO DEL MES', p.ahorro_del_mes.tasa_pct === null ? 'sin ingresos' : `${p.ahorro_del_mes.tasa_pct}%`, `entró ${pesos(p.ahorro_del_mes.ingreso)} · salió ${pesos(p.ahorro_del_mes.gasto)}`)}
      ${cifra('COLCHÓN', p.colchon.meses === null ? 'sin dato' : `${p.colchon.meses} meses`, `${pesos(p.colchon.ahorrado)} ahorrados`)}
      ${cifra('INVERSIONES', pesos(p.inversiones.total), p.inversiones.cuentas.map((c) => escapeHtml(c.nombre)).join(' · ') || 'sin cuentas de inversión')}
    </div>
    ${p.nota ? vacio(escapeHtml(p.nota)) : ''}`),

  cuidado: (p) => tarjeta('Cuidado y contactos de emergencia', 'Lo gastado en tu familia y a quién llamar.', `
    <div class="stats-grid">${cifra('ESTE MES', pesos(p.gasto_mes))}${cifra('ESTE AÑO', pesos(p.gasto_anio))}</div>
    <div class="list-stack" style="margin-top:12px;"><strong>Contactos de emergencia</strong>
      ${p.contactos_de_emergencia.map((c) => fila(escapeHtml(c.nombre), escapeHtml(c.dato))).join('') || vacio('Aún no tienes. Agrega uno con «+ Agregar elemento» y el tipo «Contacto de emergencia»; el teléfono va en las notas.')}
    </div>
    ${p.movimientos.length ? `<div class="list-stack" style="margin-top:12px;"><strong>Últimos gastos de cuidado</strong>${p.movimientos.map((m) => fila(`${escapeHtml(m.fecha)} · ${escapeHtml(m.descripcion || 'gasto')}`, pesos(m.monto))).join('')}</div>` : vacio('Los gastos con categoría «familia» aparecen aquí.')}`),

  fiscal: (p) => {
    ultimoContador = p;
    return tarjeta(`Para tu contador · ${escapeHtml(p.anio)}`, escapeHtml(p.aviso), `
    <div class="list-stack"><strong>Gastos que podrían ser deducibles (detectados por su categoría, lo que llevas del año)</strong>
      ${p.posibles_deducibles.map((d) => fila(escapeHtml(d.rubro), `${pesos(d.total)} · ${d.movimientos} mov.`)).join('') || vacio('Ninguno todavía. Se detectan por la categoría del gasto (salud, educación, seguros, donativos…).')}
    </div>
    <div class="list-stack" style="margin-top:12px;"><strong>Qué guardar según tu régimen</strong>
      ${p.guia_por_regimen.map((r) => `<details><summary>${escapeHtml(r.regimen)}</summary><ul>${r.que_guardar.map((x) => `<li>${escapeHtml(x)}</li>`).join('')}</ul></details>`).join('')}
    </div>
    <button type="button" class="btn btn-primary btn-sm" style="margin-top:12px;" data-panel-contador>Descargar todo el año (${p.para_el_contador.length} movimientos)</button>`);
  },

  desperdicio: (p) => tarjeta('Gasto y desperdicio de la despensa', 'Lo que caduca sin usarse es dinero tirado.', `
    <div class="stats-grid">${cifra('COMPRAS DEL MES', pesos(p.compras_del_mes))}${cifra('SE CADUCÓ', pesos(p.valor_caducado), p.desperdicio_pct === null ? '' : `${p.desperdicio_pct}% de lo comprado`)}</div>
    <div class="list-stack" style="margin-top:12px;"><strong>Caduca en 3 días</strong>${p.por_caducar_en_3_dias.map((x) => fila(escapeHtml(x.nombre), `${x.cantidad} ${escapeHtml(x.unidad)} · ${escapeHtml(x.caduca)}`)).join('') || vacio('Nada por caducar (o aún no pones fechas de caducidad en la despensa).')}</div>
    ${p.caducados.length ? `<div class="list-stack" style="margin-top:12px;"><strong>Ya caducó</strong>${p.caducados.map((x) => fila(escapeHtml(x.nombre), `${escapeHtml(x.caduco)} · ${pesos(x.valor)}`)).join('')}</div>` : ''}`),

  ayuda: (p) => tarjeta('Lo que te ayuda', 'Hábitos que van junto con tus mejores días de ánimo.', p.ayudan.length
    ? `<div class="list-stack">${p.ayudan.map((h) => fila(escapeHtml(h.habito), `ánimo ${h.animo_con} con él · ${h.animo_sin} sin él`)).join('')}</div><small class="muted">${escapeHtml(p.nota)}</small>`
    : vacio(escapeHtml(p.nota))),

  aciertos: (p) => tarjeta('Aciertos por tema', 'Qué temas dominas y cuáles repasar.', p.temas.length
    ? `<div class="list-stack">${p.temas.map((t) => fila(`${escapeHtml(t.curso)} · ${escapeHtml(t.tema)}`, `${t.promedio_pct}% (${t.intentos} intento(s))${t.promedio_pct < 70 ? ' · repasar' : ''}`)).join('')}</div>`
    : vacio('Anota un resultado en un curso (tipo «métrica», unidad «aciertos») y el tema en sus atributos; aquí verás el promedio por tema.')),

  proyectos_quincena: (p) => tarjeta('Proyectos en esta quincena', `Del ${escapeHtml(p.desde)} al ${escapeHtml(p.hasta)}.`, p.proyectos.length
    ? `<div class="list-stack">${p.proyectos.map((x) => fila(escapeHtml(x.proyecto), `${x.etapa ? `etapa ${x.etapa.actual}/${x.etapa.de} (${x.etapa.avance_pct}%) · ` : ''}${x.tareas_hechas_en_la_quincena} hecha(s) · ${x.tareas_abiertas} abierta(s)${x.horas_apartadas_quincena ? ` · ${x.horas_apartadas_quincena} h apartadas` : ''}`)).join('')}</div>`
    : vacio('Sin proyectos activos. Crea uno en Proyectos y su avance aparece aquí.')),
};

export async function renderPanel(id) {
  try {
    const p = await apiFetch(`/api/panels?id=${encodeURIComponent(id)}`);
    return DIBUJOS[id](p);
  } catch {
    return '';
  }
}

const csv = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
export async function handlePanelClick(e) {
  if (!e.target.closest('[data-panel-contador]')) return false;
  const p = ultimoContador ?? await apiFetch('/api/panels?id=fiscal');
  const lineas = [['fecha', 'tipo', 'monto', 'categoria', 'descripcion', 'posible_deducible'], ...p.para_el_contador.map((m) => [m.fecha, m.tipo, m.monto, m.categoria, m.descripcion, m.posible_deducible])];
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([`﻿${lineas.map((l) => l.map(csv).join(',')).join('\n')}`], { type: 'text/csv;charset=utf-8' }));
  a.download = `para-el-contador-${p.anio}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
  showToast('Listo: el archivo se descargó. Es orientación general, no asesoría fiscal.', { type: 'ok' });
  return true;
}
