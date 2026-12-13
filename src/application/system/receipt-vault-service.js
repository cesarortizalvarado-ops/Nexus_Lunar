// Bóveda de tickets (fotos y PDF de compras) con lectura opcional por IA y
// vínculo con Finanzas. Separado de ecosystem-hub-service.js (fase B).

import { findSameExpense } from '../../domain/finance/same-expense.js';
import fs from 'node:fs';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { addDays } from '../../shared/clock.js';
import { ERROR_CODES, NexusError } from '../../shared/errors.js';

function isValidCivilDateInRange(dateStr, minDate, maxDate) {
  if (typeof dateStr !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    return { ok: false, reason: 'formato inválido' };
  }
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() + 1 !== m || dt.getUTCDate() !== d) {
    return { ok: false, reason: `fecha inexistente (${dateStr})` };
  }
  if ((minDate && dateStr < minDate) || (maxDate && dateStr > maxDate)) {
    return { ok: false, reason: `fecha fuera de rango (${dateStr})` };
  }
  return { ok: true };
}

export function createReceiptVaultService({
  memoryService,
  financialTransactionService = null,
  financialAccountService = null,
  ollamaRuntimeService = null,
  recordAiAction,
  recordPurchase = null,
  todayDate,
  filesDir = null,
}) {
  function listReceipts({ limit = 50 } = {}) {
    const safeLimit = Number.isInteger(limit) && limit > 0 ? Math.min(limit, 200) : 50;
    const all = memoryService.searchMemory({ origin: 'VAULT_RECEIPT', limit: Math.max(safeLimit, 500) }) || [];
    return all
      .filter((m) => m.context?.origin === 'VAULT_RECEIPT')
      .sort((a, b) => String(b.recorded_at || '').localeCompare(String(a.recorded_at || '')))
      .slice(0, safeLimit)
      .map((m) => ({
        id: m.id,
        filename: m.context.filename,
        relativePath: m.context.relativePath,
        mimeType: m.context.mimeType,
        sizeBytes: m.context.sizeBytes,
        sha256: m.context.sha256 || null,
        merchant: m.context.merchant || 'Comercio sin especificar',
        total: m.context.total ?? null,
        category: m.context.category || 'general',
        date: m.context.date || String(m.recorded_at || '').slice(0, 10),
        notes: m.context.notes || '',
        visionExtracted: Boolean(m.context.visionExtracted),
        pdfTextExtracted: Boolean(m.context.pdfTextExtracted),
        recordedTxId: m.context.recordedTxId ?? null,
        linkedToFinance: Boolean(m.context.recordedTxId),
        createdAt: m.recorded_at,
      }));
  }

  function extractPdfDeterministicMetadata(buf) {
    const latin = buf.toString('latin1');
    const parenChunks = [];
    const parenRe = /\(([^()\\\r\n]{2,140})\)/g;
    let m;
    while ((m = parenRe.exec(latin)) !== null && parenChunks.length < 150) {
      const cleaned = m[1].replace(/[^\x20-\x7E\xA0-\xFF]/g, ' ').trim();
      if (cleaned.length >= 2) parenChunks.push(cleaned);
    }
    const rawFallback = latin
      .replace(/[^\x20-\x7E\xA0-\xFF\n]/g, ' ')
      .split(/\n+/)
      .map((s) => s.trim())
      .filter((s) => s.length >= 3 && !/^(%PDF|obj\b|endobj\b|stream\b|endstream\b|xref\b|trailer\b|startxref|<<|>>)/i.test(s))
      .slice(0, 60)
      .join(' ');
    const extractedText = (parenChunks.length > 0 ? parenChunks.join(' ') : rawFallback).replace(/\s+/g, ' ').trim();

    let total = null;
    const totalMatch =
      extractedText.match(/(?:total(?:\s+a\s+pagar)?|importe|monto)\s*[:$]?\s*\$?\s*([\d,]+(?:\.\d{1,2})?)/i) ||
      extractedText.match(/\$\s*([\d,]+(?:\.\d{1,2})?)/);
    if (totalMatch) {
      const num = Number(totalMatch[1].replace(/,/g, ''));
      if (Number.isFinite(num) && num > 0) total = num;
    }

    let date = null;
    const isoMatch = extractedText.match(/\b(\d{4}-\d{2}-\d{2})\b/);
    if (isoMatch) {
      date = isoMatch[1];
    } else {
      const dmyMatch = extractedText.match(/\b(\d{2})\/(\d{2})\/(\d{4})\b/);
      if (dmyMatch) date = `${dmyMatch[3]}-${dmyMatch[2]}-${dmyMatch[1]}`;
    }

    return {
      text: extractedText.slice(0, 1200),
      total,
      date,
    };
  }

  function linkReceiptExpenseTransaction({
    merchant,
    total,
    category,
    date,
    cleanBaseName,
    accountId = null,
    originMethod = 'vault_receipt',
    model = 'deterministic',
    visionTagged = false,
  }) {
    if (!(total > 0) || !financialTransactionService || !financialAccountService) {
      return { recordedTx: null };
    }
    const targetAccount =
      accountId ||
      (financialAccountService.listAccounts({ status: 'ACTIVE' }) || [])[0]?.id ||
      null;
    if (!targetAccount) {
      return { recordedTx: null };
    }
    const aiTag = visionTagged ? ' [Leído por IA]' : '';
    const recordedTx = financialTransactionService.recordExpense({
      account_id: targetAccount,
      amount: Number(total),
      category: category || 'compras',
      description: `Comprobante${aiTag}: ${merchant || cleanBaseName}`,
      occurred_at: `${date}T12:00:00.000Z`,
    });
    return { recordedTx, logAction: (compra) => logExpense({ recordedTx, targetAccount, merchant, total, cleanBaseName, originMethod, model, compra }) };
  }

  // Bloque D: el gasto y su compra son UNA sola acción; deshacer quita ambos
  function logExpense({ recordedTx, targetAccount, merchant, total, cleanBaseName, originMethod, model, compra }) {
    const nueva = compra && !compra.repetida ? compra : null;
    return recordAiAction({
      toolName: 'vault_receipt_expense',
      summary: `Gasto desde comprobante (${merchant || cleanBaseName}): $${Number(total)}${nueva ? ` · compra de ${nueva.renglones} renglón(es)` : ''}`,
      entityType: 'financial_transaction',
      entityId: recordedTx.id,
      undoOp: 'tickets.undoExpense',
      undoPayload: {
        transaction_id: recordedTx.id,
        account_id: targetAccount,
        amount: Number(total),
        description: `Reversión de comprobante (${merchant || cleanBaseName})`,
        purchase_id: nueva?.purchase_id ?? null,
      },
      sourceApp: 'nexus_lunar',
      origin: originMethod,
      model,
    });
  }

  async function saveReceipt({
    filename = 'ticket.png',
    base64Content,
    merchant = '',
    total = null,
    category = null,
    date = null,
    notes = '',
    // Bloque C: todo encendido; se apaga quien lo pida
    analyzeWithVision = true,
    autoRecordExpense = true,
    accountId = null,
    allowDuplicate = false,
  } = {}) {
    if (typeof base64Content !== 'string' || !base64Content.trim()) {
      throw new NexusError(ERROR_CODES.VALIDATION_ERROR, 'base64Content es obligatorio para guardar comprobante.', {
        field: 'base64Content',
      });
    }
    const cleaned = base64Content.trim().replace(/^data:[^;]+;base64,/i, '');
    const buf = Buffer.from(cleaned, 'base64');
    if (buf.length === 0) {
      throw new NexusError(ERROR_CODES.VALIDATION_ERROR, 'El comprobante está vacío o no es base64 válido.');
    }

    const sha256 = createHash('sha256').update(buf).digest('hex');
    if (allowDuplicate !== true) {
      const dupMatch = (memoryService.searchMemory({ origin: 'VAULT_RECEIPT', sha256, limit: 5 }) || []).find(
        (m) => m.context?.origin === 'VAULT_RECEIPT' && m.context?.sha256 === sha256
      );
      if (dupMatch) {
        const duplicateOf = {
          id: dupMatch.id,
          filename: dupMatch.context?.filename,
          date: dupMatch.context?.date || String(dupMatch.recorded_at || '').slice(0, 10),
          sha256,
        };
        return {
          duplicate: true,
          duplicateOf,
          sha256,
          message: `Comprobante duplicado: ya existe "${duplicateOf.filename}" del ${duplicateOf.date}.`,
        };
      }
    }

    const receiptId = randomUUID();
    const cleanBaseName = path.basename(String(filename || 'ticket.png')).replace(/[^a-zA-Z0-9._-]/g, '_');
    const ext = path.extname(cleanBaseName) || '.png';
    const isPdf = ext.toLowerCase() === '.pdf' || buf.subarray(0, 5).toString('latin1') === '%PDF-';
    const hasManualMerchant = typeof merchant === 'string' && merchant.trim().length > 0;
    const hasManualCategory = typeof category === 'string' && category.trim().length > 0;
    const hasManualDate = typeof date === 'string' && date.trim().length > 0;
    const refToday = todayDate();
    const receiptDate = hasManualDate ? date.trim() : refToday;
    const ym = receiptDate.slice(0, 7) || 'general';
    const relPath = path.join('vault', 'receipts', ym, `${receiptId.slice(0, 8)}-${cleanBaseName}`);
    const writtenFullPath = filesDir ? path.join(filesDir, relPath) : null;

    if (writtenFullPath) {
      fs.mkdirSync(path.dirname(writtenFullPath), { recursive: true });
      fs.writeFileSync(writtenFullPath, buf);
    }

    const manualTotal = total !== null && total !== undefined && total !== '' ? Number(total) : null;
    let resolvedMerchant = hasManualMerchant ? merchant.trim() : '';
    let resolvedTotal = manualTotal;
    let resolvedCategory = hasManualCategory ? category.trim() : 'compras';
    let resolvedDate = receiptDate;
    let visionExtracted = false;
    let visionModelUsed = 'deterministic';
    let visionError = null;
    let pdfTextExtracted = false;
    let extractedPdfText = '';
    let visionItems = [];
    let visionConcepts = [];
    const warnings = [];

    if (isPdf) {
      const pdfMeta = extractPdfDeterministicMetadata(buf);
      pdfTextExtracted = Boolean(pdfMeta.text);
      extractedPdfText = pdfMeta.text;
      if (resolvedTotal === null && pdfMeta.total !== null) resolvedTotal = pdfMeta.total;
      if (!hasManualDate && pdfMeta.date) {
        const minDate = addDays(refToday, -365);
        const check = isValidCivilDateInRange(pdfMeta.date, minDate, refToday);
        if (check.ok) resolvedDate = pdfMeta.date;
      }
    } else if (analyzeWithVision && ollamaRuntimeService?.getConfig?.()?.endpoint && typeof ollamaRuntimeService?.chat === 'function') {
      try {
        const visionModel = ollamaRuntimeService.getConfig().model || 'gemma4:12b';
        visionModelUsed = visionModel;
        const res = await ollamaRuntimeService.chat({
          model: visionModel,
          keepAlive: 0,
          messages: [
            {
              role: 'user',
              content:
                'Extrae los datos de este ticket o comprobante y responde ÚNICAMENTE JSON válido con formato {"merchant": string, "date": "YYYY-MM-DD", "subtotal": number|null, "tax": number|null, "tip": number|null, "total": number, "category": string, "items": [{"nombre": string, "cantidad": number, "unidad": "kg"|"g"|"l"|"ml"|"pieza", "precio": number}]}. "total" es el importe total pagado final; "precio" es lo pagado por el renglón y "cantidad" lo comprado en total (2 leches de 1 L = 2, unidad "l").',
              images: [cleaned],
            },
          ],
        });
        const rawText = res?.message?.content || '';
        const jsonMatch = rawText.match(/\{[\s\S]*\}/);
        if (jsonMatch) {
          const parsed = JSON.parse(jsonMatch[0]);
          if (!hasManualMerchant && parsed.merchant) resolvedMerchant = String(parsed.merchant).trim();
          const parsedVisionTotal = Number.isFinite(Number(parsed.total)) ? Number(parsed.total) : null;
          if (manualTotal !== null && parsedVisionTotal !== null && Math.abs(manualTotal - parsedVisionTotal) > 0.01) {
            warnings.push(`El monto escrito a mano ($${manualTotal}) difiere del leído por IA ($${parsedVisionTotal}); se conservó tu monto manual.`);
          } else if (resolvedTotal === null && parsedVisionTotal !== null) {
            resolvedTotal = parsedVisionTotal;
          }
          const sub = Number(parsed.subtotal);
          const tax = Number(parsed.tax || 0);
          const tip = Number(parsed.tip || 0);
          if (Number.isFinite(sub) && sub > 0 && parsedVisionTotal > 0) {
            const sum = sub + (Number.isFinite(tax) ? tax : 0) + (Number.isFinite(tip) ? tip : 0);
            if (Math.abs(sum - parsedVisionTotal) > parsedVisionTotal * 0.02 + 1) {
              warnings.push(`Desglose por confirmar: subtotal+IVA+propina ($${sum.toFixed(2)}) no coincide con total ($${parsedVisionTotal}).`);
            }
          }
          if (!hasManualCategory && parsed.category) resolvedCategory = String(parsed.category).trim();
          if (!hasManualDate && parsed.date) {
            const minDate = addDays(refToday, -365);
            const dateCheck = isValidCivilDateInRange(String(parsed.date).trim(), minDate, refToday);
            if (dateCheck.ok) {
              resolvedDate = String(parsed.date).trim();
            } else {
              warnings.push(`Fecha leída por IA descartada por ${dateCheck.reason}; se conservó ${resolvedDate}.`);
            }
          }
          if (Array.isArray(parsed.items)) {
            visionConcepts = parsed.items.slice(0, 40).filter((x) => x && typeof x === 'object');
            visionItems = parsed.items.slice(0, 20).map((x) => (typeof x === 'string' ? x : String(x?.nombre ?? ''))).filter(Boolean);
          }
          visionExtracted = true;
        } else {
          visionError = 'No se pudo interpretar JSON desde el modelo de visión; se guardó el archivo.';
        }
      } catch (err) {
        visionError = `No se pudo leer con IA (${err?.message || 'error de visión'}); se conservó el archivo.`;
      } finally {
        if (typeof ollamaRuntimeService?.unloadLoadedModels === 'function') {
          await ollamaRuntimeService.unloadLoadedModels({ keepModel: null }).catch(() => {});
        }
      }
    }

    const amountDiscrepancyWarning = warnings.length > 0 ? warnings.join(' ') : null;

    let recordedTx = null;
    let compra = null;
    let actionRecord = null;
    let autoRecordSkippedReason = null;
    let repetidoId = null;
    try {
      // ¿Ya está ese gasto? (llegó en texto, o se anotó a mano). Sin fecha leída se miran 7 días.
      const sinFecha = !hasManualDate && resolvedDate === refToday;
      const repetido = autoRecordExpense && resolvedTotal > 0 && financialTransactionService
        ? findSameExpense(financialTransactionService.listTransactions({ transaction_type: 'EXPENSE' }), { total: resolvedTotal, desde: sinFecha ? addDays(resolvedDate, -7) : resolvedDate, hasta: resolvedDate })
        : null;
      repetidoId = repetido?.id ?? null;
      const guardarCompra = (silent = false) => {
        try { compra = recordPurchase?.({ comercio: resolvedMerchant, fecha: repetido ? String(repetido.occurred_at).slice(0, 10) : resolvedDate, conceptos: visionConcepts, origin: null, silent }) ?? null; } catch (err) { warnings.push(`No se pudo guardar el detalle de la compra: ${err.message}`); }
      };

      if (autoRecordExpense) {
        if (repetido) {
          autoRecordSkippedReason = `No lo conté otra vez: ya hay un gasto de $${Number(repetido.amount).toFixed(2)} el ${String(repetido.occurred_at).slice(0, 10)} (${repetido.description}). La imagen quedó enlazada a ese gasto.`;
          guardarCompra();
        } else if (!(resolvedTotal > 0)) {
          autoRecordSkippedReason = 'No se registró el gasto en Finanzas porque no se detectó ni indicó un monto mayor a 0.';
        } else {
          const linked = linkReceiptExpenseTransaction({
            merchant: resolvedMerchant || cleanBaseName,
            total: resolvedTotal,
            category: resolvedCategory,
            date: resolvedDate,
            cleanBaseName,
            accountId,
            originMethod: visionExtracted ? 'vision_ocr' : 'vault_receipt',
            model: visionExtracted ? visionModelUsed : 'deterministic',
            visionTagged: visionExtracted && manualTotal === null,
          });
          if (!linked.recordedTx) {
            autoRecordSkippedReason = 'No se registró el gasto en Finanzas porque no hay una cuenta financiera activa.';
          } else {
            recordedTx = linked.recordedTx;
            // Los renglones del ticket van al historial de compras
            guardarCompra(true);
            actionRecord = linked.logAction(compra);
          }
        }
      }

      const summaryContent = notes
        ? String(notes).trim()
        : visionItems.length
          ? `Conceptos: ${visionItems.join(', ')}`
          : extractedPdfText || cleanBaseName;

      const mem = memoryService.createMemory({
        information_type: 'FACT',
        summary: `Comprobante: ${resolvedMerchant || cleanBaseName}${resolvedTotal !== null ? ` ($${resolvedTotal})` : ''}`,
        content: summaryContent,
        sensitivity: 'PERSONAL',
        context: {
          origin: 'VAULT_RECEIPT',
          filename: cleanBaseName,
          ext,
          relativePath: relPath,
          sizeBytes: buf.length,
          sha256,
          merchant: resolvedMerchant || cleanBaseName,
          total: resolvedTotal,
          category: resolvedCategory,
          date: resolvedDate,
          notes: notes || '',
          visionExtracted,
          pdfTextExtracted,
          visionItems,
          // Renglones leídos: sirven si el gasto se registra después
          conceptos: visionConcepts,
          // Si el gasto ya había llegado en texto, la imagen queda enlazada a él
          recordedTxId: recordedTx?.id ?? (autoRecordExpense ? repetidoId : null),
        },
      });

      return {
        id: mem.id,
        duplicate: false,
        sha256,
        filename: cleanBaseName,
        relativePath: relPath,
        sizeBytes: buf.length,
        merchant: resolvedMerchant || cleanBaseName,
        total: resolvedTotal,
        category: resolvedCategory,
        date: resolvedDate,
        visionExtracted,
        visionError,
        pdfTextExtracted,
        visionItems,
        amountDiscrepancyWarning,
        autoRecordSkippedReason,
        recordedTx,
        compra,
        actionId: actionRecord?.actionId ?? null,
        undoSupported: Boolean(actionRecord?.undoSupported),
      };
    } catch (err) {
      if (writtenFullPath && fs.existsSync(writtenFullPath)) {
        try {
          fs.unlinkSync(writtenFullPath);
        } catch {
          // Mejor esfuerzo de limpieza
        }
      }
      throw err;
    }
  }

  function recordExpenseFromReceipt(receiptId, { accountId = null, amount = null, merchant = null, category = null } = {}) {
    const current = memoryService.getMemory(receiptId);
    if (current.context?.origin !== 'VAULT_RECEIPT') {
      throw new NexusError(ERROR_CODES.VALIDATION_ERROR, `El registro ${receiptId} no es un comprobante de la bóveda.`);
    }
    if (current.context?.recordedTxId) {
      throw new NexusError(ERROR_CODES.CONFLICT, 'Este comprobante ya está registrado en Finanzas.');
    }
    const resolvedTotal =
      amount !== null && amount !== undefined && amount !== ''
        ? Number(amount)
        : Number(current.context?.total);
    if (!Number.isFinite(resolvedTotal) || resolvedTotal <= 0) {
      throw new NexusError(ERROR_CODES.VALIDATION_ERROR, 'Indica un monto mayor a 0 para registrar el gasto del comprobante.', {
        field: 'amount',
      });
    }
    const resolvedMerchant =
      (typeof merchant === 'string' && merchant.trim()) || current.context?.merchant || current.context?.filename || 'Comprobante';
    const resolvedCategory =
      (typeof category === 'string' && category.trim()) || current.context?.category || 'compras';
    const resolvedDate = current.context?.date || todayDate();

    const { recordedTx, logAction } = linkReceiptExpenseTransaction({
      merchant: resolvedMerchant,
      total: resolvedTotal,
      category: resolvedCategory,
      date: resolvedDate,
      cleanBaseName: current.context?.filename || 'comprobante',
      accountId,
      originMethod: 'vault_receipt',
      model: 'deterministic',
    });
    if (!recordedTx) {
      throw new NexusError(ERROR_CODES.CONFLICT, 'Crea primero una cuenta financiera activa para registrar el gasto del comprobante.');
    }
    let compra = null;
    try { compra = recordPurchase?.({ comercio: resolvedMerchant, fecha: resolvedDate, conceptos: current.context?.conceptos ?? [], origin: null, silent: true }) ?? null; } catch { compra = null; }
    const actionRecord = logAction?.(compra);

    memoryService.updateMemory(
      receiptId,
      {
        summary: `Comprobante: ${resolvedMerchant} ($${resolvedTotal})`,
        context: {
          ...current.context,
          merchant: resolvedMerchant,
          total: resolvedTotal,
          category: resolvedCategory,
          recordedTxId: recordedTx.id,
        },
      },
      { reason: 'Gasto vinculado a Finanzas desde bóveda de tickets' }
    );

    return {
      receiptId,
      recordedTx,
      actionId: actionRecord?.actionId ?? null,
      undoSupported: Boolean(actionRecord?.undoSupported),
    };
  }


  // Al deshacer el gasto, la imagen queda libre para registrarse otra vez
  function unlinkReceipts(transactionId) {
    for (const m of memoryService.searchMemory({ origin: 'VAULT_RECEIPT', limit: 500 }) || []) {
      if (m.context?.recordedTxId === transactionId) memoryService.updateMemory(m.id, { context: { ...m.context, recordedTxId: null } }, { reason: 'Se deshizo el gasto del comprobante' });
    }
  }

  // Foto de un ticket que llegó por la carpeta compartida: se conserva y se
  // enlaza a su gasto. Nexus no la lee.
  function attachImage({ filePath, transactionId = null, merchant = '', total = null, date = null }) {
    if (!filesDir) return null;
    const buf = fs.readFileSync(filePath);
    const receiptId = randomUUID();
    const cleanName = path.basename(filePath).replace(/[^A-Za-z0-9._-]/g, '_').slice(-60);
    const day = date || todayDate();
    const relPath = path.join('vault', 'receipts', day.slice(0, 7), `${receiptId.slice(0, 8)}-${cleanName}`);
    const full = path.join(filesDir, relPath);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, buf);
    const ext = path.extname(cleanName).slice(1).toLowerCase();
    return memoryService.createMemory({
      information_type: 'FACT',
      summary: `Comprobante: ${merchant || cleanName}${total !== null ? ` ($${total})` : ''}`,
      content: cleanName,
      sensitivity: 'PERSONAL',
      context: {
        origin: 'VAULT_RECEIPT', filename: cleanName, ext, relativePath: relPath, sizeBytes: buf.length,
        sha256: createHash('sha256').update(buf).digest('hex'), mimeType: ext === 'pdf' ? 'application/pdf' : `image/${ext === 'jpg' ? 'jpeg' : ext}`,
        merchant: merchant || cleanName, total, category: 'compras', date: day, notes: '', recordedTxId: transactionId,
      },
    }).id;
  }

  // Ruta en disco de un comprobante guardado (solo dentro de la bóveda)
  function receiptFile(id) {
    const item = listReceipts({ limit: 200 }).find((r) => r.id === id);
    if (!item || !filesDir) return null;
    const root = path.resolve(filesDir, 'vault', 'receipts');
    const full = path.resolve(filesDir, item.relativePath);
    return full.startsWith(`${root}${path.sep}`) ? full : null;
  }

  return { listReceipts, saveReceipt, recordExpenseFromReceipt, unlinkReceipts, attachImage, receiptFile };
}
