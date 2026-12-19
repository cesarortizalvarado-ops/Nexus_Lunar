// Herramientas MCP para lo que antes solo se hacía en pantalla: proyectos, metas,
// hábitos, despensa, dinero, trabajo, salud, ajustes y bitácora.
//
// Cada herramienta que escribe devuelve { result, entityType, entityId, summary }
// y, cuando la bitácora no puede reponer la fila sola, la operación inversa
// (undoOp + undoPayload) para que «Deshacer» siga funcionando.
//
// A propósito NO está la hora de aprobación semanal: adelantarla un sábado
// sellaría la semana sin que la revises.

import { ERROR_CODES, NexusError } from '../../shared/errors.js';

const invalid = (message, field) => new NexusError(ERROR_CODES.VALIDATION_ERROR, message, { field });
const same = (a, b) => String(a ?? '').trim().toLowerCase() === String(b ?? '').trim().toLowerCase();
// Solo los campos que sí llegaron
const given = (args, keys) => Object.fromEntries(keys.filter((k) => args[k] !== undefined).map((k) => [k, args[k]]));
const text = { type: 'string' };
const num = { type: 'number' };
const obj = (properties, required = []) => ({ type: 'object', required, properties });

async function findByName(execOp, listOp, { id = null, name = null }, label) {
  const list = (await execOp(listOp, {})) ?? [];
  const found = list.find((x) => (id ? x.id === id : same(x.name ?? x.title, name)));
  if (!found && (id || name)) return { found: null, list };
  if (!found) throw invalid(`Indica ${label} por id o por nombre.`, 'name');
  return { found, list };
}
async function mustFind(execOp, listOp, ref, label) {
  const { found } = await findByName(execOp, listOp, ref, label);
  if (!found) throw new NexusError(ERROR_CODES.NOT_FOUND, `No encontré ${label} «${ref.name ?? ref.id}».`, { field: 'name' });
  return found;
}

export const ADMIN_WRITE_TOOLS = Object.freeze([
  {
    name: 'nexus_save_project',
    area: 'growth',
    operationType: 'projects.update',
    description: 'Crea un proyecto o cambia uno: nombre, descripción, etapas, etapa actual, fechas y estado (ACTIVE, PAUSED, COMPLETED, ARCHIVED). Para cambiar uno existente pasa id o su nombre exacto.',
    inputSchema: obj({ id: text, name: text, new_name: text, description: text, stages: { type: 'array', items: text }, current_stage: text, status: text, start_date: text, target_date: text, hours_per_week: num }),
    async run({ args, execOp }) {
      const fields = given(args, ['description', 'stages', 'current_stage', 'status', 'start_date', 'target_date', 'hours_per_week']);
      const { found } = await findByName(execOp, 'projects.list', args, 'el proyecto');
      if (!found && args.id) throw new NexusError(ERROR_CODES.NOT_FOUND, `No existe el proyecto ${args.id}.`, { field: 'id' });
      const result = found
        ? await execOp('projects.update', { id: found.id, ...fields, ...(args.new_name ? { name: args.new_name } : {}) })
        : await execOp('projects.create', { name: args.name, ...fields });
      return { result, entityType: 'project', entityId: result.id, summary: `Proyecto ${found ? 'actualizado' : 'creado'}: ${result.name}` };
    },
  },
  {
    name: 'nexus_set_goal_status',
    area: 'growth',
    operationType: 'goals.changeStatus',
    description: 'Pausa (ON_HOLD), retoma (ACTIVE), da por lograda (ACHIEVED, PARTIALLY_ACHIEVED), abandona (ABANDONED) o archiva (ARCHIVED) una meta. Pasa id o nombre.',
    inputSchema: obj({ id: text, name: text, status: text }, ['status']),
    async run({ args, execOp }) {
      const goal = await mustFind(execOp, 'goals.list', args, 'la meta');
      const result = await execOp('goals.changeStatus', { id: goal.id, status: args.status });
      return { result, entityType: 'goal', entityId: goal.id, summary: `Meta «${goal.name}» → ${args.status}` };
    },
  },
  {
    name: 'nexus_create_habit',
    area: 'growth',
    operationType: 'habits.create',
    description: 'Crea un hábito. frequency como la usa Nexus, p. ej. {"type":"DAILY"}. momentary = se marca en un momento y no aparta hueco.',
    inputSchema: obj({ name: text, description: text, frequency: { type: 'object' }, momentary: { type: 'boolean' } }, ['name']),
    async run({ args, execOp }) {
      const result = await execOp('habits.create', { ...given(args, ['name', 'description', 'momentary']), frequency: args.frequency ?? { type: 'DAILY' } });
      return { result, entityType: 'habit', entityId: result.id, summary: `Hábito creado: ${result.name}` };
    },
  },
  {
    name: 'nexus_create_routine',
    area: 'growth',
    operationType: 'routines.create',
    description: 'Crea una rutina (nombre, descripción, categoría y pasos).',
    inputSchema: obj({ name: text, description: text, category: text, steps: { type: 'array' } }, ['name']),
    async run({ args, execOp }) {
      const result = await execOp('routines.create', given(args, ['name', 'description', 'category', 'steps']));
      return { result, entityType: 'routine', entityId: result.id, summary: `Rutina creada: ${result.name}`, undoOp: 'routines.archive', undoPayload: { id: result.id } };
    },
  },
  {
    name: 'nexus_add_product',
    area: 'nutrition',
    operationType: 'inventory.products.create',
    description: 'Da de alta un producto de la despensa (nombre, unidad, categoría y cantidad mínima).',
    inputSchema: obj({ name: text, unit: text, category: text, minimum_quantity: num }, ['name', 'unit']),
    async run({ args, execOp }) {
      const result = await execOp('inventory.products.create', given(args, ['name', 'unit', 'category', 'minimum_quantity']));
      return { result, entityType: 'product', entityId: result.id, summary: `Producto de despensa: ${result.name}`, undoOp: 'inventory.products.update', undoPayload: { id: result.id, status: 'ARCHIVED' } };
    },
  },
  {
    name: 'nexus_set_stock',
    area: 'nutrition',
    operationType: 'inventory.stock.register',
    description: 'Deja la existencia de un producto en la cantidad que hay hoy (con caducidad opcional AAAA-MM-DD). Pasa product_id o product (nombre).',
    inputSchema: obj({ product_id: text, product: text, quantity: num, location: text, expires_on: text }, ['quantity']),
    async run({ args, execOp }) {
      const product = await mustFind(execOp, 'inventory.products.list', { id: args.product_id, name: args.product }, 'el producto');
      const location = args.location ?? 'default';
      const stock = (await execOp('inventory.stock.list', { product_id: product.id })) ?? [];
      const prev = [stock].flat().find((s) => s.product_id === product.id && s.location === location);
      const result = await execOp('inventory.stock.register', { product_id: product.id, location, quantity: args.quantity, ...given(args, ['expires_on']) });
      return { result, entityType: 'inventory', entityId: result.id, summary: `Despensa: ${product.name} = ${args.quantity} ${result.unit}`, undoOp: 'inventory.stock.register', undoPayload: { product_id: product.id, location, quantity: prev?.quantity ?? 0, cause: 'Deshacer existencia' } };
    },
  },
  {
    name: 'nexus_record_consumption',
    area: 'nutrition',
    operationType: 'inventory.consumption.record',
    description: 'Anota que se gastó una cantidad de un producto de la despensa.',
    inputSchema: obj({ product_id: text, product: text, quantity: num, location: text, notes: text }, ['quantity']),
    async run({ args, execOp }) {
      const product = await mustFind(execOp, 'inventory.products.list', { id: args.product_id, name: args.product }, 'el producto');
      const result = await execOp('inventory.consumption.record', { product_id: product.id, ...given(args, ['quantity', 'location', 'notes']) });
      return { result, entityType: 'consumption', entityId: result.id, summary: `Consumo: ${args.quantity} ${result.unit} de ${product.name}`, undoOp: 'inventory.consumption.cancel', undoPayload: { id: result.id, reason: 'Deshecho desde la bitácora' } };
    },
  },
  {
    name: 'nexus_set_food_preference',
    area: 'nutrition',
    operationType: 'preferences.set',
    description: 'Marca un alimento, receta, ejercicio o rutina de las bibliotecas como favorita, neutral, evitar o nunca. id = id de la pieza (búscalo con nexus_search_libraries).',
    inputSchema: obj({ id: text, nivel: { type: 'string', enum: ['favorita', 'neutral', 'evitar', 'nunca'] } }, ['id', 'nivel']),
    async run({ args, execOp }) {
      const result = await execOp('preferences.set', args);
      return { result, entityType: 'personal_profile', entityId: 'default', summary: `${result.nombre ?? args.id}: ${result.nivel_texto ?? args.nivel}` };
    },
  },
  {
    name: 'nexus_link_food_product',
    area: 'nutrition',
    operationType: 'food.links.set',
    description: 'Enlaza un alimento de las bibliotecas con un producto de la despensa (gramos por unidad). Con remove=true quita el enlace.',
    inputSchema: obj({ food_id: text, product_id: text, grams_per_unit: num, remove: { type: 'boolean' } }, ['food_id', 'product_id']),
    async run({ args, execOp }) {
      const remove = args.remove === true;
      const result = await execOp(remove ? 'food.links.remove' : 'food.links.set', given(args, ['food_id', 'product_id', 'grams_per_unit']));
      return { result, entityType: 'food_product_link', entityId: `${args.food_id}|${args.product_id}`, summary: remove ? 'Enlace alimento ↔ producto quitado' : 'Alimento enlazado con producto' };
    },
  },
  {
    name: 'nexus_create_account',
    area: 'finance',
    operationType: 'finance.accounts.create',
    description: 'Crea una cuenta de dinero (nombre, tipo, moneda y saldo confirmado opcional).',
    inputSchema: obj({ name: text, account_type: text, currency: text, confirmed_balance: num, spendable: { type: 'boolean' } }, ['name']),
    async run({ args, execOp }) {
      const result = await execOp('finance.accounts.create', { currency: 'MXN', ...given(args, ['name', 'account_type', 'currency', 'confirmed_balance', 'spendable']) });
      return { result, entityType: 'financial_account', entityId: result.id, summary: `Cuenta creada: ${result.name}`, undoOp: 'finance.accounts.update', undoPayload: { id: result.id, status: 'ARCHIVED' } };
    },
  },
  {
    name: 'nexus_set_paydays',
    area: 'finance',
    operationType: 'period.paydays.set',
    description: 'Cambia tus días de quincena (lista de días del mes).',
    inputSchema: obj({ paydays: { type: 'array' } }, ['paydays']),
    async run({ args, execOp }) {
      const before = await execOp('period.paydays.get', {});
      const result = await execOp('period.paydays.set', { paydays: args.paydays });
      return { result, entityType: 'setting', entityId: 'paydays', summary: `Días de quincena: ${args.paydays.join(', ')}`, undoOp: 'period.paydays.set', undoPayload: { paydays: before.paydays } };
    },
  },
  {
    name: 'nexus_receipt_to_expense',
    area: 'finance',
    operationType: 'vault.receipts.recordExpense',
    description: 'Registra como gasto un ticket guardado que aún no tiene gasto. Pasa id o merchant (comercio).',
    inputSchema: obj({ id: text, merchant: text, amount: num, category: text, account_id: text }),
    async run({ args, execOp }) {
      const pending = ((await execOp('vault.receipts.list', { limit: 200 })) ?? []).filter((r) => !r.linkedToFinance);
      const receipt = pending.find((r) => (args.id ? r.id === args.id : same(r.merchant, args.merchant)));
      if (!receipt) throw new NexusError(ERROR_CODES.NOT_FOUND, `No hay un ticket sin gasto que coincida. Pendientes: ${pending.map((r) => r.merchant).join(', ') || 'ninguno'}.`, { field: 'id' });
      const result = await execOp('vault.receipts.recordExpense', { id: receipt.id, amount: args.amount, category: args.category, accountId: args.account_id });
      return { result, entityType: 'financial_transaction', entityId: result.recordedTx.id, summary: `Ticket de ${receipt.merchant} registrado como gasto` };
    },
  },
  {
    name: 'nexus_save_employment',
    area: 'career',
    operationType: 'spaces.employments.update',
    description: 'Agrega, cambia o quita (remove=true) un empleo o actividad, con su horario e ingreso. Se identifica por su title. type y demás campos como en nexus_get_spaces_snapshot.',
    inputSchema: obj({ employment: { type: 'object' }, remove: { type: 'boolean' } }, ['employment']),
    async run({ args, execOp, core }) {
      const emp = args.employment ?? {};
      if (!emp.title) throw invalid('El empleo necesita un title.', 'employment');
      const current = core.specializedSpacesService.getSnapshot()?.profile?.employments ?? [];
      const prev = current.find((e) => same(e.title, emp.title));
      const rest = current.filter((e) => e !== prev);
      const next = args.remove === true ? rest : [...rest, { ...(prev ?? {}), ...emp }];
      const result = await execOp('spaces.employments.update', { employments: next });
      return { result, entityType: 'personal_profile', entityId: 'default', summary: `Empleo ${args.remove === true ? 'quitado' : prev ? 'actualizado' : 'agregado'}: ${emp.title}` };
    },
  },
  {
    name: 'nexus_set_work_default',
    area: 'career',
    operationType: 'spaces.work.default.set',
    description: 'Tipo de trabajo que se usa si no dices otro: empresa, independiente, creador, app, o null para ninguno.',
    inputSchema: obj({ tipo: { type: ['string', 'null'] } }, ['tipo']),
    async run({ args, execOp }) {
      const before = await execOp('spaces.work.default.get', {});
      const result = await execOp('spaces.work.default.set', { tipo: args.tipo ?? null });
      return { result, entityType: 'setting', entityId: 'work_default', summary: `Trabajo predeterminado: ${args.tipo ?? 'ninguno'}`, undoOp: 'spaces.work.default.set', undoPayload: { tipo: before.tipo } };
    },
  },
  {
    name: 'nexus_update_profile',
    area: 'health',
    operationType: 'spaces.profile.save',
    description: 'Cambia datos de tu perfil sin borrar lo demás: biometrics (peso, altura, etc.) y weeklyFoodBudgetMinor (presupuesto semanal de comida en centavos).',
    inputSchema: obj({ biometrics: { type: 'object' }, weeklyFoodBudgetMinor: num }),
    async run({ args, execOp, core }) {
      const current = core.specializedSpacesService.getSnapshot()?.profile ?? {};
      const profile = {
        ...current,
        ...(args.biometrics ? { biometrics: { ...(current.biometrics ?? {}), ...args.biometrics } } : {}),
        ...given(args, ['weeklyFoodBudgetMinor']),
      };
      const result = await execOp('spaces.profile.save', { profile });
      return { result, entityType: 'personal_profile', entityId: 'default', summary: 'Perfil actualizado' };
    },
  },
  {
    name: 'nexus_record_clinical_panel',
    area: 'health',
    operationType: 'spaces.clinical.record',
    description: 'Guarda los resultados de un análisis clínico (panel).',
    inputSchema: obj({ panel: { type: 'object' } }, ['panel']),
    async run({ args, execOp }) {
      const result = await execOp('spaces.clinical.record', { panel: args.panel });
      return { result, entityType: 'personal_profile', entityId: 'default', summary: 'Análisis clínico guardado' };
    },
  },
  {
    name: 'nexus_set_weather_city',
    area: 'home_logistics',
    operationType: 'weather.location.set',
    description: 'Cambia la ciudad del clima. Vacío = volver a detectarla.',
    inputSchema: obj({ ciudad: text }, ['ciudad']),
    async run({ args, execOp, core }) {
      const before = core.weatherService.location?.() ?? null;
      const result = await execOp('weather.location.set', { ciudad: args.ciudad });
      return { result, entityType: 'setting', entityId: 'weather', summary: `Ciudad del clima: ${args.ciudad || 'detectada'}`, ...(before ? { undoOp: 'weather.location.set', undoPayload: before } : {}) };
    },
  },
  {
    name: 'nexus_set_periods_publish_time',
    area: 'home_logistics',
    operationType: 'planning.schedule.set',
    description: 'Hora (HH:MM) en que se publican los planes de quincena y mes el último día del periodo. La hora de aprobación semanal solo se cambia en pantalla.',
    inputSchema: obj({ periodos: text }, ['periodos']),
    async run({ args, execOp }) {
      const before = await execOp('planning.schedule.get', {});
      const result = await execOp('planning.schedule.set', { periodos: args.periodos });
      return { result, entityType: 'setting', entityId: 'plan_schedule', summary: `Publicación de quincena y mes: ${args.periodos}`, undoOp: 'planning.schedule.set', undoPayload: { periodos: before.periodos } };
    },
  },
  {
    name: 'nexus_check_drive',
    area: 'inbox',
    operationType: 'bridge.process',
    description: 'Solo cuando el usuario lo pida. Revisa ahora la carpeta compartida (Drive) y registra lo que haya llegado. No se puede deshacer en bloque: cada registro queda en la bitácora.',
    inputSchema: obj({}),
    async run({ execOp }) {
      const result = await execOp('bridge.process', {});
      return { result, entityType: 'bridge', entityId: 'inbox', summary: `Carpeta compartida revisada: ${result?.archivos ?? 0} archivo(s)` };
    },
  },
  {
    name: 'nexus_publish_plans',
    area: 'inbox',
    operationType: 'bridge.publish',
    description: 'Solo cuando el usuario lo pida. Publica en la carpeta compartida los planes que ya toca publicar. Lo publicado no se modifica.',
    inputSchema: obj({}),
    async run({ execOp }) {
      const result = await execOp('bridge.publish', {});
      return { result, entityType: 'bridge', entityId: 'plans', summary: `Planes publicados: ${(result?.escritos ?? []).length} archivo(s)` };
    },
  },
  {
    name: 'nexus_void_transaction',
    area: 'finance',
    operationType: 'finance.voidTransaction',
    description: 'Quita un movimiento de dinero (ya no cuenta). Si era un pago, el pago vuelve a quedar pendiente. Se puede deshacer desde la bitácora.',
    inputSchema: obj({ id: text }, ['id']),
    async run({ args, execOp }) {
      const result = await execOp('finance.voidTransaction', { id: args.id });
      return { result: { id: result.id, status: result.status }, entityType: 'financial_transaction', entityId: args.id, summary: 'Movimiento quitado: ya no cuenta', undoOp: 'finance.restoreTransaction', undoPayload: { id: args.id, compromiso_id: result.restaurar?.compromiso_id ?? null, pago: result.restaurar?.pago ?? null } };
    },
  },
  {
    name: 'nexus_archive_habit',
    area: 'growth',
    operationType: 'habits.archive',
    description: 'Archiva un hábito (deja de aparecer en el día y la semana; el historial se conserva).',
    inputSchema: obj({ id: text }, ['id']),
    async run({ args, execOp }) {
      const result = await execOp('habits.archive', { id: args.id });
      return { result, entityType: 'habit', entityId: args.id, summary: `Hábito archivado: ${result.name ?? args.id}`, undoOp: 'habits.update', undoPayload: { id: args.id, status: 'ACTIVE' } };
    },
  },
  {
    name: 'nexus_space_undo_event',
    area: 'creative', // mismo permiso que nexus_space_log_event
    operationType: 'spacesV2.events.undo',
    description: 'Quita un registro suelto de un espacio (servicio, contacto, sesión…) y deja el elemento como estaba. Solo si es el más reciente de ese elemento.',
    inputSchema: obj({ id: text }, ['id']),
    async run({ args, execOp }) {
      const result = await execOp('spacesV2.events.undo', { id: args.id });
      return { result: { id: result.id, item_id: result.item_id }, entityType: 'space_event', entityId: args.id, summary: 'Registro del espacio quitado', undoOp: 'spacesV2.events.restore', undoPayload: result.restaurar };
    },
  },
  {
    name: 'nexus_leave_pending',
    area: 'inbox',
    operationType: 'ai.confirmations.list',
    description: 'Cuando NO estés seguro de algo (un dato dudoso, una acción que el usuario no pidió claro), déjalo pendiente con un aviso visible en Nexus en vez de adivinar. mensaje: la pregunta o aviso en lenguaje simple. Opcional herramienta + argumentos: la acción que se ejecutará SOLO si el usuario confirma en pantalla o te dice «sí». Vence a los 7 días.',
    inputSchema: obj({ mensaje: text, herramienta: text, argumentos: { type: 'object' } }, ['mensaje']),
    async run({ args, core, context }) {
      const message = String(args.mensaje ?? '').trim();
      if (!message) throw invalid('mensaje es obligatorio.', 'mensaje');
      let toolName = null;
      let toolArgs = null;
      if (args.herramienta) {
        const def = core.mcpServer.listTools().find((t) => t.name === args.herramienta);
        if (!def || def.annotations?.nexusMode !== 'AGENTIC_WRITE') throw invalid(`«${args.herramienta}» no es una herramienta de escritura que se pueda dejar pendiente.`, 'herramienta');
        toolName = def.name;
        toolArgs = args.argumentos && typeof args.argumentos === 'object' ? args.argumentos : {};
      }
      const pendiente = core.pendingConfirmationService.create({ kind: 'duda', area: 'inbox', toolName, args: toolArgs, message, conversationId: context?.conversationId ?? null, model: context?.model ?? null, note: context?.note ?? null });
      return { result: { confirmacionId: pendiente.id, vence: pendiente.expires_at }, entityType: 'ai_pending', entityId: pendiente.id, summary: `Duda dejada pendiente: ${message.slice(0, 80)}` };
    },
  },
  {
    name: 'nexus_calendar_event',
    area: 'growth',
    operationType: 'calendar.createEvent',
    description: 'Calendario: crea un evento (accion «crear»: title, start_at, end_at con zona horaria ISO), cambia sus datos («editar»), lo mueve («mover»: id, start_at, end_at), lo confirma («confirmar») o lo cancela («cancelar»). Se deshace.',
    inputSchema: obj({ accion: text, id: text, title: text, description: text, start_at: text, end_at: text, location: text, event_type: text }, ['accion']),
    async run({ args, execOp }) {
      const accion = String(args.accion ?? '').toLowerCase();
      const campos = given(args, ['title', 'description', 'start_at', 'end_at', 'location', 'event_type']);
      if (accion === 'crear') {
        const { event } = await execOp('calendar.createEvent', { ...campos, status: 'CONFIRMED' });
        return { result: event, entityType: 'calendar_event', entityId: event.id, summary: `Evento creado: ${event.title}`, undoOp: 'calendar.cancelEvent', undoPayload: { id: event.id, reason: 'Deshecho por el usuario' } };
      }
      if (!['editar', 'mover', 'confirmar', 'cancelar'].includes(accion)) throw invalid('accion debe ser crear, editar, mover, confirmar o cancelar.', 'accion');
      if (!args.id) throw invalid('Pasa el id del evento.', 'id');
      const { event: antes } = await execOp('calendar.getEvent', { id: args.id });
      const previo = { id: antes.id, title: antes.title, description: antes.description, start_at: antes.start_at, end_at: antes.end_at, location: antes.location, status: antes.status };
      const deshacer = { undoOp: 'calendar.updateEvent', undoPayload: previo };
      if (accion === 'mover') {
        if (!args.start_at || !args.end_at) throw invalid('Para mover pasa start_at y end_at.', 'start_at');
        const r = await execOp('calendar.rescheduleEvent', { id: args.id, start_at: args.start_at, end_at: args.end_at });
        return { result: r.event, entityType: 'calendar_event', entityId: args.id, summary: `Evento movido: ${antes.title}`, ...deshacer };
      }
      if (accion === 'editar') {
        const r = await execOp('calendar.updateEvent', { id: args.id, ...campos });
        return { result: r.event, entityType: 'calendar_event', entityId: args.id, summary: `Evento editado: ${antes.title}`, ...deshacer };
      }
      if (accion === 'confirmar' || accion === 'cancelar') {
        const r = await execOp(accion === 'confirmar' ? 'calendar.confirmEvent' : 'calendar.cancelEvent', { id: args.id });
        return { result: r.event, entityType: 'calendar_event', entityId: args.id, summary: `Evento ${accion === 'confirmar' ? 'confirmado' : 'cancelado'}: ${antes.title}`, ...deshacer };
      }
      throw invalid('accion debe ser crear, editar, mover, confirmar o cancelar.', 'accion');
    },
  },
  {
    name: 'nexus_pause_habit',
    area: 'growth',
    operationType: 'habits.pause',
    description: 'Pausa un hábito (accion «pausar») o lo reanuda («reanudar»). Pasa id o nombre.',
    inputSchema: obj({ id: text, name: text, accion: text }, ['accion']),
    async run({ args, execOp }) {
      const h = await mustFind(execOp, 'habits.list', args, 'el hábito');
      const pausar = String(args.accion ?? '').toLowerCase() !== 'reanudar';
      const result = await execOp(pausar ? 'habits.pause' : 'habits.resume', { id: h.id });
      return { result, entityType: 'habit', entityId: h.id, summary: `Hábito ${pausar ? 'pausado' : 'reanudado'}: ${h.name}`, undoOp: pausar ? 'habits.resume' : 'habits.pause', undoPayload: { id: h.id } };
    },
  },
  {
    name: 'nexus_task_dependency',
    area: 'growth',
    operationType: 'tasks.addDependency',
    description: 'Hace que una tarea dependa de otra (accion «agregar») o quita esa dependencia («quitar»). Pasa task y depends_on por id o por título exacto. Se deshace.',
    inputSchema: obj({ accion: text, task: text, depends_on: text, dependency_type: text }, ['accion', 'task', 'depends_on']),
    async run({ args, execOp }) {
      const accion = String(args.accion ?? '').toLowerCase();
      if (!['agregar', 'quitar'].includes(accion)) throw invalid('accion debe ser «agregar» o «quitar».', 'accion');
      const a = await mustFind(execOp, 'tasks.list', { id: null, name: args.task }, 'la tarea');
      const b = await mustFind(execOp, 'tasks.list', { id: null, name: args.depends_on }, 'la tarea de la que depende');
      const payload = { task_id: a.id, depends_on_task_id: b.id };
      if (accion === 'agregar') {
        const result = await execOp('tasks.addDependency', { ...payload, ...given(args, ['dependency_type']) });
        return { result, entityType: 'task_dependency', entityId: `${a.id}:${b.id}`, summary: `«${a.title}» ahora depende de «${b.title}»`, undoOp: 'tasks.removeDependency', undoPayload: payload };
      }
      const result = await execOp('tasks.removeDependency', payload);
      return { result, entityType: 'task_dependency', entityId: `${a.id}:${b.id}`, summary: `«${a.title}» ya no depende de «${b.title}»`, undoOp: 'tasks.addDependency', undoPayload: payload };
    },
  },
  {
    name: 'nexus_time_block',
    area: 'growth',
    operationType: 'timeBlocks.create',
    description: 'Bloques de tiempo del día: crear (accion «crear»: start_at, end_at, block_type opcional), mover («mover»: id, start_at, end_at) o quitar («quitar»: id). Se deshace.',
    inputSchema: obj({ accion: text, id: text, start_at: text, end_at: text, block_type: text, related_entity_type: text, related_entity_id: text }, ['accion']),
    async run({ args, execOp }) {
      const accion = String(args.accion ?? '').toLowerCase();
      if (!['crear', 'mover', 'quitar'].includes(accion)) throw invalid('accion debe ser «crear», «mover» o «quitar».', 'accion');
      if (accion === 'crear') {
        const result = await execOp('timeBlocks.create', given(args, ['start_at', 'end_at', 'block_type', 'related_entity_type', 'related_entity_id']));
        return { result, entityType: 'time_block', entityId: (result.block ?? result).id, summary: `Bloque de tiempo creado (${args.start_at})`, undoOp: 'timeBlocks.remove', undoPayload: { id: (result.block ?? result).id } };
      }
      if (!args.id) throw invalid('Indica el id del bloque.', 'id');
      const before = (await execOp('timeBlocks.list', {})) ?? [];
      const current = (Array.isArray(before) ? before : before.blocks ?? []).find((x) => x.id === args.id);
      if (!current) throw new NexusError(ERROR_CODES.NOT_FOUND, `No encontré el bloque ${args.id}.`, { field: 'id' });
      const restore = { id: current.id, start_at: current.start_at, end_at: current.end_at, status: current.status };
      if (accion === 'mover') {
        const result = await execOp('timeBlocks.move', { id: args.id, start_at: args.start_at, end_at: args.end_at });
        return { result, entityType: 'time_block', entityId: args.id, summary: 'Bloque de tiempo movido', undoOp: 'timeBlocks.update', undoPayload: restore };
      }
      const result = await execOp('timeBlocks.remove', { id: args.id });
      return { result, entityType: 'time_block', entityId: args.id, summary: 'Bloque de tiempo quitado', undoOp: 'timeBlocks.update', undoPayload: restore };
    },
  },
  {
    name: 'nexus_record_transfer',
    area: 'finance',
    operationType: 'finance.recordTransfer',
    description: 'Mueve dinero entre dos cuentas tuyas (de la misma moneda). account_id es la que sale, counterparty_account_id la que recibe. Se deshace anulando el movimiento.',
    inputSchema: obj({ account_id: text, counterparty_account_id: text, amount: num, description: text }, ['account_id', 'counterparty_account_id', 'amount']),
    async run({ args, execOp }) {
      const result = await execOp('finance.recordTransfer', { account_id: args.account_id, counterparty_account_id: args.counterparty_account_id, amount: args.amount, description: args.description ?? 'Transferencia', category: 'transferencia' });
      return { result, entityType: 'financial_transaction', entityId: result.id, summary: `Transferencia de $${args.amount} entre cuentas`, undoOp: 'finance.voidTransaction', undoPayload: { id: result.id } };
    },
  },
  {
    name: 'nexus_save_reserve',
    area: 'finance',
    operationType: 'finance.reserves.create',
    description: 'Aparta dinero para algo (accion «crear»: name, amount, currency, purpose) o libera una reserva («liberar»: id o name).',
    inputSchema: obj({ accion: text, id: text, name: text, amount: num, currency: text, purpose: text }, ['accion']),
    async run({ args, execOp }) {
      if (String(args.accion ?? '').toLowerCase() === 'liberar') {
        const r = await mustFind(execOp, 'finance.reserves.list', args, 'la reserva');
        const result = await execOp('finance.reserves.release', { id: r.id });
        return { result, entityType: 'reserve', entityId: r.id, summary: `Reserva liberada: ${r.name}`, undoOp: 'finance.reserves.update', undoPayload: { id: r.id, status: 'ACTIVE' } };
      }
      const result = await execOp('finance.reserves.create', { name: args.name, amount: args.amount, currency: args.currency ?? 'MXN', purpose: args.purpose ?? '' });
      return { result, entityType: 'reserve', entityId: result.id, summary: `Reserva creada: ${result.name} ($${args.amount})`, undoOp: 'finance.reserves.release', undoPayload: { id: result.id } };
    },
  },
  {
    name: 'nexus_correct_memory',
    area: 'inbox',
    operationType: 'memory.update',
    description: 'Corrige el texto de un recuerdo que ya está guardado (id y content nuevo). Queda el historial de versiones y se deshace.',
    inputSchema: obj({ id: text, content: text, reason: text }, ['id', 'content']),
    async run({ args, execOp }) {
      const antes = await execOp('memory.get', { id: args.id });
      const result = await execOp('memory.update', { id: args.id, content: args.content, reason: args.reason ?? 'Corregido por petición del usuario' });
      return { result, entityType: 'memory_record', entityId: args.id, summary: `Recuerdo corregido: ${String(args.content).slice(0, 60)}`, undoOp: 'memory.update', undoPayload: { id: args.id, content: antes.content, reason: 'Deshecho por el usuario' } };
    },
  },
]);

// Deshacer y recuperar pueden tocar cualquier área: si alguna está en solo
// lectura, no se hacen desde MCP.
function requireAllWritable(permissions) {
  const locked = Object.entries(permissions).filter(([, level]) => level === 'read_only').map(([area]) => area);
  if (locked.length) throw new NexusError(ERROR_CODES.PERMISSION_DENIED, `Hay áreas en Solo Lectura (${locked.join(', ')}): deshaz en pantalla.`, { statusCode: 403 });
}

// Estas escriben su propia línea en la bitácora, con el origen de quien las pide
export const LOG_WRITE_TOOLS = Object.freeze([
  {
    name: 'nexus_undo_action',
    area: 'inbox',
    operationType: 'actionlog.undo',
    description: 'Deshace una acción de la bitácora (id de nexus_list_actions). Solo cuando el usuario lo pida.',
    inputSchema: obj({ id: text }, ['id']),
    async run({ args, core, permissions }) {
      requireAllWritable(permissions);
      const result = await core.actionLogService.undoAny(args.id, { origin: 'USER_REQUEST', executeOperationAsync: (req) => core.executeOperationAsync(req) });
      return { result, actionId: result.undo_entry ?? args.id, summary: 'Acción deshecha' };
    },
  },
  {
    name: 'nexus_review_action',
    area: 'inbox',
    operationType: 'actionlog.review',
    description: 'Marca una acción como revisada: KEPT (la dejo) o MODIFIED (la cambié). Solo cuando el usuario lo pida.',
    inputSchema: obj({ id: text, status: { type: 'string', enum: ['KEPT', 'MODIFIED'] } }, ['id', 'status']),
    async run({ args, core }) {
      const result = core.actionLogService.review(args.id, args.status);
      return { result, actionId: args.id, summary: `Revisado: ${args.status}` };
    },
  },
  {
    name: 'nexus_recover_from_trash',
    area: 'inbox',
    operationType: 'trash.restore',
    description: 'Recupera algo de la papelera (id de nexus_list_trash). Solo cuando el usuario lo pida.',
    inputSchema: obj({ id: text }, ['id']),
    async run({ args, core, permissions }) {
      requireAllWritable(permissions);
      const result = core.actionLogService.restoreFromTrash(args.id, { origin: 'USER_REQUEST' });
      return { result, actionId: result.action_id, summary: 'Recuperado de la papelera' };
    },
  },
  {
    name: 'nexus_resolve_confirmation',
    area: 'inbox',
    operationType: 'ai.confirmations.confirm',
    description: 'Resuelve un aviso pendiente (id en nexus_list_pending_confirmations o en la respuesta «pendiente»). Úsala SOLO con la respuesta del usuario: confirm true si dijo «sí, hazlo»; false si dijo que no. Confirmar ejecuta la acción con su bitácora y deshacer.',
    inputSchema: obj({ id: text, confirm: { type: 'boolean' } }, ['id', 'confirm']),
    async run({ args, core }) {
      if (args.confirm === true) {
        const out = await core.pendingConfirmationService.confirm(args.id);
        return { result: out.result ?? { resuelto: true }, actionId: out.result?.actionId ?? null, summary: `Confirmado por el usuario: ${out.message}` };
      }
      const out = core.pendingConfirmationService.cancel(args.id);
      return { result: { cancelado: true }, actionId: null, summary: `Cancelado por el usuario: ${out.message}` };
    },
  },
]);

export const ADMIN_READ_TOOLS = Object.freeze([
  {
    name: 'nexus_list_actions',
    description: 'Últimas acciones de la bitácora, con su id y si se pueden deshacer.',
    inputSchema: obj({ limit: num }),
    run: ({ args, core }) => ({
      acciones: core.actionLogService
        .list({ limit: Math.min(Number(args.limit) || 30, 100) })
        .map(({ id, occurred_at, summary, origin_label, undoable, review_status }) => ({ id, occurred_at, summary, origin_label, undoable, review_status })),
    }),
  },
  {
    name: 'nexus_list_trash',
    operationType: 'trash.list',
    description: 'Lo que está en la papelera y se puede recuperar.',
    inputSchema: obj({}),
    run: ({ core }) => ({ papelera: core.actionLogService.listTrash({}).map(({ row, row_json, ...t }) => t) }),
  },
  {
    name: 'nexus_list_pending_confirmations',
    operationType: 'ai.confirmations.list',
    description: 'Avisos que esperan la decisión del usuario: acciones de áreas en «pedir confirmación» y dudas dejadas pendientes.',
    inputSchema: obj({}),
    run: ({ core }) => ({ pendientes: core.pendingConfirmationService.list({ status: 'PENDING' }).map(({ id, kind, area, message, created_at, expires_at, tool_name }) => ({ id, tipo: kind, area, mensaje: message, creado: created_at, vence: expires_at, accion: tool_name })) }),
  },
]);
