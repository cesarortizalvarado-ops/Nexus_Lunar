# Auditoría 02 — Reorientación técnica de Nexus Lunar

| | |
|---|---|
| **Auditor** | Claude (Anthropic), auditor técnico externo |
| **Destinatario** | Equipo técnico de Nexus Lunar |
| **Fecha** | 2026-12-09 |
| **Versión auditada** | `main` @ `a601692`, `1.0.0-experimental`, esquema SQLite v21 |
| **Documento previo** | `AUDITORIAFINAL01_2026-12-09.md` (diagnóstico general) |
| **Fuente de producto** | `VISION.md` + decisiones del propietario tomadas en la sesión de auditoría (sección 1) |

## 0. Sobre esta auditoría

Esta es la **primera de tres auditorías**:

1. **Auditoría 1 (este ciclo):** comparación del código actual contra la visión acordada y propuesta técnica de reorientación. Incluye `AUDITORIAFINAL01` (diagnóstico) y este documento (plan técnico).
2. **Auditoría 2:** después de probar el proceso real (ciclo semanal completo con datos ficticios). Verificará que la inteligencia determinista, la sesión nocturna, el aprendizaje y la semana de alivio funcionen con datos de varias semanas.
3. **Auditoría 3 (final):** cuando Nexus tenga interfaz propia (fuera del navegador). Cubrirá backend y frontend juntos: experiencia de usuario, facilidad de uso y procesos de fondo.

**Método:** lectura del código fuente, del esquema y de las migraciones. Ejecución de pruebas (102/102 en verde, 12.8 s) y de la aplicación sobre una **copia** de la base. Inspección de la base real en solo lectura. No se modificó código ni datos.

**Cómo leer este documento:** la sección 1 fija qué se busca. Las secciones 2 y 3 dicen qué hay y qué falla. Las secciones 4 a 9 proponen cómo construirlo, con esquemas y código de referencia. La sección 10 es el plan por fases con criterios de aceptación. El código incluido es **de referencia**: muestra la forma de la solución y debe adaptarse y probarse; no es un parche listo para aplicar.

---

## 1. Visión acordada (requisitos de producto)

Estas decisiones vienen del propietario y prevalecen sobre `docs/` y sobre el código actual. Se numeran para poder citarlas en commits y pruebas.

### Ciclo semanal

- **R-01** La semana va de **domingo a sábado**. El borrador debe quedar listo y aprobado el **sábado por la noche**. El domingo es día de descanso y de preparación (compras, cocinar).
- **R-02** El borrador lo genera la **inteligencia determinista** (código con reglas, resultados reproducibles, funciona sin LLM). El **modelo de IA** solo traduce el resultado a lenguaje humano y conversa.
- **R-03** La revisión del borrador es **preferentemente conversacional**, con opción de editar directo en pantalla. El sellado exige la aprobación del usuario.
- **R-04** Existen tres capas:
  - **Plan aprobado:** inmutable, sellado el sábado.
  - **Plan del día:** el aprobado más los ajustes de la semana.
  - **Realidad:** lo que pasó, registrado en la sesión nocturna.

  El plan aprobado nunca se modifica.

### Contenido del borrador

- **R-05** Parte de los **anclajes fijos**: trabajo (p. ej. lunes a viernes de 7:00 a 16:00), sueño (23:00 a 6:00, tratado además como hábito), compromisos y fechas.
- **R-06** **Llena todo el tiempo restante con intención:** metas, objetivos, proyectos, tareas, aprendizaje, lectura, ejercicio, alimentación, descanso, desconexión y relajación. Los huecos no quedan "libres por accidente".
- **R-07** **Entrelaza las áreas.** Ejercicio y alimentación se complementan según la meta. Ejemplo: mantener 75 kg y ganar masa muscular → rutina dividida por grupo muscular + dieta acorde, sin conflicto entre ambas.
- **R-08** **Coloca acciones de otras áreas en su día:** pagos ("el martes vence X"), ahorro ("deposita $X en CETES el lunes 15"), fechas importantes.
- **R-09** **Semana de alivio:** si detecta cansancio, mal sueño, rutinas o alimentación no cumplidas, ánimo bajo o carga alta de trabajo o fechas, baja la carga y explica por qué.
- **R-10** **Aprende** de la diferencia entre plan y realidad: duraciones reales, horarios que no funcionan, qué suele no cumplirse.
- **R-11** **Entregables separados:**
  - agenda por día y hora;
  - menú semanal con 5 comidas diarias (desayuno, colación, comida, colación, cena);
  - lista de compras para el domingo;
  - fechas importantes, pagos y movimientos de ahorro;
  - rutina de ejercicio.

### Ciclo diario

- **R-12** **Sesión nocturna** antes de dormir. El usuario cuenta qué se logró, qué no y por qué. Alimenta la realidad.
- **R-13** **Resumen matutino.** Lo calcula la inteligencia determinista y el modelo de IA lo humaniza. Muestra el plan del día ya ajustado.
- **R-14** **Ajuste inferido a mitad de semana.** Ejemplo: cambiar pierna por brazos por dolor de rodilla.
  1. Se menciona en la sesión nocturna del día anterior.
  2. El resumen matutino lo muestra ya aplicado al plan del día.
  3. Esa noche se confirma si ocurrió.
  4. Queda en la **realidad**, nunca en el plan aprobado.

### IA, permisos y bitácora

- **R-15** **Lo que el usuario pide, se hace.** El modelo de IA registra directo, sin confirmación, con bitácora y deshacer.
- **R-16** **Lo que el sistema infiere, también se aplica**, pero marcado como **inferido** en la bitácora y filtrable. El usuario lo revisa en la sesión nocturna (lo deja, lo cambia o lo deshace). La decisión de fondo se toma al revisar el borrador semanal.
- **R-17** **El sistema aprende qué inferencias valen la pena**, según cuántas veces el usuario las conserva o las corrige.
- **R-18** **Cero confirmaciones en el uso diario.** Todo debe poder deshacerse (papelera, respaldo previo). Nexus nunca ejecuta pagos ni publicaciones; solo los recuerda.
- **R-19** La **purga total** es un acceso exclusivo del usuario: desconectada del modelo de IA, de la inteligencia determinista y de cualquier API genérica.

### Datos, conocimiento y plataforma

- **R-20** Mientras se construye, se trabaja con **datos ficticios**: una persona ficticia con al menos **4 semanas de historial**. La base real del propietario se respalda y se guarda aparte, sin borrarla.
- **R-21** **Bibliotecas de conocimiento con doble formato:**
  - **para la máquina:** datos estructurados que la inteligencia determinista puede sumar, restar y comparar;
  - **para el usuario:** guía legible.

  Más adelante, RAG para dar contexto explicativo al modelo de IA.
- **R-22** Los **espacios de vida se personalizan** para alimentar la agenda.
- **R-23** Nexus queda **listo para recibir las apps del ecosistema** (contratos de entrada, MCP, API, sincronización). Esas apps se construyen después.
- **R-24** Se conserva el **router de modelos** (diario, visión, nocturno, embeddings).
- **R-25** Respaldo **automático diario** y recordatorio de copia externa. Perfil del navegador fuera de `data/`. `docs/` ordenado y auditorías versionadas.
- **Principios confirmados:**
  - local-first;
  - lo esencial funciona sin IA ni Internet;
  - distinguir lo ocurrido de lo planeado, supuesto e inferido;
  - el plan aprobado se conserva tal cual;
  - no registrar ≠ no ocurrió.

---

## 2. Estado actual frente a lo buscado

| Req. | Estado | Evidencia en el código | Brecha principal |
|---|---|---|---|
| R-01 Semana dom–sáb | Parcial | `plan-view.js:411` propone domingo; la baseline real inicia en lunes; los bloques usan `dayOfWeek` | Sin fechas reales; convención de inicio inconsistente |
| R-02 Inteligencia determinista | Parcial | Motor B `multidomain-weekly-optimizer.js` (lo usa la UI); motor A `planning-engine.js` (sin UI) | Dos motores incompatibles; ninguno cubre R-05 a R-10 |
| R-03 Revisión conversacional | Pendiente | `plan-view.js` (solo formulario + casilla) | El LLM no tiene herramientas para editar el borrador |
| R-04 Tres capas | Parcial | `specialized_weekly_baselines` (aprobado), `specialized_baseline_revisions` (ajustes), `specialized_baseline_executions` (realidad) | Existen como blobs JSON por `dayOfWeek`; sin "plan del día" materializado |
| R-05 Anclajes fijos | Parcial | Sueño y empleos en `profile_json`; `calendar_events`; `commitments` | Tres fuentes de "lo fijo"; el sueño no es hábito medible |
| R-06 Llenar todo el tiempo | Pendiente | El motor B solo coloca sueño, trabajo, compromisos, ejercicio pedido, comidas y metas con `resourceImpact.time` | No hay demandas de proyectos, tareas, lectura, aprendizaje, descanso ni ocio |
| R-07 Entrelazar áreas | Parcial | `findDailyMealPlanCandidates`, `calculateCaloriesBurned`, `evaluateGoalFeasibility` | Solo kcal; sin proteína objetivo, sin grupos musculares (4 ejercicios), menú repetitivo |
| R-08 Acciones de otras áreas | Parcial | `detectUnpaidCommitments`; `resourceImpact.financial.periodicContribution` | Los pagos van a un checklist aparte; el ahorro no genera acción con fecha |
| R-09 Semana de alivio | Pendiente | Existen `mood_entries` (ánimo, energía, estrés) y detectores en `proactive-readiness-service.js` | El sueño no es dato de primera clase; nada modula la carga del borrador |
| R-10 Aprender | Pendiente | `closeWeekAndAnalyze` calcula adherencia y fricción; `productivity-learner.js` por franja | `saturday-review-orchestrator.js:44` no pasa el resumen al generador |
| R-11 Entregables | Parcial | Despensa y costo (`pantry-planner-service.js`), checklist de pagos | Comidas: 4 categorías (no 5 tiempos); sin rutina semanal como entregable |
| R-12 Sesión nocturna | Parcial | `summarizeDailyConversation` (hilo `COPILOT_DAILY`), estados de bloque en UI | No convierte la conversación en registros de realidad por bloque |
| R-13 Resumen matutino | Pendiente (mal orientado) | `listMorningReview` = resultados de la cola LLM nocturna | Hoy lo produce el LLM, no la inteligencia determinista |
| R-14 Ajuste inferido | Parcial | `recordPlanRevision` con `authorizedBy` | Sin origen inferido, sin estado "planeado → confirmado" |
| R-15 Lo pedido se hace | Implementado | 15 herramientas `AGENTIC_WRITE` en `nexus-mcp-server.js`; parser rápido en `copilot-chat-service.js:90` | Correcto conceptualmente |
| R-16 Inferido marcado | Pendiente | `recordAiAction` sin campo de origen | No hay distinción pedido / inferido |
| R-17 Aprender inferencias | Pendiente | — | Requiere R-16 |
| R-18 Cero confirmaciones, todo reversible | Parcial | Deshacer por `undoOp` específico por herramienta; respaldos previos a purga y restauración | Sin papelera general; undo no genérico |
| R-19 Purga solo usuario | Parcial (riesgo) | `ecosystem-hub-service.js:1488`; expuesta en `operation-registry.js:596`, `/api/operations` y CLI `op` | Alcanzable por API genérica con "autorización" autodeclarada (ver H-09) |
| R-20 Datos ficticios con historial | Pendiente | `starter-library-seeder.js` solo siembra catálogo | No hay generador de persona ni historial |
| R-21 Bibliotecas dobles | Parcial | `recipe-contract.js` (macros declarados por receta), `exercise-library-contract.js` (4 ejercicios, METs) | Sin tabla de alimentos, sin grupos musculares, sin reglas; embeddings configurados pero **sin uso** |
| R-22 Espacios personalizados | Parcial | `space-catalog.js` + `space_items` (v21) y, en paralelo, "registros de dominio" en `memory_records` | Dos mecanismos; ninguno aporta demandas a la agenda |
| R-23 Listo para ecosistema | Parcial | `pushEcosystemUpdate`, `sync-bundle-service.js`, servidor MCP | Sin contrato de entrada versionado ni puerta hacia el planificador |
| R-24 Router de modelos | Implementado | `readModelRouter`/`updateModelRouter` | Embeddings sin consumidor |
| R-25 Respaldo diario y orden | Pendiente | Respaldos manuales o por evento | — |

**Lectura global:** de 25 requisitos, 2 están implementados, 14 parciales y 9 pendientes. Lo implementado está en la periferia (IA, MCP). El núcleo (R-04 a R-14) está parcial o pendiente.

---

## 3. Hallazgos técnicos que condicionan la reorientación

### H-01 · Dos motores de planificación incompatibles (crítico)

| | Motor A `planning-engine.js` + `planning-services.js` | Motor B `multidomain-weekly-optimizer.js` + `saturday-review-orchestrator.js` |
|---|---|---|
| Lo usa la UI | No (solo CLI y `/api/operations`) | Sí |
| Tiempo | Fechas ISO reales, zona horaria (`localTimeWindowToUtc`) | `dayOfWeek` 0–6 + horas decimales |
| Entradas | Metas↔proyectos↔tareas, dependencias, prioridades, hábitos, rutinas, eventos, compromisos, disponibilidad, finanzas, inventario | Perfil, metas con `resourceImpact`, compromisos, recetas, ejercicio pedido, presupuesto |
| Persistencia | Relacional: `plans`, `plan_versions`, `plan_items` (`priority_tier`, `flexibility`, `explanation`) | Blob: `specialized_weekly_baselines.baseline_json` + hash |
| Fortalezas | Modelo de datos, versionado, diff, explicaciones, faltantes | Nutrición, ejercicio, despensa, sellado SHA-256, estados de ejecución |
| En la base real | Tablas vacías | 1 baseline, 4 ejecuciones |

**Recomendación:** no elegir uno de los dos, sino **reescribir el núcleo** como un pipeline único (sección 5) que:
- tome de **A** el modelo relacional con fechas reales, `priority_tier`/`flexibility`/`explanation` y el versionado;
- tome de **B** el sellado con hash, los estados de ejecución y los módulos de nutrición, ejercicio y despensa.

Esto respeta la decisión 1A del propietario: se conserva el *flujo del Sábado* como experiencia, no el algoritmo actual.

### H-02 · El plan no tiene fechas

Bloques `{ dayOfWeek, startHour: 18.5 }` sin fecha. Consecuencias:
- no se cruza con `calendar_events` ni `important_dates` por fecha;
- el inicio de semana es ambiguo (domingo en el formulario, lunes en la baseline);
- las horas decimales no soportan cambios de horario de verano ni bloques que cruzan medianoche (el sueño se parte en dos bloques).

### H-03 · El ciclo de aprendizaje está roto

`closeWeekAndAnalyze` produce `adherenceByCategory` y `frictionMap`, pero `prepareSaturdayReview` no los pasa a `generateWeeklyPlanDraft` (`saturday-review-orchestrator.js:29-55`). `productivity-learner.js` solo se consulta por API para mostrar datos.

### H-04 · `memory_records` se usa como almacén genérico

`ecosystem-hub-service.js` guarda en `memory_records` (con `context_json.origin`) la bandeja de entrada, la cola de IA, la **bitácora de acciones de IA**, los registros de dominio, los comprobantes y los resúmenes diarios. Consecuencias:
- "Recordar" queda contaminado con datos operativos;
- los listados filtran en JavaScript sobre `searchMemory({ limit: 400/500 })`, así que **se truncan en silencio** cuando el volumen crece (`listAiActions`, `listMorningReview`);
- no hay índices por estado ni por origen.

### H-05 · La bitácora no distingue origen ni permite deshacer de forma genérica

`recordAiAction` guarda `toolName`, `undoOp` y `undoPayload` por herramienta. No existe `origin` (pedido / inferido / motor) ni estado de revisión. Mientras tanto, `audit_records` ya guarda `previous_state_json` y `new_state_json` por mutación: es la base natural para un **undo genérico**.

### H-06 · Datos duplicados por modelo

| Concepto | Lugares |
|---|---|
| Lo fijo | `profile_json.employments` · `calendar_events` · `commitments` · `availability_windows` |
| Pagos recurrentes | `profile_json.recurringCommitments` + `specialized_commitment_payments` (**`amount REAL`**) · `financial_commitments` (`amount_minor INTEGER`) |
| Espacios | "registros de dominio" en `memory_records` · `space_items` (v21) |
| Tareas, proyectos, hábitos, rutinas, eventos, registros | Tablas heredadas v1–v7 vacías · tablas nuevas |
| Sugerencias | `adaptation_*` · `proactive-readiness-service.js` · cola nocturna |

Mezclar `REAL` con unidades menores en dinero es un riesgo de redondeo.

### H-07 · Las bibliotecas no son calculables todavía

- **Recetas:** `macros` declarados a mano por receta; no se calculan desde los ingredientes. Hay 4 categorías (`breakfast`, `lunch`, `dinner`, `snack`), no 5 tiempos.
- **Ejercicio:** 4 ejercicios con METs; sin grupos musculares, series, repeticiones ni progresión.
- **Nutrición:** sin tablas de requerimientos (proteína por sexo, edad, meta), sin alimentos base con nutrientes por 100 g.
- **RAG:** el router define `embeddings: 'qwen3-embedding:4b'`, pero **ningún código genera ni consulta embeddings**.

### H-08 · El sueño y la energía no son datos de primera clase

- `mood_entries` tiene ánimo, energía y estrés (1–5) por día. Es útil.
- Las horas de sueño solo aparecen en `context.sleepHours` de registros genéricos (`proactive-readiness-service.js:185`).

Sin sueño estructurado no hay semana de alivio (R-09).

### H-09 · La "autorización" es autodeclarada y la purga es alcanzable por API genérica

`security-policy-service.js:39` valida un objeto `{ approved: true, authorized_by, scope }` que **construye el propio llamador**:
- `POST /api/operations` acepta `source` y `authorization` del cuerpo (`http-server.js:1080-1085`);
- el servidor MCP fabrica `authorized_by: 'user-agentic-policy'` (`nexus-mcp-server.js:767`).

Para una app local de un solo usuario es aceptable como control de intención, pero **no es una frontera de seguridad**. Hoy la purga (`system.purgeTestData`) se puede invocar por `/api/operations` y por `npm run cli op`. Incumple R-19.

### H-10 · El resumen matutino está construido al revés

`listMorningReview` devuelve resultados de trabajos LLM ejecutados de noche (`AI_QUEUE_JOB`). R-13 pide lo contrario: la inteligencia determinista produce el contenido y el LLM solo lo redacta.

### H-11 · Archivos y capas sobredimensionados

`ecosystem-hub-service.js` (1 600 líneas, 9 responsabilidades), `nexus-mcp-server.js` (1 344), `http-server.js` (1 153), `copilot-chat-service.js` (1 145). Hay cuatro entradas al núcleo (HTTP, `/api/operations`, CLI, MCP). La base técnica (dispatcher, transacciones, auditoría, migraciones, respaldos, CSP) es **buena y se conserva**.

---

## 4. Arquitectura objetivo

```
          ┌──────────────── Fuentes (adaptadores de demanda) ────────────────┐
          │ metas · proyectos · tareas · hábitos · espacios · finanzas ·     │
          │ fechas · salud/bienestar · bibliotecas · apps del ecosistema     │
          └───────────────┬───────────────────────────────────────────────────┘
                          ▼
   contexto semanal ──► INTELIGENCIA DETERMINISTA (pipeline puro, sin E/S)
   (anclajes, estado,      1 anclajes  2 factor de carga  3 demandas
    historial, reglas)     4 nutrición+entrenamiento  5 colocación  6 relleno
                           7 acciones con fecha  8 explicaciones + entregables
                          ▼
              BORRADOR (versionado) ──► revisión (LLM conversa / UI edita)
                          ▼                         │ edita vía operaciones
              PLAN APROBADO (sellado, inmutable)    │ (el motor recalcula)
                          ▼
              PLAN DEL DÍA = aprobado + ajustes (pedidos o inferidos)
                          ▼
              REALIDAD (sesión nocturna) ──► aprendizaje ──► próximo borrador
                          ▲
   BITÁCORA de acciones (origen: usuario / pedido / inferido / motor; undo genérico)
   MODELO DE IA: traduce salidas del motor, interpreta texto → operaciones tipadas
```

**Reglas de arquitectura:**

1. **La inteligencia determinista es una función pura**: `buildWeekDraft(context, rules) → draft`. Sin SQLite, sin reloj y sin LLM dentro. Así es reproducible y fácil de probar.
2. **Cada área aporta "demandas" mediante un adaptador** con un contrato único. Agregar un área (o una app del ecosistema) es escribir un adaptador, no tocar el motor. Este es el punto de entrada para R-22 y R-23.
3. **El LLM nunca produce el plan.** Recibe JSON del motor y devuelve texto. También interpreta texto del usuario y lo convierte en **operaciones tipadas** (`execution.record`, `draft.moveItem`, …) que pasan por el dispatcher existente.
4. **Toda mutación queda en la bitácora con su origen.** El undo es genérico (estado anterior y posterior).
5. **La purga no está en el registro de operaciones.** Tiene ruta propia, solo en la UI.

---

## 5. Inteligencia determinista: diseño del pipeline

### 5.1 Contrato de demanda (punto de extensión principal)

```js
// src/domain/planning/demand-contract.js
/**
 * Una demanda = algo que quiere tiempo en la semana.
 * La producen los adaptadores de cada área; el motor no conoce su origen.
 */
export const DEMAND_KINDS = Object.freeze([
  'task', 'project_work', 'habit', 'exercise', 'meal', 'meal_prep',
  'learning', 'reading', 'creative', 'rest', 'leisure', 'social',
  'admin', 'finance_action', 'health',
]);

export function makeDemand({
  id, kind, title, source,                // source: { area, entityType, entityId, app: 'nexus_lunar' }
  minutesPerWeek = null,                  // total deseado en la semana
  session = { min: 30, ideal: 60, max: 90 },
  fixedAt = null,                         // ISO si es anclaje (no se mueve)
  dueDate = null,                         // límite duro (YYYY-MM-DD)
  preferredParts = [],                    // ['morning','afternoon','evening']
  energy = 'medium',                      // 'low' | 'medium' | 'high' (carga cognitiva/física)
  priorityTier = 'IMPORTANT',             // ESSENTIAL | IMPORTANT | COMPLEMENTARY | OPTIONAL (de motor A)
  minGapHours = 0,                        // p.ej. 48 h entre entrenos del mismo grupo muscular
  tags = [],                              // p.ej. ['muscle:legs']
  explanation = '',                       // por qué existe (se muestra al usuario)
}) { /* validar y congelar */ }
```

Adaptadores iniciales, cada uno en `src/application/planning/demand-sources/`:

| Adaptador | Fuente | Ejemplo de demanda |
|---|---|---|
| `goals-projects.js` | `goals`, `personal_projects`, `personal_tasks` | "Proyecto X: 5 h/semana, sesiones de 60–90 min, energía alta" |
| `habits.js` | `nl_habits` | "Lectura 20 min diarios, noche" |
| `training.js` | bibliotecas + meta física | "Pierna (muscle:legs), 50 min, ≥48 h desde el último pierna" |
| `nutrition.js` | plan de comidas | 5 bloques de comida + "meal_prep domingo 2 h" |
| `spaces.js` | `space_items` (curso, libro, pieza creativa) | "Curso C++: 3 h/semana" |
| `finance.js` | compromisos + metas de ahorro | acción con fecha: "Depositar $500 en CETES · lun 15" |
| `dates.js` | `important_dates` | "Cumpleaños de Ana · jue 18 → comprar regalo antes del miércoles" |
| `rest.js` | reglas de bienestar | "Desconexión 60 min diarios", "Domingo tarde libre" |
| `ecosystem.js` | eventos entrantes de apps (R-23) | "Canción lista → preparar publicación" |

### 5.2 Etapas del pipeline

```js
// src/application/planning/week-builder.js  (puro: sin SQLite, sin reloj, sin LLM)
export function buildWeekDraft(ctx, rules) {
  const week   = buildWeekGrid(ctx.weekStart, ctx.timezone, rules.slotMinutes); // dom..sáb, slots reales
  const fixed  = placeAnchors(week, ctx.anchors);                 // 1 sueño, trabajo, eventos, compromisos
  const load   = computeLoadFactor(ctx.recentState, rules.relief); // 2 0.6–1.0 + motivos (R-09)
  const learned = applyLearning(ctx.history, rules.learning);      // 10 multiplicadores de duración, slots malos
  const demands = scaleDemands(ctx.demands, load, learned);         // 3 recorta OPTIONAL/COMPLEMENTARY si hay alivio
  const body   = planNutritionAndTraining(ctx.profile, ctx.goals, ctx.libraries, load); // 4 (R-07)
  const placed = placeDemands(fixed, [...demands, ...body.demands], rules.scoring);     // 5
  const filled = fillRemaining(placed, rules.fill);                 // 6 descanso/ocio/desconexión (R-06)
  const actions = datedActions(ctx.finance, ctx.dates, week);       // 7 pagos, ahorro, fechas (R-08)
  return explainAndPackage({ week: filled, load, body, actions, unplaced: placed.unplaced }); // 8 (R-11)
}
```

**Colocación (etapa 5).** Usar una heurística voraz por prioridad, con puntuación por slot. No hace falta un optimizador matemático en esta fase:

```js
function scoreSlot(slot, demand, state, learned) {
  let s = 0;
  if (demand.preferredParts.includes(slot.part)) s += 3;
  if (demand.energy === 'high' && slot.part === 'morning') s += 2;      // regla configurable
  s += learned.slotSuccess(demand.kind, slot.part, slot.weekday) * 4;   // aprendizaje (0..1)
  if (violatesGap(slot, demand, state)) return -Infinity;               // p.ej. mismo músculo < 48 h
  if (state.dayLoadMinutes(slot.date) > state.dailyCap) s -= 5;         // reparte carga
  return s;
}
```

Orden de colocación: `ESSENTIAL` con `dueDate` → `ESSENTIAL` → `IMPORTANT` → `COMPLEMENTARY` → `OPTIONAL`. Lo que no cabe va a `unplaced` con su motivo. Esto ya existe en el motor A como `unscheduled` + `explanation`: hay que portarlo.

**Relleno (etapa 6).** Todo hueco mayor o igual a `rules.fill.minGapMinutes` recibe un bloque de `rest`, `leisure` o `social` según las reglas (por ejemplo, después de 3 h seguidas de trabajo cognitivo, 15 min de pausa). Cumple R-06 sin inventar tareas.

### 5.3 Semana de alivio (R-09)

```js
// rules.relief: umbrales en una biblioteca de reglas, no en el código
export function computeLoadFactor(recent, relief) {
  const reasons = [];
  let factor = 1.0;
  if (recent.avgSleepHours7d !== null && recent.avgSleepHours7d < relief.sleepHoursMin) {
    factor -= relief.sleepPenalty; reasons.push(`Sueño promedio ${recent.avgSleepHours7d} h (< ${relief.sleepHoursMin})`);
  }
  if (recent.avgMood7d !== null && recent.avgMood7d <= relief.moodMax) {
    factor -= relief.moodPenalty; reasons.push(`Ánimo promedio bajo (${recent.avgMood7d}/5)`);
  }
  if (recent.adherence.exercise !== null && recent.adherence.exercise < relief.adherenceMin) {
    factor -= relief.adherencePenalty; reasons.push('Rutina de ejercicio por debajo de lo planeado');
  }
  if (recent.workHoursLastWeek > relief.workHoursMax) {
    factor -= relief.workPenalty; reasons.push('Semana laboral pesada');
  }
  // UNKNOWN ≠ 0: si no hay datos, no se penaliza (principio "no registrar ≠ no ocurrió")
  return { factor: Math.max(relief.minFactor, Number(factor.toFixed(2))), isRelief: factor < 1, reasons };
}
```

Con alivio activo, `scaleDemands` reduce minutos de las demandas `COMPLEMENTARY`/`OPTIONAL` y aumenta `rest`. En nutrición, cambia el déficit agresivo por mantenimiento. Las razones se muestran en el borrador.

### 5.4 Aprendizaje plan → realidad (R-10)

Calculable con datos que ya existen (estados de ejecución) más la duración real:

```js
export function deriveLearning(history /* últimas N semanas: items planeados + realidad */) {
  return {
    // cuánto tardo de verdad por tipo de demanda (mediana real/planeado, acotada)
    durationMultiplier: byKind(history, (items) => clamp(median(items.map(i => i.actualMin / i.plannedMin)), 0.5, 2)),
    // probabilidad de cumplimiento por (tipo, franja, día)
    slotSuccess: bySlot(history, (items) => laplace(items.filter(done).length, items.length)),
    // qué no se cumple casi nunca → bajar a COMPLEMENTARY o reducir sesión
    chronicMisses: kindsWithAdherenceBelow(history, 0.3, { minSamples: 4 }),
  };
}
```

`laplace(k, n) = (k + 1) / (n + 2)` evita conclusiones con pocos datos. Necesita historial: por eso R-20 pide 4 semanas ficticias.

### 5.5 Nutrición y entrenamiento coherentes (R-07)

```js
export function planNutritionAndTraining(profile, goals, libs, load) {
  const goal = resolveBodyGoal(goals);                 // 'lose' | 'maintain' | 'recomp' | 'gain' + objetivo kg
  const tdee = bmr(profile) * activityFactor(profile);  // BMR ya existe (Mifflin-St Jeor)
  const rule = libs.nutritionRules.match({ sex: profile.sex, age: profile.age, goal: goal.type });
  const kcalTarget = tdee + rule.kcalDelta * (load.isRelief ? 0.5 : 1); // alivio suaviza déficit/superávit
  const proteinG  = profile.weightKg * rule.proteinGPerKg;
  const split     = libs.trainingTemplates.pick({ goal: goal.type, daysAvailable: /* de anclajes */ });
  const menu      = selectMenu({ kcalTarget, proteinG, meals: rule.mealSplit /* 5 tiempos */,
                                 recipes: libs.recipes, budget: profile.weeklyFoodBudget,
                                 maxRepeatsPerRecipe: 3, pantry: libs.pantry });
  return { kcalTarget, proteinG, split, menu, shoppingList: menu.shoppingList,
           demands: [...trainingDemands(split), ...mealDemands(menu), mealPrepDemand(menu)] };
}
```

**Sobre la pregunta del propietario (punto 2 de la sesión):** sí, **hace falta ya una versión básica estructurada** para que las pruebas complejas sean reales. Sin ella, el borrador no puede entrelazar comida y ejercicio. La parte RAG (explicaciones del proceso fisiológico para el LLM y para el usuario) **puede esperar a la fase 2**. No bloquea al motor.

---

## 6. Modelo de datos objetivo (migración v22+)

Principios:
- fechas ISO reales con zona horaria;
- dinero en unidades menores (`INTEGER`);
- relaciones en tablas, no en blobs;
- el blob sellado se conserva solo como **instantánea con hash**.

```sql
-- v22: semana planificada (reemplaza specialized_* y plans/plan_versions/plan_items)
CREATE TABLE week_plans (
  id TEXT PRIMARY KEY,
  week_start TEXT NOT NULL,                 -- domingo, YYYY-MM-DD (R-01)
  timezone TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('DRAFT','APPROVED','CLOSED')),
  current_version INTEGER NOT NULL DEFAULT 1,
  approved_version INTEGER,
  approved_at TEXT, sealed_hash TEXT, sealed_snapshot_json TEXT, -- inmutable tras APPROVED
  load_factor REAL, load_reasons_json TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
  UNIQUE(week_start)
);

CREATE TABLE week_items (                    -- items por versión del borrador
  id TEXT PRIMARY KEY,
  week_plan_id TEXT NOT NULL REFERENCES week_plans(id) ON DELETE RESTRICT,
  version INTEGER NOT NULL,
  kind TEXT NOT NULL,                       -- DEMAND_KINDS + 'sleep','work','commitment'
  title TEXT NOT NULL,
  starts_at TEXT NOT NULL, ends_at TEXT NOT NULL,      -- ISO con zona (H-02)
  priority_tier TEXT NOT NULL, flexibility TEXT NOT NULL,
  source_area TEXT, source_entity_type TEXT, source_entity_id TEXT, source_app TEXT NOT NULL DEFAULT 'nexus_lunar',
  details_json TEXT NOT NULL DEFAULT '{}',  -- receta, ejercicios/series, monto…
  explanation TEXT NOT NULL DEFAULT ''
);
CREATE INDEX idx_week_items_plan_version ON week_items(week_plan_id, version);
CREATE INDEX idx_week_items_start ON week_items(starts_at);

CREATE TABLE day_adjustments (               -- capa "plan del día" (R-04, R-14)
  id TEXT PRIMARY KEY,
  week_plan_id TEXT NOT NULL REFERENCES week_plans(id),
  target_item_id TEXT REFERENCES week_items(id),       -- null si agrega algo nuevo
  change_type TEXT NOT NULL CHECK(change_type IN ('MOVE','REPLACE','SHORTEN','CANCEL','ADD')),
  new_values_json TEXT NOT NULL DEFAULT '{}',
  reason TEXT NOT NULL DEFAULT '',
  origin TEXT NOT NULL CHECK(origin IN ('USER_DIRECT','USER_REQUEST','INFERRED_LLM','INFERRED_RULE')),
  status TEXT NOT NULL DEFAULT 'PLANNED' CHECK(status IN ('PLANNED','CONFIRMED','DISCARDED')),
  action_log_id TEXT,
  created_at TEXT NOT NULL, resolved_at TEXT
);

CREATE TABLE reality_entries (               -- capa "realidad" (R-12)
  id TEXT PRIMARY KEY,
  week_plan_id TEXT REFERENCES week_plans(id),
  item_id TEXT REFERENCES week_items(id),   -- null = algo no planeado que ocurrió
  occurred_on TEXT NOT NULL,
  status TEXT NOT NULL,                     -- reutilizar EXECUTION_STATUSES actuales
  actual_start TEXT, actual_minutes INTEGER,
  reason TEXT, notes TEXT,
  origin TEXT NOT NULL,                     -- igual que day_adjustments
  recorded_at TEXT NOT NULL
);

CREATE TABLE daily_checkins (                -- sueño/ánimo/energía de primera clase (H-08)
  date TEXT PRIMARY KEY,
  sleep_hours REAL, sleep_quality INTEGER CHECK(sleep_quality BETWEEN 1 AND 5),
  mood INTEGER, energy INTEGER, stress INTEGER,   -- absorbe mood_entries
  body_weight_kg REAL, pain_notes TEXT,
  night_summary TEXT, morning_brief_json TEXT,
  origin TEXT NOT NULL, updated_at TEXT NOT NULL
);

CREATE TABLE action_log (                    -- bitácora única (H-04, H-05, R-15..R-17)
  id TEXT PRIMARY KEY,
  occurred_at TEXT NOT NULL,
  origin TEXT NOT NULL CHECK(origin IN ('USER_DIRECT','USER_REQUEST','INFERRED_LLM','INFERRED_RULE','ENGINE','SYSTEM')),
  inference_type TEXT,                      -- p.ej. 'health.pain_note', 'plan.swap_muscle_group'
  confidence REAL,                          -- solo inferidos
  operation_type TEXT NOT NULL, entity_type TEXT NOT NULL, entity_id TEXT,
  summary TEXT NOT NULL,
  audit_record_id TEXT,                     -- enlaza previous/new_state para undo genérico
  conversation_id TEXT, model TEXT,
  review_status TEXT NOT NULL DEFAULT 'UNREVIEWED'
    CHECK(review_status IN ('UNREVIEWED','KEPT','MODIFIED','UNDONE')),
  reviewed_at TEXT
);
CREATE INDEX idx_action_log_origin_review ON action_log(origin, review_status, occurred_at);
```

**Bibliotecas calculables (R-21):**

```sql
CREATE TABLE foods (            -- valores por 100 g / 100 ml, con fuente
  id TEXT PRIMARY KEY, name TEXT NOT NULL, unit_base TEXT NOT NULL CHECK(unit_base IN ('g','ml')),
  kcal REAL NOT NULL, protein_g REAL NOT NULL, carbs_g REAL NOT NULL, fat_g REAL NOT NULL, fiber_g REAL,
  grams_per_unit REAL,          -- para 'pieza' (huevo ≈ 50 g)
  price_minor INTEGER, price_unit TEXT, price_updated_at TEXT,
  source TEXT NOT NULL          -- p.ej. 'SMAE-MX', 'USDA', 'manual'
);
CREATE TABLE recipe_ingredients ( recipe_id TEXT, food_id TEXT REFERENCES foods(id), quantity REAL, unit TEXT );
-- los macros de la receta se CALCULAN desde ingredientes (vista o función), ya no se declaran

CREATE TABLE exercises (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, category TEXT NOT NULL,   -- strength/cardio/mobility/hiit
  muscle_groups_json TEXT NOT NULL DEFAULT '[]',                     -- ['legs','glutes']
  mets REAL NOT NULL, equipment TEXT, level TEXT, guide_doc_id TEXT
);
CREATE TABLE training_templates ( id TEXT PRIMARY KEY, goal TEXT, days_per_week INTEGER, plan_json TEXT ); -- split por día
CREATE TABLE nutrition_rules (  -- tabla de requerimientos (valores a validar con fuente)
  id TEXT PRIMARY KEY, sex TEXT, age_min INTEGER, age_max INTEGER, goal TEXT,
  protein_g_per_kg_min REAL, protein_g_per_kg_max REAL, kcal_delta INTEGER,
  meal_split_json TEXT NOT NULL,          -- {"breakfast":0.25,"snack_am":0.1,"lunch":0.35,"snack_pm":0.1,"dinner":0.2}
  source TEXT NOT NULL, guide_doc_id TEXT
);
```

**"Igualar la información de distintas fuentes"** (pregunta del propietario): toda cifra se guarda con **unidad base, fuente y fecha**. Una capa de normalización (`domain/knowledge/normalize.js`, que extiende el `units.js` actual) convierte a la unidad base antes de guardar. Así el motor solo suma, resta y compara. La **guía para el usuario** es un documento Markdown enlazado por `guide_doc_id`, el mismo que más adelante se indexará para RAG.

**Migración de datos existentes:**
- `specialized_weekly_baselines` → `week_plans` + `week_items`, convirtiendo `dayOfWeek` a fecha con `week_start_date`. Se conserva el `integrity_hash` original en `sealed_snapshot_json`.
- `specialized_baseline_executions` → `reality_entries`.
- `mood_entries` → `daily_checkins`.
- Registros `ai_agent_action` de `memory_records` → `action_log`.
- Tablas heredadas v1–v7 vacías → `DROP` en una migración posterior, con respaldo previo, que ya hace `migration-service.js:110`.

---

## 7. Modelo de IA, bitácora e inferencias

### 7.1 Origen en cada mutación

El dispatcher (`operation-contract.js`) ya recibe `source.actor_type`. Se propone que **toda** operación lleve `origin` y que el dispatcher escriba `action_log` en la misma transacción que `audit_records`:

```js
// en createOperationDispatcher, tras auditService.recordOperation(...)
if (op.kind === 'MUTATION') {
  actionLog.append({
    origin: req.origin ?? (req.source?.actor_type === 'AI_ASSISTANT' ? 'USER_REQUEST' : 'USER_DIRECT'),
    inference_type: req.inference?.type ?? null,
    confidence: req.inference?.confidence ?? null,
    operation_type: req.operation_type,
    entity_type: audit.entity_type, entity_id: audit.entity_id,
    summary: op.summarize?.(req, result) ?? req.operation_type,
    audit_record_id: audit.id,
    conversation_id: req.context?.conversationId ?? null,
    model: req.context?.model ?? null,
  });
}
```

**Undo genérico:** `action.undo(id)` lee `audit_records.previous_state_json`. Si había estado previo, lo restaura; si era creación, mueve la entidad a la papelera (`is_deleted`/`archived_at`). Deja de hacer falta un `undoOp` por herramienta. Cumple R-18.

### 7.2 Cómo se distingue "pedido" de "inferido" en el chat

El LLM recibe dos clases de herramientas:

- **Herramientas de registro** (`nexus_record_*`): las usa cuando el usuario lo dijo explícitamente. Van con `origin: 'USER_REQUEST'`.
- **`nexus_infer`**: obligatoria para todo lo que el usuario **no** dijo explícitamente. Exige `inference_type`, `evidence` (cita textual) y `confidence`.

```js
{ name: 'nexus_infer', mode: 'AGENTIC_WRITE',
  inputSchema: { type: 'object', required: ['inference_type','operation','evidence','confidence'],
    properties: {
      inference_type: { type: 'string', enum: INFERENCE_TYPES },   // catálogo cerrado, ver 7.3
      operation: { type: 'object' },                                // operación tipada a ejecutar
      evidence: { type: 'string' },                                 // "me dolía la rodilla"
      confidence: { type: 'number', minimum: 0, maximum: 1 } } } }
```

El servidor valida el `inference_type` contra el catálogo y consulta la política aprendida (7.3) antes de ejecutar. Además, una prueba de contrato verifica que ninguna herramienta `nexus_record_*` se llame sin una frase del usuario que la respalde. La heurística está en el servidor, no en el prompt.

Las **inferencias por regla** (por ejemplo, "3 noches < 6 h de sueño → agregar bloque de descanso") las genera la inteligencia determinista con `origin: 'INFERRED_RULE'`. No pasan por el LLM.

### 7.3 Aprender qué inferencias valen la pena (R-17)

```js
export function inferencePolicy(statsByType, cfg = { minSamples: 5 }) {
  // stats: { kept, modified, undone } por inference_type (de action_log.review_status)
  return Object.fromEntries(Object.entries(statsByType).map(([type, s]) => {
    const n = s.kept + s.modified + s.undone;
    const keepRate = (s.kept + 1) / (n + 2);                 // Laplace
    const mode = n < cfg.minSamples ? 'APPLY'                // por defecto: aplica (decisión del propietario)
               : keepRate >= 0.7 ? 'APPLY'
               : keepRate >= 0.4 ? 'APPLY_AND_HIGHLIGHT'     // aplica y lo destaca en la sesión nocturna
               : 'MENTION_ONLY';                             // solo lo menciona, no escribe
    return [type, { mode, keepRate: Number(keepRate.toFixed(2)), samples: n }];
  }));
}
```

La política se puede consultar en Ajustes. El propietario puede forzar un modo por tipo.

### 7.4 Sesión nocturna y resumen matutino

**Sesión nocturna:**
1. El motor arma `nightContext(date)`: plan del día, ajustes pendientes, items sin realidad y check-in vacío.
2. El LLM conversa y lo convierte en operaciones (`reality.record`, `checkin.upsert`, `nexus_infer`).
3. Al cerrar, el motor calcula los **ajustes para mañana**, como `day_adjustments` en estado `PLANNED` con origen `INFERRED_RULE` o `INFERRED_LLM`. El LLM los menciona antes de despedirse (R-14).

Sin Ollama, la misma sesión funciona como formulario: lista de bloques del día con estado, motivo y check-in.

**Resumen matutino:**
1. El motor produce `morningBrief(date)` en JSON: plan del día (aprobado + ajustes), pagos y fechas del día, alertas y razones.
2. El LLM lo redacta.
3. Sin Ollama se muestra una plantilla determinista.

`listMorningReview` (cola nocturna) se reubica como "resultados de tareas de fondo"; deja de ser el resumen matutino.

### 7.5 Revisión conversacional del borrador (R-03)

Herramientas tipadas sobre el borrador:
- `draft.moveItem`
- `draft.resizeItem`
- `draft.removeItem`
- `draft.addDemand`
- `draft.setConstraint` (p. ej. "el miércoles no quiero nada después de las 20:00")

Cada edición crea una **nueva versión** (`week_items.version`, como en el motor A). El motor recalcula lo afectado sin romper lo que el usuario fijó (`flexibility = 'FIXED'`). Solo `draft.approve` sella, y solo desde la UI o una frase de aprobación explícita del usuario.

---

## 8. Seguridad, purga y datos ficticios

### 8.1 Purga solo para el usuario (R-19, H-09)

1. Quitar `system.purgeTestData` de `operation-registry.js` (y del catálogo de `/api/operations` y de la CLI `op`).
2. Ruta dedicada que no pasa por el dispatcher genérico:

```js
// http-server.js — ruta exclusiva, solo desde la UI propia
{ method: 'POST', path: '/api/system/purge', handler: async (req, res) => {
    assertSameOriginUi(req);                          // Origin/Sec-Fetch-Site + token de sesión UI (8.2)
    const { phrase } = await readJsonBody(req, { maxBytes: 1024 });
    if (phrase !== 'BORRAR TODO') throw validation('Frase incorrecta.');
    const backup = core.backupService.createBackup({ reason: 'pre-purge', retention: Infinity }); // no rota
    return sendJson(res, 200, core.purgeService.purgeAll({ backupId: backup.id }));
} }
```

3. Mover la purga a `application/system/purge-service.js`. No se inyecta en el MCP, el chat ni el planificador. Una **prueba de arquitectura** (`architecture-boundaries.test.js` ya existe) verifica que ningún módulo de `integration/` ni de `application/planning/` importe `purge-service`.
4. **No borrar `audit_records` ni `action_log` en la purga**, o archivarlos en el respaldo previo. El respaldo previo a la purga no debe rotar.

### 8.2 Token de sesión de la UI (mitiga H-09 sin fricción)

Al arrancar, el servidor genera un token aleatorio y lo entrega solo en la página servida (`<meta>`). Las rutas mutantes exigen ese token. Otros procesos locales sin el token no pueden mutar. El usuario no ve ni escribe nada: cero fricción (R-18).

### 8.3 Respaldos (R-25)

- `backupService.ensureDaily()` al arrancar y cada 24 h mientras el servidor corre.
- Retención escalonada: 7 diarios, 4 semanales, 6 mensuales. Los respaldos `pre-*` no se rotan.
- Recordatorio semanal en el resumen matutino del domingo: "copia `backups/` a tu USB", con la ruta exacta.

### 8.4 Persona ficticia con 4 semanas (R-20)

`scripts/seed-demo.js` determinista (PRNG con semilla fija), contra `NEXUS_LUNAR_DATA_DIR=data-demo`:

```js
const persona = {
  profile: { sex: 'male', birthDate: '1990-03-14', heightCm: 175, weightKg: 78, weeklyFoodBudgetMinor: 120000 },
  anchors: { work: { days: [1,2,3,4,5], start: '07:00', end: '16:00' }, sleep: { start: '23:00', end: '06:00' } },
  goals: [ { name: 'Mantener 75 kg y ganar músculo', body: { type: 'recomp', targetKg: 75 } },
           { name: 'Fondo de ahorro', financial: { periodicContribution: 500, frequency: 'weekly', instrument: 'CETES' } } ],
  projects: [ { name: 'Canción "Luna"', hoursPerWeek: 4, tasks: ['Letra', 'Maqueta', 'Mezcla'] },
              { name: 'Curso C++', area: 'learning', hoursPerWeek: 3 } ],
  habits: [ { name: 'Lectura', minutesPerDay: 20, part: 'evening' } ],
  payments: [ { name: 'Renta', amount: 6000, day: 5 }, { name: 'Internet', amount: 450, day: 20 } ],
  dates: [ { title: 'Cumpleaños de mamá', month: 1, day: 10 } ],
};
// Genera 4 semanas pasadas: plan aprobado + realidad con patrones a propósito:
//  - semana 3 con sueño < 6 h y ánimo 2/5 (debe disparar alivio en semana 5)
//  - ejercicio de 06:30 fallado 70 % (debe aprender a moverlo)
//  - tareas de "Mezcla" tardan 1.6× lo planeado (debe ajustar duración)
```

Los patrones sembrados son **casos de prueba**: el borrador de la semana 5 debe reaccionar a cada uno (sección 10, F1.8). La base real del propietario se respalda y se mueve a `data/real/` antes de empezar.

---

## 9. Disposición por archivo

| Archivo / área | Decisión | Nota |
|---|---|---|
| `src/core/*` (dispatcher, registry, auditoría, eventos) | **Conservar** | Agregar `origin` y `action_log` (7.1) |
| `src/infrastructure/persistence/*` (migraciones, respaldos, restauración, transacciones) | **Conservar** | `ensureDaily` y retención escalonada (8.3) |
| `src/infrastructure/security/*` | **Conservar y ajustar** | Token de UI (8.2) |
| `src/shared/clock.js`, `crisis-guard.js`, `errors.js` | **Conservar** | — |
| `application/planning/planning-engine.js` | **Reescribir** → `week-builder.js` | Portar priorización, `unscheduled`, explicaciones y diff de versiones |
| `application/planning/planning-services.js` | **Reescribir** → `week-plan-service.js` | Versionado del borrador sobre `week_*` |
| `application/planning/multidomain-weekly-optimizer.js` | **Reescribir** dentro del pipeline | Extraer `findFreeTimeSlot` y la lógica de comidas a etapas 4 y 5 |
| `application/planning/saturday-review-orchestrator.js` | **Reescribir** | Pasar historial y estado al motor (H-03) |
| `application/planning/weekly-execution-tracker.js` | **Conservar lógica**, adaptar a `reality_entries` | Estados y "justificado" ya son correctos |
| `domain/planning/weekly-baseline-contract.js` | **Conservar** hash, `canonicalize`, `deepFreeze` | Cambiar validación de bloques a fechas ISO |
| `application/planning/productivity-learner.js` | **Absorber** en `deriveLearning` (5.4) | — |
| `application/planning/weekly-context-assembler.js` | **Reescribir** como adaptadores de demanda (5.1) | — |
| `application/knowledge/*`, `domain/knowledge/*` | **Ampliar** | `foods`, `recipe_ingredients`, `exercises`, `nutrition_rules`, `training_templates` (sección 6) |
| `application/personal/*` (metas, proyectos, tareas, factibilidad, perfil) | **Conservar** | Agregar `hoursPerWeek`/`session` a proyectos; el perfil pasa a tablas |
| `application/finance/*` | **Conservar** | Unificar pagos en `financial_commitments` (minor units); acción de ahorro con fecha |
| `application/inventory/*` | **Simplificar** | Dejar despensa y consumo; compras y reposición, cuando se usen |
| `application/spaces/structured-spaces-service.js` + `space-catalog.js` | **Conservar y extender** | Cada `kind` declara su adaptador de demanda (R-22) |
| "Registros de dominio" en `ecosystem-hub-service.js` | **Eliminar** (migrar a `space_items`) | H-06 |
| `application/system/ecosystem-hub-service.js` | **Dividir** | `inbox-service`, `vault-service`, `ai-settings-service`, `ai-queue-service`, `ecosystem-gateway`, `purge-service` (aislado) |
| `application/system/sync-bundle-service.js`, `integration/cio/*`, `integration/voice/*` | **Conservar congelado** (R-23) | Sin nuevas funciones hasta fase 4; el gateway del ecosistema produce demandas (5.1) |
| `application/adaptation/*`, `proactive-readiness-service.js` | **Fusionar** | Las reglas pasan a `INFERRED_RULE` y a `computeLoadFactor` |
| `application/dashboard/*`, `public/js/views/dashboard-view.js` | **Posponer** | Recalcular sobre `reality_entries` cuando haya historial |
| `integration/ai/copilot-chat-service.js` | **Reescribir parcialmente** | Separar: conversación, sesión nocturna, revisión del borrador; mantener parser rápido y crisis guard |
| `integration/ai/copilot-proposal-bridge.js` | **Simplificar** | Las "propuestas" quedan solo para el borrador; el resto es acción con origen |
| `integration/mcp/nexus-mcp-server.js` | **Conservar y reorganizar** | Herramientas por archivo; `nexus_infer`; sin acceso a purga |
| `integration/ai/ollama-*`, router de modelos | **Conservar** (R-24) | Dar uso a `embeddings` en fase 2 (RAG de guías) |
| `interfaces/http/http-server.js` | **Dividir** por área | Ruta de purga dedicada; token de UI |
| `interfaces/cli/*` | **Conservar mínimo** | Sin `op` para operaciones sensibles |
| Tablas heredadas v1–v7 (`records`, `tasks`, `projects`, `events`, `habits`, `routines`…) | **Eliminar** | Migración con respaldo |
| `plans`, `plan_versions`, `plan_items`, `planning_*`, `daily_reviews`, `specialized_*` | **Migrar** a `week_*` y luego **eliminar** | Sección 6 |
| `public/js/views/plan-view.js` | **Reescribir** | Vista "Semana" con 3 capas, revisión y entregables |
| `public/*` resto | **Conservar** estilo; **simplificar** navegación | Detalle de UX en auditoría 3 |
| `scripts/benchmark-models.js` | **Conservar** fuera del flujo principal | — |
| `scripts/export-audit-bundles.js` + volcados en `docs/auditoria/0*_*.md` | **Eliminar** volcados | Regenerables |
| `data/app-window-profile/` | **Mover** a `~/.config/nexus-lunar/` | Cambiar `APP_PROFILE_DIR` en `iniciar_nexus_lunar.sh` |
| `.gitignore` (`docs/auditoria/`) | **Cambiar** | Versionar auditorías (R-25) |
| `SPECS.md`, `docs/referencias/` | **Mover** a `docs/historico/` | — |
| `test/phase*.test.js` | **Reorganizar** por función | `test/planning/`, `test/reality/`, `test/ai/`… sin perder casos |

---

## 10. Plan por fases

Tamaño: **S** ≈ 1–2 sesiones de trabajo, **M** ≈ 3–5, **L** ≈ 6 o más. Cada paso cierra con `npm test` en verde y commit en español.

### Fase 0 — Preparación (sin cambiar comportamiento)

| Paso | Entregable | Criterio de aceptación | Tam. |
|---|---|---|---|
| F0.1 | Respaldo y aislamiento de la base real | La base real está en `data/real/` con respaldo verificado (SHA-256); `npm start` usa la base demo | S |
| F0.2 | Respaldo diario y retención escalonada | Prueba: con un último respaldo de hace 25 h, arrancar crea uno nuevo; los `pre-*` no rotan | S |
| F0.3 | Purga aislada + token de UI | Prueba: `/api/operations` con `system.purgeTestData` → 404/denegado; MCP sin acceso; prueba de arquitectura de imports en verde | S |
| F0.4 | Orden del repositorio | Perfil del navegador fuera de `data/`; `docs/historico/`; auditorías versionadas; volcados eliminados | S |

### Fase 1 — Agenda semanal completa (con datos ficticios)

| Paso | Entregable | Criterio de aceptación | Tam. |
|---|---|---|---|
| F1.1 | Migración v22 (`week_*`, `day_adjustments`, `reality_entries`, `daily_checkins`, `action_log`) + migración de datos | Prueba sobre una copia de la base v21 real: la baseline existente se ve igual, con fechas; hash original conservado | M |
| F1.2 | `seed-demo.js` con 4 semanas | Base demo reproducible (misma semilla → mismos datos); contiene los 3 patrones sembrados | M |
| F1.3 | Contrato de demanda + adaptadores (metas, proyectos, tareas, hábitos, espacios, descanso) | Prueba: 1 proyecto de 4 h/semana + 3 tareas → el borrador suma esas horas, sin choques; lo que no cabe aparece en `unplaced` con motivo | L |
| F1.4 | Pipeline `buildWeekDraft` (anclajes, colocación, relleno) dom–sáb | Prueba: ningún minuto entre 6:00 y 23:00 queda sin bloque; trabajo L–V 7–16 y sueño 23–6 presentes; función pura (sin SQLite) | L |
| F1.5 | Bibliotecas calculables mínimas: `foods` (≈80), recetas con ingredientes (≈30), `exercises` con grupos musculares (≈40), `nutrition_rules`, 3 `training_templates` | Prueba: macros de receta = suma de ingredientes (±1 %); cada regla tiene `source` | L |
| F1.6 | Nutrición + entrenamiento coherentes | Prueba con meta recomposición: proteína diaria dentro del rango de la regla; mismo grupo muscular separado ≥ 48 h; 5 comidas al día; ninguna receta más de 3 veces; lista de compras ≤ presupuesto | L |
| F1.7 | Acciones con fecha: pagos, ahorro, fechas | Prueba: renta del día 5 aparece en su fecha; ahorro semanal "CETES $500" aparece el primer día hábil; cumpleaños con aviso previo | M |
| F1.8 | Semana de alivio + aprendizaje | Con la base demo, el borrador de la semana 5: (a) baja la carga y muestra las razones de la semana 3; (b) mueve el ejercicio de 06:30; (c) aplica 1.6× a "Mezcla" | M |
| F1.9 | `action_log` con origen + undo genérico + papelera | Prueba: crear → deshacer → la entidad vuelve al estado anterior; filtro por `INFERRED_*` funciona | M |
| F1.10 | Sesión nocturna (LLM y formulario) + ajustes para mañana | Prueba: "no fui al gym, me dolía la rodilla" → realidad `missed_with_reason` (origen `USER_REQUEST`), nota de salud `INFERRED_LLM` y `day_adjustment` PLANNED para mañana | M |
| F1.11 | Resumen matutino determinista + redacción LLM | Sin Ollama: plantilla con el plan del día ajustado; con Ollama: mismo contenido redactado (prueba: mismas cifras en ambas salidas) | S |
| F1.12 | Revisión conversacional del borrador + vista "Semana" | Prueba: "mueve la lectura del martes a las 21:00" → nueva versión del borrador; aprobar sella con hash; las 3 capas se ven por separado | L |
| F1.13 | Política de inferencias (7.3) | Prueba: un tipo deshecho 5 de 6 veces pasa a `MENTION_ONLY` | S |
| F1.14 | Semana de prueba completa (persona ficticia, sábado a sábado) | Checklist de R-01 a R-19 cumplido; informe de hallazgos para la **auditoría 2** | M |

### Fase 2 — Espacios personalizados y RAG

- Cada `kind` de `space-catalog.js` declara cómo genera demandas (curso → horas/semana, libro → lectura, mantenimiento del hogar → tarea con fecha, cita médica → anclaje).
- RAG de guías: indexar los `guide_doc_id` con el modelo de `embeddings` del router, para que el LLM explique el porqué del borrador.
- Eliminar los "registros de dominio" duplicados.

### Fase 3 — Datos reales

- Carga guiada por conversación: el LLM pregunta, la inteligencia determinista valida y la bitácora registra con origen `USER_REQUEST`.
- Decisión del propietario: empezar de cero o recuperar la base de `data/real/`.

### Fase 4 — Ecosistema

- Contrato de entrada versionado (`ecosystem-gateway`), con eventos convertidos en demandas.
- Después, cada app (Efecto Luna Music, Animation, Werewolf Academy).
- Sincronización y Android.

---

## 11. Riesgos de la reorientación y recomendaciones al equipo

| Riesgo | Mitigación |
|---|---|
| Reescribir el núcleo rompe lo que hoy funciona | F1.1 migra datos antes de reescribir; mantener la vista actual hasta que F1.12 la sustituya; pruebas de regresión sobre la baseline existente |
| Alcance de fase 1 muy grande | Respetar el orden; no empezar fase 2 hasta cerrar F1.14 |
| Reglas de salud incorrectas | Toda regla de `nutrition_rules`/`training_templates` lleva `source`; valores revisados por el propietario; el motor nunca baja de umbrales mínimos (p. ej. kcal mínimas configurables) |
| El LLM marca como "pedido" algo inferido | Validación en servidor (7.2), prueba de contrato y revisión nocturna filtrada |
| Volver a crecer en periferia | Regla de trabajo: ningún módulo nuevo sin un criterio de aceptación ligado a un requisito R-xx |

**Prácticas recomendadas:**
- Archivos de menos de ~400 líneas.
- Pruebas por función (no por fase) y que verifiquen requisitos R-xx, no textos del HTML.
- Nombres en un idioma por capa (código en inglés, textos de UI en español).
- Sin códigos de proceso (`P0-8`, `Anexo C`) en nombres de pruebas.
- Commit por paso de la sección 10, citando el R-xx correspondiente.

---

## 12. Qué revisará la auditoría 2

- Ciclo completo F1.14: el borrador reacciona a los patrones sembrados (alivio, horario aprendido, duración ajustada).
- Coherencia de las 3 capas: el plan aprobado se mantiene intacto (hash) y los ajustes y la realidad quedan trazables.
- Bitácora: proporción de inferencias conservadas/deshechas y comportamiento de la política.
- Calidad nutricional y de entrenamiento frente a las reglas cargadas.
- Tiempos: generar el borrador en menos de 2 s; sesión nocturna en menos de 3 minutos de interacción.
- Robustez sin Ollama.

---

## Anexo A · Requisitos y su origen

| Req. | Origen |
|---|---|
| R-01 | Respuesta 3 (domingo, borrador el sábado por la noche) |
| R-02, R-13 | Aclaración sobre "inteligencia determinista" y el modelo de IA como traductor |
| R-03 | Respuesta 4 (B preferente, A como opción) |
| R-04, R-14 | Aclaración sobre agenda inmutable/real y ajuste a mitad de semana (opción C propia) |
| R-05 a R-11 | Respuestas 1 y 8 |
| R-12 | Respuesta 1 (sesión nocturna) |
| R-15 a R-17 | Respuesta 2C y aclaración "Yo decido"; mixto con marca de inferido |
| R-18, R-19 | "Cero fricción"; la purga es acceso exclusivo del usuario |
| R-20 | Respuesta 5 + persona ficticia con 4 semanas |
| R-21 | Aclaración sobre bibliotecas de doble formato y RAG |
| R-22 | Respuesta 6 (personalizar espacios) |
| R-23 | Respuesta 7 (listo para el ecosistema) |
| R-24 | Respuesta 9B |
| R-25 | Respuestas I-11, I-12, I-13 |

## Anexo B · Evidencia de esta revisión

- Pruebas: `node --test` → 102 pass / 0 fail (12.8 s); `npm run check` → exit 0. Datos de prueba en carpeta temporal.
- Aplicación ejecutada en el puerto 4399 sobre una copia de la base. Borrador generado: 0 conflictos, sin bloques de metas ni proyectos.
- Base real: 103 tablas (26 con datos). Permisos de IA no guardados (se usan los de fábrica `auto_capture_with_undo`). Sin marca de producción. Huella SHA-256 de la base real idéntica antes y después.
- Archivos clave revisados:
  - planificación: `planning-engine.js`, `planning-services.js`, `multidomain-weekly-optimizer.js`, `saturday-review-orchestrator.js`, `weekly-execution-tracker.js`, `weekly-baseline-contract.js`, `weekly-context-assembler.js`;
  - IA y bitácora: `copilot-chat-service.js`, `copilot-proposal-bridge.js`, `nexus-mcp-server.js`, `ecosystem-hub-service.js`;
  - seguridad e interfaces: `security-policy-service.js`, `http-server.js`;
  - migraciones: v14, v18, v20 y v21;
  - bibliotecas: `recipe-contract.js`, `exercise-library-contract.js`, `goal-resource-contract.js`, `space-catalog.js`.
