// Fase E: importar el CSV de un banco a Finanzas. Primero se muestra qué se
// entendió (vista previa); al importar, cada movimiento se registra una sola
// vez: si vuelves a subir el mismo archivo, los repetidos se omiten.

import { ERROR_CODES, NexusError } from '../../shared/errors.js';
import { parseBankCsv } from '../../domain/finance/bank-csv.js';
import { sha256 } from '../../domain/integration/external-events.js';

const MAX_BYTES = 2 * 1024 * 1024;

export function createBankImportService({ financialTransactionService, financialAccountService, externalEventsRepository, actionLogService, clock }) {
  function read(text) {
    if (typeof text !== 'string' || !text.trim()) throw new NexusError(ERROR_CODES.VALIDATION_ERROR, 'Falta el contenido del CSV.', { field: 'csv' });
    if (Buffer.byteLength(text) > MAX_BYTES) throw new NexusError(ERROR_CODES.VALIDATION_ERROR, 'El archivo pesa más de 2 MB.', { field: 'csv' });
    const r = parseBankCsv(text);
    if (!r.ok) throw new NexusError(ERROR_CODES.VALIDATION_ERROR, r.motivo, { field: 'csv' });
    return r;
  }

  function idsFor(accountId, movimientos) {
    const seen = new Map();
    return movimientos.map((m) => {
      const base = `${m.fecha}|${m.tipo}|${m.monto}|${m.descripcion.toLowerCase()}`;
      const n = (seen.get(base) ?? 0) + 1;
      seen.set(base, n);
      return `banco:${accountId}:${sha256(`${base}|${n}`).slice(0, 32)}`;
    });
  }

  return {
    preview({ csv, account_id = null } = {}) {
      const r = read(csv);
      const ids = account_id ? idsFor(account_id, r.movimientos) : [];
      return {
        ...r,
        movimientos: r.movimientos.map((m, i) => ({ ...m, repetido: Boolean(ids[i] && externalEventsRepository.find(ids[i])) })),
        cuentas: financialAccountService.listAccounts({ status: 'ACTIVE' }).map((a) => ({ id: a.id, nombre: a.name })),
      };
    },

    import({ csv, account_id } = {}) {
      const account = financialAccountService.listAccounts({ status: 'ACTIVE' }).find((a) => a.id === account_id);
      if (!account) throw new NexusError(ERROR_CODES.VALIDATION_ERROR, 'Elige una cuenta activa para los movimientos.', { field: 'account_id' });
      const r = read(csv);
      const ids = idsFor(account_id, r.movimientos);
      let importados = 0;
      let repetidos = 0;
      for (const [i, m] of r.movimientos.entries()) {
        if (externalEventsRepository.find(ids[i])) { repetidos += 1; continue; }
        const input = { account_id, amount: m.monto, occurred_at: `${m.fecha}T12:00:00.000Z`, category: m.categoria, description: m.descripcion || 'Movimiento del banco' };
        const tx = m.tipo === 'EXPENSE' ? financialTransactionService.recordExpense(input) : financialTransactionService.recordIncome(input);
        externalEventsRepository.insert({ event_id: ids[i], source: `banco:${account_id}`, event_type: m.tipo, status: 'APPLIED', payload_sha256: ids[i].split(':').at(-1), result_json: JSON.stringify({ transaction_id: tx.id }), occurred_at: m.fecha, received_at: clock.nowIso() });
        importados += 1;
      }
      if (importados) {
        actionLogService.recordToolAction({ toolName: 'banco.importar_csv', summary: `Importaste ${importados} movimiento(s) del banco a "${account.name}"`, entityType: 'financial_account', entityId: account_id, origin: 'USER_DIRECT' });
      }
      return { importados, repetidos, con_error: r.errores.length, errores: r.errores };
    },
  };
}
