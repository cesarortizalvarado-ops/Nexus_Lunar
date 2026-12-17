// Avisos de la IA que esperan al usuario: una escritura de un área en «pedir confirmación»
// o una duda que la IA dejó pendiente. Nada se ejecuta hasta que el usuario confirma. Se quitan
// solo al confirmar, cancelar o vencer (7 días; vencer no es un «no»: no cambia nada).
import { randomUUID } from 'node:crypto';
import { ERROR_CODES, NexusError } from '../../shared/errors.js';

const DIAS_VENCE = 7;

export function createPendingConfirmationService({ persistenceService, clock = null, getMcpServer = () => null }) {
  const nowIso = () => (clock ? clock.nowIso() : new Date().toISOString());
  const db = () => persistenceService.getDatabase();
  const readDb = () => persistenceService.getReadDatabase();

  const hydrate = (r) => (r ? { ...r, args: r.args_json ? JSON.parse(r.args_json) : null, result: r.result_json ? JSON.parse(r.result_json) : null } : null);

  function expireDue() {
    db().prepare("UPDATE ai_pending_confirmations SET status = 'EXPIRED', resolved_at = ? WHERE status = 'PENDING' AND expires_at <= ?").run(nowIso(), nowIso());
  }

  function create({ kind = 'confirmacion', area = null, toolName = null, args = null, message, conversationId = null, model = null, note = null }) {
    if (!message || !String(message).trim()) throw new NexusError(ERROR_CODES.VALIDATION_ERROR, 'message es obligatorio.', { field: 'message' });
    if (kind === 'confirmacion' && !toolName) throw new NexusError(ERROR_CODES.VALIDATION_ERROR, 'Una confirmación necesita la herramienta que se ejecutará.', { field: 'toolName' });
    expireDue();
    const created = nowIso();
    const expires = new Date(Date.parse(created) + DIAS_VENCE * 86400000).toISOString();
    const row = { id: randomUUID(), kind, area, tool_name: toolName, args_json: args ? JSON.stringify(args) : null, message: String(message).trim().slice(0, 600), conversation_id: conversationId, model, note, created_at: created, expires_at: expires };
    db().prepare(`INSERT INTO ai_pending_confirmations (id, kind, area, tool_name, args_json, message, conversation_id, model, note, status, created_at, expires_at)
      VALUES (@id, @kind, @area, @tool_name, @args_json, @message, @conversation_id, @model, @note, 'PENDING', @created_at, @expires_at)`).run(row);
    return get(row.id);
  }

  function get(id) {
    return hydrate(readDb().prepare('SELECT * FROM ai_pending_confirmations WHERE id = ?').get(id));
  }

  // Leer no escribe nada (las rutas GET no escriben): lo vencido simplemente no se muestra como pendiente
  function list({ status = 'PENDING' } = {}) {
    const rows = readDb().prepare('SELECT * FROM ai_pending_confirmations ORDER BY created_at').all().map(hydrate);
    const ahora = nowIso();
    const efectivo = (r) => (r.status === 'PENDING' && r.expires_at <= ahora ? 'EXPIRED' : r.status);
    return rows.map((r) => ({ ...r, status: efectivo(r) })).filter((r) => status === 'ALL' || r.status === status);
  }

  async function confirm(id) {
    expireDue();
    const p = get(id);
    if (!p) throw new NexusError(ERROR_CODES.NOT_FOUND, 'Ese aviso ya no existe.');
    if (p.status !== 'PENDING') throw new NexusError(ERROR_CODES.CONFLICT, `Ese aviso ya estaba ${p.status === 'CONFIRMED' ? 'confirmado' : p.status === 'CANCELLED' ? 'cancelado' : 'vencido'}.`);
    let result = null;
    if (p.tool_name) {
      const mcp = getMcpServer();
      // El usuario lo confirmó: se ejecuta como si el área estuviera en automático, con su bitácora y deshacer
      result = await mcp.callTool(p.tool_name, p.args ?? {}, { conversationId: p.conversation_id, model: p.model, note: [p.note, 'Confirmado por el usuario'].filter(Boolean).join(' · '), confirmed: true });
    }
    db().prepare("UPDATE ai_pending_confirmations SET status = 'CONFIRMED', resolved_at = ?, result_json = ? WHERE id = ?").run(nowIso(), result ? JSON.stringify(result).slice(0, 20000) : null, id);
    return { ...get(id), result };
  }

  function cancel(id) {
    expireDue();
    const p = get(id);
    if (!p) throw new NexusError(ERROR_CODES.NOT_FOUND, 'Ese aviso ya no existe.');
    if (p.status !== 'PENDING') throw new NexusError(ERROR_CODES.CONFLICT, 'Ese aviso ya estaba resuelto.');
    db().prepare("UPDATE ai_pending_confirmations SET status = 'CANCELLED', resolved_at = ? WHERE id = ?").run(nowIso(), id);
    return get(id);
  }

  return { create, get, list, confirm, cancel, expireDue };
}
