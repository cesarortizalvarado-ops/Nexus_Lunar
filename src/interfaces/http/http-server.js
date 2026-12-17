import http from 'node:http';
import fs from 'node:fs';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ERROR_CODES, NexusError, normalizeError } from '../../shared/errors.js';

// Domingo de la semana de una fecha (la semana va de domingo a sábado)
function sundayOf(date) {
  const [y, m, d] = String(date).split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() - dt.getUTCDay());
  return dt.toISOString().slice(0, 10);
}

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]', '::1']);
const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

const POST_MUTATION_ACTIONS = new Set(['CREATE', 'EXECUTE', 'APPROVE', 'CORRECT', 'EXPORT', 'RESTORE']);
const PUT_PATCH_MUTATION_ACTIONS = new Set(['UPDATE', 'CORRECT', 'APPROVE', 'ARCHIVE']);
const DELETE_MUTATION_ACTIONS = new Set(['DELETE', 'ARCHIVE']);

const SECURITY_HEADERS = Object.freeze({
  'content-security-policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; media-src 'self' blob:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'",
  'x-frame-options': 'DENY',
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
});

function extractHostName(hostHeader = '') {
  const trimmed = String(hostHeader).trim().toLowerCase();
  if (!trimmed) return '';
  if (trimmed.startsWith('[')) {
    const endIdx = trimmed.indexOf(']');
    return endIdx !== -1 ? trimmed.slice(0, endIdx + 1) : trimmed;
  }
  return trimmed.split(':')[0];
}

export function assertLocalHttpSecurity(req, { allowPublicBind = false } = {}) {
  if (allowPublicBind) return;

  const hostHeader = req.headers.host;
  if (hostHeader) {
    const hostname = extractHostName(hostHeader);
    if (!LOOPBACK_HOSTS.has(hostname)) {
      throw new NexusError(
        ERROR_CODES.PERMISSION_DENIED,
        `SEC-003: Solicitud bloqueada por cabecera Host no local (${hostHeader}).`,
        { statusCode: 403, remediation: 'Accede exclusivamente a través de 127.0.0.1 o localhost.' }
      );
    }
  }

  if (MUTATING_METHODS.has(req.method)) {
    const secFetchSite = String(req.headers['sec-fetch-site'] ?? '').toLowerCase();
    if (secFetchSite === 'cross-site') {
      throw new NexusError(
        ERROR_CODES.PERMISSION_DENIED,
        'SEC-003: Petición mutadora cross-site bloqueada.',
        { statusCode: 403 }
      );
    }
    const origin = req.headers.origin;
    if (origin) {
      let parsedOrigin;
      try {
        parsedOrigin = new URL(origin);
      } catch {
        throw new NexusError(ERROR_CODES.PERMISSION_DENIED, 'Cabecera Origin inválida.', { statusCode: 403 });
      }
      if (!LOOPBACK_HOSTS.has(parsedOrigin.hostname.toLowerCase())) {
        throw new NexusError(
          ERROR_CODES.PERMISSION_DENIED,
          `SEC-003: Origen externo no autorizado (${origin}) en operación mutadora.`,
          { statusCode: 403 }
        );
      }
    }
  }
}

/**
 * Validación centralizada método HTTP <-> clasificación de operación en OperationRegistry (NL-SEC-HTTP-001).
 * Garantiza que ninguna petición GET pueda invocar una operación MUTATION y que cada método HTTP
 * solo ejecute operaciones semánticamente compatibles antes de alcanzar el Dispatcher o los servicios.
 */
export function assertHttpMethodOperationCompatibility(httpMethod, spec, { rpcEnvelope = false } = {}) {
  const method = String(httpMethod ?? '').toUpperCase();
  if (!spec) {
    throw new NexusError(ERROR_CODES.NOT_FOUND, 'Operación no registrada en el catálogo.', {
      field: 'operation_type',
      statusCode: 404,
      remediation: 'Consulta GET /api/operations/catalog para conocer las operaciones disponibles.',
    });
  }

  if (method === 'GET' || method === 'HEAD') {
    if (spec.kind !== 'QUERY' || spec.action !== 'READ') {
      throw new NexusError(
        ERROR_CODES.VALIDATION_ERROR,
        `NL-SEC-HTTP-001: El método HTTP ${method} solo permite operaciones QUERY de lectura; '${spec.operation_type}' es ${spec.kind} (${spec.action}).`,
        {
          statusCode: 405,
          details: { http_method: method, operation_type: spec.operation_type, kind: spec.kind, action: spec.action },
          remediation: 'Utiliza POST, PATCH, PUT o DELETE según corresponda para ejecutar mutaciones.',
        }
      );
    }
    return;
  }

  if (method === 'POST') {
    if (rpcEnvelope && spec.kind === 'QUERY') {
      return;
    }
    if (spec.kind !== 'MUTATION' || !POST_MUTATION_ACTIONS.has(spec.action)) {
      throw new NexusError(
        ERROR_CODES.VALIDATION_ERROR,
        `NL-SEC-HTTP-001: El método HTTP POST en rutas REST requiere una operación MUTATION de creación o comando; '${spec.operation_type}' es ${spec.kind} (${spec.action}).`,
        {
          statusCode: 405,
          details: { http_method: method, operation_type: spec.operation_type, kind: spec.kind, action: spec.action },
          remediation: spec.kind === 'QUERY'
            ? 'Utiliza GET para operaciones de consulta.'
            : 'Utiliza el método HTTP compatible con la acción de la operación.',
        }
      );
    }
    return;
  }

  if (method === 'PUT' || method === 'PATCH') {
    if (spec.kind !== 'MUTATION' || !PUT_PATCH_MUTATION_ACTIONS.has(spec.action)) {
      throw new NexusError(
        ERROR_CODES.VALIDATION_ERROR,
        `NL-SEC-HTTP-001: El método HTTP ${method} requiere una operación MUTATION de actualización compatible; '${spec.operation_type}' es ${spec.kind} (${spec.action}).`,
        {
          statusCode: 405,
          details: { http_method: method, operation_type: spec.operation_type, kind: spec.kind, action: spec.action },
          remediation: 'Utiliza GET para consultas o POST/DELETE según la acción registrada.',
        }
      );
    }
    return;
  }

  if (method === 'DELETE') {
    if (spec.kind !== 'MUTATION' || !DELETE_MUTATION_ACTIONS.has(spec.action)) {
      throw new NexusError(
        ERROR_CODES.VALIDATION_ERROR,
        `NL-SEC-HTTP-001: El método HTTP DELETE requiere una operación MUTATION de eliminación o baja; '${spec.operation_type}' es ${spec.kind} (${spec.action}).`,
        {
          statusCode: 405,
          details: { http_method: method, operation_type: spec.operation_type, kind: spec.kind, action: spec.action },
          remediation: 'Utiliza GET para consultas o POST/PATCH para creación y actualización.',
        }
      );
    }
    return;
  }

  throw new NexusError(
    ERROR_CODES.VALIDATION_ERROR,
    `Método HTTP no soportado: ${method || 'UNKNOWN'}.`,
    { statusCode: 405 }
  );
}

const HTTP_REST_ROUTE_DEFINITIONS = Object.freeze([
  { method: 'GET', path: '/api/system/status', status: 200, operation_type: 'system.status' },
  {
    method: 'GET',
    path: '/api/system/doctor',
    status: 200,
    operation_type: 'system.doctor',
    buildPayload: ({ url, core }) => ({ referenceDate: url.searchParams.get('referenceDate') ?? core.clock.todayDate() }),
  },
  {
    method: 'GET',
    path: '/api/system/readiness',
    status: 200,
    operation_type: 'system.readiness',
    buildPayload: ({ url, core }) => ({ referenceDate: url.searchParams.get('referenceDate') ?? core.clock.todayDate() }),
  },
  { method: 'GET', path: '/api/health/storage', status: 200, operation_type: 'persistence.health' },
  { method: 'GET', path: '/api/modules', status: 200, operation_type: 'modules.list' },

  // Memoria
  {
    method: 'GET',
    path: '/api/memory',
    status: 200,
    operation_type: 'memory.search',
    buildPayload: ({ url }) => ({ information_type: url.searchParams.get('type'), q: url.searchParams.get('q') }),
  },
  { method: 'POST', path: '/api/memory', status: 201, operation_type: 'memory.create', readBody: true },

  // Gestión personal
  { method: 'GET', path: '/api/goals', status: 200, operation_type: 'goals.list' },
  { method: 'POST', path: '/api/goals', status: 201, operation_type: 'goals.create', readBody: true },
  {
    method: 'POST',
    path: '/api/goals/:id/restore-status',
    regex: /^\/api\/goals\/([^/]+)\/restore-status$/,
    status: 200,
    operation_type: 'goals.restoreStatus',
    readBody: true,
    buildPayload: ({ match, body }) => ({ ...body, id: decodeURIComponent(match[1]) }),
  },
  {
    method: 'POST',
    path: '/api/projects/:id/restore-status',
    regex: /^\/api\/projects\/([^/]+)\/restore-status$/,
    status: 200,
    operation_type: 'projects.restoreStatus',
    readBody: true,
    buildPayload: ({ match, body }) => ({ ...body, id: decodeURIComponent(match[1]) }),
  },
  {
    method: 'POST',
    path: '/api/tasks/:id/restore-status',
    regex: /^\/api\/tasks\/([^/]+)\/restore-status$/,
    status: 200,
    operation_type: 'tasks.restoreStatus',
    readBody: true,
    buildPayload: ({ match, body }) => ({ ...body, id: decodeURIComponent(match[1]) }),
  },
  {
    method: 'PATCH',
    path: '/api/goals/:id/status',
    regex: /^\/api\/goals\/([^/]+)\/status$/,
    status: 200,
    operation_type: 'goals.changeStatus',
    readBody: true,
    buildPayload: ({ match, body }) => ({ ...body, id: decodeURIComponent(match[1]) }),
  },
  {
    method: 'PATCH',
    path: '/api/goals/:id',
    regex: /^\/api\/goals\/([^/]+)$/,
    status: 200,
    operation_type: 'goals.update',
    readBody: true,
    buildPayload: ({ match, body }) => ({ ...body, id: decodeURIComponent(match[1]) }),
  },
  {
    method: 'DELETE',
    path: '/api/goals/:id',
    regex: /^\/api\/goals\/([^/]+)$/,
    status: 200,
    operation_type: 'goals.archive',
    buildPayload: ({ match }) => ({ id: decodeURIComponent(match[1]) }),
  },
  {
    method: 'GET',
    path: '/api/projects',
    status: 200,
    operation_type: 'projects.list',
    buildPayload: ({ url }) => ({ status: url.searchParams.get('status') }),
  },
  { method: 'POST', path: '/api/projects', status: 201, operation_type: 'projects.create', readBody: true },
  {
    method: 'PATCH',
    path: '/api/projects/:id/status',
    regex: /^\/api\/projects\/([^/]+)\/status$/,
    status: 200,
    operation_type: 'projects.changeStatus',
    readBody: true,
    buildPayload: ({ match, body }) => ({ ...body, id: decodeURIComponent(match[1]) }),
  },
  {
    method: 'PATCH',
    path: '/api/projects/:id',
    regex: /^\/api\/projects\/([^/]+)$/,
    status: 200,
    operation_type: 'projects.update',
    readBody: true,
    buildPayload: ({ match, body }) => ({ ...body, id: decodeURIComponent(match[1]) }),
  },
  {
    method: 'DELETE',
    path: '/api/projects/:id',
    regex: /^\/api\/projects\/([^/]+)$/,
    status: 200,
    operation_type: 'projects.archive',
    buildPayload: ({ match }) => ({ id: decodeURIComponent(match[1]) }),
  },
  {
    method: 'GET',
    path: '/api/tasks',
    status: 200,
    operation_type: 'tasks.list',
    buildPayload: ({ url }) => ({ status: url.searchParams.get('status') }),
  },
  { method: 'POST', path: '/api/tasks', status: 201, operation_type: 'tasks.create', readBody: true },
  {
    method: 'PATCH',
    path: '/api/tasks/:id/status',
    regex: /^\/api\/tasks\/([^/]+)\/status$/,
    status: 200,
    operation_type: 'tasks.changeStatus',
    readBody: true,
    buildPayload: ({ match, body }) => ({ id: decodeURIComponent(match[1]), status: body.status }),
  },
  {
    method: 'PATCH',
    path: '/api/tasks/:id',
    regex: /^\/api\/tasks\/([^/]+)$/,
    status: 200,
    operation_type: 'tasks.update',
    readBody: true,
    buildPayload: ({ match, body }) => ({ ...body, id: decodeURIComponent(match[1]) }),
  },
  {
    method: 'DELETE',
    path: '/api/tasks/:id',
    regex: /^\/api\/tasks\/([^/]+)$/,
    status: 200,
    operation_type: 'tasks.archive',
    buildPayload: ({ match }) => ({ id: decodeURIComponent(match[1]) }),
  },

  // Tiempo y disponibilidad
  {
    method: 'GET',
    path: '/api/calendar/events',
    status: 200,
    operation_type: 'calendar.listEvents',
    buildPayload: ({ url }) => ({ from: url.searchParams.get('from'), to: url.searchParams.get('to') }),
  },
  { method: 'POST', path: '/api/calendar/events', status: 201, operation_type: 'calendar.createEvent', readBody: true },

  // Hábitos y rutinas
  { method: 'GET', path: '/api/habits', status: 200, operation_type: 'habits.list' },
  { method: 'POST', path: '/api/habits', status: 201, operation_type: 'habits.create', readBody: true },
  {
    method: 'POST',
    path: '/api/habits/:id/occurrences',
    regex: /^\/api\/habits\/([^/]+)\/occurrences$/,
    status: 200,
    operation_type: 'habits.recordOccurrence',
    readBody: true,
    buildPayload: ({ match, body }) => ({ ...body, id: decodeURIComponent(match[1]) }),
  },
  {
    method: 'PATCH',
    path: '/api/habits/:id/archive',
    regex: /^\/api\/habits\/([^/]+)\/archive$/,
    status: 200,
    operation_type: 'habits.archive',
    buildPayload: ({ match }) => ({ id: decodeURIComponent(match[1]) }),
  },
  {
    method: 'PATCH',
    path: '/api/habits/:id/adjust',
    regex: /^\/api\/habits\/([^/]+)\/adjust$/,
    status: 200,
    operation_type: 'habits.adjust',
    readBody: true,
    buildPayload: ({ match, body }) => ({ ...body, id: decodeURIComponent(match[1]) }),
  },
  { method: 'GET', path: '/api/routines', status: 200, operation_type: 'routines.list' },
  { method: 'POST', path: '/api/routines', status: 201, operation_type: 'routines.create', readBody: true },

  // Finanzas e inventario
  { method: 'GET', path: '/api/finance/summary', status: 200, operation_type: 'finance.summary' },
  { method: 'GET', path: '/api/finance/accounts', status: 200, operation_type: 'finance.accounts.list' },
  { method: 'POST', path: '/api/finance/accounts', status: 201, operation_type: 'finance.accounts.create', readBody: true },
  {
    method: 'GET',
    path: '/api/finance/transactions',
    status: 200,
    operation_type: 'finance.transactions.list',
    buildPayload: ({ url }) => ({
      account_id: url.searchParams.get('account_id'),
      transaction_type: url.searchParams.get('type') ?? url.searchParams.get('transaction_type'),
      category: url.searchParams.get('category'),
      from: url.searchParams.get('from'),
      to: url.searchParams.get('to'),
    }),
  },
  { method: 'POST', path: '/api/finance/income', status: 201, operation_type: 'finance.recordIncome', readBody: true },
  { method: 'POST', path: '/api/finance/pay', status: 201, operation_type: 'finance.payDue', readBody: true },
  { method: 'POST', path: '/api/finance/transactions/void', status: 200, operation_type: 'finance.voidTransaction', readBody: true },
  { method: 'POST', path: '/api/finance/expense', status: 201, operation_type: 'finance.recordExpense', readBody: true },
  { method: 'GET', path: '/api/inventory/products', status: 200, operation_type: 'inventory.products.list' },
  { method: 'POST', path: '/api/inventory/products', status: 201, operation_type: 'inventory.products.create', readBody: true },
  {
    method: 'GET',
    path: '/api/inventory/stock',
    status: 200,
    operation_type: 'inventory.stock.list',
    buildPayload: ({ url }) => ({
      product_id: url.searchParams.get('product_id'),
      location: url.searchParams.get('location') ?? undefined,
    }),
  },
  { method: 'POST', path: '/api/inventory/stock', status: 201, operation_type: 'inventory.stock.register', readBody: true },
  { method: 'POST', path: '/api/inventory/consumption', status: 201, operation_type: 'inventory.consumption.record', readBody: true },

  // Bibliotecas
  { method: 'GET', path: '/api/libraries', status: 200, operation_type: 'knowledge.libraries.list' },
  { method: 'POST', path: '/api/libraries', status: 201, operation_type: 'knowledge.libraries.create', readBody: true },
  {
    method: 'GET',
    path: '/api/knowledge/documents',
    status: 200,
    operation_type: 'knowledge.documents.search',
    buildPayload: ({ url }) => ({
      library_id: url.searchParams.get('library_id'),
      q: url.searchParams.get('q'),
    }),
  },
  { method: 'POST', path: '/api/knowledge/documents', status: 201, operation_type: 'knowledge.documents.create', readBody: true },
  { method: 'GET', path: '/api/knowledge/formats', status: 200, operation_type: 'knowledge.formats' },
  { method: 'POST', path: '/api/knowledge/import-content', status: 201, operation_type: 'knowledge.importContent', readBody: true },

  // Planificación y Adaptación

  // Respaldos antiguos de la carpeta interna (R-6). Respaldar y restaurar van en rutas propias (abajo).
  { method: 'GET', path: '/api/backups/legacy', status: 200, operation_type: 'backup.list' },

  // Espacios Especializados, Revisión del Sábado y Copiloto
  {
    method: 'GET',
    path: '/api/spaces/catalog',
    status: 200,
    operation_type: 'spaces.catalog',
  },
  {
    method: 'GET',
    path: '/api/spaces/snapshot',
    status: 200,
    operation_type: 'spaces.snapshot',
    buildPayload: ({ url, core }) => ({ referenceDate: url.searchParams.get('referenceDate') ?? core.clock.todayDate() }),
  },
  { method: 'POST', path: '/api/spaces/profile', status: 201, operation_type: 'spaces.profile.save', readBody: true },
  { method: 'PATCH', path: '/api/spaces/biometrics', status: 200, operation_type: 'spaces.biometrics.update', readBody: true },
  { method: 'POST', path: '/api/spaces/clinical', status: 201, operation_type: 'spaces.clinical.record', readBody: true },
  { method: 'GET', path: '/api/night-talk', status: 200, operation_type: 'nighttalk.get' },
  { method: 'PATCH', path: '/api/night-talk', status: 200, operation_type: 'nighttalk.set', readBody: true },
  { method: 'GET', path: '/api/sleep-schedule', status: 200, operation_type: 'sleep.schedule.get' },
  { method: 'PATCH', path: '/api/sleep-schedule', status: 200, operation_type: 'sleep.schedule.set', readBody: true },
  { method: 'GET', path: '/api/spaces/work-default', status: 200, operation_type: 'spaces.work.default.get' },
  { method: 'PATCH', path: '/api/spaces/work-default', status: 200, operation_type: 'spaces.work.default.set', readBody: true },
  { method: 'PUT', path: '/api/spaces/employments', status: 200, operation_type: 'spaces.employments.update', readBody: true },
  { method: 'PUT', path: '/api/spaces/commitments', status: 200, operation_type: 'spaces.commitments.update', readBody: true },
  { method: 'POST', path: '/api/spaces/commitments/payments', status: 201, operation_type: 'spaces.commitments.pay', readBody: true },
  {
    method: 'GET',
    path: '/api/spaces/commitments/unpaid',
    status: 200,
    operation_type: 'spaces.commitments.unpaid',
    buildPayload: ({ url, core }) => ({ referenceDate: url.searchParams.get('referenceDate') ?? core.clock.todayDate() }),
  },
  // === Paso 11b: borrador semanal, 3 capas, noche y mañana (F1.12, R-12, R-13) ===
  {
    method: 'GET',
    path: '/api/week/draft',
    status: 200,
    operation_type: 'week.draft.get',
    buildPayload: ({ url, core }) => ({ weekStart: url.searchParams.get('weekStart') ?? sundayOf(core.clock.todayDate()), version: url.searchParams.get('version') ? Number(url.searchParams.get('version')) : null }),
  },
  { method: 'GET', path: '/api/week/approved', status: 200, operation_type: 'week.approved.list' },
  { method: 'POST', path: '/api/week/draft', status: 201, operation_type: 'week.draft.build', readBody: true },
  { method: 'PATCH', path: '/api/week/draft/move', status: 200, operation_type: 'week.draft.move', readBody: true },
  { method: 'PATCH', path: '/api/week/draft/resize', status: 200, operation_type: 'week.draft.resize', readBody: true },
  { method: 'PATCH', path: '/api/week/draft/remove', status: 200, operation_type: 'week.draft.remove', readBody: true },
  { method: 'PATCH', path: '/api/week/draft/add', status: 200, operation_type: 'week.draft.add', readBody: true },
  { method: 'PATCH', path: '/api/week/draft/constraint', status: 200, operation_type: 'week.draft.constraint', readBody: true },
  // R-03: solo tú apruebas; desde HTTP, solo la pantalla (con su token) puede sellar la semana
  { method: 'POST', path: '/api/week/draft/approve', status: 201, operation_type: 'week.draft.approve', readBody: true, uiOnly: true },
  {
    method: 'GET',
    path: '/api/week/seal',
    status: 200,
    operation_type: 'week.seal.verify',
    buildPayload: ({ url, core }) => ({ weekStart: url.searchParams.get('weekStart') ?? sundayOf(core.clock.todayDate()) }),
  },
  {
    method: 'GET',
    path: '/api/day/layers',
    status: 200,
    operation_type: 'day.layers',
    buildPayload: ({ url, core }) => ({ date: url.searchParams.get('date') ?? core.clock.todayDate() }),
  },
  {
    method: 'GET',
    path: '/api/night/context',
    status: 200,
    operation_type: 'night.context',
    buildPayload: ({ url, core }) => ({ date: url.searchParams.get('date') ?? core.clock.todayDate() }),
  },
  { method: 'GET', path: '/api/checks', status: 200, operation_type: 'checks.list', buildPayload: ({ url }) => ({ todos: url.searchParams.get('todos') === '1' }) },
  { method: 'GET', path: '/api/checks/day', status: 200, operation_type: 'checks.day', buildPayload: ({ url, core }) => ({ date: url.searchParams.get('date') ?? core.clock.todayDate() }) },
  { method: 'GET', path: '/api/checks/history', status: 200, operation_type: 'checks.history', buildPayload: ({ url }) => ({ from: url.searchParams.get('from'), to: url.searchParams.get('to') }) },
  { method: 'PUT', path: '/api/checks', status: 200, operation_type: 'checks.save', readBody: true },
  { method: 'PATCH', path: '/api/checks/answer', status: 200, operation_type: 'checks.answer', readBody: true },
  { method: 'PATCH', path: '/api/checks/questionnaire', status: 200, operation_type: 'questionnaires.answer', readBody: true },
  { method: 'PATCH', path: '/api/night/habit', status: 200, operation_type: 'night.markHabit', readBody: true },
  { method: 'PATCH', path: '/api/night/habit/momentary', status: 200, operation_type: 'night.setHabitMomentary', readBody: true },
  { method: 'POST', path: '/api/night/form', status: 201, operation_type: 'night.form', readBody: true },
  { method: 'GET', path: '/api/night/mentions', status: 200, operation_type: 'night.mentions' },
  // F-5 (C-7): bitácora nueva y papelera
  {
    method: 'GET',
    path: '/api/action-log',
    status: 200,
    operation_type: 'actionlog.list',
    buildPayload: ({ url }) => ({
      inferredOnly: url.searchParams.get('inferred') === '1',
      origin: url.searchParams.get('origin'),
      reviewStatus: url.searchParams.get('status'),
      limit: url.searchParams.get('limit'),
    }),
  },
  {
    method: 'POST',
    path: '/api/action-log/:id/undo',
    regex: /^\/api\/action-log\/([^/]+)\/undo$/,
    status: 200,
    operation_type: 'actionlog.undo',
    readBody: true,
    buildPayload: ({ match }) => ({ id: decodeURIComponent(match[1]) }),
  },
  {
    method: 'PATCH',
    path: '/api/action-log/:id/review',
    regex: /^\/api\/action-log\/([^/]+)\/review$/,
    status: 200,
    operation_type: 'actionlog.review',
    readBody: true,
    buildPayload: ({ match, body }) => ({ id: decodeURIComponent(match[1]), status: body?.status }),
  },
  { method: 'GET', path: '/api/trash', status: 200, operation_type: 'trash.list' },
  {
    method: 'POST',
    path: '/api/trash/:id/restore',
    regex: /^\/api\/trash\/([^/]+)\/restore$/,
    status: 200,
    operation_type: 'trash.restore',
    readBody: true,
    buildPayload: ({ match }) => ({ id: decodeURIComponent(match[1]) }),
  },
  {
    method: 'GET',
    path: '/api/night/meals',
    status: 200,
    operation_type: 'night.meals',
    buildPayload: ({ url, core }) => ({ date: url.searchParams.get('date') ?? core.clock.todayDate() }),
  },
  { method: 'PATCH', path: '/api/night/meals', status: 200, operation_type: 'night.recordMeals', readBody: true },
  // H-47: sueño y comidas de las pantallas van a las mismas tablas que lee la agenda
  { method: 'PATCH', path: '/api/night/checkin', status: 200, operation_type: 'night.recordCheckin', readBody: true },
  { method: 'PATCH', path: '/api/night/reality', status: 200, operation_type: 'night.recordReality', readBody: true },
  {
    method: 'GET',
    path: '/api/night/checkins',
    status: 200,
    operation_type: 'night.checkins',
    buildPayload: ({ url }) => ({ from: url.searchParams.get('from'), to: url.searchParams.get('to') }),
  },
  {
    method: 'GET',
    path: '/api/night/food-log',
    status: 200,
    operation_type: 'night.foodLog',
    buildPayload: ({ url }) => ({ from: url.searchParams.get('from'), to: url.searchParams.get('to') }),
  },
  // Fase E: integraciones
  { method: 'POST', path: '/api/bank/csv/preview', status: 200, operation_type: 'bank.csv.preview', readBody: true },
  { method: 'POST', path: '/api/bank/csv/import', status: 201, operation_type: 'bank.csv.import', readBody: true },
  { method: 'GET', path: '/api/activity', status: 200, operation_type: 'activity.list', buildPayload: ({ url }) => ({ desde: url.searchParams.get('desde'), hasta: url.searchParams.get('hasta') }) },
  { method: 'POST', path: '/api/activity/fit', status: 201, operation_type: 'activity.import.fit', readBody: true },
  { method: 'POST', path: '/api/activity/activitywatch', status: 201, operation_type: 'activity.import.activitywatch', readBody: true },
  { method: 'GET', path: '/api/backups/drive', status: 200, operation_type: 'backup.drive.status' },
  { method: 'PATCH', path: '/api/backups/drive', status: 200, operation_type: 'backup.drive.configure', readBody: true },
  { method: 'POST', path: '/api/backups/drive/run', status: 200, operation_type: 'backup.drive.run', readBody: true },
  { method: 'GET', path: '/api/weather', status: 200, operation_type: 'weather.get' },
  { method: 'PATCH', path: '/api/weather/location', status: 200, operation_type: 'weather.location.set', readBody: true },
  { method: 'POST', path: '/api/weather/refresh', status: 200, operation_type: 'weather.refresh' },
  // Fase F: búsqueda en bibliotecas con cita
  { method: 'GET', path: '/api/knowledge/search', status: 200, operation_type: 'knowledge.library.search', buildPayload: ({ url }) => ({ q: url.searchParams.get('q') || '', tipo: url.searchParams.get('tipo') || null, library: url.searchParams.get('library') || null, limit: Number(url.searchParams.get('limit')) || 8 }) },
  // Fase D: mes y quincena
  { method: 'GET', path: '/api/periods', status: 200, operation_type: 'period.get', buildPayload: ({ url }) => ({ tipo: url.searchParams.get('tipo') || 'mes', fecha: url.searchParams.get('fecha') || null }) },
  { method: 'GET', path: '/api/preferences', status: 200, operation_type: 'preferences.list' },
  { method: 'PUT', path: '/api/preferences', status: 200, operation_type: 'preferences.set', readBody: true },
  { method: 'GET', path: '/api/panels', status: 200, operation_type: 'panels.get', buildPayload: ({ url }) => ({ id: url.searchParams.get('id'), fecha: url.searchParams.get('fecha') || null }) },
  { method: 'GET', path: '/api/periods/outlook', status: 200, operation_type: 'period.outlook', buildPayload: ({ url }) => ({ tipo: url.searchParams.get('tipo') || 'mes', fecha: url.searchParams.get('fecha') || null }) },
  { method: 'GET', path: '/api/plan-schedule', status: 200, operation_type: 'planning.schedule.get' },
  { method: 'PATCH', path: '/api/plan-schedule', status: 200, operation_type: 'planning.schedule.set', readBody: true },
  { method: 'GET', path: '/api/periods/paydays', status: 200, operation_type: 'period.paydays.get' },
  { method: 'PATCH', path: '/api/periods/paydays', status: 200, operation_type: 'period.paydays.set', readBody: true },
  // Fase C: puente por carpetas
  { method: 'GET', path: '/api/bridge', status: 200, operation_type: 'bridge.status' },
  { method: 'PATCH', path: '/api/bridge/folder', status: 200, operation_type: 'bridge.folder.set', readBody: true },
  { method: 'POST', path: '/api/bridge/process', status: 200, operation_type: 'bridge.process' },
  { method: 'POST', path: '/api/bridge/publish', status: 200, operation_type: 'bridge.publish', readBody: true },
  { method: 'GET', path: '/api/bridge/quarantine', status: 200, operation_type: 'bridge.quarantine.list' },
  { method: 'PATCH', path: '/api/bridge/quarantine', status: 200, operation_type: 'bridge.quarantine.resolve', readBody: true },
  // Fase B: política de salida
  { method: 'GET', path: '/api/export-policy', status: 200, operation_type: 'export.policy.get' },
  { method: 'PATCH', path: '/api/export-policy', status: 200, operation_type: 'export.policy.set', readBody: true },
  // H-5: alimento de biblioteca ↔ producto comprado
  { method: 'GET', path: '/api/food/links', status: 200, operation_type: 'food.links.list' },
  { method: 'GET', path: '/api/food/real-prices', status: 200, operation_type: 'food.prices.real', buildPayload: ({ url }) => ({ date: url.searchParams.get('date') }) },
  { method: 'POST', path: '/api/food/links', status: 201, operation_type: 'food.links.set', readBody: true },
  { method: 'DELETE', path: '/api/food/links', status: 200, operation_type: 'food.links.remove', readBody: true },
  // O-45: "¿sigue la molestia?"
  { method: 'PATCH', path: '/api/night/molestia', status: 200, operation_type: 'night.answerMolestia', readBody: true },
  {
    method: 'GET',
    path: '/api/night/real-day',
    status: 200,
    operation_type: 'night.realDay',
    buildPayload: ({ url, core }) => ({ date: url.searchParams.get('date') ?? core.clock.todayDate() }),
  },
  {
    method: 'GET',
    path: '/api/night/real-week',
    status: 200,
    operation_type: 'night.realWeek',
    buildPayload: ({ url, core }) => ({ date: url.searchParams.get('date') ?? core.clock.todayDate() }),
  },
  { method: 'PATCH', path: '/api/night/mention/confirm', status: 200, operation_type: 'night.mention.confirm', readBody: true },
  { method: 'PATCH', path: '/api/night/mention/dismiss', status: 200, operation_type: 'night.mention.dismiss', readBody: true },
  { method: 'GET', path: '/api/inference/policy', status: 200, operation_type: 'inference.policy' },
  {
    method: 'GET',
    path: '/api/morning/brief',
    status: 200,
    operation_type: 'morning.brief.preview',
    buildPayload: ({ url, core }) => ({ date: url.searchParams.get('date') ?? core.clock.todayDate() }),
  },
  { method: 'POST', path: '/api/morning/brief', status: 201, operation_type: 'morning.brief', readBody: true },
  { method: 'POST', path: '/api/copilot/proposals', status: 200, operation_type: 'copilot.proposals.draft', readBody: true },

  // Bienestar emocional y Fechas importantes
  {
    method: 'GET',
    path: '/api/wellbeing/moods',
    status: 200,
    operation_type: 'wellbeing.mood.list',
    buildPayload: ({ url }) => ({ from: url.searchParams.get('from'), to: url.searchParams.get('to') }),
  },
  { method: 'POST', path: '/api/wellbeing/moods', status: 201, operation_type: 'wellbeing.mood.record', readBody: true },
  {
    method: 'GET',
    path: '/api/wellbeing/important-dates',
    status: 200,
    operation_type: 'wellbeing.dates.list',
    buildPayload: ({ url }) => ({
      category: url.searchParams.get('category'),
      month: url.searchParams.get('month') ? Number(url.searchParams.get('month')) : undefined,
      status: url.searchParams.get('status') ?? 'ACTIVE',
    }),
  },
  { method: 'POST', path: '/api/wellbeing/important-dates', status: 201, operation_type: 'wellbeing.dates.create', readBody: true },
  {
    method: 'PATCH',
    path: '/api/wellbeing/important-dates/:id',
    regex: /^\/api\/wellbeing\/important-dates\/([^/]+)$/,
    status: 200,
    operation_type: 'wellbeing.dates.update',
    readBody: true,
    buildPayload: ({ match, body }) => ({ ...body, id: decodeURIComponent(match[1]) }),
  },
  {
    method: 'DELETE',
    path: '/api/wellbeing/important-dates/:id',
    regex: /^\/api\/wellbeing\/important-dates\/([^/]+)$/,
    status: 200,
    operation_type: 'wellbeing.dates.archive',
    buildPayload: ({ match }) => ({ id: decodeURIComponent(match[1]) }),
  },

  // Dashboards analíticos y Calendario Maestro
  {
    method: 'GET',
    path: '/api/dashboard/habits-mood',
    status: 200,
    operation_type: 'dashboard.habitsMood',
    buildPayload: ({ url }) => ({ from: url.searchParams.get('from'), to: url.searchParams.get('to') }),
  },
  {
    method: 'GET',
    path: '/api/dashboard/projects-goals',
    status: 200,
    operation_type: 'dashboard.projectsGoals',
    buildPayload: ({ url, core }) => ({ referenceDate: url.searchParams.get('referenceDate') ?? core.clock.todayDate() }),
  },
  {
    method: 'GET',
    path: '/api/dashboard/calendar',
    status: 200,
    operation_type: 'dashboard.masterCalendar',
    buildPayload: ({ url }) => ({
      year: url.searchParams.get('year') ? Number(url.searchParams.get('year')) : undefined,
      month: url.searchParams.get('month') ? Number(url.searchParams.get('month')) : undefined,
    }),
  },

  // Chat persistente unificado del Copiloto, Configuración IA Ollama y MCP
  { method: 'GET', path: '/api/ai/config', status: 200, operation_type: 'ai.config.get' },
  { method: 'PUT', path: '/api/ai/config', status: 200, operation_type: 'ai.config.update', readBody: true },
  {
    method: 'GET',
    path: '/api/ai/ollama/models',
    status: 200,
    operation_type: 'ai.ollama.models',
    buildPayload: ({ url }) => ({ endpoint: url.searchParams.get('endpoint') || null }),
  },
  {
    method: 'GET',
    path: '/api/ai/ollama/loaded',
    status: 200,
    operation_type: 'ai.ollama.loaded',
    buildPayload: ({ url }) => ({ endpoint: url.searchParams.get('endpoint') || null }),
  },
  { method: 'POST', path: '/api/ai/ollama/unload', status: 200, operation_type: 'ai.ollama.unload', readBody: true },
  {
    method: 'GET',
    path: '/api/ai/ollama/process',
    status: 200,
    operation_type: 'ai.ollama.processStatus',
    buildPayload: ({ url }) => ({ endpoint: url.searchParams.get('endpoint') || null }),
  },
  { method: 'POST', path: '/api/ai/ollama/start', status: 200, operation_type: 'ai.ollama.start', readBody: true },
  { method: 'POST', path: '/api/ai/ollama/stop', status: 200, operation_type: 'ai.ollama.stop' },
  { method: 'GET', path: '/api/copilot/conversations', status: 200, operation_type: 'copilot.chat.list' },
  { method: 'POST', path: '/api/copilot/daily', status: 200, operation_type: 'copilot.chat.daily', readBody: true },
  { method: 'POST', path: '/api/copilot/daily/close', status: 200, operation_type: 'copilot.chat.dailyClose', readBody: true },
  {
    method: 'GET',
    path: '/api/copilot/conversations/:id/messages',
    regex: /^\/api\/copilot\/conversations\/([^/]+)\/messages$/,
    status: 200,
    operation_type: 'copilot.chat.messages',
    buildPayload: ({ match }) => ({ id: decodeURIComponent(match[1]) }),
  },
  { method: 'POST', path: '/api/copilot/chat', status: 200, operation_type: 'copilot.chat.send', readBody: true },
  {
    method: 'GET',
    path: '/api/copilot/proposals',
    status: 200,
    operation_type: 'copilot.proposals.list',
    buildPayload: ({ url }) => ({
      conversationId: url.searchParams.get('conversationId') || null,
      status: url.searchParams.get('status') || 'PROPOSED',
    }),
  },
  {
    method: 'POST',
    path: '/api/copilot/proposals/:id/apply',
    regex: /^\/api\/copilot\/proposals\/([^/]+)\/apply$/,
    status: 200,
    operation_type: 'copilot.proposals.apply',
    readBody: true,
    buildPayload: ({ match, body }) => ({ ...body, id: decodeURIComponent(match[1]) }),
  },
  {
    method: 'POST',
    path: '/api/copilot/proposals/:id/reject',
    regex: /^\/api\/copilot\/proposals\/([^/]+)\/reject$/,
    status: 200,
    operation_type: 'copilot.proposals.reject',
    buildPayload: ({ match }) => ({ id: decodeURIComponent(match[1]) }),
  },
  { method: 'GET', path: '/api/mcp/tools', status: 200, operation_type: 'mcp.tools.list' },
  { method: 'POST', path: '/api/mcp', status: 200, operation_type: 'mcp.rpc', readBody: true },

  // Productividad, Android Sync y Voz Local
  {
    method: 'GET',
    path: '/api/sync/bundle',
    status: 200,
    operation_type: 'sync.bundle.get',
    buildPayload: ({ url, core }) => ({ referenceDate: url.searchParams.get('referenceDate') ?? core.clock.todayDate() }),
  },
  { method: 'POST', path: '/api/sync/push', status: 201, operation_type: 'sync.mobile.push', readBody: true },
  { method: 'GET', path: '/api/voice/capabilities', status: 200, operation_type: 'voice.capabilities' },
  { method: 'POST', path: '/api/voice/speak', status: 200, operation_type: 'voice.speak', readBody: true },

  // Ecosistema bidireccional, Inbox, Dominios extendidos, Permisos y Cola IA
  {
    method: 'GET',
    path: '/api/inbox',
    status: 200,
    operation_type: 'inbox.list',
    buildPayload: ({ url }) => ({ status: url.searchParams.get('status') ?? 'PENDING' }),
  },
  { method: 'POST', path: '/api/inbox', status: 201, operation_type: 'inbox.capture', readBody: true },
  {
    method: 'POST',
    path: '/api/inbox/:id/resolve',
    regex: /^\/api\/inbox\/([^/]+)\/resolve$/,
    status: 200,
    operation_type: 'inbox.resolve',
    readBody: true,
    buildPayload: ({ match, body }) => ({ ...body, id: decodeURIComponent(match[1]) }),
  },
  { method: 'GET', path: '/api/ai/permissions', status: 200, operation_type: 'ai.permissions.get' },
  { method: 'PUT', path: '/api/ai/permissions', status: 200, operation_type: 'ai.permissions.update', readBody: true },
  {
    method: 'GET',
    path: '/api/ai/queue',
    status: 200,
    operation_type: 'ai.queue.list',
    buildPayload: ({ url }) => ({ status: url.searchParams.get('status') || null }),
  },
  { method: 'POST', path: '/api/ai/queue', status: 201, operation_type: 'ai.queue.enqueue', readBody: true },
  {
    method: 'POST',
    path: '/api/ai/queue/:id/run',
    regex: /^\/api\/ai\/queue\/([^/]+)\/run$/,
    status: 200,
    operation_type: 'ai.queue.run',
    buildPayload: ({ match }) => ({ id: decodeURIComponent(match[1]) }),
  },
  {
    method: 'GET',
    path: '/api/domains/records',
    status: 200,
    operation_type: 'domains.records.list',
    buildPayload: ({ url }) => ({
      domain: url.searchParams.get('domain') || null,
      status: url.searchParams.get('status') || null,
    }),
  },
  { method: 'POST', path: '/api/domains/records', status: 201, operation_type: 'domains.records.create', readBody: true },
  {
    method: 'PATCH',
    path: '/api/domains/records/:id',
    regex: /^\/api\/domains\/records\/([^/]+)$/,
    status: 200,
    operation_type: 'domains.records.update',
    readBody: true,
    buildPayload: ({ match, body }) => ({ ...body, id: decodeURIComponent(match[1]) }),
  },
  {
    method: 'GET',
    path: '/api/ai/actions',
    status: 200,
    operation_type: 'ai.actions.list',
    buildPayload: ({ url }) => ({
      limit: url.searchParams.get('limit') ? Number(url.searchParams.get('limit')) : 30,
    }),
  },
  {
    method: 'POST',
    path: '/api/ai/actions/:id/undo',
    regex: /^\/api\/ai\/actions\/([^/]+)\/undo$/,
    status: 200,
    operation_type: 'ai.actions.undo',
    buildPayload: ({ match }) => ({ id: decodeURIComponent(match[1]) }),
  },
  {
    method: 'GET',
    path: '/api/ecosystem/feed',
    status: 200,
    operation_type: 'ecosystem.feed',
    buildPayload: ({ url, core }) => ({
      appId: url.searchParams.get('appId') || 'all',
      referenceDate: url.searchParams.get('referenceDate') ?? core.clock.todayDate(),
    }),
  },
  { method: 'POST', path: '/api/ecosystem/push', status: 201, operation_type: 'ecosystem.push', readBody: true },
  {
    method: 'GET',
    path: '/api/search',
    status: 200,
    operation_type: 'system.search',
    buildPayload: ({ url }) => ({
      q: url.searchParams.get('q') || '',
      limit: url.searchParams.get('limit') ? Number(url.searchParams.get('limit')) : 30,
    }),
  },
  { method: 'GET', path: '/api/ai/morning-review', status: 200, operation_type: 'ai.morningReview.list' },
  {
    method: 'POST',
    path: '/api/ai/morning-review/:id/resolve',
    regex: /^\/api\/ai\/morning-review\/([^/]+)\/resolve$/,
    status: 200,
    operation_type: 'ai.morningReview.resolve',
    readBody: true,
    buildPayload: ({ match, body }) => ({ ...body, id: decodeURIComponent(match[1]) }),
  },
  {
    method: 'GET',
    path: '/api/vault/receipts',
    status: 200,
    operation_type: 'vault.receipts.list',
    buildPayload: ({ url }) => ({ limit: url.searchParams.get('limit') ? Number(url.searchParams.get('limit')) : 50 }),
  },
  {
    method: 'POST',
    path: '/api/vault/receipts',
    status: 201,
    operation_type: 'vault.receipts.save',
    readBody: true,
    maxBodyBytes: 15 * 1024 * 1024,
  },
  {
    method: 'POST',
    path: '/api/vault/receipts/:id/record-expense',
    regex: /^\/api\/vault\/receipts\/([^/]+)\/record-expense$/,
    status: 200,
    operation_type: 'vault.receipts.recordExpense',
    readBody: true,
    buildPayload: ({ match, body }) => ({ ...body, id: decodeURIComponent(match[1]) }),
  },
  { method: 'GET', path: '/api/system/purge-preview', status: 200, operation_type: 'system.purgePreview' },
  { method: 'GET', path: '/api/ai/confirmations', status: 200, operation_type: 'ai.confirmations.list', buildPayload: ({ url }) => ({ status: url.searchParams.get('status') ?? 'PENDING' }) },
  { method: 'POST', path: '/api/ai/confirmations/confirm', status: 200, operation_type: 'ai.confirmations.confirm', readBody: true },
  { method: 'POST', path: '/api/ai/confirmations/cancel', status: 200, operation_type: 'ai.confirmations.cancel', readBody: true },
  {
    method: 'GET',
    path: '/api/spaces/v2/catalog',
    status: 200,
    operation_type: 'spacesV2.catalog',
    buildPayload: ({ url }) => ({
      area: url.searchParams.get('area') || null,
    }),
  },
  {
    method: 'GET',
    path: '/api/spaces/v2/items',
    status: 200,
    operation_type: 'spacesV2.items.query',
    buildPayload: ({ url }) => ({
      area: url.searchParams.get('area') || null,
      kind: url.searchParams.get('kind') || null,
      status: url.searchParams.get('status') || null,
      search: url.searchParams.get('search') || null,
      includeDeleted: url.searchParams.get('includeDeleted') === 'true',
      limit: url.searchParams.get('limit') ? Number(url.searchParams.get('limit')) : 100,
    }),
  },
  {
    method: 'GET',
    path: '/api/spaces/v2/items/:id',
    regex: /^\/api\/spaces\/v2\/items\/([^/]+)$/,
    status: 200,
    operation_type: 'spacesV2.items.get',
    buildPayload: ({ match }) => ({ id: decodeURIComponent(match[1]) }),
  },
  {
    method: 'POST',
    path: '/api/spaces/v2/items',
    status: 201,
    operation_type: 'spacesV2.items.save',
    readBody: true,
  },
  {
    method: 'PATCH',
    path: '/api/spaces/v2/items/:id',
    regex: /^\/api\/spaces\/v2\/items\/([^/]+)$/,
    status: 200,
    operation_type: 'spacesV2.items.update',
    readBody: true,
    buildPayload: ({ match, body }) => ({ ...body, id: decodeURIComponent(match[1]) }),
  },
  { method: 'POST', path: '/api/spaces/v2/events/undo', status: 200, operation_type: 'spacesV2.events.undo', readBody: true },
  {
    method: 'POST',
    path: '/api/spaces/v2/events',
    status: 201,
    operation_type: 'spacesV2.events.log',
    readBody: true,
  },
  {
    method: 'POST',
    path: '/api/spaces/v2/links',
    status: 201,
    operation_type: 'spacesV2.links.create',
    readBody: true,
  },
  {
    method: 'GET',
    path: '/api/spaces/v2/summary',
    status: 200,
    operation_type: 'spacesV2.summary',
    buildPayload: ({ url }) => ({
      area: url.searchParams.get('area') || null,
      horizonDays: url.searchParams.get('horizonDays') ? Number(url.searchParams.get('horizonDays')) : 30,
    }),
  },
]);

export function getHttpRouteDefinitions() {
  return HTTP_REST_ROUTE_DEFINITIONS.map(({ method, path: routePath, status, operation_type }) => ({
    method,
    path: routePath,
    status,
    operation_type,
  }));
}

const publicDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../public');
const publicFiles = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/index.html': ['index.html', 'text/html; charset=utf-8'],
  '/styles.css': ['styles.css', 'text/css; charset=utf-8'],
  '/app.js': ['app.js', 'text/javascript; charset=utf-8'],
};

const ASSET_MIME_BY_EXT = Object.freeze({
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.webp': 'image/webp',
});

function resolveSafeStaticFile(pathname) {
  if (typeof pathname !== 'string' || pathname.includes('\\') || pathname.includes('\0') || pathname.includes('..')) {
    return null;
  }
  let decoded;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    throw new NexusError(ERROR_CODES.VALIDATION_ERROR, 'Ruta de archivo estático malformada.', { statusCode: 400 });
  }
  if (decoded.includes('\\') || decoded.includes('\0') || decoded.includes('..')) {
    throw new NexusError(ERROR_CODES.VALIDATION_ERROR, 'Ruta de archivo estático inválida.', { statusCode: 400 });
  }
  const segments = decoded.split('/').filter(Boolean);
  if (segments.some((seg) => seg.startsWith('..'))) {
    throw new NexusError(ERROR_CODES.VALIDATION_ERROR, 'Ruta de archivo estático inválida.', { statusCode: 400 });
  }

  const ext = path.extname(decoded).toLowerCase();
  let contentType = null;
  if (decoded.startsWith('/js/') && ext === '.js') {
    contentType = 'text/javascript; charset=utf-8';
  } else if (decoded.startsWith('/css/') && ext === '.css') {
    contentType = 'text/css; charset=utf-8';
  } else if (decoded.startsWith('/assets/') && ASSET_MIME_BY_EXT[ext]) {
    contentType = ASSET_MIME_BY_EXT[ext];
  } else {
    return null;
  }

  const targetPath = path.resolve(publicDir, `.${decoded}`);
  if (!targetPath.startsWith(publicDir + path.sep)) {
    throw new NexusError(ERROR_CODES.VALIDATION_ERROR, 'Ruta de archivo estático fuera de public/.', { statusCode: 400 });
  }
  return { targetPath, contentType };
}

// Imágenes propias de la persona (fondo y tarjetas): data/imagenes/
const USER_IMAGE = /^[a-z0-9-]{1,60}\.(jpg|jpeg|png|webp)$/;
const USER_IMAGE_MIME = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };

// Plantillas de biblioteca: ejemplos del proyecto, sin datos personales
const TEMPLATES_DIR = fileURLToPath(new URL('../../../docs/bibliotecas/plantillas/', import.meta.url));
async function serveTemplate(res, name) {
  if (!/^[a-z-]{1,40}(\.ejemplo)?\.json$/.test(name)) return false;
  try {
    const content = await readFile(path.join(TEMPLATES_DIR, name));
    res.writeHead(200, { ...SECURITY_HEADERS, 'content-type': 'application/json; charset=utf-8', 'content-disposition': `attachment; filename="${name}"` });
    res.end(content);
    return true;
  } catch {
    return false;
  }
}

// La foto o PDF de un comprobante guardado, por su identificador
async function serveReceipt(res, file) {
  const mime = file && (file.toLowerCase().endsWith('.pdf') ? 'application/pdf' : USER_IMAGE_MIME[file.split('.').pop().toLowerCase()]);
  if (!mime) return false;
  try {
    const content = await readFile(file);
    res.writeHead(200, { ...SECURITY_HEADERS, 'content-type': mime, 'cache-control': 'no-store' });
    res.end(content);
    return true;
  } catch {
    return false;
  }
}

async function serveUserImage(res, dir, name) {
  if (!USER_IMAGE.test(name)) return false;
  try {
    const content = await readFile(path.join(dir, name));
    res.writeHead(200, { ...SECURITY_HEADERS, 'content-type': USER_IMAGE_MIME[name.split('.').pop()], 'cache-control': 'no-cache' });
    res.end(content);
    return true;
  } catch {
    return false;
  }
}

async function servePublic(req, res, pathname, uiSessionToken = null) {
  if (req.method !== 'GET') return false;
  const entry = publicFiles[pathname];
  if (entry) {
    let content = await readFile(path.join(publicDir, entry[0]));
    if ((pathname === '/' || pathname === '/index.html') && uiSessionToken) {
      const html = content.toString('utf8').replace(
        '</head>',
        `  <meta name="nexus-ui-token" content="${uiSessionToken}">\n</head>`
      );
      content = Buffer.from(html, 'utf8');
    }
    res.writeHead(200, {
      ...SECURITY_HEADERS,
      'content-type': entry[1],
      'cache-control': 'no-cache',
    });
    res.end(content);
    return true;
  }

  const resolved = resolveSafeStaticFile(pathname);
  if (!resolved) return false;
  try {
    const content = await readFile(resolved.targetPath);
    res.writeHead(200, {
      ...SECURITY_HEADERS,
      'content-type': resolved.contentType,
      'cache-control': 'no-cache',
    });
    res.end(content);
    return true;
  } catch (err) {
    if (err?.code === 'ENOENT' || err?.code === 'EISDIR') {
      return false;
    }
    throw err;
  }
}

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, {
    ...SECURITY_HEADERS,
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
  });
  res.end(JSON.stringify(payload));
}

async function readJsonBody(req, { maxBytes = 1048576 } = {}) {
  let raw = '';
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > maxBytes) {
      const e = new Error(`Cuerpo mayor a ${Math.round(maxBytes / 1048576)} MB.`);
      e.statusCode = 413;
      throw e;
    }
  }
  if (!raw.trim()) return {};
  try {
    return JSON.parse(raw);
  } catch {
    const e = new Error('JSON inválido.');
    e.statusCode = 400;
    throw e;
  }
}

// O-46: rutas que cambian datos y que NO vienen de la pantalla, sino de otro
// programa local (sincronización móvil, apps del ecosistema). No llevan el token
// de la ventana; siguen limitadas a 127.0.0.1 por assertLocalHttpSecurity.
export const MACHINE_MUTATION_ROUTES = Object.freeze(['POST /api/sync/push', 'POST /api/ecosystem/push']);

export function createCoreHttpServer(core, options = {}) {
  const uiSessionToken = options.uiSessionToken || randomBytes(24).toString('hex');

  function hasValidUiToken(req) {
    const provided = String(req.headers['x-nexus-ui-token'] || '');
    if (!provided || provided.length !== uiSessionToken.length) return false;
    try {
      return timingSafeEqual(Buffer.from(provided, 'utf8'), Buffer.from(uiSessionToken, 'utf8'));
    } catch {
      return false;
    }
  }
  // Verificación estructural al construir el servidor: impide registrar rutas REST con métodos incompatibles
  for (const route of HTTP_REST_ROUTE_DEFINITIONS) {
    const spec = core.operations.getOperationSpec(route.operation_type);
    assertHttpMethodOperationCompatibility(route.method, spec, { rpcEnvelope: false });
  }

  async function executeHttpOperation(httpMethod, rawReq, { rpcEnvelope = false } = {}) {
    if (!rawReq?.operation_type || typeof rawReq.operation_type !== 'string') {
      throw new NexusError(ERROR_CODES.VALIDATION_ERROR, 'operation_type es obligatorio.', {
        field: 'operation_type',
        statusCode: 400,
      });
    }
    const spec = core.operations.getOperationSpec(rawReq.operation_type);
    // Guardia centralizada obligatoria ANTES de invocar el Dispatcher o cualquier servicio
    assertHttpMethodOperationCompatibility(httpMethod, spec, { rpcEnvelope });
    return core.executeOperationAsync(rawReq);
  }

  async function dispatchRest(req, res, successStatus, operation_type, payload = {}, extra = {}) {
    const idempotencyHeader = req.headers['x-idempotency-key'] ?? null;
    const resp = await executeHttpOperation(
      req.method,
      {
        operation_type,
        payload,
        idempotency_key: extra.idempotency_key ?? idempotencyHeader,
        authorization: extra.authorization ?? payload?.authorization ?? null,
        source: { actor_type: 'USER', actor_id: 'http-local' },
      },
      { rpcEnvelope: false }
    );
    if (!resp.success) {
      const status = resp.metadata?.status_code ?? 400;
      return sendJson(res, status, {
        error: resp.errors[0],
        operation_id: resp.operation_id,
        metadata: resp.metadata,
      });
    }
    return sendJson(res, successStatus, {
      data: resp.result,
      operation_id: resp.operation_id,
      warnings: resp.warnings,
      metadata: resp.metadata,
    });
  }

  function forbiddenWithoutUiToken(req, res, what) {
    if (hasValidUiToken(req)) return false;
    sendJson(res, 403, { error: { code: ERROR_CODES.FORBIDDEN || 'FORBIDDEN', description: `Token de sesión UI requerido para ${what}.` } });
    return true;
  }

  function streamArchive(res, archive, discardOp = 'backup.archive.discard') {
    const filePath = archive.filePath;
    res.writeHead(200, {
      ...SECURITY_HEADERS,
      'content-type': archive.mimeType ?? 'application/gzip',
      'content-length': String(archive.size_bytes),
      'content-disposition': `attachment; filename="${archive.filename}"`,
      'x-nexus-filename': archive.filename,
      'x-nexus-sha256': archive.sha256,
      'cache-control': 'no-store',
    });
    // En cuanto se entrega (o se corta), se borra la copia temporal: Nexus no guarda respaldos
    const done = () => {
      executeHttpOperation('POST', { operation_type: discardOp, payload: { workId: archive.workId }, source: { actor_type: 'SYSTEM', actor_id: 'http-local' } }).catch(() => {});
    };
    res.on('close', done);
    fs.createReadStream(filePath).pipe(res);
  }

  async function saveUploadToTemp(req, maxBytes) {
    const dir = fs.mkdtempSync(path.join(core.config.tempDir, 'subida-'));
    const file = path.join(dir, 'archivo');
    let total = 0;
    const out = fs.createWriteStream(file);
    try {
      for await (const chunk of req) {
        total += chunk.length;
        if (total > maxBytes) {
          const e = new Error(`El archivo pasa de ${Math.round(maxBytes / 1048576)} MB.`);
          e.statusCode = 413;
          throw e;
        }
        if (!out.write(chunk)) await new Promise((r) => out.once('drain', r));
      }
      await new Promise((r, j) => out.end((err) => (err ? j(err) : r())));
      return { dir, file, size: total };
    } catch (err) {
      out.destroy();
      fs.rmSync(dir, { recursive: true, force: true });
      throw err;
    }
  }

  async function handleBackupRoute(req, res, m, p) {
    const sendOpError = (resp) => sendJson(res, resp.metadata?.status_code ?? 400, { error: resp.errors?.[0] });
    const decodeHeader = (name) => {
      const v = req.headers[name];
      if (!v) return null;
      try { return decodeURIComponent(String(v)); } catch { return String(v); }
    };
    // Respaldar ahora: arma el archivo y lo manda a la ventana
    if (m === 'POST' && p === '/api/backups/archive') {
      if (forbiddenWithoutUiToken(req, res, 'respaldar')) return true;
      const body = await readJsonBody(req);
      const resp = await executeHttpOperation('POST', { operation_type: 'backup.archive.create', payload: { reason: 'manual', passphrase: body?.passphrase ?? null }, source: { actor_type: 'USER', actor_id: 'http-local' } });
      if (!resp.success) { sendOpError(resp); return true; }
      streamArchive(res, resp.result);
      return true;
    }
    // Llevar un respaldo antiguo de la carpeta interna a donde el usuario quiera
    const legacyArchive = p.match(/^\/api\/backups\/legacy\/([^/]+)\/archive$/);
    if (m === 'POST' && legacyArchive) {
      if (forbiddenWithoutUiToken(req, res, 'guardar un respaldo antiguo')) return true;
      const resp = await executeHttpOperation('POST', { operation_type: 'backup.legacy.archive', payload: { id: decodeURIComponent(legacyArchive[1]) }, source: { actor_type: 'USER', actor_id: 'http-local' } });
      if (!resp.success) { sendOpError(resp); return true; }
      streamArchive(res, resp.result);
      return true;
    }
    const legacyDelete = p.match(/^\/api\/backups\/legacy\/([^/]+)$/);
    if (m === 'DELETE' && legacyDelete) {
      if (forbiddenWithoutUiToken(req, res, 'borrar un respaldo antiguo')) return true;
      const resp = await executeHttpOperation('DELETE', {
        operation_type: 'backup.delete',
        payload: { id: decodeURIComponent(legacyDelete[1]) },
        authorization: { approved: true, authorized_by: 'USER_UI', scope: 'backup.delete' },
        source: { actor_type: 'USER', actor_id: 'http-local' },
      });
      if (!resp.success) { sendOpError(resp); return true; }
      sendJson(res, 200, { data: resp.result });
      return true;
    }
    // Revisar o restaurar un archivo elegido por el usuario (se recibe tal cual, sin base64)
    if (m === 'POST' && (p === '/api/backups/inspect' || p === '/api/backups/restore')) {
      const restoring = p === '/api/backups/restore';
      if (forbiddenWithoutUiToken(req, res, restoring ? 'restaurar' : 'revisar un respaldo')) return true;
      if (restoring && decodeHeader('x-nexus-confirm') !== 'RESTAURAR') {
        sendJson(res, 403, { error: { code: 'PERMISSION_DENIED', description: 'Para restaurar escribe exactamente RESTAURAR.' } });
        return true;
      }
      const upload = await saveUploadToTemp(req, 4 * 1024 * 1024 * 1024);
      try {
        const payload = { filePath: upload.file, passphrase: decodeHeader('x-nexus-passphrase') };
        const resp = await executeHttpOperation('POST', restoring
          ? { operation_type: 'restore.fromArchive', payload, authorization: { approved: true, authorized_by: 'USER_UI', scope: 'restore.fromArchive' }, source: { actor_type: 'USER', actor_id: 'http-local' } }
          : { operation_type: 'backup.archive.inspect', payload, source: { actor_type: 'USER', actor_id: 'http-local' } }, { rpcEnvelope: !restoring });
        if (!resp.success) { sendOpError(resp); return true; }
        sendJson(res, 200, { data: resp.result });
        return true;
      } finally {
        fs.rmSync(upload.dir, { recursive: true, force: true });
      }
    }
    return false;
  }

  // Bibliotecas (L-1 a L-6): un solo catálogo; exportar/importar .nexuslib; borrar solo desde la ventana
  async function handleLibraryRoute(req, res, m, p, url) {
    const src = { actor_type: 'USER', actor_id: 'http-local' };
    const sendOpError = (resp) => sendJson(res, resp.metadata?.status_code ?? 400, { error: resp.errors?.[0] });
    const decodeHeader = (name) => {
      const v = req.headers[name];
      if (!v) return null;
      try { return decodeURIComponent(String(v)); } catch { return String(v); }
    };
    // Crear bibliotecas y su contenido (L-2, L-3): solo desde la interfaz del usuario
    if (m === 'GET' && p === '/api/knowledge/authoring/rules') {
      const resp = await executeHttpOperation('GET', { operation_type: 'knowledge.authoring.rules', payload: {}, source: src });
      if (!resp.success) { sendOpError(resp); return true; }
      sendJson(res, 200, { data: resp.result });
      return true;
    }
    if (m === 'GET' && p === '/api/knowledge/authoring/choices') {
      const resp = await executeHttpOperation('GET', { operation_type: 'knowledge.authoring.choices', payload: { tipo: url.searchParams.get('tipo') }, source: src });
      if (!resp.success) { sendOpError(resp); return true; }
      sendJson(res, 200, { data: resp.result });
      return true;
    }
    const media = p.match(/^\/api\/knowledge\/content\/([^/]+)\/media$/);
    if (m === 'GET' && media) {
      const resp = await executeHttpOperation('GET', { operation_type: 'knowledge.authoring.media', payload: { docId: decodeURIComponent(media[1]) }, source: src });
      if (!resp.success) { sendOpError(resp); return true; }
      res.writeHead(200, { ...SECURITY_HEADERS, 'content-type': resp.result.mime, 'content-length': resp.result.buffer.length, 'cache-control': 'no-store' });
      res.end(resp.result.buffer);
      return true;
    }
    const contentOne = p.match(/^\/api\/knowledge\/content\/([^/]+)$/);
    if (m === 'DELETE' && contentOne) {
      if (forbiddenWithoutUiToken(req, res, 'quitar contenido')) return true;
      const resp = await executeHttpOperation('DELETE', { operation_type: 'knowledge.authoring.removeContent', payload: { docId: decodeURIComponent(contentOne[1]) }, authorization: { approved: true, authorized_by: 'USER_UI', scope: 'knowledge.authoring.removeContent' }, source: src });
      if (!resp.success) { sendOpError(resp); return true; }
      sendJson(res, 200, { data: resp.result });
      return true;
    }
    if (m === 'POST' && p === '/api/knowledge/catalog') {
      if (forbiddenWithoutUiToken(req, res, 'crear una biblioteca')) return true;
      const body = await readJsonBody(req);
      const resp = await executeHttpOperation('POST', { operation_type: 'knowledge.authoring.create', payload: body ?? {}, source: src });
      if (!resp.success) { sendOpError(resp); return true; }
      sendJson(res, 201, { data: resp.result });
      return true;
    }
    const pieceAdd = p.match(/^\/api\/knowledge\/catalog\/([^/]+)\/pieces$/);
    if (m === 'POST' && pieceAdd) {
      if (forbiddenWithoutUiToken(req, res, 'agregar datos')) return true;
      const body = await readJsonBody(req);
      const resp = await executeHttpOperation('POST', { operation_type: 'knowledge.authoring.addPiece', payload: { ...(body ?? {}), id: decodeURIComponent(pieceAdd[1]) }, source: src });
      if (!resp.success) { sendOpError(resp); return true; }
      sendJson(res, resp.result.guardado ? 201 : 422, { data: resp.result });
      return true;
    }
    const pieceDel = p.match(/^\/api\/knowledge\/catalog\/([^/]+)\/pieces\/([^/]+)$/);
    // O-41: ver un dato completo y editarlo
    if (m === 'GET' && pieceDel) {
      const resp = await executeHttpOperation('GET', { operation_type: 'knowledge.authoring.getPiece', payload: { id: decodeURIComponent(pieceDel[1]), pieceId: decodeURIComponent(pieceDel[2]) }, source: src });
      if (!resp.success) { sendOpError(resp); return true; }
      sendJson(res, 200, { data: resp.result });
      return true;
    }
    if (m === 'PATCH' && pieceDel) {
      if (forbiddenWithoutUiToken(req, res, 'editar datos')) return true;
      const body = await readJsonBody(req);
      const resp = await executeHttpOperation('PATCH', { operation_type: 'knowledge.authoring.updatePiece', payload: { ...(body ?? {}), id: decodeURIComponent(pieceDel[1]), pieceId: decodeURIComponent(pieceDel[2]) }, source: src });
      if (!resp.success) { sendOpError(resp); return true; }
      sendJson(res, resp.result.guardado ? 200 : 422, { data: resp.result });
      return true;
    }
    if (m === 'DELETE' && pieceDel) {
      if (forbiddenWithoutUiToken(req, res, 'quitar datos')) return true;
      const resp = await executeHttpOperation('DELETE', { operation_type: 'knowledge.authoring.removePiece', payload: { id: decodeURIComponent(pieceDel[1]), pieceId: decodeURIComponent(pieceDel[2]) }, authorization: { approved: true, authorized_by: 'USER_UI', scope: 'knowledge.authoring.removePiece' }, source: src });
      if (!resp.success) { sendOpError(resp); return true; }
      sendJson(res, resp.result.quitado ? 200 : 422, { data: resp.result });
      return true;
    }
    // Contenido para ti: JSON (texto, lista, enlace) o archivo binario (imagen, video, pdf)
    const contentAdd = p.match(/^\/api\/knowledge\/catalog\/([^/]+)\/content$/);
    if (m === 'POST' && contentAdd) {
      if (forbiddenWithoutUiToken(req, res, 'agregar contenido')) return true;
      const id = decodeURIComponent(contentAdd[1]);
      const isJson = String(req.headers['content-type'] || '').startsWith('application/json');
      let upload = null;
      try {
        let payload;
        if (isJson) {
          payload = { ...((await readJsonBody(req)) ?? {}), id };
        } else {
          upload = await saveUploadToTemp(req, 600 * 1024 * 1024);
          payload = {
            id,
            tipo: 'MEDIA',
            titulo: decodeHeader('x-nexus-title'),
            contenido: decodeHeader('x-nexus-description') ?? '',
            pieza: decodeHeader('x-nexus-piece'),
            archivo: { filePath: upload.file, nombre: decodeHeader('x-nexus-filename') ?? 'archivo' },
          };
        }
        const resp = await executeHttpOperation('POST', { operation_type: 'knowledge.authoring.addContent', payload, source: src });
        if (!resp.success) { sendOpError(resp); return true; }
        sendJson(res, 201, { data: resp.result });
        return true;
      } finally {
        if (upload) fs.rmSync(upload.dir, { recursive: true, force: true });
      }
    }
    // R3: lista cerrada de áreas y cambio de área de una biblioteca
    if (m === 'GET' && p === '/api/knowledge/catalog/areas') {
      const resp = await executeHttpOperation('GET', { operation_type: 'knowledge.catalog.areas', payload: {}, source: src });
      if (!resp.success) { sendOpError(resp); return true; }
      sendJson(res, 200, { data: resp.result });
      return true;
    }
    const areaSet = p.match(/^\/api\/knowledge\/catalog\/([^/]+)\/area$/);
    if (m === 'PATCH' && areaSet) {
      if (forbiddenWithoutUiToken(req, res, 'cambiar el área de una biblioteca')) return true;
      const body = await readJsonBody(req);
      const resp = await executeHttpOperation('PATCH', { operation_type: 'knowledge.catalog.area.set', payload: { id: decodeURIComponent(areaSet[1]), area: body?.area ?? null }, source: src });
      if (!resp.success) { sendOpError(resp); return true; }
      sendJson(res, 200, { data: resp.result });
      return true;
    }
    if (m === 'GET' && p === '/api/knowledge/catalog') {
      const resp = await executeHttpOperation('GET', { operation_type: 'knowledge.catalog.list', payload: { space: url.searchParams.get('space') || null }, source: src });
      if (!resp.success) { sendOpError(resp); return true; }
      sendJson(res, 200, { data: resp.result });
      return true;
    }
    const one = p.match(/^\/api\/knowledge\/catalog\/([^/]+)$/);
    if (m === 'GET' && one && one[1] !== 'inspect' && one[1] !== 'import' && one[1] !== 'areas') {
      const resp = await executeHttpOperation('GET', { operation_type: 'knowledge.catalog.get', payload: { id: decodeURIComponent(one[1]) }, source: src });
      if (!resp.success) { sendOpError(resp); return true; }
      sendJson(res, 200, { data: resp.result });
      return true;
    }
    const exp = p.match(/^\/api\/knowledge\/catalog\/([^/]+)\/export$/);
    if (m === 'POST' && exp) {
      if (forbiddenWithoutUiToken(req, res, 'exportar una biblioteca')) return true;
      const resp = await executeHttpOperation('POST', { operation_type: 'knowledge.catalog.export', payload: { id: decodeURIComponent(exp[1]) }, source: src });
      if (!resp.success) { sendOpError(resp); return true; }
      streamArchive(res, resp.result, 'knowledge.catalog.discardExport');
      return true;
    }
    if (m === 'DELETE' && one) {
      if (forbiddenWithoutUiToken(req, res, 'borrar una biblioteca')) return true;
      const resp = await executeHttpOperation('DELETE', {
        operation_type: 'knowledge.catalog.delete',
        payload: { id: decodeURIComponent(one[1]), confirmName: decodeHeader('x-nexus-confirm') },
        authorization: { approved: true, authorized_by: 'USER_UI', scope: 'knowledge.catalog.delete' },
        source: src,
      });
      if (!resp.success) { sendOpError(resp); return true; }
      sendJson(res, 200, { data: resp.result });
      return true;
    }
    // Revisar o importar: .nexuslib (cuerpo binario) o .json sueltos (cuerpo JSON {files:[{nombre, contenido}]})
    if (m === 'POST' && (p === '/api/knowledge/catalog/inspect' || p === '/api/knowledge/catalog/import')) {
      const importing = p.endsWith('/import');
      if (forbiddenWithoutUiToken(req, res, importing ? 'importar una biblioteca' : 'revisar una biblioteca')) return true;
      const overrides = {};
      // R3: el área la elige el usuario de la lista; si no, la dice la ficha o su contenido
      const areaHeader = decodeHeader('x-nexus-area');
      if (areaHeader) overrides.area = areaHeader.trim();
      const isJson = String(req.headers['content-type'] || '').startsWith('application/json');
      let upload = null;
      try {
        let source;
        if (isJson) {
          const body = await readJsonBody(req, { maxBytes: 64 * 1024 * 1024 });
          source = { jsonFiles: Array.isArray(body?.files) ? body.files : [] };
          if (body?.nombre) overrides.nombre = String(body.nombre);
        } else {
          upload = await saveUploadToTemp(req, 2 * 1024 * 1024 * 1024);
          source = { filePath: upload.file };
        }
        const resp = await executeHttpOperation('POST', {
          operation_type: importing ? 'knowledge.catalog.import' : 'knowledge.catalog.inspect',
          payload: { source, overrides },
          source: src,
        }, { rpcEnvelope: !importing });
        if (!resp.success) { sendOpError(resp); return true; }
        sendJson(res, 200, { data: resp.result });
        return true;
      } finally {
        if (upload) fs.rmSync(upload.dir, { recursive: true, force: true });
      }
    }
    return false;
  }

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    const p = url.pathname;
    const m = req.method;

    try {
      // 1. Controles de seguridad locales y CSRF antes de leer cuerpos o despachar operaciones
      assertLocalHttpSecurity(req, { allowPublicBind: core.config?.allowPublicBind });
      const userImages = path.join(core.config.dataDir, 'imagenes');
      if (m === 'GET' && p.startsWith('/imagenes/') && await serveUserImage(res, userImages, p.slice(10))) return;
      if (m === 'GET' && p.startsWith('/plantillas/') && await serveTemplate(res, p.slice(12))) return;
      if (m === 'GET' && p.startsWith('/comprobantes/') && await serveReceipt(res, core.ecosystemHubService.receiptFile(p.slice(14)))) return;
      if (m === 'GET' && p === '/api/appearance/images') {
        fs.mkdirSync(userImages, { recursive: true });
        const archivos = fs.readdirSync(userImages).filter((f) => USER_IMAGE.test(f)).sort();
        return sendJson(res, 200, { data: { carpeta: userImages, archivos } });
      }
      if (await servePublic(req, res, p, uiSessionToken)) return;

      // 1b. Purga total aislada: requiere token de sesión UI por arranque y frase de confirmación
      if (m === 'POST' && p === '/api/system/purge') {
        if (!hasValidUiToken(req)) {
          return sendJson(res, 403, {
            error: {
              code: ERROR_CODES.FORBIDDEN || 'FORBIDDEN',
              message: 'Token de sesión UI requerido o inválido para purga del sistema.',
            },
          });
        }
        const body = await readJsonBody(req);
        const result = core.purgeService.purgeAll({
          confirm: body?.confirm === true,
          phrase: body?.phrase ?? body?.confirmPhrase ?? '',
        });
        return sendJson(res, 200, { data: result });
      }

      // 1c. Respaldos (R-1 a R-6): el archivo se entrega a la ventana para que el usuario
      //     elija dónde guardarlo; restaurar lee el archivo que el usuario eligió.
      if (p.startsWith('/api/knowledge/catalog') || p.startsWith('/api/knowledge/authoring') || p.startsWith('/api/knowledge/content/')) {
        const handled = await handleLibraryRoute(req, res, m, p, url);
        if (handled) return;
      }
      if (p.startsWith('/api/backups/')) {
        const handled = await handleBackupRoute(req, res, m, p);
        if (handled) return;
      }

      if (
        (m === 'POST' || m === 'PUT' || m === 'PATCH' || m === 'DELETE') &&
        options.requireUiToken === true &&
        !MACHINE_MUTATION_ROUTES.includes(`${m} ${p}`) &&
        !hasValidUiToken(req)
      ) {
        return sendJson(res, 403, {
          error: {
            code: ERROR_CODES.FORBIDDEN || 'FORBIDDEN',
            message: 'Token de sesión UI inválido para petición mutante.',
          },
        });
      }

      // 2. Catálogo y frontera universal de operaciones (protegida también por compatibilidad de método HTTP)
      if (m === 'GET' && p === '/api/operations/catalog') {
        const list = core.operations.listOperations({
          module_id: url.searchParams.get('module_id'),
          kind: url.searchParams.get('kind'),
        });
        return sendJson(res, 200, { data: list });
      }
      if (p === '/api/operations') {
        if (m === 'GET') {
          let queryPayload = {};
          const rawPayloadParam = url.searchParams.get('payload');
          if (rawPayloadParam) {
            try {
              queryPayload = JSON.parse(rawPayloadParam);
            } catch {
              throw new NexusError(ERROR_CODES.VALIDATION_ERROR, 'JSON inválido en parámetro payload.', { statusCode: 400 });
            }
          }
          const resp = await executeHttpOperation(
            m,
            {
              operation_type: url.searchParams.get('operation_type'),
              payload: queryPayload,
              source: { actor_type: 'USER', actor_id: 'http-local' },
            },
            { rpcEnvelope: false }
          );
          const status = resp.success ? 200 : (resp.metadata?.status_code ?? 400);
          return sendJson(res, status, resp);
        }

        const rawReq = await readJsonBody(req);
        const resp = await executeHttpOperation(
          m,
          {
            ...rawReq,
            source: rawReq.source ?? { actor_type: 'USER', actor_id: 'http-local' },
            idempotency_key: rawReq.idempotency_key ?? req.headers['x-idempotency-key'] ?? null,
          },
          { rpcEnvelope: m === 'POST' }
        );
        const status = resp.success ? 200 : (resp.metadata?.status_code ?? 400);
        return sendJson(res, status, resp);
      }

      // 3. Salud y estado compuesto de IA preparada (ambos exclusivamente QUERY sobre GET)
      if (m === 'GET' && p === '/health') {
        const stResp = await executeHttpOperation('GET', { operation_type: 'system.status' });
        const st = stResp.result;
        const aiCfg = core.ollamaRuntimeService.getConfig();
        return sendJson(res, 200, {
          status: 'ok',
          application: st.application,
          version: st.version,
          system_status: st.status,
          schema_version: st.storage.schema_version,
          timezone: core.config.timezone,
          local_only: true,
          ai_integrated: Boolean(aiCfg.endpoint),
          ollama_configured: Boolean(aiCfg.endpoint),
          ollama_endpoint: aiCfg.endpoint ?? null,
          ollama_model: aiCfg.endpoint ? aiCfg.model : null,
          timestamp: core.clock.nowIso(),
        });
      }

      if (m === 'GET' && p === '/api/ai/status') {
        const [aiResp, cioResp] = await Promise.all([
          executeHttpOperation('GET', { operation_type: 'ai.status' }),
          executeHttpOperation('GET', { operation_type: 'cio.contract' }),
        ]);
        if (!aiResp.success) return sendJson(res, aiResp.metadata?.status_code ?? 503, { error: aiResp.errors[0] });
        return sendJson(res, 200, {
          data: {
            interaction: aiResp.result,
            secret_store: core.secretStore.getStatus(),
            cio: cioResp.result,
          },
        });
      }

      // 4. Despacho de rutas REST declarativas (todas pre-validadas y re-validadas en ejecución)
      for (const route of HTTP_REST_ROUTE_DEFINITIONS) {
        if (route.method !== m) continue;
        let match = null;
        if (route.regex) {
          match = p.match(route.regex);
          if (!match) continue;
        } else if (route.path !== p) {
          continue;
        }

        if (route.uiOnly && !hasValidUiToken(req)) {
          return sendJson(res, 403, { error: { code: 'FORBIDDEN', description: 'Esta acción solo se puede hacer desde la pantalla de Nexus.' } });
        }
        const body = route.readBody
          ? await readJsonBody(req, { maxBytes: route.maxBodyBytes ?? 1048576 })
          : undefined;
        const payload = route.buildPayload ? route.buildPayload({ req, url, match, body, core }) : (body ?? {});
        return dispatchRest(req, res, route.status, route.operation_type, payload);
      }

      return sendJson(res, 404, { error: { code: 'NOT_FOUND', description: 'Ruta no encontrada.' } });
    } catch (err) {
      const normalized = normalizeError(err);
      return sendJson(res, normalized.statusCode, { error: normalized.toJSON() });
    }
  });

  server.uiSessionToken = uiSessionToken;
  return server;
}
