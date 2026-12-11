import { apiFetch, escapeHtml, shiftDateIso, showToast, todayLocalIso } from '../api.js';
import { state } from '../state.js';
import { loadAreasData, renderInventoryTab } from './areas-view.js';
import {
  filterLibrariesForSpace,
  loadSpaceLibraries,
  renderSpaceLibrariesSection,
  renderSpaceSubTabs,
} from './space-libraries-widget.js';

export async function renderNutritionView(contentEl) {
  const refDate = todayLocalIso(state.health?.timezone);
  const [_, spaceLibs, mealsMemory, foodLinks, foodChoices] = await Promise.all([
    loadAreasData(),
    loadSpaceLibraries('nutrition'),
    apiFetch(`/api/night/food-log?from=${shiftDateIso(refDate, -7)}&to=${refDate}`).catch(() => []),
    apiFetch('/api/food/links').catch(() => []),
    apiFetch('/api/knowledge/authoring/choices?tipo=alimento').catch(() => []),
  ]);

  const activeTab = state.spaceTabs?.nutrition || 'progress';
  const recentMeals = (Array.isArray(mealsMemory) ? mealsMemory : []).slice(0, 8);
  const nutritionDocCount = (state.libraryDocuments || []).filter((d) =>
    spaceLibs.some((l) => l.id === d.library_id)
  ).length;

  let bodyHtml = '';
  if (activeTab === 'progress') {
    bodyHtml = `
      <div class="stats-grid">
        <div class="stat-box"><span>CATÁLOGO DE ALIMENTOS</span><strong>${state.inventoryProducts.length}</strong><small>Fichas base (no implica stock en casa)</small></div>
        <div class="stat-box"><span>EXISTENCIAS EN DESPENSA</span><strong>${state.inventoryStock.length}</strong><small>${state.inventoryStock.length > 0 ? 'Lotes físicos disponibles hoy' : 'Sin lotes en casa aún'}</small></div>
        <div class="stat-box"><span>RECETAS Y GUÍAS</span><strong>${nutritionDocCount}</strong><small>${spaceLibs.length} biblioteca(s) de nutrición</small></div>
        <div class="stat-box"><span>COMIDAS REGISTRADAS</span><strong>${recentMeals.length}</strong><small>${recentMeals.length > 0 ? 'Historial reciente de ingesta' : 'Sin comidas registradas hoy'}</small></div>
      </div>

      ${
        state.inventoryProducts.length === 0 || spaceLibs.length === 0
          ? `
        <div class="alert-banner warn">
          <span>Aún faltan recetas o insumos base para armar tu menú semanal automático.</span>
          <button type="button" class="btn btn-primary btn-sm" id="nutrition-seed-btn">Cargar Semilla MX (15 Recetas + 27 Insumos)</button>
        </div>
      `
          : ''
      }

      <div class="grid-2">
        <article class="card">
          <div class="card-head">
            <div>
              <h3>Avances de Alimentación</h3>
              <small>Últimas comidas o registros nutricionales capturados</small>
            </div>
            <button type="button" class="btn btn-primary btn-sm" data-space-tab-space="nutrition" data-space-tab="update">✏️ Registrar comida</button>
          </div>
          <div class="list-stack">
            ${
              recentMeals.length > 0
                ? recentMeals
                    .map(
                      (m) => `
                  <div class="list-row">
                    <span>${escapeHtml(`${m.fecha}${m.momento ? ` · ${m.momento}` : ''}: ${m.titulo}`)}</span>
                    <small>${escapeHtml([m.estado === 'completed' ? 'Comido' : m.estado, m.energia_kcal_estimada !== null ? `${m.energia_kcal_estimada} kcal (estimado)` : null, m.nota].filter(Boolean).join(' · ').slice(0, 120))}</small>
                  </div>
                `
                    )
                    .join('')
                : '<small style="color:var(--text-secondary);">Sin comidas registradas todavía. Captura una o pídele al Copiloto que anote lo que comiste.</small>'
            }
          </div>
        </article>

        <article class="card">
          <div class="card-head">
            <div>
              <h3>Conexión con Agenda y Lista del Súper</h3>
              <small>Las recetas y tu despensa descuentan faltantes automáticamente en tu plan semanal</small>
            </div>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button type="button" class="btn btn-secondary btn-sm" data-jump-view="plan">📅 Ver Agenda Semanal y Menú</button>
            <button type="button" class="btn btn-secondary btn-sm" data-space-tab-space="nutrition" data-space-tab="configure">⚙️ Editar Despensa</button>
            <button type="button" class="btn btn-secondary btn-sm" data-space-tab-space="nutrition" data-space-tab="libraries">📚 Ver Recetas y Alimentos</button>
          </div>
        </article>
      </div>
      ${renderFoodLinksCard(foodLinks, foodChoices)}
    `;
  } else if (activeTab === 'update') {
    bodyHtml = `
      <article class="card">
        <div class="card-head">
          <div>
            <h3>Registrar Comida o Consumo del Día</h3>
            <small>Lleva bitácora rápida de lo que comes; luego la Agenda Semanal y los análisis cruzan tus macros</small>
          </div>
        </div>
        <form id="nutrition-meal-form" class="field-row" style="align-items:end;">
          <label class="field"><span>Fecha</span><input type="date" name="meal_date" value="${escapeHtml(refDate)}" required></label>
          <label class="field"><span>Tiempo</span>
            <select name="meal_slot">
              <option value="Desayuno">Desayuno</option>
              <option value="Comida" selected>Comida</option>
              <option value="Cena">Cena</option>
              <option value="Colación">Colación</option>
            </select>
          </label>
          <label class="field"><span>Platillo o alimento *</span><input type="text" name="meal_name" required placeholder="Ej. Pechuga a la plancha con arroz"></label>
          <label class="field"><span>Calorías aprox.</span><input type="number" name="calories" min="0" step="10" placeholder="550"></label>
          <label class="field"><span>Notas / Hidratación</span><input type="text" name="meal_note" placeholder="Ej. 1.5L de agua"></label>
          <button type="submit" class="btn btn-primary">Guardar Comida</button>
        </form>
      </article>
      ${renderInventoryTab()}
    `;
  } else if (activeTab === 'configure') {
    bodyHtml = `
      <article class="card">
        <div class="card-head">
          <div>
            <h3>Catálogo Inicial MX</h3>
            <small>Carga o sincroniza los 27 insumos base y 15 recetas saludables sin duplicar registros</small>
          </div>
          <button type="button" class="btn btn-primary btn-sm" id="nutrition-seed-btn">Cargar Semilla MX (15 Recetas + 27 Insumos)</button>
        </div>
      </article>
      ${renderInventoryTab()}
    `;
  } else {
    bodyHtml = renderSpaceLibrariesSection('nutrition', {
      spaceTitle: 'Nutrición y Alimentación',
      allowFoodForm: true,
      allowSeedMx: true,
    });
  }

  const libCount = filterLibrariesForSpace('nutrition', state.libraries).length;

  contentEl.innerHTML = `
    <section class="notion-page-hero">
      <div class="notion-hero-title">
        <div class="notion-hero-icon" aria-hidden="true">🥗</div>
        <div>
          <h2>Nutrición y Alimentación</h2>
          <p>Menús, registro diario de comidas, despensa, lista del súper, recetas y catálogo de alimentos.</p>
        </div>
      </div>
      <span class="badge badge-ok">${libCount} biblioteca(s)</span>
    </section>

    ${renderSpaceSubTabs('nutrition', activeTab, { libraries: libCount })}
    ${bodyHtml}
  `;
}

// H-5: enlazar productos comprados con alimentos de la biblioteca (precio real en la lista de compras)
function renderFoodLinksCard(links = [], foods = []) {
  const products = state.inventoryProducts ?? [];
  const foodName = new Map(foods.map((f) => [f.id, f.nombre]));
  return `
    <article class="card">
      <div class="card-head">
        <div>
          <h3>Precios reales de tus compras</h3>
          <small>Une un producto que compras con su alimento de la biblioteca. La lista del súper usará lo que pagaste (últimos 90 días) en lugar del precio de referencia.</small>
        </div>
      </div>
      <div class="list-stack">
        ${links.length ? links.map((l) => `
          <div class="list-row">
            <span>${escapeHtml(l.product_name ?? l.product_id)} → ${escapeHtml(foodName.get(l.food_id) ?? l.food_id)}</span>
            <small>${escapeHtml(String(l.grams_per_unit))} g por unidad</small>
            <button type="button" class="btn btn-secondary btn-sm" data-food-unlink="${escapeHtml(l.food_id)}" data-product="${escapeHtml(l.product_id)}">Quitar</button>
          </div>`).join('') : '<small style="color:var(--text-secondary);">Aún no hay enlaces: la lista del súper usa los precios de referencia de la biblioteca.</small>'}
      </div>
      ${products.length && foods.length ? `
      <form id="food-link-form" class="field-row" style="align-items:end;">
        <label class="field"><span>Producto comprado</span>
          <select name="product_id" required>${products.map((p) => `<option value="${escapeHtml(p.id)}">${escapeHtml(p.name)} (${escapeHtml(p.unit)})</option>`).join('')}</select>
        </label>
        <label class="field"><span>Alimento de la biblioteca</span>
          <select name="food_id" required>${foods.map((f) => `<option value="${escapeHtml(f.id)}">${escapeHtml(f.nombre)}</option>`).join('')}</select>
        </label>
        <label class="field"><span>Gramos por unidad</span><input type="number" name="grams_per_unit" min="1" step="1" value="1000" required></label>
        <button type="submit" class="btn btn-primary btn-sm">Enlazar</button>
      </form>` : '<small style="color:var(--text-secondary);">Para enlazar necesitas productos en el catálogo y una biblioteca con alimentos.</small>'}
    </article>`;
}

export async function handleNutritionClick(e, rerender) {
  const unlink = e.target.closest?.('[data-food-unlink]');
  if (unlink) {
    await apiFetch('/api/food/links', { method: 'DELETE', body: JSON.stringify({ food_id: unlink.dataset.foodUnlink, product_id: unlink.dataset.product }) });
    showToast('Enlace quitado. Se puede deshacer desde la bitácora.', { type: 'ok' });
    await rerender();
    return true;
  }
  if (e.target.id === 'nutrition-seed-btn') {
    const result = await apiFetch('/api/knowledge/seed-starter', { method: 'POST', body: JSON.stringify({}) });
    state.seedResult = result;
    showToast(`Catálogo MX cargado: ${result.recipesCreated} recetas nuevas, ${result.productsCreated} insumos nuevos.`, { type: 'ok' });
    await rerender();
    return true;
  }
  return false;
}

export async function handleNutritionSubmit(form, rerender) {
  if (form.id === 'food-link-form') {
    const fd = new FormData(form);
    await apiFetch('/api/food/links', { method: 'POST', body: JSON.stringify({ product_id: fd.get('product_id'), food_id: fd.get('food_id'), grams_per_unit: Number(fd.get('grams_per_unit')) }) });
    showToast('Enlace guardado: la próxima lista del súper usará el precio de tus compras.', { type: 'ok' });
    await rerender();
    return true;
  }
  if (form.id !== 'nutrition-meal-form') return false;
  const fd = new FormData(form);
  const date = fd.get('meal_date');
  const slot = fd.get('meal_slot');
  const name = String(fd.get('meal_name') || '').trim();
  const calories = fd.get('calories') ? Number(fd.get('calories')) : null;
  const note = String(fd.get('meal_note') || '').trim();

  // H-47: va a lo que pasó en el día (fuera del menú), que es lo que suma la cuenta real de comida
  await apiFetch('/api/night/reality', {
    method: 'PATCH',
    body: JSON.stringify({
      date,
      title: name,
      status: 'completed',
      notes: note || null,
      details: { comida_fuera: true, momento: slot, ...(calories !== null ? { energia_kcal_estimada: calories } : {}) },
    }),
  });
  showToast(`${slot} registrado: ${name}.`, { type: 'ok' });
  await rerender();
  return true;
}
