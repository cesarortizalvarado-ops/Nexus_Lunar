import { apiFetch, escapeHtml, FALLBACK_CLINICAL_RANGES, FALLBACK_EXERCISES, showToast } from '../api.js';
import { state } from '../state.js';

function arrayBufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function classifyLibraryKind(lib) {
  const cat = String(lib?.category || '').toLowerCase();
  if (cat.startsWith('catalog_large') || /food|alimento|recipe|receta|exercise|ejerc/.test(cat)) {
    return 'catalog_large';
  }
  return 'guide_short';
}

export async function renderLibrariesView(contentEl) {
  const [libraries, documents, formats] = await Promise.all([
    apiFetch('/api/libraries'),
    apiFetch('/api/knowledge/documents'),
    apiFetch('/api/knowledge/formats').catch(() => ['MARKDOWN', 'JSON', 'CSV', 'XLSX']),
  ]);
  state.libraries = libraries || [];
  state.libraryDocuments = documents || [];
  state.knowledgeFormats = Array.isArray(formats) ? formats : ['MARKDOWN', 'JSON', 'CSV', 'XLSX'];

  if (!state.selectedLibraryId && state.libraries.length > 0) {
    state.selectedLibraryId = state.libraries[0].id;
  }

  const largeLibs = state.libraries.filter((l) => classifyLibraryKind(l) === 'catalog_large');
  const shortLibs = state.libraries.filter((l) => classifyLibraryKind(l) === 'guide_short');
  const exercises = state.catalog?.standardExercises || FALLBACK_EXERCISES;
  const clinicalRanges = state.catalog?.clinicalRanges || FALLBACK_CLINICAL_RANGES;

  contentEl.innerHTML = `
    <section class="notion-page-hero">
      <div class="notion-hero-title">
        <div class="notion-hero-icon" aria-hidden="true">📚</div>
        <div>
          <h2>Bibliotecas de Conocimiento Externo</h2>
          <p>Catálogos grandes (alimentos, recetas enlazables, ejercicios) y guías cortas (reglas nutricionales, salud, finanzas).</p>
        </div>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <button type="button" class="btn btn-secondary btn-sm" id="lib-ask-ai-btn">✦ Agregar con ayuda de la IA</button>
        <button type="button" class="btn btn-primary btn-sm" id="lib-seed-starter-btn">Cargar Semilla MX (15 Recetas + 27 Insumos)</button>
      </div>
    </section>

    <div class="stats-grid">
      <div class="stat-box"><span>CATÁLOGOS GRANDES</span><strong>${largeLibs.length}</strong><small>Alimentos, recetas y ejercicios</small></div>
      <div class="stat-box"><span>GUÍAS CORTAS</span><strong>${shortLibs.length}</strong><small>Recomendaciones rápidas</small></div>
      <div class="stat-box"><span>DOCUMENTOS TOTALES</span><strong>${state.libraryDocuments.length}</strong><small>Enlazables con el planificador</small></div>
      <div class="stat-box"><span>FORMATOS SOPORTADOS</span><strong>${escapeHtml(state.knowledgeFormats.join(' · '))}</strong><small>Importación directa o vía IA</small></div>
    </div>

    ${
      state.seedResult
        ? `
      <div class="alert-banner ok">
        <span>
          <strong>Catálogo sincronizado:</strong> ${state.seedResult.productsCreated} productos creados (${state.seedResult.productsExisting} existentes) ·
          ${state.seedResult.recipesCreated} recetas creadas (${state.seedResult.recipesExisting} existentes).
        </span>
      </div>
    `
        : ''
    }

    <div class="grid-2">
      <article class="card">
        <div class="card-head">
          <div>
            <h3>Crear Apartado / Biblioteca</h3>
            <small>Elige si será un Catálogo Grande (tablas enlazables) o una Guía Corta</small>
          </div>
        </div>
        <form id="lib-create-form" class="list-stack" style="margin-bottom:12px;">
          <div class="field-row">
            <label class="field"><span>Nombre</span><input type="text" name="name" required placeholder="Ej. Alimentos Base MX o Guía Déficit Seguro"></label>
            <label class="field"><span>Tipo de biblioteca</span>
              <select name="library_kind">
                <option value="catalog_large">Catálogo Grande (Alimentos / Recetas / Ejercicios)</option>
                <option value="guide_short">Guía Corta (Recomendaciones y Reglas)</option>
              </select>
            </label>
            <label class="field"><span>Categoría</span>
              <select name="sub_category">
                <option value="foods">Alimentos y Nutrientes</option>
                <option value="recipes">Recetas de Cocina</option>
                <option value="exercises">Ejercicios por Zona</option>
                <option value="nutrition_guide">Recomendación Nutricional</option>
                <option value="finance_guide">Finanzas / Contabilidad</option>
                <option value="wellbeing_guide">Salud Mental / Estrés</option>
                <option value="general">General</option>
              </select>
            </label>
          </div>
          <div><button type="submit" class="btn btn-primary btn-sm">Crear Biblioteca</button></div>
        </form>
        <div class="list-stack">
          ${state.libraries
            .map((lib) => {
              const kind = classifyLibraryKind(lib);
              return `
              <div class="list-row">
                <span><strong>${escapeHtml(lib.name)}</strong> <small style="color:var(--text-secondary);">(${escapeHtml(lib.category || 'general')})</small></span>
                <span class="badge ${kind === 'catalog_large' ? 'badge-accent' : 'badge-ok'}">${kind === 'catalog_large' ? 'Catálogo Grande' : 'Guía Corta'}</span>
              </div>
            `;
            })
            .join('') || '<small>Sin bibliotecas creadas aún.</small>'}
        </div>
      </article>

      <article class="card">
        <div class="card-head">
          <div>
            <h3>Subir Archivo Externo</h3>
            <small>Selecciona el formato e importa alimentos, recetas o guías desde tu equipo</small>
          </div>
        </div>
        <form id="lib-import-form" class="list-stack">
          <label class="field"><span>Biblioteca destino</span>
            <select name="library_id" required>
              ${state.libraries.map((l) => `<option value="${escapeHtml(l.id)}" ${l.id === state.selectedLibraryId ? 'selected' : ''}>${escapeHtml(l.name)}</option>`).join('') || '<option value="">Crea una biblioteca primero</option>'}
            </select>
          </label>
          <div class="field-row">
            <label class="field"><span>Formato de información</span>
              <select name="source_format">
                ${state.knowledgeFormats.map((fmt) => `<option value="${escapeHtml(fmt)}">${escapeHtml(fmt)}</option>`).join('')}
              </select>
            </label>
            <label class="field"><span>Archivo (.md, .json, .csv, .xlsx)</span>
              <input type="file" name="file" accept=".md,.markdown,.json,.csv,.xlsx" required>
            </label>
          </div>
          <div><button type="submit" class="btn btn-primary btn-sm" ${state.libraries.length === 0 ? 'disabled' : ''}>Importar Archivo a Biblioteca</button></div>
        </form>
      </article>
    </div>

    <div class="grid-2">
      <article class="card">
        <div class="card-head">
          <div>
            <h3>Agregar Alimento Estructurado (Catálogo Grande)</h3>
            <small>Incluye peso promedio, calorías, macronutrientes y minerales clave</small>
          </div>
        </div>
        <form id="lib-food-form" class="list-stack">
          <div class="field-row">
            <label class="field"><span>Nombre del alimento</span><input type="text" name="food_name" required placeholder="Ej. Pechuga de pollo asada"></label>
            <label class="field"><span>Grupo</span>
              <select name="food_group">
                <option value="carnes_aves">Carnes y Aves</option>
                <option value="pescados">Pescados y Mariscos</option>
                <option value="frutas">Frutas</option>
                <option value="verduras">Verduras</option>
                <option value="lacteos">Lácteos</option>
                <option value="cereales_legumbres">Cereales y Legumbres</option>
                <option value="grasas_semillas">Grasas y Semillas</option>
              </select>
            </label>
            <label class="field"><span>Peso promedio (g)</span><input type="number" name="avg_weight_g" min="1" step="1" value="100" required></label>
            <label class="field"><span>Precio prom. ($)</span><input type="number" name="avg_price" min="0" step="0.5" placeholder="28"></label>
          </div>
          <div class="field-row">
            <label class="field"><span>Calorías (kcal)</span><input type="number" name="calories" min="0" step="1" required placeholder="165"></label>
            <label class="field"><span>Proteína (g)</span><input type="number" name="protein_g" min="0" step="0.1" value="0"></label>
            <label class="field"><span>Carbohidratos (g)</span><input type="number" name="carbs_g" min="0" step="0.1" value="0"></label>
            <label class="field"><span>Grasas (g)</span><input type="number" name="fat_g" min="0" step="0.1" value="0"></label>
          </div>
          <div class="field-row">
            <label class="field"><span>Vitaminas y Minerales (ej. Hierro 1mg, Potasio 256mg, Sodio 74mg)</span>
              <input type="text" name="minerals" placeholder="Hierro 1.0mg, Potasio 256mg, Calcio 15mg, Sodio 74mg">
            </label>
          </div>
          <div><button type="submit" class="btn btn-primary btn-sm">Guardar Alimento en Catálogo</button></div>
        </form>
      </article>

      <article class="card">
        <div class="card-head">
          <div>
            <h3>Agregar Guía Corta o Documento (${state.libraryDocuments.length})</h3>
            <small>Reglas nutricionales, ejercicios por zona o finanzas prácticas</small>
          </div>
        </div>
        <form id="doc-create-form" class="list-stack" style="margin-bottom:12px;">
          <select name="library_id" required>
            ${state.libraries.map((l) => `<option value="${escapeHtml(l.id)}" ${l.id === state.selectedLibraryId ? 'selected' : ''}>${escapeHtml(l.name)}</option>`).join('') || '<option value="">Crea o siembra una biblioteca primero</option>'}
          </select>
          <input type="text" name="title" required placeholder="Título (ej. Pérdida segura: 0.5 kg por semana)...">
          <textarea name="content" rows="3" placeholder="Recomendación breve, pasos o valores de referencia..."></textarea>
          <button type="submit" class="btn btn-primary btn-sm" ${state.libraries.length === 0 ? 'disabled' : ''}>Guardar Documento</button>
        </form>
        <div class="list-stack" style="max-height:200px;overflow:auto;">
          ${state.libraryDocuments
            .slice(0, 20)
            .map(
              (doc) => `
            <div class="list-row">
              <span><strong>${escapeHtml(doc.title)}</strong></span>
              <span class="badge badge-accent">${escapeHtml(doc.document_type || 'MARKDOWN')}</span>
            </div>
          `
            )
            .join('') || '<small>Sin documentos indexados.</small>'}
        </div>
      </article>
    </div>

    <div class="grid-2">
      <article class="card">
        <div class="card-head"><h3>Ejercicios Base (Catálogo del Núcleo)</h3></div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Nombre</th><th>Categoría</th><th>METs</th><th>Duración base</th></tr></thead>
            <tbody>
              ${exercises
                .map(
                  (ex) => `
                <tr>
                  <td>${escapeHtml(ex.name)}</td>
                  <td><span class="badge">${escapeHtml(ex.category)}</span></td>
                  <td class="mono">${escapeHtml(ex.mets)}</td>
                  <td class="mono">${escapeHtml(ex.defaultDurationMinutes ?? 30)} min</td>
                </tr>
              `
                )
                .join('')}
            </tbody>
          </table>
        </div>
      </article>

      <article class="card">
        <div class="card-head"><h3>Referencias Clínicas Canónicas</h3></div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Biomarcador</th><th>Mín</th><th>Máx</th><th>Unidad</th></tr></thead>
            <tbody>
              ${Object.values(clinicalRanges)
                .map(
                  (r) => `
                <tr>
                  <td>${escapeHtml(r.label)}</td>
                  <td class="mono">${escapeHtml(r.min)}</td>
                  <td class="mono">${escapeHtml(r.max)}</td>
                  <td>${escapeHtml(r.unit)}</td>
                </tr>
              `
                )
                .join('')}
            </tbody>
          </table>
        </div>
      </article>
    </div>
  `;
}

export async function handleLibrariesClick(e, rerender) {
  if (e.target.id === 'lib-seed-starter-btn') {
    const result = await apiFetch('/api/knowledge/seed-starter', { method: 'POST', body: JSON.stringify({}) });
    state.seedResult = result;
    showToast(`Catálogo cargado: ${result.recipesCreated} recetas nuevas, ${result.productsCreated} insumos nuevos.`, { type: 'ok' });
    await rerender();
    return true;
  }

  if (e.target.id === 'lib-ask-ai-btn') {
    const chatInput = document.getElementById('chat-input');
    if (chatInput) {
      chatInput.value = 'Quiero agregar a mis bibliotecas un alimento o una guía corta nutricional. ¿Qué datos necesitas?';
      chatInput.focus();
      showToast('Prompt cargado en el Copiloto. Envíalo o dicta por voz.', { type: 'info' });
    }
    return true;
  }

  return false;
}

export async function handleLibrariesSubmit(form, rerender) {
  const fd = new FormData(form);
  if (form.id === 'lib-create-form') {
    const kind = fd.get('library_kind') || 'guide_short';
    const subCat = fd.get('sub_category') || 'general';
    await apiFetch('/api/libraries', {
      method: 'POST',
      body: JSON.stringify({
        name: fd.get('name'),
        category: `${kind}:${subCat}`,
      }),
    });
    showToast('Biblioteca creada.', { type: 'ok' });
    await rerender();
    return true;
  }

  if (form.id === 'lib-import-form') {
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

  if (form.id === 'lib-food-form') {
    let foodLib = state.libraries.find((l) => /alimentos|foods/i.test(l.name) || String(l.category || '').includes('foods'));
    if (!foodLib) {
      foodLib = await apiFetch('/api/libraries', {
        method: 'POST',
        body: JSON.stringify({
          name: 'Catálogo de Alimentos y Nutrientes',
          category: 'catalog_large:foods',
        }),
      });
    }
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
        library_id: foodLib.id,
        title: `${foodName} (${structuredData.averageWeightGrams}g · ${structuredData.calories} kcal)`,
        description: `Alimento (${structuredData.foodGroup})`,
        document_type: 'JSON',
        content: JSON.stringify(structuredData, null, 2),
        metadata: { libraryKind: 'catalog_large', category: 'foods', structuredData },
      }),
    });
    showToast(`Alimento "${foodName}" guardado en Catálogo de Alimentos.`, { type: 'ok' });
    await rerender();
    return true;
  }

  if (form.id === 'doc-create-form') {
    await apiFetch('/api/knowledge/documents', {
      method: 'POST',
      body: JSON.stringify({
        library_id: fd.get('library_id'),
        title: fd.get('title'),
        content: fd.get('content') || '',
      }),
    });
    showToast('Documento guardado en biblioteca.', { type: 'ok' });
    await rerender();
    return true;
  }
  return false;
}
