import { apiFetch, escapeHtml, showToast } from '../api.js';
import { state } from '../state.js';
import { askChoice, askTypedConfirm, pickFiles } from '../dialogs.js';
import { offerBackupBefore, saveFromServer, uiToken } from '../user-files.js';

// L-5: etiqueta visible de cada biblioteca (solo informa, nunca bloquea)
const LABEL_BADGE = {
  ficticia: 'badge-warn',
  propia: 'badge-accent',
  en_construccion: 'badge',
  verificada: 'badge-ok',
};
const TYPE_NAMES = {
  alimento: 'alimentos', receta: 'recetas', semana_tipo: 'semanas tipo', ejercicio: 'ejercicios', musculo: 'músculos',
  rutina: 'rutinas', rutina_semanal: 'rutinas semanales', regla_progresion: 'reglas', tabla: 'tablas', formula: 'fórmulas',
  perfil_meta: 'perfiles', fuente: 'fuentes', guia: 'guías', diccionario: 'diccionario', avanzado: 'datos avanzados (JSON)',
};

function labelBadge(etiqueta) {
  if (!etiqueta) return '';
  return `<span class="badge ${LABEL_BADGE[etiqueta.codigo] ?? 'badge'}" title="${escapeHtml(etiqueta.aviso)} ${escapeHtml(etiqueta.motivo ?? '')}">${escapeHtml(etiqueta.texto)}</span>`;
}

function contentSummary(item) {
  const tipos = Object.entries(item.por_tipo ?? {});
  // Las fuentes y el diccionario solo se cuentan si la biblioteca no trae otra cosa (p. ej. "General")
  const visibles = tipos.filter(([t]) => !['fuente', 'diccionario'].includes(t));
  const parts = (visibles.length ? visibles : tipos).map(([t, n]) => `${n} ${t === 'fuente' ? (n === 1 ? 'fuente' : 'fuentes') : TYPE_NAMES[t] ?? t}`);
  if (item.documentos) parts.push(`${item.documentos} documento(s) para ti`);
  return parts.join(' · ') || 'Vacía';
}

const SPACE_KEYWORDS = {
  finance: /(financ|dinero|presupuest|ahorr|deuda|inversi[oó]n|suscrip|contabil|gast)/i,
  health: /(salud|f[ií]sic|ejercic|entrenam|cl[ií]nic|biomarc|biomec|m[eé]dic|lesi[oó]n)/i,
  nutrition: /(nutri|aliment|food|recet|recipe|despens|s[uú]per|comida|calor|macro)/i,
  mental: /(mental|emocion|estr[eé]s|sue[nñ]o|descanso|ansied|meditac|bienestar|respiraci[oó]n)/i,
  growth: /(meta|proyect|h[aá]bito|rutin|productiv)/i,
  learning: /(aprendiz|estudi|curso|idioma|libro|investig|habilid|owl|temari)/i,
  home_logistics: /(hogar|casa|veh[ií]cul|moto|auto|garant[ií]a|p[oó]liza|documento|tr[aá]mite)/i,
  creative: /(creativ|m[uú]sic|canci[oó]n|animaci[oó]n|motion|efecto\s*luna|editorial|guion)/i,
  career: /(trabaj|carrer|empleo|negoci|cliente|freelance|vacante|minuta|cv)/i,
  social: /(relaci[oó]n|ocio|viaj|pel[ií]cul|serie|juego|crm|werewolf)/i,
};

export function classifyLibraryKind(lib) {
  const cat = String(lib?.category || '').toLowerCase();
  if (cat.startsWith('catalog_large') || /food|alimento|recipe|receta|exercise|ejerc/.test(cat)) {
    return 'catalog_large';
  }
  return 'guide_short';
}

export function filterLibrariesForSpace(spaceId, libraries = state.libraries) {
  const re = SPACE_KEYWORDS[spaceId];
  // R3: la sección central (Bibliotecas) muestra todas
  if (spaceId === 'all') return [...(libraries || [])];
  return (libraries || []).filter((lib) => {
    // R3: cada biblioteca pertenece a un área; un espacio muestra solo las de su área
    if (lib?.area) return lib.area === spaceId;
    if (Array.isArray(lib?.espacios) && lib.espacios.length > 0) return lib.espacios.includes(spaceId);
    const cat = String(lib?.category || '').toLowerCase();
    if (cat.includes(`:${spaceId}`) || cat === spaceId) return true;
    if (spaceId === 'nutrition' && /(food|recipe|recet|alimento)/.test(cat)) return true;
    if (spaceId === 'health' && /(exercise|clinical|ejerc)/.test(cat)) return true;
    const text = `${lib?.name || ''} ${lib?.description || ''} ${cat}`;
    if (re && re.test(text)) return true;
    return false;
  });
}

export async function loadSpaceLibraries(spaceId) {
  const [catalog, documents, formats] = await Promise.all([
    apiFetch('/api/knowledge/catalog'),
    apiFetch('/api/knowledge/documents'),
    apiFetch('/api/knowledge/formats').catch(() => ['MARKDOWN', 'JSON', 'CSV', 'XLSX']),
  ]);
  // Catálogo único (L-1): cada ficha conserva también los nombres de campo antiguos
  state.libraries = (Array.isArray(catalog) ? catalog : []).map((c) => ({
    ...c,
    name: c.nombre,
    description: c.descripcion,
    category: c.categoria,
  }));
  state.openedLibraryDetail = null;
  if (!state.libraryRules) state.libraryRules = await apiFetch('/api/knowledge/authoring/rules').catch(() => null);
  if (state.openedSpaceLibraryId && state.libraries.some((l) => l.id === state.openedSpaceLibraryId)) {
    const id = encodeURIComponent(state.openedSpaceLibraryId);
    const [detail, alimentos, musculos, ejercicios] = await Promise.all([
      apiFetch(`/api/knowledge/catalog/${id}`).catch(() => null),
      apiFetch('/api/knowledge/authoring/choices?tipo=alimento').catch(() => []),
      apiFetch('/api/knowledge/authoring/choices?tipo=musculo').catch(() => []),
      apiFetch('/api/knowledge/authoring/choices?tipo=ejercicio').catch(() => []),
    ]);
    state.openedLibraryDetail = detail;
    state.piecePreferences = await apiFetch('/api/preferences').catch(() => null);
    state.libraryChoices = { alimento: alimentos ?? [], musculo: musculos ?? [], ejercicio: ejercicios ?? [] };
  }
  state.libraryDocuments = Array.isArray(documents) ? documents : [];
  state.knowledgeFormats = Array.isArray(formats) ? formats : ['MARKDOWN', 'JSON', 'CSV', 'XLSX'];
  return filterLibrariesForSpace(spaceId, state.libraries);
}

export function renderSpaceSubTabs(spaceId, activeTab = 'progress') {
  const tabs = [
    ['progress', '📊 Avances'],
    ['update', '✏️ Registrar / Actualizar'],
    ['configure', '⚙️ Modificar / Configurar'],
  ];
  return `
    <nav class="space-subtabs" role="tablist" aria-label="Subsecciones del espacio">
      ${tabs
        .map(
          ([id, label]) => `
        <button
          type="button"
          class="space-subtab-btn ${activeTab === id ? 'active' : ''}"
          role="tab"
          aria-selected="${activeTab === id ? 'true' : 'false'}"
          data-space-tab-space="${escapeHtml(spaceId)}"
          data-space-tab="${escapeHtml(id)}"
        >${escapeHtml(label)}</button>
      `
        )
        .join('')}
    </nav>
  `;
}

export function renderSpaceLibrariesSection(
  spaceId,
  { spaceTitle = 'este espacio' } = {}
) {
  const central = spaceId === 'all';
  const spaceLibs = filterLibrariesForSpace(spaceId, state.libraries);
  const openedLib = spaceLibs.find((l) => l.id === state.openedSpaceLibraryId) || null;
  const banner = (lib) => (lib.etiqueta
    ? `<div class="alert-banner ${lib.etiqueta.codigo === 'ficticia' ? 'warn' : ''}" style="margin-bottom:12px;"><span><strong>${escapeHtml(lib.etiqueta.texto)}:</strong> ${escapeHtml(lib.etiqueta.aviso)} ${escapeHtml(lib.etiqueta.motivo ?? '')}</span></div>`
    : '');

  // Espacio: solo consulta (R3). Importar, crear, editar y borrar se hace en Bibliotecas.
  if (!central && openedLib) {
    return `
      <article class="card">
        <div class="card-head">
          <div>
            <h3>${escapeHtml(openedLib.name)} ${labelBadge(openedLib.etiqueta)}</h3>
            <small>${escapeHtml(openedLib.description || 'Sin descripción corta')} · ${escapeHtml(contentSummary(openedLib))}</small>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button type="button" class="btn btn-secondary btn-sm" data-jump-view="libraries">📚 Administrar en Bibliotecas</button>
            <button type="button" class="btn btn-secondary btn-sm" id="space-lib-back-btn">← Volver al resumen</button>
          </div>
        </div>
        ${banner(openedLib)}
        ${renderContentReadOnly(state.openedLibraryDetail)}
        ${renderPiecesBlock(state.openedLibraryDetail, null)}
      </article>`;
  }
  if (!central) {
    return `
      <article class="card">
        <div class="card-head">
          <div>
            <h3>Bibliotecas de ${escapeHtml(spaceTitle)}</h3>
            <small>Solo las bibliotecas del área ${escapeHtml(spaceTitle)}. Ábrelas para consultar su información, imágenes y videos. Para importar, crear, editar o borrar, ve a Bibliotecas.</small>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button type="button" class="btn btn-secondary btn-sm" data-jump-view="libraries">📚 Administrar en Bibliotecas</button>
          </div>
        </div>
        ${spaceLibs.length > 0
          ? `<div class="grid-2" style="margin-bottom:14px;">${spaceLibs.map(libraryCard).join('')}</div>`
          : `<div class="alert-banner warn"><span>Todavía no hay bibliotecas del área ${escapeHtml(spaceTitle)}. Impórtala o créala en Bibliotecas y elige esta área.</span></div>`}
      </article>`;
  }

  // Sección central: administrar
  if (openedLib) {
    return `
      <article class="card">
        <div class="card-head">
          <div>
            <h3>${escapeHtml(openedLib.name)} ${labelBadge(openedLib.etiqueta)}</h3>
            <small>${escapeHtml(openedLib.area_texto ?? '')} · ${escapeHtml(openedLib.description || 'Sin descripción corta')} · ${escapeHtml(contentSummary(openedLib))}</small>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button type="button" class="btn btn-secondary btn-sm" data-lib-export="${escapeHtml(openedLib.id)}">⬇ Exportar</button>
            <button type="button" class="btn btn-danger btn-sm" data-lib-delete="${escapeHtml(openedLib.id)}">Borrar biblioteca</button>
            <button type="button" class="btn btn-secondary btn-sm" id="space-lib-back-btn">← Volver a Bibliotecas</button>
          </div>
        </div>
        ${banner(openedLib)}
        <form id="lib-area-form" class="field-row" data-lib-id="${escapeHtml(openedLib.id)}" style="margin-bottom:12px;align-items:flex-end;">
          <label class="field"><span>Área de vida (dónde se muestra)</span><select name="area" required>${areaOptions(openedLib.area)}</select></label>
          <div><button type="submit" class="btn btn-secondary btn-sm">Guardar área</button></div>
        </form>
        ${renderPiecesBlock(state.openedLibraryDetail, openedLib.id)}
        ${renderAddDataBlock(openedLib.id)}
        ${renderContentBlock(state.openedLibraryDetail, openedLib.id)}
        ${renderRulesBlock()}
      </article>`;
  }

  const byArea = new Map();
  for (const lib of spaceLibs) {
    const k = lib.area ?? 'general';
    if (!byArea.has(k)) byArea.set(k, []);
    byArea.get(k).push(lib);
  }
  const areas = state.libraryAreas ?? [];
  const area = areas.find((a) => a.codigo === state.libraryArea) ?? null;
  const areaCard = (a) => {
    const libs = byArea.get(a.codigo) ?? [];
    return `<button type="button" class="hub-card lib-area" data-lib-area="${escapeHtml(a.codigo)}">
      <strong>${escapeHtml(a.texto)}</strong>
      <span class="hub-figure">${libs.length ? escapeHtml(libs.map((l) => l.name).join(', ')) : 'Sin biblioteca'}</span>
      <small>${libs.length ? escapeHtml(libs.map(contentSummary).join(' · ')) : 'Vacía'}</small>
    </button>`;
  };
  return `
    <article class="card">
      <div class="card-head">
        <div>
          <h3>${area ? escapeHtml(area.texto) : 'Bibliotecas'}</h3>
          <small>Lo que Nexus sabe, por área. Aquí se importan, crean, exportan y borran.</small>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:flex-end;">
          ${area ? '<button type="button" class="btn btn-secondary btn-sm" data-lib-area="">← Todas las áreas</button>' : ''}
          <label class="field" style="min-width:220px;"><span>Área al importar</span><select id="lib-import-area">${areaOptions(state.libraryImportArea ?? '', { empty: 'La que diga su ficha' })}</select></label>
          <button type="button" class="btn btn-primary btn-sm" data-lib-import="all">⬆ Importar biblioteca</button>
        </div>
      </div>
      ${spaceLibs.length === 0 ? '<div class="alert-banner warn" style="margin-bottom:14px;"><span>Todavía no hay bibliotecas. Importa una o crea la primera abajo.</span></div>' : ''}
      ${area ? '' : renderLibrarySearch()}
      ${area
        ? ((byArea.get(area.codigo) ?? []).length
          ? `<div class="grid-2" style="margin-bottom:8px;">${byArea.get(area.codigo).map(libraryCard).join('')}</div>`
          : '<p class="muted">Esta área todavía no tiene biblioteca.</p>')
        // Las áreas sin biblioteca no se muestran; al crear o importar se elige entre todas
        : `<div class="grid-3" style="margin-bottom:12px;">${areas.filter((a) => byArea.has(a.codigo)).map(areaCard).join('')}</div>`}
      <details class="collapsible">
        <summary>⬇ Plantillas para llenar (ejemplos con datos ficticios)</summary>
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px;">
          ${[['nutricion.ejemplo', 'Nutrición'], ['ejercicio.ejemplo', 'Ejercicio'], ['formulas.ejemplo', 'Fórmulas'], ['tablas.ejemplo', 'Tablas'], ['perfiles-meta.ejemplo', 'Metas'], ['fuentes.ejemplo', 'Fuentes'], ['magnitudes', 'Unidades permitidas']]
            .map(([f, t]) => `<a class="btn btn-secondary btn-sm" href="/plantillas/${f}.json" download="${f}.json">${t}</a>`).join('')}
        </div>
      </details>
      <details class="collapsible">
        <summary>＋ Crear biblioteca</summary>
        <form id="space-lib-create-form" class="list-stack" style="margin-top:10px;">
          <div class="field-row">
            <label class="field"><span>Nombre *</span><input type="text" name="name" required maxlength="80" placeholder="Ej. Recetas de mi casa"></label>
            <label class="field"><span>Área de vida *</span><select name="area" required>${areaOptions('', { empty: '— Elige un área —' })}</select></label>
          </div>
          <label class="field"><span>Descripción corta</span><input type="text" name="description" maxlength="300" placeholder="Para qué sirve"></label>
          <div class="field-row">
            <label class="field"><span>¿De dónde salen sus datos?</span>
              <select name="confianza">
                <option value="">Aún no lo sé (En construcción)</option>
                ${(state.libraryRules?.origen ?? []).map((o) => `<option value="${escapeHtml(o.id)}">${escapeHtml(o.texto)} — ${escapeHtml(o.explica)}</option>`).join('')}
              </select>
            </label>
            <label class="field"><span>Nombre de la fuente</span><input type="text" name="fuente_nombre" maxlength="160" placeholder="Ej. Comedor del trabajo"></label>
            <label class="field"><span>Enlace de la fuente</span><input type="url" name="fuente_enlace" placeholder="https://…"></label>
          </div>
          <small style="color:var(--text-muted);">${escapeHtml(state.libraryRules?.no_bloquea ?? '')}</small>
          <div><button type="submit" class="btn btn-primary btn-sm">Crear biblioteca</button></div>
        </form>
      </details>
      ${renderRulesBlock()}
    </article>
  `;
}

function renderLibrarySearch() {
  const r = state.librarySearch;
  return `
    <form id="lib-search-form" class="field-row" style="align-items:end;margin-bottom:10px;">
      <label class="field" style="flex:1;"><span>Buscar en todas las bibliotecas</span><input type="search" name="q" value="${escapeHtml(r?.consulta ?? '')}" placeholder="Ej. sentadilla"></label>
      <button type="submit" class="btn btn-secondary btn-sm">Buscar</button>
    </form>
    ${r ? `<div class="list-stack" style="margin-bottom:12px;">${(r.resultados ?? []).map((x) => `<div class="list-row"><span><strong>${escapeHtml(x.nombre)}</strong><br><small class="muted">${escapeHtml(x.cita)}</small></span></div>`).join('') || `<p class="muted">${escapeHtml(r.aviso ?? 'No encontré nada.')}</p>`}</div>` : ''}`;
}

// R3: sección central del menú
export async function renderLibrariesView(contentEl) {
  await loadSpaceLibraries('all');
  if (!state.libraryAreas) state.libraryAreas = await apiFetch('/api/knowledge/catalog/areas').catch(() => []);
  contentEl.innerHTML = `<section class="view-stack">${renderSpaceLibrariesSection('all')}</section>`;
}

const MOMENT_LABELS = { desayuno: 'Desayuno', colacion_am: 'Colación mañana', comida: 'Comida', colacion_pm: 'Colación tarde', cena: 'Cena' };
const ZONE_LABELS = { rodilla: 'Rodilla', cadera: 'Cadera', espalda_baja: 'Espalda baja', hombro: 'Hombro', codo: 'Codo', muneca: 'Muñeca', tobillo: 'Tobillo' };

function optionList(items, { empty = null } = {}) {
  return `${empty !== null ? `<option value="">${escapeHtml(empty)}</option>` : ''}${items
    .map((c) => `<option value="${escapeHtml(c.id)}">${escapeHtml(c.nombre)}${c.biblioteca ? ` · ${escapeHtml(c.biblioteca)}` : ''}</option>`)
    .join('')}`;
}

function renderAddDataBlock(libId) {
  const ejercicios = state.libraryChoices?.ejercicio ?? [];
  const alimentos = state.libraryChoices?.alimento ?? [];
  const musculos = state.libraryChoices?.musculo ?? [];
  const estado = `<label class="field"><span>Estado</span><select name="estado"><option value="borrador">Borrador</option><option value="por_verificar">Por verificar</option><option value="verificado">Verificado</option></select></label>`;
  const ingredientRows = Array.from({ length: 6 }, (_, i) => `
    <div class="field-row">
      <label class="field"><span>Ingrediente ${i + 1}${i === 0 ? ' *' : ''}</span><select name="ing_${i}">${optionList(alimentos, { empty: '—' })}</select></label>
      <label class="field"><span>Gramos</span><input type="number" name="g_${i}" min="0.1" step="0.1"></label>
    </div>`).join('');
  return `
    <div class="eyebrow" style="margin:4px 0 6px;">Agregar datos para Nexus</div>
    <div class="list-stack" style="margin-bottom:14px;">
      <details class="collapsible">
        <summary>＋ Alimento (cifras por 100 g o 100 ml)</summary>
        <form class="list-stack lib-piece-form" data-lib-id="${escapeHtml(libId)}" data-tipo="alimento" style="margin-top:10px;">
          <div class="field-row">
            <label class="field"><span>Nombre *</span><input type="text" name="nombre" required maxlength="120"></label>
            <label class="field"><span>Por cada</span><select name="por"><option value="100_g">100 g</option><option value="100_ml">100 ml</option></select></label>
            ${estado}
          </div>
          <div class="field-row">
            <label class="field"><span>Energía (kcal) *</span><input type="number" name="energia_kcal" min="0" step="0.1" required></label>
            <label class="field"><span>Proteína (g) *</span><input type="number" name="proteina_g" min="0" step="0.1" required></label>
            <label class="field"><span>Carbohidratos (g) *</span><input type="number" name="carbohidratos_g" min="0" step="0.1" required></label>
            <label class="field"><span>Grasa (g) *</span><input type="number" name="grasa_g" min="0" step="0.1" required></label>
            <label class="field"><span>Fibra (g)</span><input type="number" name="fibra_g" min="0" step="0.1"></label>
          </div>
          <div class="field-row">
            <label class="field"><span>Precio por kg o litro ($)</span><input type="number" name="precio_por_kg" min="0" step="0.5"></label>
            <label class="field"><span>Gramos por pieza</span><input type="number" name="gramos_por_pieza" min="1" step="1" placeholder="Ej. huevo 50"></label>
            <label class="field"><span>Días en refrigerador</span><input type="number" name="dias_refrigerador" min="0" step="1"></label>
          </div>
          <div><button type="submit" class="btn btn-primary btn-sm">Guardar alimento</button></div>
        </form>
      </details>
      <details class="collapsible">
        <summary>＋ Receta (sus kcal se calculan de sus ingredientes)</summary>
        <form class="list-stack lib-piece-form" data-lib-id="${escapeHtml(libId)}" data-tipo="receta" style="margin-top:10px;">
          <div class="field-row">
            <label class="field"><span>Nombre *</span><input type="text" name="nombre" required maxlength="120"></label>
            ${estado}
          </div>
          <fieldset class="field"><span>Momento del día *</span>
            <div style="display:flex;gap:12px;flex-wrap:wrap;">${Object.entries(MOMENT_LABELS).map(([k, v]) => `<label><input type="checkbox" name="momento" value="${k}"> ${v}</label>`).join('')}</div>
          </fieldset>
          ${alimentos.length ? ingredientRows : '<small style="color:var(--text-muted);">Primero agrega alimentos (aquí o en otra biblioteca) para poder usarlos como ingredientes.</small>'}
          <div class="field-row">
            <label class="field"><span>Porciones</span><input type="number" name="porciones" min="1" step="1" value="1"></label>
            <label class="field"><span>Minutos de preparación</span><input type="number" name="tiempo_activo" min="0" step="1" value="10"></label>
            <label class="field"><span>Minutos de espera</span><input type="number" name="tiempo_pasivo" min="0" step="1" value="0"></label>
            <label class="field"><span>Días en refrigerador</span><input type="number" name="dias_refrigerador" min="0" step="1" value="0"></label>
          </div>
          <label><input type="checkbox" name="apta_preparar_domingo" value="1"> Se puede preparar el domingo</label>
          <div><button type="submit" class="btn btn-primary btn-sm">Guardar receta</button></div>
        </form>
      </details>
      <details class="collapsible">
        <summary>＋ Ejercicio (intensidad y músculos que trabaja)</summary>
        <form class="list-stack lib-piece-form" data-lib-id="${escapeHtml(libId)}" data-tipo="ejercicio" style="margin-top:10px;">
          <div class="field-row">
            <label class="field"><span>Nombre *</span><input type="text" name="nombre" required maxlength="120"></label>
            <label class="field"><span>MET (intensidad) *</span><input type="number" name="met" min="1" step="0.1" required placeholder="3 caminar · 5 pesas · 8 correr"></label>
            <label class="field"><span>Nivel</span><select name="nivel"><option value="principiante">Principiante</option><option value="intermedio">Intermedio</option><option value="avanzado">Avanzado</option></select></label>
            ${estado}
          </div>
          ${
            musculos.length
              ? `<div class="field-row">
            <label class="field"><span>Músculos principales * (Ctrl+clic para varios)</span><select name="musculos_principales" multiple size="5">${optionList(musculos)}</select></label>
            <label class="field"><span>Músculos complementarios</span><select name="musculos_complementarios" multiple size="5">${optionList(musculos)}</select></label>
          </div>`
              : '<small style="color:var(--text-muted);">Para crear ejercicios hace falta una biblioteca con músculos (por ejemplo, importa una de ejercicio).</small>'
          }
          <div class="field-row">
            <label class="field"><span>Patrón</span><input type="text" name="patron" maxlength="40" placeholder="Ej. empuje, sentadilla"></label>
            <label class="field"><span>Equipo (separado por comas)</span><input type="text" name="equipo" placeholder="mancuerna, liga"></label>
          </div>
          <fieldset class="field"><span>Carga en articulaciones (si te duele, Nexus lo cambia)</span>
            <div class="field-row">${Object.entries(ZONE_LABELS).map(([k, v]) => `<label class="field"><span>${v}</span><select name="zona_${k}"><option value="">—</option><option value="baja">Baja</option><option value="media">Media</option><option value="alta">Alta</option></select></label>`).join('')}</div>
          </fieldset>
          <div><button type="submit" class="btn btn-primary btn-sm">Guardar ejercicio</button></div>
        </form>
      </details>
      <details class="collapsible">
        <summary>＋ Rutina (una sesión con ejercicios de tus bibliotecas)</summary>
        <form class="list-stack lib-piece-form" data-lib-id="${escapeHtml(libId)}" data-tipo="rutina" style="margin-top:10px;">
          <div class="field-row">
            <label class="field"><span>Nombre *</span><input type="text" name="nombre" required maxlength="120"></label>
            <label class="field"><span>Minutos</span><input type="number" name="tiempo_min" min="5" step="5" value="60"></label>
            <label class="field"><span>Fatiga (1 a 5)</span><input type="number" name="fatiga_1a5" min="1" max="5" step="1" value="3"></label>
            ${estado}
          </div>
          ${ejercicios.length ? Array.from({ length: 8 }, (_, i) => `
          <div class="field-row">
            <label class="field"><span>Ejercicio ${i + 1}${i === 0 ? ' *' : ''}</span><select name="ej_${i}">${optionList(ejercicios, { empty: '—' })}</select></label>
            <label class="field"><span>Series</span><input type="number" name="series_${i}" min="1" step="1"></label>
            <label class="field"><span>Repeticiones</span><input type="text" name="reps_${i}" placeholder="8-12" maxlength="20"></label>
            <label class="field"><span>Descanso (s)</span><input type="number" name="desc_${i}" min="0" step="15" value="90"></label>
          </div>`).join('') : '<small style="color:var(--text-muted);">Primero hace falta una biblioteca con ejercicios.</small>'}
          <div><button type="submit" class="btn btn-primary btn-sm">Guardar rutina</button></div>
        </form>
      </details>
      <details class="collapsible">
        <summary>＋ Tabla (valores que Nexus busca según tus datos)</summary>
        <form class="list-stack lib-piece-form" data-lib-id="${escapeHtml(libId)}" data-tipo="tabla" style="margin-top:10px;">
          <div class="field-row">
            <label class="field"><span>Nombre *</span><input type="text" name="nombre" required maxlength="120"></label>
            <label class="field"><span>Unidad del valor *</span><input type="text" name="unidad_valor" required maxlength="40" placeholder="g_por_kg_dia"></label>
            <label class="field"><span>Se busca por (columnas, con comas)</span><input type="text" name="busca_por" placeholder="edad_anios, objetivo"></label>
            ${estado}
          </div>
          <label class="field"><span>Filas en CSV (primera línea = encabezado) *</span><textarea name="filas_csv" rows="5" required placeholder="edad_min,edad_max,objetivo,min,max&#10;18,64,ganar_musculo,1.6,2.2"></textarea></label>
          <div><button type="submit" class="btn btn-primary btn-sm">Guardar tabla</button></div>
        </form>
      </details>
      <details class="collapsible">
        <summary>＋ Dato avanzado en JSON (perfil de meta, semana de rutinas, regla…)</summary>
        <form class="list-stack lib-piece-form" data-lib-id="${escapeHtml(libId)}" data-tipo="avanzado" style="margin-top:10px;">
          <small style="color:var(--text-muted);">Escribe un solo dato completo. Nexus lo revisa con las mismas reglas que un archivo importado: si algo no cuadra no se guarda y te dice por qué. Las fórmulas necesitan código y se crean con el equipo técnico.</small>
          <label class="field"><span>Dato (JSON) *</span><textarea name="json" rows="8" required placeholder='{"tipo": "rutina_semanal", "nombre": "…", "sesiones": [{"dia": "lunes", "rutina": "rutina.…"}]}'></textarea></label>
          <div><button type="submit" class="btn btn-primary btn-sm">Guardar dato</button></div>
        </form>
      </details>
    </div>`;
}

function renderContentItem(c, readOnly = false) {
  const media = `/api/knowledge/content/${encodeURIComponent(c.id)}/media`;
  let body = '';
  if (c.tipo === 'LINK') body = `<a href="${escapeHtml(c.contenido)}" target="_blank" rel="noopener noreferrer">${escapeHtml(c.contenido)}</a>`;
  else if (c.tipo === 'LIST') body = `<ul style="margin:4px 0 0;padding-left:18px;">${String(c.contenido || '').split('\n').filter((x) => x.trim()).map((x) => `<li>${escapeHtml(x)}</li>`).join('')}</ul>`;
  else if (c.tipo === 'MEDIA' && c.medio === 'imagen') body = `<img src="${media}" alt="${escapeHtml(c.titulo)}" loading="lazy" style="max-width:100%;max-height:320px;border-radius:8px;margin-top:6px;">`;
  else if (c.tipo === 'MEDIA' && c.medio === 'video') body = `<video src="${media}" controls preload="metadata" style="max-width:100%;max-height:360px;border-radius:8px;margin-top:6px;"></video>`;
  else if (c.tipo === 'MEDIA') body = `<a href="${media}" target="_blank" rel="noopener">Abrir ${escapeHtml(c.nombre_archivo ?? 'archivo')}</a>`;
  else body = `<div style="white-space:pre-wrap;font-size:13px;color:var(--text-secondary);">${escapeHtml(String(c.contenido || '').slice(0, 2000))}</div>`;
  const nota = c.tipo === 'MEDIA' && c.contenido ? `<div style="font-size:12px;color:var(--text-secondary);">${escapeHtml(c.contenido)}</div>` : '';
  const pieza = c.pieza ? (state.openedLibraryDetail?.piezas ?? []).find((p) => p.id === c.pieza)?.nombre ?? c.pieza : null;
  return `
    <div class="list-row" style="align-items:flex-start;">
      <div style="flex:1;min-width:0;">
        <strong>${escapeHtml(c.titulo)}</strong>${pieza ? ` <small style="color:var(--text-muted);">· sobre ${escapeHtml(pieza)}</small>` : ''}
        ${nota}${body}
      </div>
      ${readOnly ? '' : `<button type="button" class="btn btn-secondary btn-sm" data-content-remove="${escapeHtml(c.id)}" aria-label="Quitar ${escapeHtml(c.titulo)}">Quitar</button>`}
    </div>`;
}

// R3: en los espacios, el contenido se consulta (texto, listas, imágenes, videos) sin editar
function renderContentReadOnly(detail) {
  const contenido = detail?.contenido ?? [];
  if (!contenido.length) return '';
  return `
    <div class="eyebrow" style="margin:4px 0 6px;">Contenido para ti</div>
    <div class="list-stack" style="margin-bottom:14px;">${contenido.map((c) => renderContentItem(c, true)).join('')}</div>`;
}

function areaOptions(selected = '', { empty = null } = {}) {
  const areas = state.libraryAreas ?? [];
  return `${empty !== null ? `<option value="">${escapeHtml(empty)}</option>` : ''}${areas.map((a) => `<option value="${escapeHtml(a.codigo)}" ${a.codigo === selected ? 'selected' : ''}>${escapeHtml(a.texto)}</option>`).join('')}`;
}

function libraryCard(lib) {
  return `
    <div class="library-summary-card">
      <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;">
        <strong>${escapeHtml(lib.name)}</strong>
        ${labelBadge(lib.etiqueta)}
      </div>
      <p style="margin:6px 0 4px;font-size:12px;color:var(--text-secondary);">
        ${escapeHtml(lib.description || 'Información de referencia reutilizable para el motor determinista y la IA.')}
      </p>
      <p style="margin:0 0 10px;font-size:12px;color:var(--text-muted);">${escapeHtml(contentSummary(lib))}</p>
      <button type="button" class="btn btn-secondary btn-sm" data-open-space-lib="${escapeHtml(lib.id)}">Abrir biblioteca →</button>
    </div>`;
}

function renderContentBlock(detail, libId) {
  const contenido = detail?.contenido ?? [];
  const piezas = (detail?.piezas ?? []).filter((p) => !['fuente', 'diccionario', 'tabla', 'formula'].includes(p.tipo));
  const medios = (state.libraryRules?.contenido ?? []).filter((c) => c.tipo === 'MEDIA').map((c) => `${c.texto}: ${c.explica}`).join(' · ');
  return `
    <div class="eyebrow" style="margin:4px 0 6px;">Contenido para ti</div>
    <details class="collapsible" style="margin-bottom:10px;">
      <summary>＋ Agregar texto, lista, enlace, imagen o video</summary>
      <form id="lib-content-form" class="list-stack" data-lib-id="${escapeHtml(libId)}" style="margin-top:10px;">
        <div class="field-row">
          <label class="field"><span>Tipo</span>
            <select name="tipo">
              <option value="TEXT">Texto (explicar un proceso)</option>
              <option value="LIST">Lista (un elemento por renglón)</option>
              <option value="LINK">Enlace (https://…)</option>
              <option value="MEDIA">Imagen, video o archivo</option>
            </select>
          </label>
          <label class="field"><span>Título *</span><input type="text" name="titulo" required maxlength="160"></label>
          <label class="field"><span>Sobre este dato (opcional)</span><select name="pieza">${optionList(piezas, { empty: '— Toda la biblioteca —' })}</select></label>
        </div>
        <label class="field"><span>Texto, lista, enlace o nota del archivo</span><textarea name="contenido" rows="3"></textarea></label>
        <label class="field"><span>Archivo (solo para imagen, video o archivo)</span><input type="file" name="archivo" accept=".png,.jpg,.jpeg,.webp,.gif,.mp4,.webm,.pdf,.txt,.md,.csv"></label>
        <small style="color:var(--text-muted);">${escapeHtml(medios)}</small>
        <div><button type="submit" class="btn btn-primary btn-sm">Agregar contenido</button></div>
      </form>
    </details>
    <div class="list-stack" style="margin-bottom:14px;">
      ${contenido.length ? contenido.map(renderContentItem).join('') : '<small style="color:var(--text-secondary);">Todavía no hay contenido para ti en esta biblioteca.</small>'}
    </div>`;
}

function renderRulesBlock() {
  const r = state.libraryRules;
  if (!r) return '';
  return `
    <details class="collapsible">
      <summary>¿Qué puede tener una biblioteca? (reglas)</summary>
      <div style="margin-top:8px;font-size:13px;color:var(--text-secondary);" class="list-stack">
        ${r.datos.map((d) => `<div><strong>${escapeHtml(TYPE_NAMES[d.tipo] ?? d.tipo)}:</strong> ${escapeHtml(d.para_que)} Pide: ${escapeHtml(d.pide)}</div>`).join('')}
        <div><strong>Unidades que entiende Nexus:</strong> ${r.unidades.map((u) => `${escapeHtml(u.nombre)} (${escapeHtml(u.unidad)})`).join(', ')}.</div>
        <div><strong>Estados:</strong> ${Object.entries(r.estados).map(([k, v]) => `${escapeHtml(k.replace('_', ' '))}: ${escapeHtml(v)}`).join(' ')}</div>
        <div><strong>Contenido para ti:</strong> ${r.contenido.map((c) => `${escapeHtml(c.texto)} (${escapeHtml(c.explica)})`).join('; ')}.</div>
        <div>${escapeHtml(r.no_bloquea)}</div>
        <div>${escapeHtml(r.se_rechaza)}</div>
        <div>Las fórmulas necesitan código de Nexus: se crean con el equipo técnico. Todo dato se puede editar sin quitarlo (botón "editar").</div>
      </div>
    </details>`;
}

// O-41: editar un dato completo (misma id, versión siguiente)
function renderPieceEditor(libId, editing) {
  return `
    <form class="list-stack lib-piece-edit-form" data-lib-id="${escapeHtml(libId)}" data-piece-id="${escapeHtml(editing.id)}" style="margin:8px 0;">
      <small style="color:var(--text-muted);">Cambia lo que necesites y guarda. Se conserva el mismo dato (id) con la versión siguiente; si algo no cuadra no se guarda.</small>
      <textarea name="json" rows="10" aria-label="Dato ${escapeHtml(editing.id)} en JSON">${escapeHtml(JSON.stringify(editing.content, null, 2))}</textarea>
      <div style="display:flex;gap:8px;"><button type="submit" class="btn btn-primary btn-sm">Guardar cambios</button><button type="button" class="btn btn-secondary btn-sm" data-piece-edit-cancel="1">Cancelar</button></div>
    </form>`;
}

// R4: tu preferencia por pieza (es tuya, no de la biblioteca); "neutral" no se guarda
const PREFERABLE = new Set(['alimento', 'receta', 'ejercicio', 'rutina']);
const PREF_STYLE = { favorita: 'color:var(--ok, #6fcf97);', evitar: 'color:var(--warn, #f2c94c);', nunca: 'color:var(--err, #eb5757);' };
function preferenceSelect(p) {
  if (!PREFERABLE.has(p.tipo) || !state.piecePreferences) return '';
  const actual = state.piecePreferences.preferencias?.[p.id] ?? 'neutral';
  const opts = (state.piecePreferences.niveles ?? []).map((n) => `<option value="${escapeHtml(n.codigo)}" ${n.codigo === actual ? 'selected' : ''}>${escapeHtml(n.texto)}</option>`).join('');
  return ` <select class="pref-select" data-pref-piece="${escapeHtml(p.id)}" aria-label="Tu preferencia para ${escapeHtml(p.nombre)}" style="font-size:12px;padding:1px 4px;margin-left:6px;${PREF_STYLE[actual] ?? ''}">${opts}</select>`;
}

export async function handleSpaceLibrariesChange(e, rerender) {
  const sel = e.target.closest?.('[data-pref-piece]');
  if (!sel) return false;
  const res = await fetch('/api/preferences', {
    method: 'PUT',
    headers: { 'content-type': 'application/json', 'x-nexus-ui-token': uiToken() },
    body: JSON.stringify({ id: sel.dataset.prefPiece, nivel: sel.value }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) showToast(`No se guardó: ${body?.error?.description ?? res.status}`, { type: 'err' });
  else showToast(`${body.data.nombre}: ${body.data.nivel_texto}. La próxima semana lo toma en cuenta.`, { type: 'ok' });
  await rerender();
  return true;
}

function renderPiecesBlock(detail, libId = null) {
  const piezas = (detail?.piezas ?? []).filter((p) => p.tipo !== 'fuente');
  if (piezas.length === 0) return '';
  const groups = new Map();
  for (const p of piezas) {
    if (!groups.has(p.tipo)) groups.set(p.tipo, []);
    groups.get(p.tipo).push(p);
  }
  return `
    <div class="eyebrow" style="margin-bottom:6px;">Datos para Nexus</div>
    <div class="list-stack" style="margin-bottom:14px;">
      ${[...groups]
        .map(
          ([tipo, list]) => `
        <details class="collapsible">
          <summary>${escapeHtml(TYPE_NAMES[tipo] ?? tipo)} (${list.length})</summary>
          <ul style="margin:6px 0 0;padding-left:18px;font-size:13px;color:var(--text-secondary);">
            ${list.slice(0, 80).map((p) => `<li>${escapeHtml(p.nombre)}${preferenceSelect(p)}${p.estado ? ` <small style="color:var(--text-muted);">· ${escapeHtml(p.estado.replace('_', ' '))}</small>` : ''}${libId ? ` <button type="button" class="btn-link" data-piece-edit="${escapeHtml(p.id)}" data-lib-id="${escapeHtml(libId)}" aria-label="Editar ${escapeHtml(p.nombre)}">editar</button> <button type="button" class="btn-link" data-piece-remove="${escapeHtml(p.id)}" data-lib-id="${escapeHtml(libId)}" aria-label="Quitar ${escapeHtml(p.nombre)}">quitar</button>` : ''}${state.editingPiece?.id === p.id ? renderPieceEditor(libId, state.editingPiece) : ''}</li>`).join('')}
            ${list.length > 80 ? `<li><small>… y ${list.length - 80} más</small></li>` : ''}
          </ul>
        </details>`
        )
        .join('')}
    </div>`;
}

async function readImportSelection(files) {
  if (files.length === 1 && files[0].name.toLowerCase().endsWith('.nexuslib')) {
    return { binary: files[0], label: files[0].name };
  }
  if (files.some((f) => !f.name.toLowerCase().endsWith('.json'))) {
    throw new Error('Elige un archivo .nexuslib, o uno o varios archivos .json de la misma biblioteca.');
  }
  const list = [];
  for (const f of files) list.push({ nombre: f.name, contenido: await f.text() });
  return { json: { files: list, nombre: files[0].name.replace(/\.json$/i, '') }, label: files.map((f) => f.name).join(', ') };
}

async function postImport(url, selection, area = null) {
  const headers = { 'x-nexus-ui-token': uiToken() };
  if (area) headers['x-nexus-area'] = encodeURIComponent(area);
  const init = selection.binary
    ? { method: 'POST', headers: { ...headers, 'content-type': 'application/octet-stream' }, body: selection.binary }
    : { method: 'POST', headers: { ...headers, 'content-type': 'application/json' }, body: JSON.stringify(selection.json) };
  const res = await fetch(url, init);
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body?.error?.description ?? `Error HTTP ${res.status}`);
  return body.data;
}

function problemList(items, max = 8) {
  if (!items?.length) return '';
  return `<ul style="margin:6px 0 0;padding-left:18px;">${items
    .slice(0, max)
    .map((e) => `<li>${escapeHtml([e.archivo, e.pieza].filter(Boolean).join(' · '))}${e.archivo || e.pieza ? ': ' : ''}${escapeHtml(e.mensaje)}</li>`)
    .join('')}${items.length > max ? `<li>… y ${items.length - max} más</li>` : ''}</ul>`;
}

// L-3/L-5/L-6: importar con revisión previa y mensaje según la etiqueta
async function importLibraryFlow(spaceId, rerender) {
  const files = await pickFiles({ accept: '.nexuslib,.json,application/json', multiple: true });
  if (files.length === 0) return;
  const selection = await readImportSelection(files);
  // R3: el área la elige el usuario de la lista; si no, la que dice la ficha
  const area = document.getElementById('lib-import-area')?.value || null;
  state.libraryImportArea = area;
  const prev = await postImport('/api/knowledge/catalog/inspect', selection, area);
  if (!prev.ok) {
    await askChoice({
      title: 'No se puede importar',
      message: `<p><strong>${escapeHtml(selection.label)}</strong> tiene problemas de formato y no se cargó nada. Así se evita importar una biblioteca que parezca funcionar y no funcione.</p>${problemList(prev.errores)}`,
      buttons: [{ label: 'Cerrar', value: 'cerrar', kind: 'primary' }],
    });
    return;
  }
  const choice = await askChoice({
    title: `Importar "${prev.nombre}"`,
    message: `
      <p>Vas a importar una biblioteca <strong>${escapeHtml(prev.etiqueta.texto.toLowerCase())}</strong>. ${escapeHtml(prev.etiqueta.aviso)}</p>
      <p style="color:var(--text-muted);font-size:13px;">${escapeHtml(prev.etiqueta.motivo ?? '')}</p>
      <p>Trae: ${escapeHtml(contentSummary(prev))}.</p>
      <p>Área: <strong>${escapeHtml(prev.area_texto ?? prev.area ?? '')}</strong>. Se verá en el espacio de esa área.</p>
      ${prev.reemplaza ? `<p><strong>Ya tienes una biblioteca con este nombre corto (${escapeHtml(prev.slug)}).</strong> Se actualizará con lo que trae este archivo.</p>` : ''}
      ${prev.avisos?.length ? `<details><summary>${prev.avisos.length} aviso(s)</summary>${problemList(prev.avisos)}</details>` : ''}
      <p>Tú decides si la usas.</p>`,
    buttons: [
      { label: 'Importar', value: 'si', kind: 'primary' },
      { label: 'Cancelar', value: 'no', kind: 'secondary' },
    ],
  });
  if (choice !== 'si') return;
  const r = await postImport('/api/knowledge/catalog/import', selection, area);
  if (!r.importada) {
    showToast(r.errores?.[0]?.mensaje ?? 'No se pudo importar.', { type: 'err' });
    return;
  }
  state.openedSpaceLibraryId = r.id;
  showToast(`Biblioteca "${r.nombre}" importada (${r.etiqueta.texto}).`, { type: 'ok' });
  await rerender();
}

export async function handleSpaceLibrariesClick(e, rerender) {
  const pieceEdit = e.target.closest('[data-piece-edit]');
  if (pieceEdit) {
    const res = await fetch(`/api/knowledge/catalog/${encodeURIComponent(pieceEdit.dataset.libId)}/pieces/${encodeURIComponent(pieceEdit.dataset.pieceEdit)}`);
    const body = await res.json().catch(() => ({}));
    if (res.ok) {
      state.editingPiece = { id: pieceEdit.dataset.pieceEdit, content: body.data };
      await rerender();
    } else showToast(`No se pudo abrir: ${body?.error?.description ?? res.status}`, { type: 'err' });
    return true;
  }
  if (e.target.closest('[data-piece-edit-cancel]')) {
    state.editingPiece = null;
    await rerender();
    return true;
  }
  const pieceRm = e.target.closest('[data-piece-remove]');
  if (pieceRm) {
    const res = await fetch(`/api/knowledge/catalog/${encodeURIComponent(pieceRm.dataset.libId)}/pieces/${encodeURIComponent(pieceRm.dataset.pieceRemove)}`, {
      method: 'DELETE',
      headers: { 'x-nexus-ui-token': uiToken() },
    });
    const body = await res.json().catch(() => ({}));
    if (res.ok) {
      showToast('Dato quitado.', { type: 'ok' });
      await rerender();
    } else showToast(`No se quitó: ${body?.data?.errores?.[0]?.mensaje ?? body?.error?.description ?? res.status}`, { type: 'err' });
    return true;
  }

  const contentRm = e.target.closest('[data-content-remove]');
  if (contentRm) {
    const res = await fetch(`/api/knowledge/content/${encodeURIComponent(contentRm.dataset.contentRemove)}`, { method: 'DELETE', headers: { 'x-nexus-ui-token': uiToken() } });
    if (res.ok) {
      showToast('Contenido quitado.', { type: 'ok' });
      await rerender();
    } else showToast('No se pudo quitar.', { type: 'err' });
    return true;
  }

  const importBtn = e.target.closest('[data-lib-import]');
  if (importBtn) {
    await importLibraryFlow(importBtn.dataset.libImport, rerender);
    return true;
  }

  const exportBtn = e.target.closest('[data-lib-export]');
  if (exportBtn) {
    const lib = (state.libraries || []).find((l) => l.id === exportBtn.dataset.libExport);
    const r = await saveFromServer({
      url: `/api/knowledge/catalog/${encodeURIComponent(exportBtn.dataset.libExport)}/export`,
      suggestedName: `${lib?.slug || 'biblioteca'}.nexuslib`,
      description: 'Biblioteca de Nexus',
      accept: { 'application/octet-stream': ['.nexuslib'] },
    });
    if (!r.cancelled) showToast(`Biblioteca exportada como ${r.filename}.`, { type: 'ok' });
    return true;
  }

  const deleteBtn = e.target.closest('[data-lib-delete]');
  if (deleteBtn) {
    const lib = (state.libraries || []).find((l) => l.id === deleteBtn.dataset.libDelete);
    if (!lib) return true;
    const deps = state.openedLibraryDetail?.id === lib.id ? state.openedLibraryDetail.usada_por ?? [] : [];
    if (deps.length) {
      await askChoice({
        title: 'Esta biblioteca la usan otras',
        message: `<p>No se puede borrar porque estas bibliotecas usan sus datos y dejarían de funcionar:</p><ul>${deps
          .map((d) => `<li><strong>${escapeHtml(d.biblioteca)}</strong>: ${escapeHtml(d.usos.slice(0, 3).join('; '))}</li>`)
          .join('')}</ul><p>Quita o cambia esos datos primero.</p>`,
        buttons: [{ label: 'Entendido', value: 'ok', kind: 'primary' }],
      });
      return true;
    }
    if (!(await offerBackupBefore(`borrar la biblioteca "${lib.name}"`))) return true;
    const ok = await askTypedConfirm({
      title: 'Borrar biblioteca',
      message: `<p>Se borran sus datos y su contenido (${escapeHtml(contentSummary(lib))}). Los planes ya aprobados conservan lo que calcularon.</p><p>Si quieres conservarla para después, primero usa <strong>Exportar</strong>.</p>`,
      phrase: lib.name,
      confirmLabel: 'Borrar',
    });
    if (!ok) return true;
    await apiFetch(`/api/knowledge/catalog/${encodeURIComponent(lib.id)}`, {
      method: 'DELETE',
      headers: { 'x-nexus-confirm': encodeURIComponent(lib.name) },
    });
    state.openedSpaceLibraryId = null;
    showToast(`Biblioteca "${lib.name}" borrada.`, { type: 'ok' });
    await rerender();
    return true;
  }

  const openBtn = e.target.closest('[data-open-space-lib]');
  if (openBtn) {
    state.openedSpaceLibraryId = openBtn.dataset.openSpaceLib || null;
    await rerender();
    return true;
  }

  if (e.target.id === 'space-lib-back-btn') {
    state.openedSpaceLibraryId = null;
    await rerender();
    return true;
  }

  const areaBtn = e.target.closest('[data-lib-area]');
  if (areaBtn) {
    state.libraryArea = areaBtn.dataset.libArea || null;
    if (state.libraryArea) state.libraryImportArea = state.libraryArea;
    await rerender();
    return true;
  }

  return false;
}

export async function handleSpaceLibrariesSubmit(form, rerender) {
  const fd = new FormData(form);
  if (form.id === 'lib-search-form') {
    const q = String(fd.get('q') ?? '').trim();
    state.librarySearch = q ? await apiFetch(`/api/knowledge/search?q=${encodeURIComponent(q)}`) : null;
    await rerender();
    return true;
  }
  if (form.id === 'lib-area-form') {
    const res = await fetch(`/api/knowledge/catalog/${encodeURIComponent(form.dataset.libId)}/area`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json', 'x-nexus-ui-token': uiToken() },
      body: JSON.stringify({ area: fd.get('area') }),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) showToast(`No se cambió: ${body?.error?.description ?? res.status}`, { type: 'err' });
    else showToast(`Ahora se ve en: ${body.data.area_texto}.`, { type: 'ok' });
    await rerender();
    return true;
  }
  if (form.id === 'space-lib-create-form') {
    const created = await apiFetch('/api/knowledge/catalog', {
      method: 'POST',
      body: JSON.stringify({
        nombre: fd.get('name'),
        descripcion: String(fd.get('description') || '').trim(),
        area: fd.get('area') || null,
        confianza: fd.get('confianza') || null,
        fuenteNombre: fd.get('fuente_nombre') || '',
        fuenteEnlace: fd.get('fuente_enlace') || '',
      }),
    });
    state.openedSpaceLibraryId = created?.id || null;
    showToast(`Biblioteca "${created?.nombre}" creada (${created?.etiqueta?.texto}).`, { type: 'ok' });
    await rerender();
    return true;
  }

  if (form.classList.contains('lib-piece-edit-form')) {
    const res = await fetch(`/api/knowledge/catalog/${encodeURIComponent(form.dataset.libId)}/pieces/${encodeURIComponent(form.dataset.pieceId)}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json', 'x-nexus-ui-token': uiToken() },
      body: JSON.stringify({ json: fd.get('json') }),
    });
    const body = await res.json().catch(() => ({}));
    if (res.status === 200) {
      state.editingPiece = null;
      showToast(`Guardado: ${body.data.pieza.nombre} (versión ${body.data.pieza.version}).`, { type: 'ok' });
      await rerender();
    } else {
      const msg = body?.data?.errores?.map((e) => e.mensaje).join(' · ') || body?.error?.description || `Error HTTP ${res.status}`;
      showToast(`No se guardó: ${msg}`, { type: 'err' });
    }
    return true;
  }

  if (form.classList.contains('lib-piece-form')) {
    const tipo = form.dataset.tipo;
    const datos = {};
    for (const [k, v] of fd.entries()) {
      if (v === '' || k.startsWith('ing_') || k.startsWith('g_') || k.startsWith('zona_') || /^(ej|series|reps|desc)_\d+$/.test(k)) continue;
      if (['momento', 'musculos_principales', 'musculos_complementarios'].includes(k)) (datos[k] ??= []).push(v);
      else datos[k] = v;
    }
    if (tipo === 'receta') {
      datos.ingredientes = Array.from({ length: 6 }, (_, i) => ({ alimento: fd.get(`ing_${i}`), g: fd.get(`g_${i}`) })).filter((x) => x.alimento && x.g);
      datos.apta_preparar_domingo = fd.get('apta_preparar_domingo') === '1';
    }
    if (tipo === 'rutina') {
      datos.bloques = Array.from({ length: 8 }, (_, i) => ({ ejercicio: fd.get(`ej_${i}`), series: fd.get(`series_${i}`), repeticiones: fd.get(`reps_${i}`) || '8-12', descanso_s: fd.get(`desc_${i}`) || 90 }))
        .filter((b) => b.ejercicio && b.series);
    }
    if (tipo === 'ejercicio') {
      datos.zonas_carga = {};
      for (const [k, v] of fd.entries()) if (k.startsWith('zona_') && v) datos.zonas_carga[k.slice(5)] = v;
    }
    const res = await fetch(`/api/knowledge/catalog/${encodeURIComponent(form.dataset.libId)}/pieces`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-nexus-ui-token': uiToken() },
      body: JSON.stringify({ tipo, datos }),
    });
    const body = await res.json().catch(() => ({}));
    if (res.status === 201) {
      showToast(`Guardado: ${body.data.pieza.nombre}.`, { type: 'ok' });
      await rerender();
    } else {
      const msg = body?.data?.errores?.map((e) => e.mensaje).join(' · ') || body?.error?.description || `Error HTTP ${res.status}`;
      showToast(`No se guardó: ${msg}`, { type: 'err' });
    }
    return true;
  }

  if (form.id === 'lib-content-form') {
    const libId = form.dataset.libId;
    const tipo = fd.get('tipo');
    const file = fd.get('archivo');
    let res;
    if (tipo === 'MEDIA') {
      if (!file || !file.size) {
        showToast('Elige el archivo de imagen, video o documento.', { type: 'err' });
        return true;
      }
      const headers = { 'content-type': 'application/octet-stream', 'x-nexus-ui-token': uiToken(), 'x-nexus-title': encodeURIComponent(fd.get('titulo')), 'x-nexus-filename': encodeURIComponent(file.name) };
      if (fd.get('contenido')) headers['x-nexus-description'] = encodeURIComponent(fd.get('contenido'));
      if (fd.get('pieza')) headers['x-nexus-piece'] = encodeURIComponent(fd.get('pieza'));
      res = await fetch(`/api/knowledge/catalog/${encodeURIComponent(libId)}/content`, { method: 'POST', headers, body: file });
    } else {
      res = await fetch(`/api/knowledge/catalog/${encodeURIComponent(libId)}/content`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-nexus-ui-token': uiToken() },
        body: JSON.stringify({ tipo, titulo: fd.get('titulo'), contenido: fd.get('contenido'), pieza: fd.get('pieza') || null }),
      });
    }
    const body = await res.json().catch(() => ({}));
    if (res.status === 201) {
      showToast('Contenido agregado.', { type: 'ok' });
      await rerender();
    } else showToast(`No se agregó: ${body?.error?.description ?? `Error HTTP ${res.status}`}`, { type: 'err' });
    return true;
  }

  // O-43: los formularios viejos de documentos se retiraron; el contenido se agrega desde el catálogo.
  return false;
}
