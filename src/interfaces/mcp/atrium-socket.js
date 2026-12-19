// Puerta local para Werewolf Atrium (2026-12-13). Es un socket de Linux dentro de
// la sesión del usuario: no usa la red, no pide llave y atiende el motor que ya
// está abierto (no arranca otro ni abre otra base). Habla JSON-RPC del MCP.
//
// Cada llamada a una herramienta dice quién es en params._meta.nexus:
//   { app: 'werewolf-atrium', conversacion, origen: 'pedido' | 'inferido',
//     peticion, modelo?, permiso?: 'lectura' | 'escritura' }
// Vale lo más estricto entre los permisos de Nexus (por área) y ese `permiso`.

import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';

export const ATRIUM_APP = 'werewolf-atrium';
const MAX_BODY = 1024 * 1024;

export function atriumSocketPath(env = process.env) {
  if (env.NEXUS_LUNAR_SOCKET) return env.NEXUS_LUNAR_SOCKET;
  // Las pruebas que arrancan el servidor real no ocupan la puerta del usuario
  if (env.NEXUS_LUNAR_SIN_RED || !env.XDG_RUNTIME_DIR) return null;
  return path.join(env.XDG_RUNTIME_DIR, 'nexus-lunar', 'mcp.sock');
}

const rpcError = (id, message, code = -32000) => ({ jsonrpc: '2.0', id: id ?? null, error: { code, message } });

export function createAtriumHandler(core) {
  // Fecha y hora locales de Nexus: Atrium abre su conversación diaria con esta fecha.
  function localClock() {
    const clock = core.clock ?? core.config?.clock;
    const tz = core.config?.timezone ?? clock?.timezone ?? 'UTC';
    const now = clock ? clock.now() : new Date();
    const fmt = (opts) => new Intl.DateTimeFormat('en-CA', { timeZone: tz, hourCycle: 'h23', ...opts });
    const date = fmt({ year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
    const time = fmt({ hour: '2-digit', minute: '2-digit' }).format(now);
    return { hoy: date, hora_local: time, zona_horaria: tz, ahora_utc: now.toISOString() };
  }

  async function call(message) {
    const id = message?.id ?? null;
    const params = message?.params ?? {};
    const meta = params._meta?.nexus ?? {};
    const identified = meta.app === ATRIUM_APP && typeof meta.conversacion === 'string' && meta.conversacion.trim();

    if (message.method === 'nexus/actions' || message.method === 'nexus/undo') {
      if (!identified) return rpcError(id, `Falta _meta.nexus con app "${ATRIUM_APP}" y conversacion.`, -32602);
      const log = core.actionLogService;
      const own = (e) => String(e.conversation_id ?? '').startsWith('atrium:');
      if (message.method === 'nexus/actions') {
        return { jsonrpc: '2.0', id, result: { acciones: log.list({ limit: 200 }).filter(own).slice(0, 50) } };
      }
      const entry = log.list({ limit: 500 }).find((e) => e.id === params.actionId);
      if (!entry || !own(entry)) return rpcError(id, 'Solo se deshace lo que hizo Atrium.');
      try {
        const out = await log.undoAny(entry.id, { origin: 'USER_DIRECT', executeOperationAsync: (req) => core.executeOperationAsync(req) });
        return { jsonrpc: '2.0', id, result: { deshecho: true, detalle: out } };
      } catch (err) {
        return rpcError(id, err.message);
      }
    }

    if (message.method === 'nexus/clock') return { jsonrpc: '2.0', id, result: localClock() };

    if (message.method === 'initialize') {
      const base = await core.mcpServer.handleJsonRpc(message);
      if (base?.result) base.result.nexus = localClock();
      return base;
    }

    if (message.method !== 'tools/call') return core.mcpServer.handleJsonRpc(message);

    if (!identified) return rpcError(id, `Falta _meta.nexus con app "${ATRIUM_APP}" y conversacion.`, -32602);
    const tool = core.mcpServer.listTools().find((t) => t.name === params.name);
    const writes = tool && tool.annotations?.nexusMode !== 'READ_ONLY';
    if (writes) {
      if (meta.permiso === 'lectura') return rpcError(id, 'Atrium declaró esta llamada como solo lectura.');
      if (meta.origen !== 'pedido' && meta.origen !== 'inferido') return rpcError(id, 'Falta el origen: "pedido" o "inferido".', -32602);
      if (meta.origen === 'pedido' && !String(meta.peticion ?? '').trim()) return rpcError(id, 'Falta la petición del usuario (peticion).', -32602);
      if (['nexus_undo_action', 'nexus_recover_from_trash', 'nexus_review_action'].includes(params.name)) return rpcError(id, 'Atrium deshace solo lo suyo, con nexus/undo.');
      // Lo inferido solo entra con nexus_infer, salvo dejar una duda pendiente (no escribe datos: espera tu respuesta)
      if (meta.origen === 'inferido' && !['nexus_infer', 'nexus_leave_pending'].includes(params.name)) return rpcError(id, 'Lo inferido solo entra con nexus_infer o nexus_leave_pending.');
    }
    const peticion = String(meta.peticion ?? '').trim().slice(0, 200);
    return core.mcpServer.handleJsonRpc(message, {
      conversationId: `atrium:${meta.conversacion.trim()}`,
      model: meta.modelo ?? null,
      note: writes ? `Atrium${meta.origen === 'inferido' ? ' · inferido' : ''}${peticion ? ` · pediste: «${peticion}»` : ''}` : null,
    });
  }

  return function handle(req, res) {
    const send = (status, body) => {
      res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' });
      res.end(body === null ? '' : JSON.stringify(body));
    };
    if (req.method !== 'POST' || req.url !== '/mcp') return send(404, rpcError(null, 'Usa POST /mcp.'));
    let raw = '';
    req.setEncoding('utf8');
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > MAX_BODY) req.destroy();
    });
    req.on('end', async () => {
      let message;
      try { message = JSON.parse(raw); } catch { return send(400, rpcError(null, 'Parse error', -32700)); }
      try {
        const reply = await call(message);
        send(reply === null ? 202 : 200, reply);
      } catch (err) {
        send(200, rpcError(message?.id, err.message));
      }
    });
  };
}

// Abre la puerta. Si otra Nexus ya la atiende, no la quita (devuelve null).
export async function startAtriumSocket(core, socketPath) {
  fs.mkdirSync(path.dirname(socketPath), { recursive: true, mode: 0o700 });
  if (fs.existsSync(socketPath)) {
    const alive = await new Promise((resolve) => {
      const probe = net.connect(socketPath, () => { probe.destroy(); resolve(true); });
      probe.on('error', () => resolve(false));
    });
    if (alive) return null;
    fs.rmSync(socketPath, { force: true });
  }
  const server = http.createServer(createAtriumHandler(core));
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(socketPath, resolve);
  });
  fs.chmodSync(socketPath, 0o600);
  return server;
}
