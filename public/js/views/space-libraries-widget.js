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
  perfil_meta: 'perfiles', fuente: 'fuentes', guia: 'guías', diccionario: 'diccionario',
};

function labelBadge(etiqueta) {
  if (!etiqueta) return '';
  return `<span class="badge ${LABEL_BADGE[etiqueta.codigo] ?? 'badge'}" title="${escapeHtml(etiqueta.aviso)} ${escapeHtml(etiqueta.motivo ?? '')}">${escapeHtml(etiqueta.texto)}</span>`;
}

function contentSummary(item) {
  const parts = Object.entries(item.por_tipo ?? {})
    .filter(([t]) => !['fuente', 'diccionario'].includes(t))
    .map(([t, n]) => `${n} ${TYPE_NAMES[t] ?? t}`);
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

function arrayBufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export function classifyLibraryKind(lib) {
  const cat = String(lib?.category || '').toLowerCase();
  if (cat.startsWith('catalog_large') || /food|alimento|recipe|receta|exercise|ejerc/.test(cat)) {
    return 'catalog_large';
  }
  return 'guide_short';
}

export function filterLibrariesForSpace(spaceId, libraries = state.libraries) {
  const re = SPACE_KEYWORDS[spaceId];
  return (libraries || []).filter((lib) => {
    // L-1: la ficha del catálogo dice en qué espacios se muestra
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
  if (state.openedSpaceLibraryId && state.libraries.some((l) => l.id === state.openedSpaceLibraryId)) {
    state.openedLibraryDetail = await apiFetch(`/api/knowledge/catalog/${encodeURIComponent(state.openedSpaceLibraryId)}`).catch(() => null);
  }
  state.libraryDocuments = Array.isArray(documents) ? documents : [];
  state.knowledgeFormats = Array.isArray(formats) ? formats : ['MARKDOWN', 'JSON', 'CSV', 'XLSX'];
  return filterLibrariesForSpace(spaceId, state.libraries);
}

export function renderSpaceSubTabs(spaceId, activeTab = 'progress', counts = {}) {
  const libBadge = Number.isFinite(counts.libraries) ? ` (${counts.libraries})` : '';
  const tabs = [
    ['progress', '📊 Avances'],
    ['update', '✏️ Registrar / Actualizar'],
    ['configure', '⚙️ Modificar / Configurar'],
    ['libraries', `📚 Bibliotecas${libBadge}`],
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
  { spaceTitle = 'este espacio', allowFoodForm = false, allowSeedMx = false } = {}
) {
  const spaceLibs = filterLibrariesForSpace(spaceId, state.libraries);
  const openedLib = spaceLibs.find((l) => l.id === state.openedSpaceLibraryId) || null;
  const formatOpts = (state.knowledgeFormats || ['MARKDOWN', 'JSON', 'CSV', 'XLSX'])
    .map((f) => `<option value="${escapeHtml(f)}">${escapeHtml(f)}</option>`)
    .join('');

  if (openedLib) {
    const libDocs = (state.libraryDocuments || []).filter((d) => d.library_id === openedLib.id);
    const kind = classifyLibraryKind(openedLib);
    return `
      <article class="card">
        <div class="card-head">
          <div>
            <h3>${escapeHtml(openedLib.name)} ${labelBadge(openedLib.etiqueta)}</h3>
            <small>${escapeHtml(openedLib.description || 'Sin descripción corta')} · ${escapeHtml(contentSummary(openedLib))}</small>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button type="button" class="btn btn-secondary btn-sm" data-lib-export="${escapeHtml(openedLib.id)}">⬇ Exportar</button>
            <button type="button" class="btn btn-danger btn-sm" data-lib-delete="${escapeHtml(openedLib.id)}">Borrar biblioteca</button>
            <button type="button" class="btn btn-secondary btn-sm" data-space-lib-ask-ai="${escapeHtml(spaceId)}">✦ Agregar con IA</button>
            <button type="button" class="btn btn-secondary btn-sm" id="space-lib-back-btn">← Volver al resumen</button>
          </div>
        </div>
        ${
          openedLib.etiqueta
            ? `<div class="alert-banner ${openedLib.etiqueta.codigo === 'ficticia' ? 'warn' : ''}" style="margin-bottom:12px;"><span><strong>${escapeHtml(openedLib.etiqueta.texto)}:</strong> ${escapeHtml(openedLib.etiqueta.aviso)} ${escapeHtml(openedLib.etiqueta.motivo ?? '')}</span></div>`
            : ''
        }
        ${renderPiecesBlock(state.openedLibraryDetail)}

        <div class="grid-2" style="margin-bottom:14px;">
          <form id="space-doc-create-form" class="list-stack">
            <input type="hidden" name="library_id" value="${escapeHtml(openedLib.id)}" />
            <div class="eyebrow">Agregar entrada o guía manual</div>
            <label class="field"><span>Título *</span><input type="text" name="title" required placeholder="Ej. Recomendación o ficha"></label>
            <label class="field"><span>Contenido / Referencia</span><textarea name="content" rows="3" placeholder="Detalle, reglas o notas útiles..."></textarea></label>
            <button type="submit" class="btn btn-primary btn-sm">Guardar en Biblioteca</button>
          </form>

          <form id="space-lib-import-form" class="list-stack">
            <input type="hidden" name="library_id" value="${escapeHtml(openedLib.id)}" />
            <div class="eyebrow">Importar archivo externo</div>
            <label class="field"><span>Formato de archivo</span><select name="source_format" required>${formatOpts}</select></label>
            <label class="field"><span>Archivo (.md, .csv, .json, .xlsx)</span><input type="file" name="file" accept=".md,.markdown,.txt,.csv,.json,.xlsx" required></label>
            <button type="submit" class="btn btn-secondary btn-sm">Importar en esta biblioteca</button>
          </form>
        </div>

        ${
          allowFoodForm
            ? `
          <details class="collapsible" style="margin-bottom:14px;">
            <summary>+ Registro estructurado de alimento (peso promedio, calorías, nutrientes y minerales)</summary>
            <form id="space-lib-food-form" style="margin-top:10px;">
              <input type="hidden" name="library_id" value="${escapeHtml(openedLib.id)}" />
              <div class="field-row">
                <label class="field"><span>Nombre *</span><input type="text" name="food_name" required placeholder="Ej. Pechuga de pollo"></label>
                <label class="field"><span>Grupo</span>
                  <select name="food_group">
                    <option value="carnes">Carne / Pollo / Pescado</option>
                    <option value="frutas">Frutas</option>
                    <option value="verduras">Verduras</option>
                    <option value="lacteos">Lácteos y Huevos</option>
                    <option value="cereales">Cereales / Legumbres</option>
                  </select>
                </label>
                <label class="field"><span>Peso promedio (g)</span><input type="number" name="avg_weight_g" min="1" value="100" required></label>
                <label class="field"><span>Precio aprox. (MXN)</span><input type="number" name="avg_price" min="0" step="0.5" placeholder="28"></label>
              </div>
              <div class="field-row" style="margin-top:8px;align-items:end;">
                <label class="field"><span>Calorías (kcal)</span><input type="number" name="calories" min="0" step="1" placeholder="165"></label>
                <label class="field"><span>Proteína (g)</span><input type="number" name="protein_g" min="0" step="0.1" placeholder="31"></label>
                <label class="field"><span>Carbs (g)</span><input type="number" name="carbs_g" min="0" step="0.1" placeholder="0"></label>
                <label class="field"><span>Grasas (g)</span><input type="number" name="fat_g" min="0" step="0.1" placeholder="3.6"></label>
                <label class="field"><span>Minerales y vitaminas</span><input type="text" name="minerals" placeholder="Potasio 256mg, Hierro..."></label>
                <button type="submit" class="btn btn-primary btn-sm">Guardar alimento</button>
              </div>
            </form>
          </details>
        `
            : ''
        }

        <div class="list-stack">
          ${
            libDocs.length > 0
              ? libDocs
                  .slice(0, 40)
                  .map(
                    (d) => `
                <div class="list-row" style="align-items:flex-start;">
                  <div>
                    <strong>${escapeHtml(d.title)}</strong>
                    ${d.description ? `<div style="font-size:12px;color:var(--text-secondary);">${escapeHtml(d.description)}</div>` : ''}
                    ${d.content ? `<small style="color:var(--text-muted);">${escapeHtml(String(d.content).slice(0, 180))}</small>` : ''}
                  </div>
                  <span class="badge">${escapeHtml(d.document_type || 'TEXT')}</span>
                </div>
              `
                  )
                  .join('')
              : '<small style="color:var(--text-secondary);">Esta biblioteca aún no tiene elementos.</small>'
          }
        </div>
      </article>
    `;
  }

  return `
    <article class="card">
      <div class="card-head">
        <div>
          <h3>Bibliotecas de ${escapeHtml(spaceTitle)}</h3>
          <small>Resumen limpio de bibliotecas de este espacio. Abre cualquiera para consultar, editar o importar información.</small>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button type="button" class="btn btn-primary btn-sm" data-lib-import="${escapeHtml(spaceId)}">⬆ Importar biblioteca</button>
          ${allowSeedMx ? '<button type="button" class="btn btn-secondary btn-sm" id="space-lib-seed-btn">Cargar Semilla MX (15 Recetas + 27 Insumos)</button>' : ''}
          <button type="button" class="btn btn-secondary btn-sm" data-space-lib-ask-ai="${escapeHtml(spaceId)}">✦ Crear / llenar con IA</button>
        </div>
      </div>

      ${
        spaceLibs.length > 0
          ? `
        <div class="grid-2" style="margin-bottom:14px;">
          ${spaceLibs
            .map((lib) => {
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
              </div>
            `;
            })
            .join('')}
        </div>
      `
          : `<div class="alert-banner warn" style="margin-bottom:14px;"><span>Aún no hay bibliotecas creadas específicamente para ${escapeHtml(spaceTitle)}. Crea la primera abajo o pídele ayuda a la IA.</span></div>`
      }

      <details class="collapsible">
        <summary>+ Nueva biblioteca en ${escapeHtml(spaceTitle)}</summary>
        <form id="space-lib-create-form" class="field-row" style="margin-top:10px;align-items:end;">
          <input type="hidden" name="space_id" value="${escapeHtml(spaceId)}" />
          <label class="field"><span>Nombre *</span><input type="text" name="name" required placeholder="Ej. Guía o catálogo del área"></label>
          <label class="field"><span>Descripción corta</span><input type="text" name="description" placeholder="Para qué sirve esta biblioteca"></label>
          <label class="field"><span>Tipo</span>
            <select name="library_kind">
              <option value="guide_short">Guía corta (reglas / tips)</option>
              <option value="catalog_large">Catálogo grande (registros estructurados)</option>
            </select>
          </label>
          <button type="submit" class="btn btn-primary btn-sm">Crear Biblioteca</button>
        </form>
      </details>
    </article>
  `;
}

function renderPiecesBlock(detail) {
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
            ${list.slice(0, 80).map((p) => `<li>${escapeHtml(p.nombre)}${p.estado ? ` <small style="color:var(--text-muted);">· ${escapeHtml(p.estado.replace('_', ' '))}</small>` : ''}</li>`).join('')}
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

async function postImport(url, selection, spaces) {
  const headers = { 'x-nexus-ui-token': uiToken() };
  if (spaces?.length) headers['x-nexus-spaces'] = encodeURIComponent(spaces.join(','));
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
  const prev = await postImport('/api/knowledge/catalog/inspect', selection);
  if (!prev.ok) {
    await askChoice({
      title: 'No se puede importar',
      message: `<p><strong>${escapeHtml(selection.label)}</strong> tiene problemas de formato y no se cargó nada. Así se evita importar una biblioteca que parezca funcionar y no funcione.</p>${problemList(prev.errores)}`,
      buttons: [{ label: 'Cerrar', value: 'cerrar', kind: 'primary' }],
    });
    return;
  }
  const espacios = [...new Set([...(prev.espacios ?? []), spaceId])];
  const choice = await askChoice({
    title: `Importar "${prev.nombre}"`,
    message: `
      <p>Vas a importar una biblioteca <strong>${escapeHtml(prev.etiqueta.texto.toLowerCase())}</strong>. ${escapeHtml(prev.etiqueta.aviso)}</p>
      <p style="color:var(--text-muted);font-size:13px;">${escapeHtml(prev.etiqueta.motivo ?? '')}</p>
      <p>Trae: ${escapeHtml(contentSummary(prev))}.</p>
      ${prev.reemplaza ? `<p><strong>Ya tienes una biblioteca con este nombre corto (${escapeHtml(prev.slug)}).</strong> Se actualizará con lo que trae este archivo.</p>` : ''}
      ${prev.avisos?.length ? `<details><summary>${prev.avisos.length} aviso(s)</summary>${problemList(prev.avisos)}</details>` : ''}
      <p>Tú decides si la usas.</p>`,
    buttons: [
      { label: 'Importar', value: 'si', kind: 'primary' },
      { label: 'Cancelar', value: 'no', kind: 'secondary' },
    ],
  });
  if (choice !== 'si') return;
  const r = await postImport('/api/knowledge/catalog/import', selection, espacios);
  if (!r.importada) {
    showToast(r.errores?.[0]?.mensaje ?? 'No se pudo importar.', { type: 'err' });
    return;
  }
  state.openedSpaceLibraryId = r.id;
  showToast(`Biblioteca "${r.nombre}" importada (${r.etiqueta.texto}).`, { type: 'ok' });
  await rerender();
}

export async function handleSpaceLibrariesClick(e, rerender) {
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

  if (e.target.id === 'space-lib-seed-btn') {
    const result = await apiFetch('/api/knowledge/seed-starter', { method: 'POST', body: JSON.stringify({}) });
    state.seedResult = result;
    showToast(`Catálogo MX cargado: ${result.recipesCreated} recetas nuevas, ${result.productsCreated} insumos nuevos.`, { type: 'ok' });
    await rerender();
    return true;
  }

  const aiBtn = e.target.closest('[data-space-lib-ask-ai]');
  if (aiBtn) {
    const spaceId = aiBtn.dataset.spaceLibAskAi || 'general';
    const chatInput = document.getElementById('chat-input');
    if (chatInput) {
      chatInput.value = `Quiero agregar una entrada o guía a las bibliotecas de ${spaceId}. ¿Qué información necesitas?`;
      chatInput.focus();
      showToast('Prompt listo en el Copiloto. Envíalo o usa voz.', { type: 'info' });
    }
    return true;
  }

  return false;
}

export async function handleSpaceLibrariesSubmit(form, rerender) {
  const fd = new FormData(form);
  if (form.id === 'space-lib-create-form') {
    const kind = fd.get('library_kind') || 'guide_short';
    const spaceId = fd.get('space_id') || 'general';
    const created = await apiFetch('/api/libraries', {
      method: 'POST',
      body: JSON.stringify({
        name: fd.get('name'),
        description: String(fd.get('description') || '').trim(),
        category: `${kind}:${spaceId}`,
      }),
    });
    state.openedSpaceLibraryId = created?.id || null;
    showToast('Biblioteca creada en este espacio.', { type: 'ok' });
    await rerender();
    return true;
  }

  if (form.id === 'space-doc-create-form') {
    await apiFetch('/api/knowledge/documents', {
      method: 'POST',
      body: JSON.stringify({
        library_id: fd.get('library_id'),
        title: fd.get('title'),
        content: fd.get('content') || '',
      }),
    });
    showToast('Elemento guardado en la biblioteca.', { type: 'ok' });
    await rerender();
    return true;
  }

  if (form.id === 'space-lib-import-form') {
    const file = fd.get('file');
    if (!file || typeof file.arrayBuffer !== 'function') {
      throw new Error('Selecciona un archivo válido para importar.');
    }
    const format = String(fd.get('source_format') || 'MARKDOWN').toUpperCase();
    const isBinary = format === 'XLSX';
    const content = isBinary ? arrayBufferToBase64(await file.arrayBuffer()) : await file.text();
    const job = await apiFetch('/api/knowledge/import-content', {
      method: 'POST',
      body: JSON.stringify({
        library_id: fd.get('library_id'),
        source_format: format,
        filename: file.name || 'import',
        content,
        isBase64: isBinary,
      }),
    });
    showToast(`Importación ${job.status}: ${job.result_summary?.imported_count ?? 0} documento(s).`, { type: 'ok' });
    await rerender();
    return true;
  }

  if (form.id === 'space-lib-food-form') {
    const libId = fd.get('library_id');
    const structuredData = {
      foodGroup: fd.get('food_group'),
      averageWeightGrams: Number(fd.get('avg_weight_g') || 100),
      estimatedPrice: fd.get('avg_price') ? Number(fd.get('avg_price')) : null,
      calories: Number(fd.get('calories') || 0),
      macros: {
        proteinGrams: Number(fd.get('protein_g') || 0),
        carbsGrams: Number(fd.get('carbs_g') || 0),
        fatGrams: Number(fd.get('fat_g') || 0),
      },
      mineralsAndNutrients: String(fd.get('minerals') || '').trim(),
    };
    const foodName = String(fd.get('food_name') || '').trim();
    await apiFetch('/api/knowledge/documents', {
      method: 'POST',
      body: JSON.stringify({
        library_id: libId,
        title: `${foodName} (${structuredData.averageWeightGrams}g · ${structuredData.calories} kcal)`,
        description: `Alimento (${structuredData.foodGroup})`,
        document_type: 'JSON',
        content: JSON.stringify(structuredData, null, 2),
        metadata: { libraryKind: 'catalog_large', category: 'foods', structuredData },
      }),
    });
    showToast(`Alimento "${foodName}" guardado.`, { type: 'ok' });
    await rerender();
    return true;
  }

  return false;
}
