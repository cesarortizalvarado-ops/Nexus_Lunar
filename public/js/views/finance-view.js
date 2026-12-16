import { renderBankImportCard } from './imports-widget.js';
import { renderSiblingTabs } from './space-extras.js';
import { apiFetch, diaMes, escapeHtml, showToast, todayLocalIso } from '../api.js';
import { humanizeStatus, isEnoughData } from '../human-labels.js';
import { renderProgressBarSvg } from '../charts-svg.js';
import { state } from '../state.js';
import { cifraDisponible, pesos } from './money-figure.js';
import { nivelDeTope, semaforo } from '../semaforo.js';
import { loadAreasData, renderFinanceTab } from './areas-view.js';
import { loadSpacesData, renderCommitmentsCard } from './spaces-view.js';
import {
  loadSpaceLibraries,
  renderSpaceSubTabs,
} from './space-libraries-widget.js';

function arrayBufferToBase64Finance(buffer) {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export async function renderFinanceView(contentEl) {
  const refDate = todayLocalIso(state.health?.timezone);
  const [_, snap, readiness, spaceLibs, receipts] = await Promise.all([
    loadAreasData(),
    loadSpacesData(),
    apiFetch(`/api/system/readiness?referenceDate=${encodeURIComponent(refDate)}`).catch(() => null),
    loadSpaceLibraries('finance'),
    apiFetch('/api/vault/receipts').catch(() => []),
  ]);
  state.readiness = readiness;
  state.receipts = Array.isArray(receipts) ? receipts : [];

  const activeTab = state.spaceTabs?.finance || 'progress';
  const currencies = Object.values(state.financeSummary?.currencies || {});
  const hasAccounts = state.financeAccounts.length > 0;
  const primary = currencies[0] || {
    currency: 'MXN',
    calculated_balance: 0,
    available_money: 0,
    total_income: 0,
    total_expense: 0,
  };
  const commitments = snap?.profile?.recurringCommitments || snap?.profile?.fixedCommitments || [];
  const commitmentsCount = commitments.length;
  const unpaidCount = (snap?.unpaidCommitments || []).length;
  const ant = readiness?.antExpenseAlert;
  const budget = readiness?.budgetAlert;
  const enoughTx = isEnoughData(state.financeTransactions.length, 3);
  const expenseCount = state.financeTransactions.filter((t) => t.transaction_type === 'EXPENSE').length;
  const employments = Array.isArray(snap?.profile?.employments) ? snap.profile.employments : [];
  const empFreqLabels = { weekly: 'Semanal', biweekly: 'Quincenal', monthly: 'Mensual', annual: 'Anual' };

  let bodyHtml = '';
  if (activeTab === 'progress') {
    bodyHtml = `
      <div class="stats-grid">
        ${hasAccounts ? cifraDisponible(primary) : `<div class="stat-box"><span>Disponible</span><strong>Sin cuentas</strong><button type="button" class="btn btn-primary btn-sm" data-space-tab-space="finance" data-space-tab="update">Crear mi cuenta</button></div>`}
        ${hasAccounts ? `<div class="stat-box"><span>Saldo</span><strong>${pesos(primary.calculated_balance)}</strong><small>Ingresos menos gastos</small></div>
        <div class="stat-box"><span>Comprometido</span><strong>${pesos(primary.committed_amount)}</strong><small>${primary.committed_items?.length ?? 0} pago(s)${primary.committed_until ? ` hasta el ${diaMes(primary.committed_until)}` : ''}</small></div>` : ''}
        <div class="stat-box"><span>INGRESOS</span><strong>${hasAccounts ? pesos(primary.total_income) : 'Sin datos'}</strong><small>${state.financeAccounts.length} cuenta(s) activa(s)</small></div>
        <div class="stat-box"><span>GASTOS</span><strong>${state.financeTransactions.length > 0 ? pesos(primary.total_expense) : 'Sin datos'}</strong><small>${expenseCount} gasto(s) · ${state.financeTransactions.length} mov. totales</small></div>
        <div class="stat-box"><span>GASTOS HORMIGA (30D)</span><strong>${!enoughTx ? 'Pocos datos' : ant?.detected ? `$${escapeHtml(ant.totalMonthlyLeak)}` : 'Sin fugas'}</strong><small>${!enoughTx ? 'Se requieren ≥3 movimientos' : ant?.detected ? `Proyección anual: $${escapeHtml(ant.annualizedLeak)}` : 'Consumo bajo control'}</small></div>
      </div>

      ${
        budget?.hasData
          ? `
        <article class="card" style="margin-bottom:14px;">
          <div class="card-head">
            <div>
              <h3>Presupuesto Mensual</h3>
              <small>${escapeHtml(budget.message)}</small>
            </div>
            ${semaforo(nivelDeTope(Number(budget.pct) / 100)[0], `${nivelDeTope(Number(budget.pct) / 100)[1]}: ${budget.pct}% usado`)}
          </div>
          ${renderProgressBarSvg(Number(budget.spent || 0) / Number(budget.budgetLimit || 1), `$${budget.spent} / $${budget.budgetLimit}`, { tope: true })}
        </article>
      `
          : `
        <article class="card" style="margin-bottom:14px;">
          <div class="card-head">
            <div>
              <h3>Presupuesto Mensual</h3>
              <small>Sin presupuesto mensual configurado (gasto del mes: $${escapeHtml(budget?.spent ?? 0)})</small>
            </div>
            <span class="badge">Opcional</span>
          </div>
        </article>
      `
      }

      ${
        ant?.detected
          ? `<div class="alert-banner warn"><span><strong>Gastos hormiga detectados:</strong> ${escapeHtml(ant.message)}</span></div>`
          : ''
      }

      <div class="grid-2">
        <article class="card">
          <div class="card-head">
            <div>
              <h3>Últimos Movimientos</h3>
              <small>Vista rápida de tus ingresos y gastos más recientes</small>
            </div>
            <button type="button" class="btn btn-primary btn-sm" data-space-tab-space="finance" data-space-tab="update">Registrar / Tickets</button>
          </div>
          <div class="list-stack">
            ${
              state.financeTransactions
                .slice(0, 6)
                .map(
                  (tx) => `
                <div class="list-row">
                  <span><strong>${escapeHtml(tx.description)}</strong> <small>(${escapeHtml(tx.category)})</small></span>
                  <span class="mono badge ${tx.transaction_type === 'INCOME' ? 'badge-ok' : 'badge-warn'}">${tx.transaction_type === 'INCOME' ? '+' : '-'}$${escapeHtml(tx.amount)}</span>
                </div>
              `
                )
                .join('') || '<small style="color:var(--text-secondary);">Sin transacciones registradas todavía.</small>'
            }
          </div>
        </article>

        <article class="card">
          <div class="card-head">
            <div>
              <h3>Suscripciones y Pagos Fijos</h3>
              <small>${commitmentsCount === 0 ? 'Sin suscripciones o pagos recurrentes aún' : unpaidCount > 0 ? `${unpaidCount} pago(s) pendiente(s) de confirmar` : 'Todos tus pagos recurrentes están al día'}</small>
            </div>
            <button type="button" class="btn btn-secondary btn-sm" data-space-tab-space="finance" data-space-tab="configure">Modificar pagos fijos</button>
          </div>
          <div class="list-stack">
            ${
              commitments
                .slice(0, 6)
                .map(
                  (c) => `
                <div class="list-row">
                  <span>${escapeHtml(c.name)} <small>(${escapeHtml(empFreqLabels[c.recurrence || c.frequency || 'monthly'] || c.recurrence || c.frequency)})</small></span>
                  <span class="mono">$${escapeHtml(c.amount)}</span>
                </div>
              `
                )
                .join('') || '<small style="color:var(--text-secondary);">Aún no tienes suscripciones o pagos recurrentes configurados.</small>'
            }
          </div>
        </article>
      </div>

      ${
        employments.length > 0
          ? `
        <article class="card">
          <div class="card-head">
            <div>
              <h3>Ingresos Esperados por Empleo</h3>
              <small>Fuente única desde tus horarios laborales; confirma aquí tu cobro sin duplicar captura</small>
            </div>
            <button type="button" class="btn btn-secondary btn-sm" data-jump-view="career">Editar empleos</button>
          </div>
          <div class="list-stack">
            ${employments
              .map((emp) => {
                const incAmt = emp.income?.amount ?? emp.fixedIncome?.amount ?? 0;
                const incFreq = emp.income?.frequency ?? emp.fixedIncome?.frequency ?? 'biweekly';
                const freqText = empFreqLabels[incFreq] || incFreq;
                return `
                <div class="list-row">
                  <span><strong>${escapeHtml(emp.title || 'Empleo')}</strong> <small>(${escapeHtml(freqText)})</small></span>
                  <div style="display:flex;gap:8px;align-items:center;">
                    <span class="mono">$${escapeHtml(incAmt)}</span>
                    ${
                      incAmt > 0 && hasAccounts
                        ? `<button type="button" class="btn btn-primary btn-sm" data-confirm-emp-income="${escapeHtml(emp.title || 'Nómina')}" data-emp-amount="${escapeHtml(incAmt)}">Confirmar cobro en Finanzas</button>`
                        : ''
                    }
                  </div>
                </div>
              `;
              })
              .join('')}
          </div>
        </article>
      `
          : ''
      }

      <article class="card">
        <div class="card-head">
          <div>
            <h3>Bóveda de Tickets y Comprobantes (${state.receipts.length})</h3>
            <small>Respaldo local en disco (incluido en tus exportaciones .tar.gz) y bitácora reversible si los vinculas a Finanzas</small>
          </div>
          <button type="button" class="btn btn-secondary btn-sm" data-space-tab-space="finance" data-space-tab="update">+ Subir comprobante</button>
        </div>
        <div class="list-stack">
          ${
            state.receipts
              .slice(0, 8)
              .map(
                (r) => `
              <div class="list-row" style="flex-wrap:wrap;gap:8px;">
                <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;">
                  ${/\.pdf$/i.test(r.filename)
                    ? `<a class="btn btn-secondary btn-sm" href="/comprobantes/${escapeHtml(r.id)}" download="${escapeHtml(r.filename)}">PDF</a>`
                    : `<details class="ticket-view"><summary aria-label="Ver ticket de ${escapeHtml(r.merchant)}"><img class="ticket-thumb" src="/comprobantes/${escapeHtml(r.id)}" alt="Ticket de ${escapeHtml(r.merchant)}" loading="lazy"></summary></details>`}
                  <strong>${escapeHtml(r.merchant)}</strong>
                  <small> (${escapeHtml(r.date)} · ${escapeHtml(r.category)}${r.pdfTextExtracted ? ' · PDF' : ''})</small>
                </div>
                <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;">
                  <span class="mono badge">${r.total !== null ? `$${escapeHtml(r.total)}` : escapeHtml(r.filename)}</span>
                  <span class="badge ${r.recordedTxId ? 'badge-ok' : 'badge-warn'}">${r.recordedTxId ? 'Registrado en Finanzas' : 'Sin registrar en Finanzas'}</span>
                  ${
                    !r.recordedTxId && hasAccounts
                      ? `${
                          !(r.total > 0)
                            ? `<input type="number" step="0.01" min="0.01" placeholder="Monto $" class="receipt-link-amount" data-receipt-id="${escapeHtml(r.id)}" style="width:95px;padding:4px 6px;font-size:12px;">`
                            : ''
                        }<button type="button" class="btn btn-primary btn-sm" data-record-receipt-expense="${escapeHtml(r.id)}" data-receipt-amount="${escapeHtml(r.total ?? '')}">Registrar gasto</button>`
                      : ''
                  }
                </div>
              </div>
            `
              )
              .join('') || '<small style="color:var(--text-secondary);">Aún no has guardado tickets de súper, gasolina o comprobantes.</small>'
          }
        </div>
      </article>
    `;
  } else if (activeTab === 'update') {
    bodyHtml = `
      ${renderFinanceTab()}
      <article class="card" style="margin-top:14px;">
        <div class="card-head">
          <div>
            <h3>Guardar Ticket, Boleto o Comprobante en Bóveda Local</h3>
            <small>Guarda la imagen o PDF localmente y opcionalmente extrae monto y comercio con Visión IA</small>
          </div>
        </div>
        <form id="finance-receipt-form" class="list-stack">
          <div class="field-row">
            <label class="field"><span>Archivo (imagen o PDF) *</span><input type="file" id="finance-receipt-file" accept="image/*,.pdf" required></label>
            <label class="field"><span>Comercio (opcional si usas Visión IA)</span><input type="text" name="merchant" placeholder="Ej. Chedraui, Gasolinera, Autobús"></label>
            <label class="field"><span>Monto $</span><input type="number" name="total" step="0.01" min="0" placeholder="Ej. 350.00"></label>
            <label class="field"><span>Categoría</span><input type="text" name="category" value="compras" placeholder="compras / gasolina / servicios"></label>
          </div>
          <div style="display:flex;gap:14px;flex-wrap:wrap;align-items:center;">
            <label class="checkbox-inline"><input type="checkbox" name="analyzeWithVision" checked><span>Analizar ticket con Visión IA (Ollama)</span></label>
            <label class="checkbox-inline"><input type="checkbox" name="autoRecordExpense" checked><span>Registrar gasto automáticamente en Finanzas</span></label>
            <button type="submit" class="btn btn-primary btn-sm">Guardar Comprobante</button>
          </div>
        </form>
      </article>
      ${renderBankImportCard(state.financeAccounts)}
    `;
  } else if (activeTab === 'configure') {
    bodyHtml = snap?.profile
      ? renderCommitmentsCard(snap)
      : '<div class="alert-banner warn"><span>Inicializa primero tu perfil personal en <strong>Salud Física</strong> para administrar pagos recurrentes y suscripciones.</span><button type="button" class="btn btn-secondary btn-sm" data-jump-view="health">Ir a Salud Física</button></div>';
  }


  contentEl.innerHTML = `
    <section class="notion-page-hero">
      <div class="notion-hero-title">
        <div>
          <h2>Finanzas Personales y Suscripciones</h2>
          <p>Saldos reales, movimientos, pagos recurrentes, bóveda de comprobantes y guías financieras.</p>
        </div>
      </div>
      <span class="badge ${commitmentsCount === 0 ? 'badge-accent' : unpaidCount > 0 ? 'badge-warn' : 'badge-ok'}">${commitmentsCount === 0 ? 'Sin pagos fijos' : unpaidCount > 0 ? `${unpaidCount} pago(s) pendiente(s)` : 'Pagos al día'}</span>
    </section>

    ${renderSiblingTabs('finance')}
    ${renderSpaceSubTabs('finance', activeTab)}
    ${bodyHtml}
  `;
}

export async function handleFinanceClick(e, rerender) {
  const linkBtn = e.target.closest('[data-record-receipt-expense]');
  if (linkBtn) {
    const receiptId = linkBtn.dataset.recordReceiptExpense;
    const inlineInput = document.querySelector(`.receipt-link-amount[data-receipt-id="${receiptId}"]`);
    const rawAmount = inlineInput ? inlineInput.value : linkBtn.dataset.receiptAmount;
    const amount = Number(rawAmount);
    if (!(amount > 0)) {
      showToast('Indica un monto mayor a 0 para registrar el gasto del comprobante.', { type: 'err' });
      return true;
    }
    const res = await apiFetch(`/api/vault/receipts/${encodeURIComponent(receiptId)}/record-expense`, {
      method: 'POST',
      body: JSON.stringify({ amount }),
    });
    showToast(`Gasto $${res.recordedTx?.amount ?? amount} registrado en Finanzas (puedes revertirlo desde Bitácora).`, { type: 'ok' });
    await rerender();
    return true;
  }

  const empBtn = e.target.closest('[data-confirm-emp-income]');
  if (empBtn) {
    const title = empBtn.dataset.confirmEmpIncome || 'Nómina';
    const amount = Number(empBtn.dataset.empAmount || 0);
    const defaultAcc = state.financeAccounts[0]?.id;
    if (!defaultAcc || !(amount > 0)) {
      showToast('Necesitas una cuenta financiera activa para registrar el cobro.', { type: 'err' });
      return true;
    }
    await apiFetch('/api/finance/income', {
      method: 'POST',
      body: JSON.stringify({
        account_id: defaultAcc,
        amount,
        category: 'salario',
        description: `Cobro empleo: ${title}`,
      }),
    });
    showToast(`Cobro de "${title}" ($${amount}) registrado en ${state.financeAccounts[0].name}.`, { type: 'ok' });
    await rerender();
    return true;
  }

  return false;
}

export async function handleFinanceSubmit(form, rerender) {
  if (form.id !== 'finance-receipt-form') return false;
  const fileInput = document.getElementById('finance-receipt-file');
  const file = fileInput?.files?.[0];
  if (!file) {
    showToast('Selecciona un archivo de imagen o PDF.', { type: 'err' });
    return true;
  }
  const fd = new FormData(form);
  const buffer = await file.arrayBuffer();
  const base64Content = arrayBufferToBase64Finance(buffer);
  const res = await apiFetch('/api/vault/receipts', {
    method: 'POST',
    body: JSON.stringify({
      filename: file.name,
      base64Content,
      merchant: fd.get('merchant') || '',
      total: fd.get('total') ? Number(fd.get('total')) : null,
      category: fd.get('category') || 'compras',
      analyzeWithVision: fd.get('analyzeWithVision') === 'on',
      autoRecordExpense: fd.get('autoRecordExpense') === 'on',
    }),
  });
  if (res.duplicate) {
    showToast(res.message || 'Este comprobante ya existía en tu bóveda (SHA-256 idéntico).', { type: 'info' });
  } else if (res.autoRecordSkippedReason) {
    showToast(res.autoRecordSkippedReason, { type: 'info' });
  } else {
    showToast(
      `Comprobante "${res.merchant}" guardado${res.recordedTx ? ` y gasto $${res.recordedTx.amount} registrado (con Deshacer en Bitácora).` : ' en Bóveda.'}`,
      { type: 'ok' }
    );
  }
  await rerender();
  return true;
}
