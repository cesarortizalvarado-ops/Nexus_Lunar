// Tableros de Salud: avances a la vista y se actualizan con clics.
// Solo muestran lo que guardó el motor; cada clic pasa por la bitácora.
import { apiFetch, escapeHtml, showToast, todayLocalIso } from '../api.js';
import { state } from '../state.js';

const DIAS = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
const MOMENTOS = [['desayuno', 'Desayuno'], ['colacion_manana', 'Colación'], ['comida', 'Comida'], ['colacion_tarde', 'Colación'], ['cena', 'Cena']];
const ANIMO = ['', 'Muy mal', 'Mal', 'Regular', 'Bien', 'Muy bien'];
const fecha = (iso) => new Date(`${iso}T12:00:00Z`);
const sumar = (iso, n) => { const d = fecha(iso); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const diaSemana = (iso) => fecha(iso).getUTCDay();
const corto = (iso) => `${DIAS[diaSemana(iso)]} ${fecha(iso).getUTCDate()}`;
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const conMes = (iso) => `${fecha(iso).getUTCDate()} ${MESES[fecha(iso).getUTCMonth()]}`;
// Semana que se está viendo en la rutina y en las comidas
const semanaVista = (hoy) => semanaDe(sumar(hoy, 7 * (state.tbSemana ?? 0)));
const flechas = (semana) => `<div class="tb-paso"><button type="button" class="btn btn-secondary btn-sm" data-tb-semana="-1" aria-label="Semana anterior">←</button>
  <small>${conMes(semana[0])} – ${conMes(semana[6])}</small>
  <button type="button" class="btn btn-secondary btn-sm" data-tb-semana="1" aria-label="Semana siguiente">→</button></div>`;
const semanaDe = (hoy) => [0, 1, 2, 3, 4, 5, 6].map((i) => sumar(hoy, i - diaSemana(hoy)));
const promedio = (lista) => (lista.length ? lista.reduce((s, x) => s + x, 0) / lista.length : null);
const uno = (n) => (n === null || n === undefined ? '—' : String(Math.round(n * 10) / 10));

const hoyLocal = () => todayLocalIso(state.health?.timezone);
const registros = (hoy, dias) => apiFetch(`/api/night/checkins?from=${sumar(hoy, -dias)}&to=${hoy}`).catch(() => []);
const contexto = (d) => apiFetch(`/api/night/context?date=${d}`).catch(() => null);

function cifra(titulo, valor, detalle, avance = null) {
  return `<div class="tb-cifra"><span>${escapeHtml(titulo)}</span><strong>${escapeHtml(valor)}</strong>
    ${avance === null ? '' : `<div class="tb-meter" role="img" aria-label="${Math.round(avance * 100)} %"><i style="width:${Math.round(Math.min(1, avance) * 100)}%"></i></div>`}
    <small>${escapeHtml(detalle)}</small></div>`;
}

// Línea de una sola serie, con un punto por registro (su valor al pasar el ratón)
function linea(puntos, unidad) {
  if (puntos.length < 2) return '<p class="muted">Anota dos o más días para ver la línea.</p>';
  const W = 640; const H = 190; const M = { l: 40, r: 44, t: 14, b: 24 };
  const ys = puntos.map((p) => p.y);
  const lo = Math.floor(Math.min(...ys) - 0.5); const hi = Math.ceil(Math.max(...ys) + 0.5);
  const t0 = fecha(puntos[0].x).getTime(); const t1 = fecha(puntos.at(-1).x).getTime();
  const x = (p) => M.l + ((fecha(p.x).getTime() - t0) / (t1 - t0 || 1)) * (W - M.l - M.r);
  const y = (v) => M.t + (1 - (v - lo) / (hi - lo)) * (H - M.t - M.b);
  const marcas = [lo, (lo + hi) / 2, hi];
  return `<svg class="tb-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="De ${escapeHtml(corto(puntos[0].x))} a ${escapeHtml(corto(puntos.at(-1).x))}: ${ys[0]} a ${ys.at(-1)} ${unidad}">
    ${marcas.map((v) => `<line class="tb-grid" x1="${M.l}" x2="${W - M.r}" y1="${y(v)}" y2="${y(v)}"/><text class="tb-eje" x="${M.l - 6}" y="${y(v) + 4}" text-anchor="end">${uno(v)}</text>`).join('')}
    <polyline class="tb-linea" points="${puntos.map((p) => `${x(p)},${y(p.y)}`).join(' ')}"/>
    ${puntos.map((p) => `<circle class="tb-punto" cx="${x(p)}" cy="${y(p.y)}" r="4"><title>${escapeHtml(corto(p.x))}: ${p.y} ${unidad}</title></circle>`).join('')}
    <text class="tb-valor" x="${x(puntos.at(-1)) + 8}" y="${y(ys.at(-1)) + 4}">${ys.at(-1)}</text>
    <text class="tb-eje" x="${M.l}" y="${H - 6}">${conMes(puntos[0].x)}</text><text class="tb-eje" x="${W - M.r}" y="${H - 6}" text-anchor="end">${conMes(puntos.at(-1).x)}</text>
  </svg>`;
}

// Barras por día, con una línea de referencia
function barras(datos, { meta = null, unidad = '' } = {}) {
  if (!datos.some((d) => d.v !== null)) return '<p class="muted">Todavía no hay datos.</p>';
  const W = 640; const H = 160; const M = { l: 8, r: 8, t: 14, b: 22 };
  const max = Math.max(meta ?? 0, ...datos.map((d) => d.v ?? 0)) * 1.1;
  const ancho = (W - M.l - M.r) / datos.length;
  const alto = (v) => (v / max) * (H - M.t - M.b);
  const base = H - M.b;
  return `<svg class="tb-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Valores por día en ${escapeHtml(unidad)}">
    <line class="tb-grid" x1="${M.l}" x2="${W - M.r}" y1="${base}" y2="${base}"/>
    ${datos.map((d, i) => {
      const x = M.l + i * ancho + 3; const w = ancho - 6;
      const h = d.v === null ? 0 : alto(d.v);
      const r = Math.min(4, h);
      return `${h > 0 ? `<path class="tb-barra" d="M${x},${base} v${-(h - r)} q0,${-r} ${r},${-r} h${w - 2 * r} q${r},0 ${r},${r} v${h - r} z"><title>${escapeHtml(corto(d.x))}: ${uno(d.v)} ${unidad}</title></path>` : ''}
        <text class="tb-eje" x="${x + w / 2}" y="${H - 6}" text-anchor="middle">${fecha(d.x).getUTCDate()}</text>`;
    }).join('')}
    ${meta ? `<line class="tb-meta" x1="${M.l}" x2="${W - M.r}" y1="${base - alto(meta)}" y2="${base - alto(meta)}"/><text class="tb-eje" x="${W - M.r}" y="${base - alto(meta) - 4}" text-anchor="end">meta ${meta} ${unidad}</text>` : ''}
  </svg>`;
}

const opciones = (nombre, valores, actual, dia, etiqueta) => `<div class="tb-opciones" role="group" aria-label="${escapeHtml(etiqueta)}">
  ${valores.map(([v, t]) => `<button type="button" data-tb-checkin="${nombre}" data-date="${dia}" data-valor="${v}" aria-pressed="${actual === v}">${escapeHtml(t)}</button>`).join('')}</div>`;

export async function renderBodyBoard() {
  const hoy = hoyLocal();
  const semana = semanaVista(hoy);
  const [lista, contextos, borrador, mes, snap] = await Promise.all([
    registros(hoy, 90),
    Promise.all(semana.map(contexto)),
    apiFetch(`/api/week/draft?weekStart=${semana[0]}`).catch(() => null),
    apiFetch(`/api/periods?tipo=mes&fecha=${hoy}`).catch(() => null),
    apiFetch('/api/spaces/snapshot').catch(() => null),
  ]);
  const pesos = lista.filter((c) => typeof c.body_weight_kg === 'number').map((c) => ({ x: c.date, y: c.body_weight_kg })).sort((a, b) => a.x.localeCompare(b.x));
  const actual = snap?.latestWeight;
  const ultimo = actual?.kg ?? null;
  const cambio = pesos.length > 1 ? pesos.at(-1).y - pesos[0].y : null;
  const sueno = lista.filter((c) => typeof c.sleep_hours === 'number' && c.date > sumar(hoy, -7)).map((c) => c.sleep_hours);
  const detalle = new Map((borrador?.entregables?.rutina?.sesiones ?? []).map((s) => [s.nombre, s.ejercicios ?? []]));
  const propuestas = (borrador?.estado === 'DRAFT' ? borrador.bloques : []).filter((b) => b.kind === 'exercise').map((b) => ({ id: b.id, titulo: b.title, fecha: b.starts_at.slice(0, 10), borrador: true }));
  const dias = semana.map((d, i) => ({ d, sesiones: propuestas.length ? propuestas.filter((b) => b.fecha === d) : (contextos[i]?.bloques ?? []).filter((b) => b.tipo === 'exercise' && !b.cancelado) }));
  const planeadas = dias.flatMap((x) => x.sesiones);
  const hechas = planeadas.filter((b) => ['completed', 'partial'].includes(b.realidad?.status));
  const delMes = mes?.agenda?.por_tipo?.exercise;

  return `<div class="tb">
    <div class="tb-cifras">
      ${cifra('Peso', ultimo === null ? '—' : `${ultimo} kg`, [actual?.date ? `del ${conMes(actual.date)}` : '', cambio === null ? 'anota otro para ver el cambio' : `${cambio > 0 ? '+' : ''}${uno(cambio)} kg desde el ${conMes(pesos[0].x)}`].filter(Boolean).join(' · '))}
      ${cifra('Entrenos de la semana', planeadas.length ? `${hechas.length} de ${planeadas.length}` : '—', planeadas.length ? 'márcalos abajo' : 'sin entrenos en esa semana', planeadas.length ? hechas.length / planeadas.length : null)}
      ${cifra('Entrenos del mes', delMes ? `${delMes.hechos} de ${delMes.planeados}` : '—', 'según tus semanas aprobadas', delMes?.planeados ? delMes.hechos / delMes.planeados : 0)}
      ${cifra('Sueño, 7 días', sueno.length ? `${uno(promedio(sueno))} h` : '—', sueno.length ? `${sueno.length} noche(s) anotadas` : 'sin noches anotadas', sueno.length ? promedio(sueno) / 8 : 0)}
    </div>
    <article class="card">
      <div class="card-head"><h3>Rutina de la semana</h3>${flechas(semana)}</div>
      <div class="tb-semana">
        ${dias.map(({ d, sesiones }) => `<div class="tb-dia ${d === hoy ? 'es-hoy' : ''}"><strong>${corto(d)}</strong>
          ${sesiones.map((b) => {
            const hecho = ['completed', 'partial'].includes(b.realidad?.status);
            const ejercicios = detalle.get(b.titulo) ?? [];
            return `<div class="tb-sesion ${hecho ? 'hecho' : ''}">
              <label><input type="checkbox" data-tb-bloque="${escapeHtml(b.id)}" data-date="${d}" ${hecho ? 'checked' : ''} ${d > hoy || b.borrador ? 'disabled' : ''}> ${escapeHtml(b.titulo)}</label>
              ${ejercicios.length ? `<details ${d === hoy ? 'open' : ''}><summary>${ejercicios.length} ejercicios</summary><ul>${ejercicios.map((e) => `<li>${escapeHtml(e.nombre)}<small>${e.series ?? ''}×${escapeHtml(Array.isArray(e.repeticiones) ? e.repeticiones.join('–') : e.repeticiones ?? '')}</small></li>`).join('')}</ul></details>` : ''}
            </div>`;
          }).join('') || '<small class="muted">Descanso</small>'}</div>`).join('')}
      </div>
    </article>
    <article class="card">
      <div class="card-head"><h3>Peso, últimos 90 días</h3>
        <form id="tb-peso-form" class="tb-paso"><input type="number" name="peso" step="0.1" min="20" max="400" value="${ultimo ?? ''}" aria-label="Peso de hoy en kilos" required><button type="submit" class="btn btn-primary btn-sm">Anotar hoy</button></form>
      </div>
      ${linea(pesos, 'kg')}
    </article>
  </div>`;
}

export async function renderFoodBoard() {
  const hoy = hoyLocal();
  const semana = semanaVista(hoy);
  const [contextos, borrador, real] = await Promise.all([
    Promise.all(semana.map(contexto)),
    apiFetch(`/api/week/draft?weekStart=${semana[0]}`).catch(() => null),
    apiFetch(`/api/night/real-week?date=${semana[6] < hoy ? semana[6] : hoy}`).catch(() => null),
  ]);
  const comidas = contextos.map((c) => c?.comidas ?? []);
  const pasadas = comidas.flatMap((lista, i) => (semana[i] <= hoy ? lista : []));
  const comidasHechas = pasadas.filter((c) => c.real && c.real.estado !== 'no_comi').length;
  const metas = borrador?.entregables?.nutricion_metas;
  const kcal = semana.map((d) => ({ x: d, v: d <= hoy ? (real?.dias ?? []).find((r) => r.fecha === d)?.energia_kcal ?? null : null }));

  return `<div class="tb">
    <div class="tb-cifras">
      ${cifra('Comidas marcadas', pasadas.length ? `${comidasHechas} de ${pasadas.length}` : '—', 'de la semana, hasta hoy', pasadas.length ? comidasHechas / pasadas.length : null)}
      ${cifra('Energía al día', metas?.energia_kcal_dia ? `${Math.round(metas.energia_kcal_dia)} kcal` : '—', 'tu meta de esta semana')}
      ${cifra('Proteína al día', metas?.proteina_g_dia ? `${Math.round(metas.proteina_g_dia)} g` : '—', 'tu meta de esta semana')}
    </div>
    <article class="card">
      <div class="card-head"><div><h3>Comidas de la semana</h3><small>Clic: me la comí · otro clic: quitar la marca</small></div>${flechas(semana)}</div>
      <div class="tb-tabla-scroll"><table class="tb-comidas">
        <thead><tr><th></th>${semana.map((d) => `<th class="${d === hoy ? 'es-hoy' : ''}">${corto(d)}</th>`).join('')}</tr></thead>
        <tbody>${MOMENTOS.map(([m, texto]) => `<tr><th>${texto}</th>${semana.map((d, i) => {
          const c = comidas[i].find((x) => x.momento === m);
          if (!c) return '<td></td>';
          const estado = c.real?.estado ?? '';
          const marca = estado === 'comi' ? '✓' : estado === 'cambie' ? '↔' : estado === 'no_comi' ? '✗' : '';
          return `<td><button type="button" class="tb-celda ${estado}" data-tb-comida="${m}" data-date="${d}" data-estado="${estado}" ${d > hoy ? 'disabled' : ''} title="${escapeHtml(c.nombre)}" aria-label="${escapeHtml(`${texto} ${corto(d)}: ${c.nombre}${marca ? `, ${estado}` : ''}`)}"><span>${escapeHtml(c.nombre)}</span><b>${marca}</b></button></td>`;
        }).join('')}</tr>`).join('')}</tbody>
      </table></div>
    </article>
    <article class="card">
      <div class="card-head"><h3>Energía comida por día</h3></div>
      ${barras(kcal, { meta: metas?.energia_kcal_dia ? Math.round(metas.energia_kcal_dia) : null, unidad: 'kcal' })}
    </article>
  </div>`;
}

export async function renderMindBoard() {
  const hoy = hoyLocal();
  const lista = await registros(hoy, 40);
  const por = new Map(lista.map((c) => [c.date, c]));
  const de = (campo, dias) => lista.filter((c) => c.date > sumar(hoy, -dias) && typeof c[campo] === 'number').map((c) => c[campo]);
  const h = por.get(hoy) ?? {};
  const sueno = de('sleep_hours', 7); const animo = de('mood', 7); const estres = de('stress', 7);
  const inicio = sumar(hoy, -diaSemana(hoy) - 28);
  const cuadros = Array.from({ length: 35 }, (_, i) => sumar(inicio, i));
  const noches = Array.from({ length: 14 }, (_, i) => sumar(hoy, i - 13)).map((d) => ({ x: d, v: por.get(d)?.sleep_hours ?? null }));
  const escala = (bajo, alto) => [1, 2, 3, 4, 5].map((v) => [v, v === 1 ? bajo : v === 5 ? alto : String(v)]);

  return `<div class="tb">
    <div class="tb-cifras">
      ${cifra('Ánimo, 7 días', animo.length ? `${uno(promedio(animo))} de 5` : '—', `${animo.length} día(s) anotados`, animo.length ? promedio(animo) / 5 : 0)}
      ${cifra('Sueño, 7 días', sueno.length ? `${uno(promedio(sueno))} h` : '—', `${sueno.length} noche(s) anotadas`, sueno.length ? promedio(sueno) / 8 : 0)}
      ${cifra('Estrés, 7 días', estres.length ? `${uno(promedio(estres))} de 5` : '—', `${estres.length} día(s) anotados`, estres.length ? promedio(estres) / 5 : 0)}
    </div>
    <div class="tb-dos">
      <article class="card">
        <div class="card-head"><h3>Hoy</h3></div>
        <p class="tb-pregunta">Ánimo</p>${opciones('mood', escala('Muy mal', 'Muy bien'), h.mood, hoy, 'Ánimo de hoy')}
        <p class="tb-pregunta">Horas que dormiste</p>${opciones('sleep_hours', [4, 5, 6, 7, 8, 9, 10].map((v) => [v, String(v)]), h.sleep_hours, hoy, 'Horas de sueño')}
        <p class="tb-pregunta">Estrés</p>${opciones('stress', escala('Nada', 'Mucho'), h.stress, hoy, 'Estrés de hoy')}
        <p class="tb-pregunta">Energía</p>${opciones('energy', escala('Baja', 'Alta'), h.energy, hoy, 'Energía de hoy')}
      </article>
      <article class="card">
        <div class="card-head"><div><h3>Ánimo, 5 semanas</h3><small>Más claro = mejor. El número es tu ánimo del 1 al 5</small></div></div>
        <div class="tb-calor">${DIAS.map((d) => `<strong>${d}</strong>`).join('')}${cuadros.map((d) => {
          const m = por.get(d)?.mood ?? null;
          const texto = `${corto(d)}: ${m ? ANIMO[m] : d > hoy ? 'todavía no' : 'sin anotar'}`;
          return `<div class="tb-cuadro ${m ? `n${m}` : ''} ${d === hoy ? 'es-hoy' : ''} ${d > hoy ? 'futuro' : ''}" title="${escapeHtml(texto)}" role="img" aria-label="${escapeHtml(texto)}"><small>${fecha(d).getUTCDate()}</small><b>${m ?? ''}</b></div>`;
        }).join('')}</div>
      </article>
    </div>
    <article class="card">
      <div class="card-head"><h3>Sueño, últimas 14 noches</h3></div>
      ${barras(noches, { meta: 7, unidad: 'h' })}
    </article>
  </div>`;
}

const patch = (url, body) => apiFetch(url, { method: 'PATCH', body: JSON.stringify(body) });

export async function handleBoardClick(e, rerender) {
  const registro = e.target.closest('[data-tb-checkin]');
  const comida = e.target.closest('[data-tb-comida]');
  const bloque = e.target.closest('input[data-tb-bloque]');
  const paso = e.target.closest('[data-tb-semana]');
  if (paso) {
    state.tbSemana = (state.tbSemana ?? 0) + Number(paso.dataset.tbSemana);
    await rerender();
    return true;
  }
  if (!registro && !comida && !bloque) return false;
  try {
    if (registro) await patch('/api/night/checkin', { date: registro.dataset.date, [registro.dataset.tbCheckin]: Number(registro.dataset.valor) });
    if (comida) await patch('/api/night/meals', { date: comida.dataset.date, comidas: [{ momento: comida.dataset.tbComida, estado: comida.dataset.estado ? 'NONE' : 'comi' }] });
    if (bloque) await patch('/api/night/reality', { date: bloque.dataset.date, item_id: bloque.dataset.tbBloque, status: bloque.checked ? 'completed' : 'NONE' });
  } catch (err) {
    showToast(err.message, { type: 'err' });
  }
  await rerender();
  return true;
}

export async function handleBoardSubmit(form, rerender) {
  if (form.id !== 'tb-peso-form') return false;
  await patch('/api/night/checkin', { date: hoyLocal(), body_weight_kg: Number(new FormData(form).get('peso')) });
  showToast('Peso anotado.', { type: 'ok' });
  await rerender();
  return true;
}
