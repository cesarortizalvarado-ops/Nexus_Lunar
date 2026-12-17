# Interfaz de Nexus Lunar: cómo habla la pantalla con el motor

Este documento es la base para rediseñar las pantallas (ventana propia con Electron). La regla es simple: **la pantalla solo muestra y pide; el motor decide**. Ninguna pantalla calcula la agenda, valida datos ni guarda nada por su cuenta.

## 1. Reglas del canal

- **Dirección:** el motor escucha solo en `http://127.0.0.1:4318` (o el puerto de `NEXUS_LUNAR_PORT`). Rechaza peticiones que cambian datos si vienen de otro origen (`Origin` que no sea 127.0.0.1 o localhost).
- **Token de la ventana:** el motor escribe un token nuevo en cada arranque dentro de `index.html` (`<meta name="nexus-ui-token">`). Toda petición que cambia datos lo manda en la cabecera `x-nexus-ui-token` (`public/js/api.js` lo hace solo). Sin token, el motor responde 403. Las únicas excepciones son `POST /api/sync/push` y `POST /api/ecosystem/push`, para programas locales.
- **Respuesta correcta:** `{ "data": …, "operation_id": "…", "warnings": [], "metadata": {} }`.
- **Respuesta con error:** `{ "error": { "code": "VALIDATION_ERROR", "description": "texto para la persona", "details": {} }, "operation_id": "…" }`, con el código HTTP del error (400, 403, 404, 409…). La pantalla muestra `description` tal cual: ya viene en español simple.
- **Repetir sin duplicar:** las peticiones que crean algo aceptan `x-idempotency-key`. Si la misma clave llega dos veces, el motor no crea dos veces.
- **Bitácora y deshacer:** todo cambio hecho por la pantalla queda en la bitácora con origen "usuario" y se puede deshacer desde `/api/action-log`.
- **Archivos:** respaldos y bibliotecas se descargan con `GET` (el archivo llega como descarga, la persona elige dónde guardarlo) y se suben como `application/octet-stream`. Restaurar pide la cabecera `x-nexus-confirm: RESTAURAR`.

**Menú (2026-12-13):** Inicio, Agenda, Espacios, Transversales, Bibliotecas y Ajustes (`Alt+1` a `Alt+6`). Espacios y Transversales son tarjetas que abren cada pantalla (`public/js/views/hub-view.js`). Inicio es `today-view.js` (hoy, avisos y 7 días), el Cierre del día `close-view.js`. La vista anterior de Inicio se retiró.

**Imágenes propias:** van en `data/imagenes/` (`fondo`, `salud-fisica`, `nutricion`, `salud-mental`, `trabajo`, `finanzas`, `aprendizaje`, `familia`, `hogar`, `vida-y-ocio`, `proyectos`, `metas`, `habitos`; en `.jpg`, `.webp` o `.png`). La pantalla las lista con `GET /api/appearance/images` y las pide en `GET /imagenes/<nombre>`.

## 2. Flujos principales

| Flujo | Pasos |
|---|---|
| **Borrador del sábado** | `GET /api/week/draft?weekStart=AAAA-MM-DD` → editar con `PATCH /api/week/draft/move`, `resize`, `remove`, `add`, `constraint` → `POST /api/week/draft/approve` (sella; después nada lo cambia; el sábado a las 23:00 se sella sola) → `GET /api/week/seal` para comprobar el sello |
| **Mañana** | `GET /api/morning/brief` (vista previa) o `POST /api/morning/brief` (lo genera y lo guarda) |
| **Noche** | `GET /api/night/context?date=` → `POST /api/night/form` con lo que salió distinto. Molestias: `PATCH /api/night/molestia`. Menciones del chat: `PATCH /api/night/mention/confirm` o `dismiss` |
| **Día en 3 capas** | `GET /api/day/layers?date=`: plan aprobado, plan del día y lo que pasó |
| **Charla de actualización** | `GET`/`PATCH /api/night-talk` (hora y minutos; se configura en Ajustes → General) |
| **Sin espacio y sugerencias** | `PATCH /api/week/draft/add` con `demand_id` coloca algo que no cupo; `PATCH /api/habits/:id/adjust` aplica una sugerencia (días u hora) |
| **Tableros de Salud** | Leen `night/context`, `night/checkins`, `night/real-week`; marcan con `PATCH night/checkin`, `meals` y `reality` (estado `NONE` quita la marca deshaciendo en la bitácora) |
| **Hábitos en la noche** | `GET /api/night/context?date=` trae `habitos`; `PATCH /api/night/habit` marca uno (o dentro de `POST /api/night/form`) |
| **Checks y cuestionarios** | `GET /api/checks/day?date=`, `PUT /api/checks` (crear o editar), `PATCH /api/checks/answer`, `PATCH /api/checks/questionnaire`, `GET /api/checks/history`. El contexto de la noche dice cuáles tocan; si la pregunta 9 del PHQ-9 sale positiva, la respuesta trae la ayuda inmediata |
| **Comida real** | `GET /api/night/meals?date=`, `PATCH /api/night/meals`, `GET /api/night/real-day`, `GET /api/night/real-week` |
| **Horario de planes** | `GET`/`PATCH /api/plan-schedule` (hora de la semana y de quincena y mes); la publicación la hace el servidor sola |
| **Tickets** | `POST /api/vault/receipts` (por defecto lee el ticket y registra gasto, compra, precios y despensa; si el gasto ya había llegado en texto, enlaza la imagen). Deshacer el gasto quita también la compra |
| **Mes y quincena** | `GET /api/periods`, `GET /api/periods/outlook` (la quincena y el mes quedan fijos al publicarse; `fijo.cambios` trae lo que cambió después), `GET`/`PATCH /api/periods/paydays` |
| **Paneles** | `GET /api/panels` (lista) y `GET /api/panels?id=dinero\|cuidado\|fiscal\|desperdicio\|ayuda\|aciertos\|proyectos_quincena`: cifras calculadas por el motor, solo lectura |
| **Anotar rápido (Inicio)** | `POST /api/finance/expense` (con `POST /api/finance/transactions/void` para deshacer) y `PATCH /api/night/checkin` para el peso |
| **Bibliotecas** | listar, importar, exportar, crear y borrar desde el menú Bibliotecas; plantillas en `GET /plantillas/<archivo>.json`; preferencias por pieza en `/api/preferences` |
| **Respaldos** | descargar, verificar y restaurar desde `/api/backups` |
| **Puente con Gemini y Muse** | `GET /api/bridge`, `PATCH /api/bridge/folder`, `POST /api/bridge/process`, `POST /api/bridge/publish`, cuarentena en `/api/bridge/quarantine` |

## 3. Rutas sin pantalla todavía

Hay **32 rutas** que hoy ninguna pantalla usa. No son basura: las usa el chat o los agentes por MCP, o las necesitará la interfaz nueva (comida real del día y de la semana, menciones, molestias, calendario, hábitos de la noche, checks y cuestionarios). Están marcadas como "(sin pantalla)" en la tabla.

**Rutas retiradas el 2026-12-11 (L3):** `GET`/`POST /api/availability` (ventanas de disponibilidad que el armado ya no lee), `GET /api/adaptation/suggestions` (módulo de adaptación anterior al armado actual) y `POST /api/bridge/export` (exportación manual del puente versión 1; el programador sigue usando su operación). Las operaciones siguen existiendo para la terminal y las pruebas.

## 4. Todas las rutas (202), por área

La columna "Pantalla que la usa" se calculó buscando cada ruta en `public/js`. Para regenerarla: `node scripts/tabla-rutas.js`.

### action-log

| Método | Ruta | Operación | Pantalla que la usa |
|---|---|---|---|
| `GET` | `/api/action-log` | `actionlog.list` | system |
| `POST` | `/api/action-log/:id/undo` | `actionlog.undo` | system |
| `PATCH` | `/api/action-log/:id/review` | `actionlog.review` | system |

### activity

| Método | Ruta | Operación | Pantalla que la usa |
|---|---|---|---|
| `GET` | `/api/activity` | `activity.list` | health, imports-widget |
| `POST` | `/api/activity/fit` | `activity.import.fit` | imports-widget |
| `POST` | `/api/activity/activitywatch` | `activity.import.activitywatch` | imports-widget |

### ai

| Método | Ruta | Operación | Pantalla que la usa |
|---|---|---|---|
| `GET` | `/api/ai/config` | `ai.config.get` | system, js/chat-panel |
| `PUT` | `/api/ai/config` | `ai.config.update` | system, js/chat-panel |
| `GET` | `/api/ai/ollama/models` | `ai.ollama.models` | system |
| `GET` | `/api/ai/ollama/loaded` | `ai.ollama.loaded` | system |
| `POST` | `/api/ai/ollama/unload` | `ai.ollama.unload` | system |
| `GET` | `/api/ai/ollama/process` | `ai.ollama.processStatus` | (sin pantalla) |
| `POST` | `/api/ai/ollama/start` | `ai.ollama.start` | (sin pantalla) |
| `POST` | `/api/ai/ollama/stop` | `ai.ollama.stop` | (sin pantalla) |
| `GET` | `/api/ai/permissions` | `ai.permissions.get` | system |
| `PUT` | `/api/ai/permissions` | `ai.permissions.update` | system |
| `GET` | `/api/ai/queue` | `ai.queue.list` | system |
| `POST` | `/api/ai/queue` | `ai.queue.enqueue` | system |
| `POST` | `/api/ai/queue/:id/run` | `ai.queue.run` | system |
| `GET` | `/api/ai/actions` | `ai.actions.list` | system, js/chat-panel |
| `POST` | `/api/ai/actions/:id/undo` | `ai.actions.undo` | system, js/chat-panel |
| `GET` | `/api/ai/morning-review` | `ai.morningReview.list` | system, today |
| `POST` | `/api/ai/morning-review/:id/resolve` | `ai.morningReview.resolve` | system, today |

### backups

| Método | Ruta | Operación | Pantalla que la usa |
|---|---|---|---|
| `GET` | `/api/backups/legacy` | `backup.list` | system |
| `GET` | `/api/backups/drive` | `backup.drive.status` | system |
| `PATCH` | `/api/backups/drive` | `backup.drive.configure` | system |
| `POST` | `/api/backups/drive/run` | `backup.drive.run` | system |

### bank

| Método | Ruta | Operación | Pantalla que la usa |
|---|---|---|---|
| `POST` | `/api/bank/csv/preview` | `bank.csv.preview` | imports-widget |
| `POST` | `/api/bank/csv/import` | `bank.csv.import` | imports-widget |

### bridge

| Método | Ruta | Operación | Pantalla que la usa |
|---|---|---|---|
| `GET` | `/api/bridge` | `bridge.status` | system, today, js/dialogs |
| `PATCH` | `/api/bridge/folder` | `bridge.folder.set` | system, js/dialogs |
| `POST` | `/api/bridge/process` | `bridge.process` | system |
| `POST` | `/api/bridge/publish` | `bridge.publish` | system |
| `GET` | `/api/bridge/quarantine` | `bridge.quarantine.list` | system, today |
| `PATCH` | `/api/bridge/quarantine` | `bridge.quarantine.resolve` | system, today |

### calendar

| Método | Ruta | Operación | Pantalla que la usa |
|---|---|---|---|
| `GET` | `/api/calendar/events` | `calendar.listEvents` | (sin pantalla) |
| `POST` | `/api/calendar/events` | `calendar.createEvent` | (sin pantalla) |

### checks

| Método | Ruta | Operación | Pantalla que la usa |
|---|---|---|---|
| `GET` | `/api/checks` | `checks.list` | (sin pantalla) |
| `GET` | `/api/checks/day` | `checks.day` | (sin pantalla) |
| `GET` | `/api/checks/history` | `checks.history` | (sin pantalla) |
| `PUT` | `/api/checks` | `checks.save` | (sin pantalla) |
| `PATCH` | `/api/checks/answer` | `checks.answer` | (sin pantalla) |
| `PATCH` | `/api/checks/questionnaire` | `questionnaires.answer` | (sin pantalla) |

### copilot

| Método | Ruta | Operación | Pantalla que la usa |
|---|---|---|---|
| `POST` | `/api/copilot/proposals` | `copilot.proposals.draft` | js/chat-panel |
| `GET` | `/api/copilot/conversations` | `copilot.chat.list` | js/chat-panel |
| `POST` | `/api/copilot/daily` | `copilot.chat.daily` | js/chat-panel |
| `POST` | `/api/copilot/daily/close` | `copilot.chat.dailyClose` | js/chat-panel |
| `GET` | `/api/copilot/conversations/:id/messages` | `copilot.chat.messages` | js/chat-panel |
| `POST` | `/api/copilot/chat` | `copilot.chat.send` | js/chat-panel |
| `GET` | `/api/copilot/proposals` | `copilot.proposals.list` | js/chat-panel |
| `POST` | `/api/copilot/proposals/:id/apply` | `copilot.proposals.apply` | js/chat-panel |
| `POST` | `/api/copilot/proposals/:id/reject` | `copilot.proposals.reject` | js/chat-panel |

### dashboard

| Método | Ruta | Operación | Pantalla que la usa |
|---|---|---|---|
| `GET` | `/api/dashboard/habits-mood` | `dashboard.habitsMood` | hub, mental |
| `GET` | `/api/dashboard/projects-goals` | `dashboard.projectsGoals` | growth |
| `GET` | `/api/dashboard/calendar` | `dashboard.masterCalendar` | today |

### day

| Método | Ruta | Operación | Pantalla que la usa |
|---|---|---|---|
| `GET` | `/api/day/layers` | `day.layers` | week |

### domains

| Método | Ruta | Operación | Pantalla que la usa |
|---|---|---|---|
| `GET` | `/api/domains/records` | `domains.records.list` | (sin pantalla) |
| `POST` | `/api/domains/records` | `domains.records.create` | (sin pantalla) |
| `PATCH` | `/api/domains/records/:id` | `domains.records.update` | (sin pantalla) |

### ecosystem

| Método | Ruta | Operación | Pantalla que la usa |
|---|---|---|---|
| `GET` | `/api/ecosystem/feed` | `ecosystem.feed` | system |
| `POST` | `/api/ecosystem/push` | `ecosystem.push` | system |

### export-policy

| Método | Ruta | Operación | Pantalla que la usa |
|---|---|---|---|
| `GET` | `/api/export-policy` | `export.policy.get` | system |
| `PATCH` | `/api/export-policy` | `export.policy.set` | system |

### finance

| Método | Ruta | Operación | Pantalla que la usa |
|---|---|---|---|
| `GET` | `/api/finance/summary` | `finance.summary` | areas, hub |
| `GET` | `/api/finance/accounts` | `finance.accounts.list` | areas, spaces |
| `POST` | `/api/finance/accounts` | `finance.accounts.create` | areas, spaces |
| `GET` | `/api/finance/transactions` | `finance.transactions.list` | areas |
| `POST` | `/api/finance/income` | `finance.recordIncome` | areas, finance |
| `POST` | `/api/finance/expense` | `finance.recordExpense` | areas |

En `/api/finance/summary`, `committed_amount` suma los pagos que vencen hasta el próximo ingreso (`committed_until`)
y lo vencido sin pagar; `committed_items` los lista. `available_money` es saldo gastable menos apartado menos eso.
`POST /api/spaces/v2/events/undo` ({id}) quita un registro de un toque (servicio, contacto, sesión) y deja el
elemento y el gasto enlazado como estaban; solo si no hay registros más nuevos del mismo elemento.
`POST /api/{goals|projects|tasks}/:id/restore-status` ({status}) repone el estado de antes al deshacer.
El resumen de cada espacio (`/api/spaces/v2/summary`) trae `proximos`: lo que toca, con su acción.
`POST /api/finance/pay` marca un pago de `committed_items` y anota el gasto (no se puede pagar dos veces);
`POST /api/finance/transactions/void` anula un movimiento sin borrarlo y, si era un pago, lo deja pendiente.
En `/api/spaces/snapshot`, `latestWeight` (`kg`, `date`) es el único peso que deben mostrar las pantallas.

### food

| Método | Ruta | Operación | Pantalla que la usa |
|---|---|---|---|
| `GET` | `/api/food/links` | `food.links.list` | nutrition |
| `GET` | `/api/food/real-prices` | `food.prices.real` | (sin pantalla) |
| `POST` | `/api/food/links` | `food.links.set` | nutrition |
| `DELETE` | `/api/food/links` | `food.links.remove` | nutrition |

### goals

| Método | Ruta | Operación | Pantalla que la usa |
|---|---|---|---|
| `GET` | `/api/goals` | `goals.list` | areas |
| `POST` | `/api/goals` | `goals.create` | areas |
| `PATCH` | `/api/goals/:id/status` | `goals.changeStatus` | areas |
| `PATCH` | `/api/goals/:id` | `goals.update` | areas |
| `DELETE` | `/api/goals/:id` | `goals.archive` | areas |

### habits

| Método | Ruta | Operación | Pantalla que la usa |
|---|---|---|---|
| `GET` | `/api/habits` | `habits.list` | areas, growth, week |
| `POST` | `/api/habits` | `habits.create` | areas, growth, week |
| `POST` | `/api/habits/:id/occurrences` | `habits.recordOccurrence` | areas, growth, week |
| `PATCH` | `/api/habits/:id/archive` | `habits.archive` | areas, growth, week |
| `PATCH` | `/api/habits/:id/adjust` | `habits.adjust` | areas, growth, week |

### health

| Método | Ruta | Operación | Pantalla que la usa |
|---|---|---|---|
| `GET` | `/api/health/storage` | `persistence.health` | system |

### inbox

| Método | Ruta | Operación | Pantalla que la usa |
|---|---|---|---|
| `GET` | `/api/inbox` | `inbox.list` | today |
| `POST` | `/api/inbox` | `inbox.capture` | today |
| `POST` | `/api/inbox/:id/resolve` | `inbox.resolve` | today |

### inference

| Método | Ruta | Operación | Pantalla que la usa |
|---|---|---|---|
| `GET` | `/api/inference/policy` | `inference.policy` | (sin pantalla) |

### inventory

| Método | Ruta | Operación | Pantalla que la usa |
|---|---|---|---|
| `GET` | `/api/inventory/products` | `inventory.products.list` | areas |
| `POST` | `/api/inventory/products` | `inventory.products.create` | areas |
| `GET` | `/api/inventory/stock` | `inventory.stock.list` | areas |
| `POST` | `/api/inventory/stock` | `inventory.stock.register` | areas |
| `POST` | `/api/inventory/consumption` | `inventory.consumption.record` | areas |

### knowledge

| Método | Ruta | Operación | Pantalla que la usa |
|---|---|---|---|
| `GET` | `/api/knowledge/documents` | `knowledge.documents.search` | space-libraries-widget |
| `POST` | `/api/knowledge/documents` | `knowledge.documents.create` | space-libraries-widget |
| `GET` | `/api/knowledge/formats` | `knowledge.formats` | space-libraries-widget |
| `POST` | `/api/knowledge/import-content` | `knowledge.importContent` | (sin pantalla) |
| `GET` | `/api/knowledge/search` | `knowledge.library.search` | space-libraries-widget |

### libraries

| Método | Ruta | Operación | Pantalla que la usa |
|---|---|---|---|
| `GET` | `/api/libraries` | `knowledge.libraries.list` | (sin pantalla) |
| `POST` | `/api/libraries` | `knowledge.libraries.create` | (sin pantalla) |

### mcp

| Método | Ruta | Operación | Pantalla que la usa |
|---|---|---|---|
| `GET` | `/api/mcp/tools` | `mcp.tools.list` | system |
| `POST` | `/api/mcp` | `mcp.rpc` | system |

### memory

| Método | Ruta | Operación | Pantalla que la usa |
|---|---|---|---|
| `GET` | `/api/memory` | `memory.search` | (sin pantalla) |
| `POST` | `/api/memory` | `memory.create` | (sin pantalla) |

### modules

| Método | Ruta | Operación | Pantalla que la usa |
|---|---|---|---|
| `GET` | `/api/modules` | `modules.list` | system |

### morning

| Método | Ruta | Operación | Pantalla que la usa |
|---|---|---|---|
| `GET` | `/api/morning/brief` | `morning.brief.preview` | today |
| `POST` | `/api/morning/brief` | `morning.brief` | today |

### night

| Método | Ruta | Operación | Pantalla que la usa |
|---|---|---|---|
| `GET` | `/api/night/context` | `night.context` | close, growth, health-board, hub, mental, today |
| `PATCH` | `/api/night/habit` | `night.markHabit` | growth, today |
| `PATCH` | `/api/night/habit/momentary` | `night.setHabitMomentary` | growth |
| `POST` | `/api/night/form` | `night.form` | week |
| `GET` | `/api/night/mentions` | `night.mentions` | (sin pantalla) |
| `GET` | `/api/night/meals` | `night.meals` | health-board |
| `PATCH` | `/api/night/meals` | `night.recordMeals` | health-board |
| `PATCH` | `/api/night/checkin` | `night.recordCheckin` | health-board, mental, js/api |
| `PATCH` | `/api/night/reality` | `night.recordReality` | health-board, nutrition |
| `GET` | `/api/night/checkins` | `night.checkins` | health-board, mental, js/api |
| `GET` | `/api/night/food-log` | `night.foodLog` | nutrition |
| `PATCH` | `/api/night/molestia` | `night.answerMolestia` | (sin pantalla) |
| `GET` | `/api/night/real-day` | `night.realDay` | (sin pantalla) |
| `GET` | `/api/night/real-week` | `night.realWeek` | health-board |
| `PATCH` | `/api/night/mention/confirm` | `night.mention.confirm` | (sin pantalla) |
| `PATCH` | `/api/night/mention/dismiss` | `night.mention.dismiss` | (sin pantalla) |

### night-talk

| Método | Ruta | Operación | Pantalla que la usa |
|---|---|---|---|
| `GET` | `/api/night-talk` | `nighttalk.get` | system, today |
| `PATCH` | `/api/night-talk` | `nighttalk.set` | system, today |

### periods

| Método | Ruta | Operación | Pantalla que la usa |
|---|---|---|---|
| `GET` | `/api/periods` | `period.get` | health-board, period |
| `GET` | `/api/periods/outlook` | `period.outlook` | period |
| `GET` | `/api/periods/paydays` | `period.paydays.get` | period |
| `PATCH` | `/api/periods/paydays` | `period.paydays.set` | period |

### panels

| Método | Ruta | Operación | Pantalla que la usa |
|---|---|---|---|
| `GET` | `/api/panels` | `panels.get` | panel-cards |

### plan-schedule

| Método | Ruta | Operación | Pantalla que la usa |
|---|---|---|---|
| `GET` | `/api/plan-schedule` | `planning.schedule.get` | system |
| `PATCH` | `/api/plan-schedule` | `planning.schedule.set` | system |

### preferences

| Método | Ruta | Operación | Pantalla que la usa |
|---|---|---|---|
| `GET` | `/api/preferences` | `preferences.list` | space-libraries-widget |
| `PUT` | `/api/preferences` | `preferences.set` | space-libraries-widget |

### projects

| Método | Ruta | Operación | Pantalla que la usa |
|---|---|---|---|
| `GET` | `/api/projects` | `projects.list` | areas |
| `POST` | `/api/projects` | `projects.create` | areas |
| `PATCH` | `/api/projects/:id/status` | `projects.changeStatus` | areas |
| `PATCH` | `/api/projects/:id` | `projects.update` | areas |
| `DELETE` | `/api/projects/:id` | `projects.archive` | areas |

### routines

| Método | Ruta | Operación | Pantalla que la usa |
|---|---|---|---|
| `GET` | `/api/routines` | `routines.list` | areas |
| `POST` | `/api/routines` | `routines.create` | areas |

### search

| Método | Ruta | Operación | Pantalla que la usa |
|---|---|---|---|
| `GET` | `/api/search` | `system.search` | (sin pantalla) |

### sleep-schedule

| Método | Ruta | Operación | Pantalla que la usa |
|---|---|---|---|
| `GET` | `/api/sleep-schedule` | `sleep.schedule.get` | system |
| `PATCH` | `/api/sleep-schedule` | `sleep.schedule.set` | system |

### spaces

| Método | Ruta | Operación | Pantalla que la usa |
|---|---|---|---|
| `GET` | `/api/spaces/catalog` | `spaces.catalog` | (sin pantalla) |
| `GET` | `/api/spaces/snapshot` | `spaces.snapshot` | health-board, hub, spaces |
| `POST` | `/api/spaces/profile` | `spaces.profile.save` | spaces |
| `PATCH` | `/api/spaces/biometrics` | `spaces.biometrics.update` | spaces, js/chat-panel |
| `POST` | `/api/spaces/clinical` | `spaces.clinical.record` | spaces |
| `GET` | `/api/spaces/work-default` | `spaces.work.default.get` | extended-space, space-extras, system |
| `PATCH` | `/api/spaces/work-default` | `spaces.work.default.set` | extended-space, space-extras, system |
| `PUT` | `/api/spaces/employments` | `spaces.employments.update` | spaces |
| `PUT` | `/api/spaces/commitments` | `spaces.commitments.update` | spaces, js/chat-panel |
| `POST` | `/api/spaces/commitments/payments` | `spaces.commitments.pay` | spaces, js/chat-panel |
| `GET` | `/api/spaces/commitments/unpaid` | `spaces.commitments.unpaid` | (sin pantalla) |
| `GET` | `/api/spaces/v2/catalog` | `spacesV2.catalog` | extended-space |
| `GET` | `/api/spaces/v2/items` | `spacesV2.items.query` | extended-space, health, space-extras |
| `GET` | `/api/spaces/v2/items/:id` | `spacesV2.items.get` | extended-space, health, space-extras |
| `POST` | `/api/spaces/v2/items` | `spacesV2.items.save` | extended-space, health, space-extras |
| `PATCH` | `/api/spaces/v2/items/:id` | `spacesV2.items.update` | extended-space, health, space-extras |
| `POST` | `/api/spaces/v2/events` | `spacesV2.events.log` | extended-space, health |
| `POST` | `/api/spaces/v2/links` | `spacesV2.links.create` | (sin pantalla) |
| `GET` | `/api/spaces/v2/summary` | `spacesV2.summary` | extended-space, health, hub |

### sync

| Método | Ruta | Operación | Pantalla que la usa |
|---|---|---|---|
| `GET` | `/api/sync/bundle` | `sync.bundle.get` | system |
| `POST` | `/api/sync/push` | `sync.mobile.push` | system |

### system

| Método | Ruta | Operación | Pantalla que la usa |
|---|---|---|---|
| `GET` | `/api/system/status` | `system.status` | (sin pantalla) |
| `GET` | `/api/system/doctor` | `system.doctor` | system |
| `GET` | `/api/system/readiness` | `system.readiness` | finance, mental, today, js/chat-panel |
| `GET` | `/api/system/purge-preview` | `system.purgePreview` | system |
| `GET` | `/api/system/production-mode` | `system.productionMode.get` | system |
| `POST` | `/api/system/production-mode` | `system.productionMode.set` | system |

### tasks

| Método | Ruta | Operación | Pantalla que la usa |
|---|---|---|---|
| `GET` | `/api/tasks` | `tasks.list` | areas |
| `POST` | `/api/tasks` | `tasks.create` | areas |
| `PATCH` | `/api/tasks/:id/status` | `tasks.changeStatus` | areas |
| `PATCH` | `/api/tasks/:id` | `tasks.update` | areas |
| `DELETE` | `/api/tasks/:id` | `tasks.archive` | areas |

### trash

| Método | Ruta | Operación | Pantalla que la usa |
|---|---|---|---|
| `GET` | `/api/trash` | `trash.list` | system |
| `POST` | `/api/trash/:id/restore` | `trash.restore` | system |

### vault

| Método | Ruta | Operación | Pantalla que la usa |
|---|---|---|---|
| `GET` | `/api/vault/receipts` | `vault.receipts.list` | finance |
| `POST` | `/api/vault/receipts` | `vault.receipts.save` | finance |
| `POST` | `/api/vault/receipts/:id/record-expense` | `vault.receipts.recordExpense` | finance |

### voice

| Método | Ruta | Operación | Pantalla que la usa |
|---|---|---|---|
| `GET` | `/api/voice/capabilities` | `voice.capabilities` | system |
| `POST` | `/api/voice/speak` | `voice.speak` | (sin pantalla) |

### weather

| Método | Ruta | Operación | Pantalla que la usa |
|---|---|---|---|
| `GET` | `/api/weather` | `weather.get` | imports-widget, system, today, week |
| `PATCH` | `/api/weather/location` | `weather.location.set` | imports-widget |
| `POST` | `/api/weather/refresh` | `weather.refresh` | imports-widget |

### week

| Método | Ruta | Operación | Pantalla que la usa |
|---|---|---|---|
| `GET` | `/api/week/draft` | `week.draft.get` | health-board, today, week |
| `GET` | `/api/week/approved` | `week.approved.list` | period |
| `POST` | `/api/week/draft` | `week.draft.build` | health-board, today, week |
| `PATCH` | `/api/week/draft/move` | `week.draft.move` | week |
| `PATCH` | `/api/week/draft/resize` | `week.draft.resize` | week |
| `PATCH` | `/api/week/draft/remove` | `week.draft.remove` | week |
| `PATCH` | `/api/week/draft/add` | `week.draft.add` | week |
| `PATCH` | `/api/week/draft/constraint` | `week.draft.constraint` | week |
| `POST` | `/api/week/draft/approve` | `week.draft.approve` | week |
| `GET` | `/api/week/seal` | `week.seal.verify` | week |

### wellbeing

| Método | Ruta | Operación | Pantalla que la usa |
|---|---|---|---|
| `GET` | `/api/wellbeing/moods` | `wellbeing.mood.list` | mental, spaces |
| `POST` | `/api/wellbeing/moods` | `wellbeing.mood.record` | mental, spaces |
| `GET` | `/api/wellbeing/important-dates` | `wellbeing.dates.list` | spaces |
| `POST` | `/api/wellbeing/important-dates` | `wellbeing.dates.create` | spaces |
| `PATCH` | `/api/wellbeing/important-dates/:id` | `wellbeing.dates.update` | spaces |
| `DELETE` | `/api/wellbeing/important-dates/:id` | `wellbeing.dates.archive` | spaces |
