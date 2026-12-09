# Auditoría final 01 — Nexus Lunar

- **Fecha:** 2026-12-09
- **Versión auditada:** commit `a601692` (rama `main`), versión `1.0.0-experimental`, esquema SQLite v21
- **Guía usada:** `VISION.md` (vigente) y `CLAUDE.md`. La carpeta `docs/` solo se revisó para detectar ideas antiguas que siguen vivas en el código.
- **Qué NO se tocó:** no se modificó código ni datos. Las pruebas corrieron con datos temporales y la app se abrió con una **copia** de tu base de datos en una carpeta temporal. Tu base real (`data/db/nexus-lunar.sqlite`) se verificó con su huella SHA-256 antes y después: **sin cambios**.

> Aviso: `.gitignore` incluye `docs/auditoria/`, así que **este archivo no quedará guardado en Git** salvo que cambies esa regla (ver pregunta I-12).

---

## Resumen en 6 líneas

1. Nexus hoy es un sistema **muy grande** (unas 30 000 líneas de servidor, 10 800 de interfaz, 103 tablas) y **técnicamente sólido**: las 102 pruebas pasan y protege bien tus datos frente a accesos externos.
2. **Sí existe un flujo de borrador semanal que funciona de principio a fin** (Ritual del Sábado → borrador → aprobar → semana sellada → marcar qué pasó). Lo usaste una vez.
3. Pero ese borrador **solo acomoda sueño, trabajo fijo, ejercicio que tú escribes a mano y comidas**. **No incluye tus metas, proyectos, tareas ni aprendizaje**, y **no aprende de la semana anterior**.
4. Hay **dos planificadores semanales distintos**: uno completo con tareas y proyectos que **la interfaz no usa**, y otro (el que ves) que no conoce tareas ni proyectos.
5. Gran parte del código sirve a ideas que `VISION.md` deja fuera (ecosistema, Android, voz, bus de apps, cola nocturna, 9 "espacios", inventario completo, benchmark de 22 modelos). De 103 tablas, **77 están vacías** en tu base real.
6. Riesgo principal: **la IA puede escribir directamente en tus datos por defecto** en las 11 áreas (con "deshacer"), lo que choca con "Yo decido". Y la **purga total** no pide frase de seguridad porque tu base no está marcada como "datos reales".

**Veredicto: parcialmente encaminado.** La base sirve; sobra mucho alrededor y falta conectar lo esencial.

---

## A. Qué es Nexus hoy

### En palabras simples

Nexus es una aplicación web local: un servidor en tu equipo (`http://127.0.0.1:4318`) que guarda todo en un archivo SQLite y se abre en una ventana del navegador (Vivaldi, Chromium, etc.) con el lanzador `iniciar_nexus_lunar.sh`. Opcionalmente se conecta a Ollama para el chat.

### Lo que puedes hacer hoy, de principio a fin

| Qué | Estado real | Notas |
|---|---|---|
| **Generar un borrador semanal** (pestaña *Agenda Semanal → Ritual del Sábado*) | **Funciona completo** | Pones fecha de inicio, presupuesto de despensa y ejercicios (días con números `0=Dom..6=Sáb` y hora decimal `18.5`). Nexus calcula bloques de sueño, trabajo fijo, ejercicio y un menú con lista de compras y costo. |
| **Aprobar y sellar la semana** | **Funciona completo** | Casilla de confirmación + botón. Se guarda una copia inmutable con huella SHA-256. Tienes una semana sellada (inicia 2026-12-14). |
| **Marcar qué pasó en cada bloque** | **Funciona completo** | Estados: completado, parcial, pospuesto, interrumpido, etc., con motivo. Lo usaste ("Aún no entro, hasta el 16"). |
| **Reprogramar un bloque sin tocar el plan original** | **Funciona** | Se registra aparte como "reprogramación autorizada". |
| **Perfil personal** (peso, estatura, empleo, ingresos, compromisos de pago) | **Funciona** | Vive en `specialized_spaces_profile`. Lo tienes lleno. |
| **Metas, proyectos, tareas** (CRUD) | **Funciona, pero desconectado** | Puedes crearlas, pero el borrador que ves **no las usa**. Tienes 1 meta ("Bajar de peso"), 0 proyectos, 0 tareas. |
| **Finanzas** (cuentas, movimientos, compromisos) | **Funciona básico** | 1 cuenta, 1 movimiento. Alimenta poco al borrador (solo compromisos de pago como checklist). |
| **Chat / Asistente** (Alt+C) | **Funciona con Ollama; muy pobre sin él** | Con Ollama responde bien. Sin Ollama contesta casi siempre el mismo "Pulso local: Perfil activo (90 kg)…" sin importar lo que preguntes (visto en tu historial). Lo que conversas **no se convierte en datos**: le dijiste "avanzar proyectos y bajar de peso" y no se creó ningún proyecto. |
| **Bóveda de tickets** (subir comprobantes PDF/imagen) | **Funciona** | Tu único registro de memoria es un comprobante. |
| **Respaldos** (botón *Respaldar*, cifrado opcional, restauración) | **Funciona** | Solo manuales o antes de migrar/purgar/restaurar. Ninguno automático. |
| **Fechas importantes / calendario mensual** | **Funciona** | Tienes 1 (tu cumpleaños). |
| **Dashboards, heatmaps, "Revisión de la mañana", "Cola nocturna"** | **En pantalla, sin datos** | Muestran ceros o "sin datos" porque no hay hábitos, ejecuciones ni tareas. |
| **Espacios Aprendizaje, Creativo, Hogar y Docs, Trabajo, Vida y Ocio** | **Formularios genéricos** | Guardan elementos sueltos; **no alimentan el borrador**. Todos vacíos. |
| **Hábitos y rutinas** | **Existe en código, sin uso** | 0 hábitos. Solo el planificador que la interfaz no usa los considera. |
| **Sincronización Android, bus de apps externas, voz (TTS), servidor MCP para otros clientes** | **Solo código/API** | Fuera de alcance según `VISION.md` §8. |

### Lo que hay detrás (para dimensionar)

- **Servidor:** ~30 000 líneas en `src/`, 142 rutas HTTP, 327 operaciones internas, 41 herramientas para la IA (MCP).
- **Interfaz:** ~10 800 líneas en `public/`, 13 vistas.
- **Base de datos:** 103 tablas, 21 migraciones. **Con datos: 26 tablas. Vacías: 77.**
- **Tus datos reales hoy:** 1 meta, 1 perfil, 1 semana sellada con 4 registros de ejecución, 1 cuenta, 1 movimiento, 1 fecha, 1 comprobante, 40 mensajes de chat, 27 productos y 15 recetas de la biblioteca semilla.

---

## B. ¿Va bien encaminado?

### Veredicto: **parcialmente encaminado**

### Lo que sí está bien orientado

- **La pieza central existe y funciona:** generar → revisar → aprobar → sellar → registrar lo que pasó. Es exactamente el esqueleto de `VISION.md` §3 (pasos 2, 3 y 4).
- **"Yo decido" en el sellado:** el borrador no se sella sin tu casilla de confirmación; la IA tiene prohibido aprobarlo (hay prueba de ello).
- **"El plan aprobado se conserva tal cual; los cambios se registran aparte":** implementado (baseline inmutable + revisiones separadas).
- **"No registrar no significa que no ocurrió":** implementado (estado "Sin confirmar", cálculo de cumplimiento que no cuenta lo no registrado como fallo).
- **Funciona sin IA ni Internet:** el borrador es 100 % determinista (código, no IA).
- **Local-first y seguridad:** solo escucha en tu equipo, bloquea páginas externas, respaldos verificables.

### Lo que lo aleja de `VISION.md` §3

1. **El borrador no conoce tus metas, proyectos ni tareas.** `VISION.md` §3.1 dice que Nexus debe conocer "metas, objetivos y proyectos". El optimizador que usa la interfaz (`src/application/planning/multidomain-weekly-optimizer.js`) solo agenda: sueño, trabajo fijo, compromisos, ejercicio pedido a mano, comidas, trabajo freelance y horas de una meta **solo si** esa meta tiene "horas por semana" configuradas. No lee `personal_projects` ni `personal_tasks`. Tu meta "Bajar de peso" no generó ningún bloque.
2. **Hay otro planificador que sí usa tareas, proyectos, hábitos y rutinas** (`src/application/planning/planning-engine.js` + `planning-services.js`, tablas `plans`, `plan_versions`, `planning_proposals`), con versiones y fechas reales. **La interfaz no lo usa** (solo es accesible por CLI o `/api/operations`). Sus tablas están vacías en tu base. Es la duplicación más costosa del proyecto.
3. **No aprende (paso 5 de §3).** El Ritual del Sábado calcula el resumen de la semana anterior (`closeWeekAndAnalyze`), pero **no se lo pasa** al generador (`saturday-review-orchestrator.js`, líneas 44-55). El siguiente borrador sale igual aunque hayas fallado todos los bloques. El "aprendizaje de horarios productivos" existe, pero solo se muestra, no influye.
4. **No estima tiempos (capacidad 4).** No hay "cuánto me falta para terminar X". Las sesiones de trabajo acumulan duración real, pero nada lo usa para proponer.
5. **Todavía te pide investigar/calcular** (contra la prueba de éxito de §3): tienes que escribir días de ejercicio como números, horas como decimales y un presupuesto; el menú repite casi la misma comida diario y gasta el 44 % del presupuesto en salmón (1.26 kg). En el chat se ve que tu realidad era 100–150 pesos para dos días.
6. **El esfuerzo se fue a lo periférico.** Gran parte del trabajo de las fases 1-8 fue IA agéntica, MCP, benchmark de 22 modelos, router de 4 modelos, Android, voz, bóveda, cola nocturna, purga, 9 espacios y dashboards. Casi nada de eso acerca el borrador semanal.

### Por qué "parcialmente" y no "mal orientado"

Porque la columna vertebral (perfil → borrador → aprobación → plan sellado → registro de lo real) existe, está probada y la usaste. El problema no es la dirección del núcleo, sino que **le falta conectarse con metas/proyectos/tareas y con el aprendizaje**, y que **está rodeado de mucho código que no sirve a la meta** y que dificulta avanzar.

---

## C. Capacidades (`VISION.md` §4)

| # | Capacidad | Estado | Evidencia | Comentario |
|---|---|---|---|---|
| 1 | **Recordar** | Parcial | `application/memory/memory-service.js`, `memory-context-service.js`, búsqueda global (`/api/search`), bóveda en `ecosystem-hub-service.js` | Hay dónde guardar y buscar, pero casi nada se guarda solo. El chat no convierte lo que dices en recuerdos ni decisiones. Tienes 1 registro (un comprobante). |
| 2 | **Metas → proyectos → tareas** | Parcial | `application/personal/goal-service.js`, `project-service.js`, `task-service.js`, `goal-feasibility-evaluator.js`, vista `growth-view.js` | CRUD y evaluador de factibilidad funcionan. **No llegan al borrador** que ves. Sin "siguiente paso" por proyecto. |
| 3 | **Agenda y compromisos** | Parcial | `application/time/time-services.js` (eventos, compromisos, disponibilidad), empleos en `domain/personal/personal-profile-contract.js`, `hardConflicts` del optimizador | Fijo vs flexible existe y detecta choques. Pero hay **dos lugares** para lo fijo (perfil/empleos y calendario) y el plan usa "día de la semana" en lugar de fechas reales. |
| 4 | **Estimar** | Pendiente | Solo piezas: `work_sessions` acumulan duración real (`execution-services.js`), `productivity-learner.js` por franja horaria, duración por defecto 45 min en `planning-engine.js` | Nada calcula "cuánto falta" ni corrige estimaciones con datos reales. |
| 5 | **Generar el borrador semanal** | Parcial | `multidomain-weekly-optimizer.js` → `saturday-review-orchestrator.js` → `plan-view.js`; baseline en `domain/planning/weekly-baseline-contract.js` | Funciona de punta a punta, pero solo con sueño, trabajo, comida y ejercicio manual. Duplicado con `planning-engine.js` (no usado por la UI). |
| 6 | **Registrar la realidad** | Parcial (bien encaminado) | `weekly-execution-tracker.js`, tabla `specialized_baseline_executions`, revisiones en `specialized_baseline_revisions` | Estados y motivos por bloque funcionan. Falta registro "en 1 clic" desde *Hoy* y registrar lo no planeado. |
| 7 | **Áreas de vida** | Parcial | Comida: `recipe-nutrition-service.js`, `pantry-planner-service.js`, `clinical-nutrition-filter.js`; ejercicio: `exercise-library-contract.js`; finanzas: `finance-services.js`; espacios: `structured-spaces-service.js` | Comida y ejercicio sí alimentan el borrador (con poca calidad: menú repetitivo, sin déficit para bajar de peso). Aprendizaje y proyectos creativos **no** alimentan nada. Finanzas, solo como checklist de pagos. |
| 8 | **Asistencia con IA** | Implementado (de más) | `integration/ai/copilot-chat-service.js`, `ollama-runtime-service.js`, `ollama-process-manager.js`, `integration/mcp/nexus-mcp-server.js` | Muy desarrollado. Pero escribe directo por defecto (ver E-1), y sin Ollama el chat es casi inútil. "Apoyo, no requisito" se cumple en el borrador, no en la conversación. |

---

## D. Lo que sobra o estorba

Recomendación: **conservar**, **simplificar** o **eliminar** (eliminar = quitar del código; queda en el historial de Git por si lo quieres recuperar).

| Elemento | Dónde | Por qué estorba | Recomendación |
|---|---|---|---|
| **Dos planificadores semanales** | A: `planning-engine.js` (886 líneas) + `planning-services.js` (748) + tablas `plans`, `plan_versions`, `plan_items`, `planning_proposals`, `planning_conflicts`, `daily_reviews`. B: `multidomain-weekly-optimizer.js` + `saturday-review-orchestrator.js` + tablas `specialized_*` | Dos formas de hacer lo mismo; cada mejora habría que hacerla doble. La UI solo usa B; A tiene lo que le falta a B (tareas, proyectos, hábitos, fechas reales). | **Simplificar a uno** (ver pregunta I-1). |
| **Tablas heredadas duplicadas** | `records`, `tasks`, `projects`, `events`, `habits`, `habit_entries`, `routines`, `routine_steps`, `routine_runs`, `routine_step_entries`, `routine_step_effects` | Copias antiguas de `memory_records`, `personal_tasks`, `personal_projects`, `calendar_events`, `nl_habits`, `nl_routines`. Vacías. Confunden y se incluyen en purga, pruebas y migraciones. | **Eliminar** (con respaldo y una migración nueva). |
| **Hub de ecosistema** | `application/system/ecosystem-hub-service.js` (1 600 líneas) | Mezcla en un archivo: bus de apps externas, paquete de sincronización Android, permisos de IA, cola nocturna, bóveda de tickets, modo producción y purga. Difícil de entender y de probar. | **Simplificar**: dejar bóveda y permisos en archivos propios; quitar lo de ecosistema. |
| **Sincronización Android, bus de apps, contrato CIO, voz TTS** | `sync-bundle-service.js`, `integration/cio/`, `integration/voice/`, `public/js/voice-bridge.js`, rutas de sync | `VISION.md` §8: fuera de alcance. Viene de `docs/referencias/arquitectura_ecosistema/` y `specs_futuras/08_NL-08_Android…`. | **Eliminar** (o congelar si prefieres; pregunta I-7). |
| **IA agéntica que escribe** | 15 herramientas `AGENTIC_WRITE` en `nexus-mcp-server.js`; permisos por defecto en `ecosystem-hub-service.js:37` | Contradice "Nexus propone, no aplica". Vino del modelo "Automático autorizado" de `GUIA_MAESTRA` §8, que `VISION.md` ya no recoge. | **Simplificar**: que la IA genere propuestas que tú apruebas. |
| **Gestión de modelos: benchmark de 22 modelos, router de 4 modelos, control de VRAM, cola nocturna** | `scripts/benchmark-models.js` (1 247 líneas), `ollama-process-manager.js`, `data/benchmarks/`, `docs/benchmark-14-models-report.md` | Infraestructura de IA pesada para una capacidad que es la #8 en importancia. | **Simplificar** a un modelo configurable + encender/apagar. Mover el benchmark fuera del proyecto. |
| **9 "espacios de vida"** | `structured-spaces-service.js`, `extended-space-view.js`, `spaces-view.js`, tablas `space_items`, `space_events`, `space_entity_links` | Formularios genéricos que no alimentan el borrador. Más menú, más mantenimiento. | **Simplificar**: ocultar hasta que alimenten el borrador (pregunta I-6). |
| **Inventario completo** (compras, pagos, consumos, ciclos de reposición) | `inventory-services.js` (628), `domain/inventory/replenishment.js` (241), 9 tablas | Todo vacío. El borrador usa un planificador de despensa más simple aparte. | **Simplificar**: dejar solo "qué tengo en despensa" para la lista de compras. |
| **Dashboards y heatmaps** | `dashboard-view.js` (1 001), `charts-svg.js`, `dashboard-aggregator-service.js` (544) | Muestran ceros. Tienen sentido después de semanas de uso. | **Simplificar**: dejar *Hoy* y posponer gráficas. |
| **Adaptación y proactividad** | `adaptation-services.js` (595), `proactive-readiness-service.js` (506), tablas `adaptation_*`, `proactive_interventions` | Tres mecanismos de "sugerencias" que no se conectan al borrador. | **Simplificar** en uno que sí ajuste el siguiente borrador (paso H-8). |
| **Cuatro entradas al mismo núcleo** | HTTP (`http-server.js`, 1 153), CLI (`nexus-cli.js`), MCP (`mcp-stdio.js` + servidor 1 344), `/api/operations` genérico | Cada función nueva debe cablearse en varios lugares. | **Conservar** HTTP y el registro de operaciones; **simplificar** CLI y MCP a lo mínimo. |
| **Núcleo de operaciones, auditoría, transacciones, migraciones, respaldos** | `src/core/*`, `infrastructure/persistence/*` | Bien hecho y probado. Algo pesado, pero protege tus datos. | **Conservar.** |
| **Guardia de crisis** | `src/shared/crisis-guard.js` | Pequeña y útil para un asistente de vida. | **Conservar.** |
| **Bóveda de tickets** | en `ecosystem-hub-service.js` | Sirve a "Recordar" y la usaste. | **Conservar**, en su propio archivo. |
| **Volcados de código en `docs/auditoria/`** | `01_…`, `02_…`, `03_…` (1.7 MB, ~42 000 líneas) + `scripts/export-audit-bundles.js` | Copias de código para auditorías externas; quedan viejas enseguida. | **Eliminar** (regenerables con el script si hace falta). |
| **Perfil del navegador dentro de `data/`** | `data/app-window-profile/` (≈288 MB) | Mezcla un perfil de Vivaldi/Chromium con tus datos personales; infla cualquier copia de `data/`. | **Conservar pero mover** a `~/.config/nexus-lunar/`. |
| **`SPECS.md` en la raíz** | `SPECS.md` | Especificación antigua (ciclo sábado/domingo, dominios). Compite con `VISION.md`. | **Mover** a la carpeta histórica. |
| **Pruebas por "fase" y "anexo"** | `test/phase*.test.js` | Organizadas por historia del desarrollo, no por función. Difícil saber qué cubre qué. | **Simplificar** al reorganizar (sin perder casos). |

### Ideas antiguas de `docs/` que siguen vivas en el código y ya no encajan con `VISION.md`

- **Autonomía "automático autorizado" de la IA** (`GUIA_MAESTRA` §8) → permisos `auto_capture_with_undo` por defecto.
- **Ecosistema, Integration Hub, Android, Telegram, sincronización** (`GUIA_MAESTRA` §6-7, `specs_futuras/08`) → `ecosystem-hub-service.js`, `sync-bundle-service.js`, `cio-contract.js`.
- **Inteligencia Central con cola, carga/descarga de modelos y gestión de VRAM** (`GUIA_MAESTRA` §5) → cola nocturna, router de modelos, control de VRAM, benchmark.
- **Ciclo fijo Sábado/Domingo con preparación dominical** (`SPECS.md`, `v1_docs/05`) → nombres "Ritual del Sábado", "Preparación Dominical". No es incorrecto, pero `VISION.md` no fija días; es una decisión tuya (pregunta I-3).
- **Mapa de muchos dominios** (`SPECS.md` §2, `v1_docs/02`) → 13 módulos, 103 tablas.

---

## E. Errores y riesgos

| # | Severidad | Problema | Ubicación | Por qué importa |
|---|---|---|---|---|
| E-1 | **Alta** | **La IA escribe en tus datos por defecto.** Las 11 áreas vienen en `auto_capture_with_undo`. Tu base no tiene permisos guardados, así que se aplican los de fábrica. Con Ollama activo, el chat puede crear tareas, movimientos, registros, etc. sin pedirte aprobación (solo con "deshacer" después). | `src/application/system/ecosystem-hub-service.js:37-49`, `src/integration/mcp/nexus-mcp-server.js:765-768` | Viola el principio confirmado "Yo decido… nada se aplica sin mi aprobación" y la regla de `CLAUDE.md`. |
| E-2 | **Alta** | **La purga total no exige frase de seguridad en tu base real.** La frase "BORRAR DATOS REALES" solo se pide si marcaste "inicio de datos reales"; tu base no lo tiene marcado. Basta una casilla y un clic. Además borra la bitácora de auditoría (`audit_records`, `system_events`) y los archivos de la bóveda. | `ecosystem-hub-service.js:1488-1560`, `public/js/views/system-view.js:676-1011` | Riesgo de perder datos personales. Mitigado por el respaldo previo automático, pero los respaldos rotan (se conservan 10). |
| E-3 | **Media** | **Respaldos solo manuales** (o antes de migrar/purgar/restaurar), en el mismo disco, retención de 10. Último respaldo: 2026-12-09 05:21. | `src/infrastructure/persistence/backup-service.js:141` | Si el disco falla o se te olvida respaldar, pierdes todo. |
| E-4 | **Media** | **El borrador no usa la semana anterior.** Se calcula el resumen pero no se pasa al generador. | `src/application/planning/saturday-review-orchestrator.js:29-55` | Rompe el paso 5 de `VISION.md` §3: el plan nunca se vuelve más realista. |
| E-5 | **Media** | **El plan usa "día de la semana" (0-6), no fechas.** El formulario propone por defecto iniciar en **domingo** (13/12) mientras la semana sellada empieza en **lunes** (14/12) y la vista dice "inicio: Lunes". | `plan-view.js:64-74, 411`; bloques con `dayOfWeek` en `multidomain-weekly-optimizer.js` | Confusión sobre a qué día real corresponde cada bloque; errores al cruzar con calendario y fechas importantes. |
| E-6 | **Media** | **Meta de bajar de peso sin efecto real.** La meta tiene `weeklyTargetDelta: 0`, así que no hay déficit calórico; al agregar ejercicio, el objetivo de calorías **sube** (2 033 → 2 213 kcal). | `multidomain-weekly-optimizer.js:85-92`, datos de la meta | El borrador puede trabajar en contra de tu meta sin avisarte. |
| E-7 | **Media** | **Menú poco realista.** Repite casi las mismas 3 recetas los 7 días y no considera variedad ni costo por receta (1.26 kg de salmón = $478 de $1 075). | `recipe-nutrition-service.js` (`findDailyMealPlanCandidates`), `pantry-planner-service.js` | Te obliga a rehacer el menú a mano: lo contrario de la meta. |
| E-8 | **Media** | **El chat sin Ollama responde casi siempre lo mismo** ("Pulso local: Perfil activo (90 kg)…"), y lo que dices en el chat no se guarda como datos estructurados. | `src/integration/ai/copilot-chat-service.js` (ruta determinista) | Experiencia frustrante (se ve en tu historial: 6 saludos con la misma respuesta). |
| E-9 | **Baja** | **59 `catch {}` silenciosos** que ocultan errores. | varios en `src/` (p. ej. `ecosystem-hub-service.js:136`) | Si algo falla al leer configuración, se usan valores por defecto sin avisar (así ocurre con E-1). |
| E-10 | **Baja** | **La API local no pide contraseña ni token.** Cualquier programa en tu equipo puede leer y escribir todo. Sí bloquea accesos desde otras páginas web y desde fuera del equipo. | `src/interfaces/http/http-server.js` | Aceptable para uso personal de un solo usuario. Tenerlo en cuenta antes de Android. |
| E-11 | **Baja** | **Zona horaria por defecto `UTC`** en `createConfig`; el arranque normal usa la del sistema, pero herramientas que creen el núcleo sin indicarla usarán UTC. | `src/config.js:17` | Fechas corridas por 6 horas en scripts o herramientas nuevas. |
| E-12 | **Baja** | **`CLAUDE.md` menciona `docs/historico/`, que no existe**; los documentos viejos están en `docs/referencias/`. | `CLAUDE.md` §1 | Instrucciones confusas para futuras sesiones. |
| E-13 | **Baja** | **Este reporte y las auditorías no se versionan** porque `docs/auditoria/` está en `.gitignore`. | `.gitignore` | Podrías perder el historial de decisiones. |

**Lo que está bien en seguridad y datos (para ser justo):** solo escucha en `127.0.0.1`; rechaza Host/Origin externos y peticiones de otros sitios; protección CSRF en todas las rutas que escriben; ninguna ruta GET escribe; CSP estricta en la interfaz; migraciones con respaldo previo; restauración con verificación SHA-256; respaldos cifrables con AES-256-GCM; los datos marcados como sensibles no se envían a la IA. No hay datos personales ni secretos en Git.

---

## F. Calidad de código y pruebas

### Resultados de las pruebas (ejecutadas hoy)

```
npm run check   → exit 0 (sin errores de sintaxis)
node --test     → tests 102 · pass 102 · fail 0 · skipped 0 · duración 12.8 s
```

Corridas con `NEXUS_LUNAR_DATA_DIR` y `NEXUS_LUNAR_BACKUP_DIR` apuntando a una carpeta temporal. La app se abrió en el puerto 4399 con una copia de la base: arrancó sin errores ("Nexus Lunar 1.0.0-experimental activo… esquema v21… Modo: Local / Offline determinista") y generó un borrador correctamente.

### Explicado sin tecnicismos

- **Organización: buena en la intención, excesiva en la práctica.** El código está separado en capas (reglas puras, servicios, base de datos, interfaces) y hay una prueba que vigila que no se mezclen. Eso es muy bueno. El problema es el **tamaño**: muchas piezas para pocas funciones reales. Es como una casa con 100 habitaciones donde se usan 10.
- **Duplicación: alta en lo importante.** Dos planificadores, dos lugares para tareas/proyectos/hábitos (tablas viejas y nuevas), dos sitios para horarios fijos (perfil y calendario), tres mecanismos de sugerencias. Cada duplicado multiplica el trabajo de cualquier cambio.
- **Archivos demasiado grandes:** `ecosystem-hub-service.js` (1 600 líneas), `nexus-mcp-server.js` (1 344), `http-server.js` (1 153), `copilot-chat-service.js` (1 145), `system-view.js` (1 073), `dashboard-view.js` (1 001). Un archivo de más de ~400 líneas suele indicar que hace demasiadas cosas.
- **Claridad: mezcla de idiomas y códigos internos.** Nombres en inglés y español, y códigos de proceso (`NL-SEC-HTTP-001`, `P0-8`, `Anexo C`, `Gepeto`, `M-9`) que solo tienen sentido para quien leyó auditorías anteriores.
- **Pruebas: verifican comportamiento real, en general.** Crean una base SQLite real en una carpeta temporal, ejecutan operaciones y revisan lo guardado. Es el tipo de prueba correcto. Debilidades:
  - Están organizadas por **fase de desarrollo**, no por función ("Phase 6 · 2 — Anexo B…"). Es difícil saber qué prueba cubre el borrador semanal.
  - Algunas revisan **texto del HTML/CSS** (que exista cierta clase o palabra), lo que se rompe al rediseñar sin que haya un error real.
  - **No hay ninguna prueba que diga "mis proyectos aparecen en el borrador"**, porque no ocurre. Las pruebas confirman que el código hace lo que hace, no que haga lo que pide `VISION.md`.
  - No hay pruebas de la interfaz en navegador (clics reales).
- **Dependencias: mínimas y sanas.** Solo `exceljs` (opcional). Todo lo demás es Node.js nativo.

---

## G. Interfaz

### Lo que vi (app abierta con copia de tus datos, ventana de 800×600)

- **Estructura:** barra lateral con 3 secciones principales (*Inicio*, *Metas y Hábitos*, *Agenda Semanal*), 9 "Espacios de vida" (*Finanzas, Salud Física, Nutrición, Salud Mental, Aprendizaje, Creativo, Hogar y Docs, Trabajo, Vida y Ocio*) y *Ajustes*. Arriba: buscador global, indicador "Núcleo local listo", interruptor de Ollama, *Respaldar*, *Asistente*, atajos y actualizar.
- **Estilo:** oscuro con acentos violeta/morado, tarjetas con borde suave. **Cumple** la paleta de `VISION.md` §7 (sin rosa dominante).
- **Teclado:** atajos `Alt+1…7`, `Alt+C` para el asistente, `/` para buscar. **Bien.**
- **Inicio:** "Hoy · 2026-12-09", "0 tarea(s) abierta(s)", tarjetas "Revisión de la Mañana (0)", "Ritual Nocturno y Checklist", "Bandeja de entrada rápida". Casi todo vacío o en cero.
- **Agenda Semanal → Semana Activa:** "Semana Sellada (Inmutable)", identificador técnico `baseline-2026-12-14-305922b9`, "Cumplimiento real: Sin datos", y 7 tarjetas de día con meta calórica, 3 recetas y bloques. Cada bloque lleva 9 botones de estado.
- **Ritual del Sábado:** formulario con "Días (0=Dom..6=Sáb)" y "Hora (ej. 18.5 = 18:30)". El resultado muestra categorías en inglés (`sleep`, `exercise`, `work_fixed`), "HARD CONFLICTS: 0" y un "Briefing Determinista (Markdown)".
- **Metas y Hábitos:** 4 pestañas, 4 contadores en cero, "Aprendizaje de Horarios Productivos: se requieren ≥3 registros (1/3)".

### Comparación con `VISION.md` §7

| Criterio | Estado | Comentario |
|---|---|---|
| Sentirse como **asistente**, no panel administrativo | **No cumple** | Domina el lenguaje de sistema: "baseline", "hard conflicts", "determinista", "LOCAL-FIRST CORE", identificadores, números de día, horas decimales, contadores en cero. Un asistente diría: "Esta es tu semana propuesta. ¿La revisamos?". |
| Premium, sobrio, moderno, nocturno, violeta sin rosa | **Cumple** | Buena base visual. |
| Escritorio Kubuntu como experiencia principal | **Cumple** | Ventana tipo app con el lanzador `.desktop`. |
| Baja fricción | **Parcial** | Demasiadas pestañas y secciones; el borrador exige datos en formato técnico. |

### Capturas que me ayudarían (de tu ventana normal, a tamaño completo)

1. *Inicio* completo (desplazando hasta abajo).
2. *Agenda Semanal → Semana Activa*, con un día abierto y los botones de estado visibles.
3. *Agenda Semanal → Ritual del Sábado*, antes y después de pulsar "Generar Borrador".
4. *Metas y Hábitos → Registrar / Actualizar* (formulario de meta y de proyecto).
5. El *Asistente* abierto (Alt+C) con una conversación con Ollama encendido.
6. *Ajustes*, pestañas de IA/permisos y de respaldos.
7. Uno de los espacios genéricos (p. ej. *Aprendizaje*).
8. La barra lateral colapsada.

---

## H. Camino al primer borrador semanal útil

Supuesto: decides conservar el flujo del Sábado como base (I-1, opción A). Si eliges otra opción, el orden se mantiene y cambian los archivos.

| # | Paso | Criterio de aceptación verificable | Tamaño |
|---|---|---|---|
| 1 | **Proteger tus datos antes de tocar nada:** IA en "solo proponer" por defecto, frase obligatoria para la purga siempre, respaldo automático al arrancar si el último tiene más de 24 h. | Prueba: base nueva + herramienta de escritura de IA → crea una **propuesta**, no un registro. Purga sin frase → rechazada. Arrancar con respaldo viejo → aparece uno nuevo en `backups/`. | S |
| 2 | **Un solo planificador:** portar al optimizador del Sábado lo útil del otro (tareas, proyectos, hábitos) y retirar el que sobra con sus tablas (con respaldo). | Solo queda una forma de generar el borrador; `npm test` en verde; la pantalla funciona igual que hoy. | M |
| 3 | **"Mi semana tipo":** un formulario único con horario de sueño, trabajo (días y horas), compromisos fijos, presupuesto semanal y horas por semana para cada meta/proyecto. | Se guarda en SQLite, se puede editar, y el borrador lo usa sin volver a preguntarlo. *Readiness* dice "completo" con esos datos. | M |
| 4 | **Metas, proyectos y tareas dentro del borrador.** | Con 1 proyecto de 5 h/semana y 2 tareas de 1 h: el borrador tiene bloques que suman eso, sin choques; lo que no cabe aparece en "No cupo" con el motivo. | M |
| 5 | **Fechas reales y semana consistente** (lunes a domingo, o lo que decidas en I-3). | Cada bloque muestra fecha (p. ej. "lun 14 dic"); el formulario propone por defecto el próximo inicio de semana correcto. | S |
| 6 | **Revisar antes de aprobar:** mover, quitar o acortar bloques del borrador; luego sellar. Lenguaje de asistente, sin códigos. | Editar un bloque → sellar → la semana sellada refleja el cambio y el borrador original queda guardado. Ningún texto de la vista muestra `baseline-…`, `sleep` ni `HARD CONFLICTS`. | M |
| 7 | **Registro diario en 1 clic desde *Hoy*:** "¿Lo hiciste?" Sí / No / Parcial por bloque. | Desde *Inicio* marcas un bloque y queda en la ejecución de la semana sellada. | S |
| 8 | **Cerrar el ciclo:** el resumen de la semana anterior ajusta el siguiente borrador (duración real vs planeada; bloques que fallan repetidamente se mueven o se reducen, con explicación). | Prueba: semana 1 con ejercicio a las 6:30 fallado 4 de 5 veces → el borrador 2 propone otro horario o te pregunta, y dice por qué. | M |
| 9 | **Comida realista:** respetar presupuesto, variedad (máx. 2-3 repeticiones por receta) y déficit si la meta es bajar de peso. | Con presupuesto de $500: lista ≤ $500; ninguna receta más de 3 veces; con meta de bajar de peso, objetivo calórico menor que el gasto estimado. | M |
| 10 | **Semana de prueba real** (la prueba de éxito de `VISION.md`). | Usas Nexus una semana; anotas cuántas veces tuviste que investigar o calcular algo fuera de Nexus. Objetivo: 0-2. | S |

Los pasos 1, 5 y 7 son chicos y se pueden hacer primero si quieres ver avance rápido. Los pasos 2 a 4 son el corazón.

---

## I. Preguntas para ti

Cada pregunta tiene opciones; la marcada con ★ es mi recomendación.

### Decisiones de producto

**I-1. ¿Qué planificador conservamos?**
- A ★ El del Ritual del Sábado (el que usas), y le agregamos tareas, proyectos y hábitos del otro.
- B El motor determinista (tiene tareas, versiones y fechas reales), y le agregamos comida y ejercicio.
- C Escribir uno nuevo, pequeño y simple, aprovechando piezas de ambos.

**I-2. ¿Qué puede hacer la IA con tus datos?** (principio "Yo decido")
- A ★ Solo proponer: todo cambio requiere tu clic.
- B Capturar sola solo en la Bandeja de entrada (Inbox), con deshacer; el resto, propuestas.
- C Dejarlo como está (escribe sola en todas las áreas, con deshacer).

**I-3. ¿Cómo es tu semana?**
- A ★ Lunes a domingo; el borrador se prepara el sábado o domingo.
- B Domingo a sábado; se prepara el sábado.
- C Otro día (dime cuál).

**I-4. Flujo mínimo del borrador** (`VISION.md` §9, pregunta 1)
- A ★ Una vez por semana: generar → revisar y ajustar bloques → aprobar. A diario: marcar hecho / no hecho desde *Hoy*.
- B Igual que A, pero la revisión se hace conversando con el asistente.
- C Solo generar y aprobar; sin registro diario por ahora.

**I-5. Datos mínimos que estás dispuesto a dar** (`VISION.md` §9, pregunta 2)
- A ★ Sueño, trabajo y compromisos fijos, 1 a 3 metas con horas por semana, y los proyectos activos con su siguiente tarea.
- B Lo de A + comida (presupuesto y preferencias) y ejercicio deseado.
- C Lo de B + finanzas (ingresos, pagos, presupuesto mensual).

**I-6. ¿Qué hacemos con los 5 espacios genéricos** (Aprendizaje, Creativo, Hogar y Docs, Trabajo, Vida y Ocio)?
- A ★ Ocultarlos hasta que alimenten el borrador (por ejemplo, aprendizaje como "horas por semana" de una meta).
- B Eliminarlos.
- C Dejarlos como están.

**I-7. Funciones fuera de alcance** (sincronización Android, bus de apps, voz, cola nocturna, benchmark de modelos) (`VISION.md` §9, pregunta 3)
- A ★ Eliminarlas del código (quedan en el historial de Git).
- B Congelarlas: ocultas en la interfaz, el código se queda.
- C Conservarlas.

**I-8. Comida en el borrador**
- A ★ Sí: menú y lista de compras, con presupuesto real y variedad (paso H-9).
- B Solo bloques de "comer" a sus horas, sin menú, por ahora.
- C Fuera del primer borrador.

**I-9. ¿Cuántos modelos de IA gestionamos?**
- A ★ Uno configurable + encender/apagar Ollama.
- B Mantener el router de 4 modelos y el control de VRAM.

### Principios "heredados" de `VISION.md` §6 que afectan el código

**I-10.** Para cada uno: **confirmar**, **cambiar** o **quitar**.

| Principio heredado | Qué implica en el código hoy | Opciones |
|---|---|---|
| Local-first | Todo en SQLite local; Ollama local. | A ★ Confirmar. B Permitir IA en la nube como opción. |
| Lo esencial funciona sin IA ni Internet | El borrador es determinista ✓; el chat sin IA es casi inútil. | A ★ Confirmar, y ocultar el chat cuando Ollama esté apagado. B Confirmar y mejorar el chat sin IA. |
| Distinguir pasado / planeado / supuesto / inferido | Estados "UNKNOWN" vs 0, revisiones aparte ✓. | A ★ Confirmar. B Relajar (más simple). |
| El plan aprobado se conserva tal cual | Baseline inmutable con huella SHA-256 ✓. | A Confirmar como está. B ★ Confirmar, pero simplificar (copia aprobada sin criptografía visible). |
| No registrar ≠ no ocurrió | Estado "Sin confirmar" ✓. | A ★ Confirmar. |
| Acciones sensibles con confirmación explícita | Sellado ✓; purga sin frase ✗; IA escribe sola ✗. | A ★ Confirmar y corregir purga e IA (paso H-1). |

### Orden y mantenimiento

**I-11. Respaldos**
- A ★ Automático diario + recordatorio semanal para copiar a USB u otro disco.
- B Solo manual, como hoy.

**I-12. Documentación**
- A ★ Mover `docs/referencias/` y `SPECS.md` a `docs/historico/` (como dice `CLAUDE.md`), borrar los volcados de código de `docs/auditoria/` y **versionar** este reporte en Git.
- B Actualizar `CLAUDE.md` para que apunte a `docs/referencias/` y dejar todo como está.

**I-13. ¿Mover el perfil del navegador (288 MB) fuera de `data/`?**
- A ★ Sí, a `~/.config/nexus-lunar/`.
- B No.

---

## Propuesta para `CLAUDE.md` §3 (Estado técnico) — pendiente de tu aprobación

> No se ha modificado `CLAUDE.md`. Este es el texto propuesto.

```markdown
## 3. Estado técnico

- **Stack:** Node.js 24 (ESM, probado con v24.22.3), base de datos `node:sqlite`
  (archivo SQLite local, esquema v21), servidor `node:http`, interfaz HTML/CSS/JS
  nativos sin framework ni compilación, pruebas con `node:test`.
  Dependencia opcional: `exceljs` (importar Excel). IA opcional: Ollama local
  (`http://127.0.0.1:11434`), configurable en Ajustes.
- **Cómo instalar:** `cd /home/dante/PROYECTOS/Apps/Nexus_Lunar && npm install`
- **Cómo ejecutar:**
  - Con ventana propia: `./iniciar_nexus_lunar.sh` (o el acceso `Nexus_Lunar.desktop`).
  - Solo servidor: `npm start` → abrir `http://127.0.0.1:4318`.
  - Datos: `data/db/nexus-lunar.sqlite`. Respaldos: `backups/`.
  - Para probar sin tocar datos reales: `NEXUS_LUNAR_DATA_DIR=/ruta/temporal NEXUS_LUNAR_BACKUP_DIR=/ruta/temporal/backups NEXUS_LUNAR_PORT=4399 npm start`
- **Cómo correr pruebas:** `npm test` (102 pruebas, ~13 s, usan carpetas temporales)
  y `npm run check` (revisa sintaxis).
- **Respaldos por terminal:** `npm run db:backup`, `npm run db:list`, `npm run db:verify`, `npm run db:restore`.
- **Estructura de carpetas:**
  - `src/domain/` reglas puras (cálculos, validaciones), sin base de datos.
  - `src/application/` casos de uso por área (planificación, metas, finanzas, comida…).
  - `src/infrastructure/` SQLite, migraciones, repositorios, respaldos, seguridad.
  - `src/integration/` IA (Ollama, chat, MCP), importadores, voz.
  - `src/interfaces/` HTTP (`http/`), terminal (`cli/`), MCP (`mcp/`).
  - `src/core/` arranque del núcleo, registro de operaciones, auditoría.
  - `public/` interfaz web (vistas en `public/js/views/`).
  - `test/` pruebas. `scripts/` utilidades (benchmark, exportar auditoría).
  - `data/` datos personales (no se versiona). `backups/` respaldos (no se versiona).
- **Hardware:** Kubuntu, RTX 3060 de 12 GB, unos 24 GB de RAM, Ollama instalado.
```

---

## Anexo: evidencia recogida

- `git status` al iniciar: sin cambios en código; sin seguimiento: `CLAUDE.md`, `VISION.md` (y un archivo temporal de Kate que desapareció durante la auditoría).
- `git log --oneline`: 16 commits, de `dfcec85` (arquitectura base) a `a601692` (fase 8). Mensajes por "fases" y "bloques" de auditorías externas.
- Base real (leída sobre una copia, en solo lectura): 103 tablas, 26 con datos, 77 vacías. Migraciones v1→v21 aplicadas. Configuración de IA guardada: Ollama activo, modelo `gemma4:12b`, router de 4 modelos; **sin permisos de IA guardados** (se usan los de fábrica) y **sin marca de "datos reales"**.
- Respaldos existentes: 4 (del 2026-11-26 al 2026-12-09 05:21).
- Borrador generado en la copia (semana iniciando 2026-12-13, presupuesto $1 200, caminata L-V 6:30): 0 conflictos, ejercicio 180 kcal/día, lista de compras $1 075.27, sin bloques de metas ni proyectos.
