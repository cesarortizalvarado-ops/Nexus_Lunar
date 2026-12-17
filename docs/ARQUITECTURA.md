# Nexus Lunar: cómo está hecho

Documento técnico vigente. Describe el código **de hoy**; se actualiza con cada cambio de estructura.
Qué hace Nexus para el usuario: `docs/NEXUS.md`. Hacia dónde va: `VISION.md`.

Actualizado: 2026-12-16 (esquema v42, 406 pruebas).

---

## 1. Stack

- **Node.js 24** (ESM), sin framework ni compilación.
- **Base de datos:** `node:sqlite`, un archivo local (`data/db/nexus-lunar.sqlite`). 35 migraciones, esquema v42.
- **Servidor:** `node:http` en `http://127.0.0.1:4318`, con token de sesión.
- **Interfaz:** HTML, CSS y JavaScript nativos en `public/`. El contrato con el motor está en `docs/INTERFAZ.md`.
- **Ventana propia:** Electron 45 (`electron/main.js`). Arranca `node src/index.js` con el Node.js del sistema como proceso hijo (el Node de Electron no garantiza `node:sqlite`), espera `/health` y abre la interfaz. La ventana no tiene acceso a Node, solo navega dentro de `127.0.0.1`, abre los enlaces externos en el navegador del sistema, permite una sola copia y niega permisos salvo el micrófono. El único puente con el sistema es `electron/preload.cjs`, que expone `window.nexusVentana.elegirCarpeta()` (selector de carpeta nativo; `main.js` revisa que la petición venga de la propia ventana). Al cerrarla, apaga el motor con SIGINT. Si el motor ya estaba activo, solo abre la ventana.
- **Pruebas:** `node:test` (`npm test`), siempre en carpetas temporales.
- **Opcionales:** `exceljs` (importar Excel) y Ollama local para la IA.

## 2. Carpetas

| Carpeta | Qué contiene | Regla |
|---|---|---|
| `src/domain/` | Reglas puras: cálculos, validaciones, contratos | Sin base de datos ni red. Con los mismos datos da siempre lo mismo |
| `src/application/` | Casos de uso por área | Usa repositorios y reglas del dominio |
| `src/infrastructure/` | SQLite, migraciones, repositorios, respaldos, seguridad | — |
| `src/integration/` | IA (Ollama, chat, MCP), importadores, voz | Nunca arma el plan |
| `src/interfaces/` | HTTP, terminal (CLI) y MCP | Solo traducen; no tienen lógica |
| `src/core/` | Arranque del núcleo, registro de operaciones, auditoría, reloj | — |
| `public/` | Interfaz web (vistas en `public/js/views/`) | Solo muestra y pide; no calcula |
| `electron/` | Ventana propia (`main.js`) | No toca la base de datos; solo arranca y apaga el motor |
| `test/` | Pruebas (`test/perfiles/`: auditoría de 8 perfiles ficticios) | Solo datos ficticios |
| `scripts/` | Semillas demo, simulador, respaldos, bibliotecas | — |
| `conocimiento-demo/` | 4 bibliotecas ficticias por área (general, salud física, nutrición, agenda; 141 piezas) | — |
| `docs/` | Documentación vigente; `docs/temporal/` se borra al terminar Nexus | — |
| `data/` | Datos personales | No se versiona; las pruebas nunca la tocan |

## 3. El núcleo y las operaciones

- `src/core/nexus-core.js` crea todos los servicios y los conecta.
- **Toda acción pasa por el registro de operaciones** (`src/core/operation-registry.js`): consultas (`q`) y cambios (`m`). Cada cambio queda en la auditoría y en la bitácora con su origen.
- Las rutas HTTP (`src/interfaces/http/http-server.js`), la terminal y las herramientas del asistente (`src/integration/mcp/nexus-mcp-server.js`) llaman a las mismas operaciones.
- **Orígenes de un cambio:** directo (tú en pantalla), pedido (le pediste al asistente), inferido por IA, inferido por regla, motor, agente externo.

## 4. Cómo se arma la semana

```
week-inputs-service  →  demand-sources/*  →  week-builder + week-grid  →  week-draft-service
 (lee la base)          (qué hay que hacer)    (acomoda en bloques de 30 min)   (versiones, ediciones, sello)
```

1. **Lectura** (`src/application/planning/week-inputs-service.js`): perfil, horarios, calendario y compromisos, hábitos, metas, proyectos y tareas, bibliotecas, molestias, pesos, historial real, gasto en comida, precios reales, pagos y fechas, elementos de los espacios, carga de la semana y aprendizaje. Lo que falta se anota en `faltantes`.
2. **Demandas** (`src/application/planning/demand-sources/`): cada fuente convierte sus datos en "demandas" con minutos, franja preferida, prioridad y explicación (`src/domain/planning/demand-contract.js`).
3. **Acomodo** (`week-builder.js`, `week-grid.js`): primero lo fijo (sueño, trabajo, calendario y el ocio protegido del perfil), luego lo flexible por prioridad y puntaje de franja. Lo que no cabe queda en `sin_espacio`.
   - **Avisos puntuales:** pagos, pagos vencidos y ahorro (`demand-sources/dated-actions.js`, `datedActionPoints`) y la pausa de 10 min tras 6 h seguidas (`continuousWorkPauses`) son bloques con inicio igual a fin y `details.puntual`. No ocupan la cuadrícula, no chocan ni cuentan en la carga; las ediciones (`draft-edits.js`) los aceptan con 0 minutos. Umbrales en `agenda-rules.js` (`horaAvisos`, `pausaTrasHoras`).
4. **Entregables:** menú y compras (`src/domain/knowledge/nutrition-plan.js`; usa la despensa con caducidad, `inventories.expires_on`, para meter al menú lo que vence en 2 días y descontar de la lista lo que ya tienes), rutina (`training-plan.js`), acciones con fecha (`src/domain/planning/dated-actions.js`).
5. **Borrador y sello** (`week-draft-service.js`): versiones, ediciones (`draft-edits.js`), aprobación desde la pantalla o por la IA local, huella SHA-256 y un trigger de la base que impide cambiar lo sellado.
6. **Armado automático:** `week-auto-build-service.js` el sábado desde las 21:00. Las revisiones que no hacen nada no se anotan en la bitácora (opción `quietWhen` de la operación).

**Reglas de ajuste:** carga y alivio (`load-factor.js`), aprendizaje (`learning.js`), reglas de la noche (`night-rules.js`). Sus umbrales viven en tablas de la biblioteca, no en el código.

## 5. Día a día

- **Noche:** `night-session-service.js` (contexto, cierre, comidas, ajustes para mañana, molestias que siguen o ya no).
- **Mañana:** `morning-brief-service.js` + `src/domain/planning/morning-brief.js`. La IA solo redacta; se revisa que no cambie horas ni cifras.
- **Paneles:** `src/application/system/panels-service.js` calcula siete paneles de solo lectura (`panels.get`); la pantalla los dibuja en `public/js/views/panel-cards.js`. **Marcar un pago:** `src/application/finance/pay-due.js`, compartido por la pantalla, la IA y el puente.
- **Mes y quincena:** `period-view-service.js` (la quincena y el mes se fijan al publicarse en `period_plans`; `src/domain/planning/period-diff.js` dice qué cambió después). Cómo va: calculado desde las semanas y archivado al cerrar. Lo que viene (R5): `src/domain/planning/period-outlook.js`, con las mismas acciones con fecha de la semana (`dated-actions.js`); operación `period.outlook`.

## 6. Bitácora, inferencias y seguridad

- **Bitácora:** `src/application/system/action-log-service.js` con deshacer, papelera y revisión (sin revisar, conservado, modificado, deshecho).
- **Política de inferencias:** `src/domain/actions/inference-policy.js` (aplicar, aplicar y destacar, solo mencionar), aprendida de lo que conservas o deshaces; no hay ajuste manual. Lo que marcaste en la biblioteca (favorita, evitar, nunca) nunca se infiere.
- **Purga:** `purge-service.js`, solo desde la pantalla con confirmación del usuario.
- **Chat y fechas (H-70 a H-72):** el modelo nunca calcula fechas. `src/domain/actions/chat-dates.js` resuelve el calendario de los próximos días, el día y franja que menciona el usuario y las molestias dichas en primera persona (se registran sin IA). `copilot-chat-service.js` arma con eso la agenda del día (`dayAgendaFn`) y los pagos con fecha (`datedActionsFn`); en esas consultas la IA solo redacta, sin herramientas, y `groundedReplyProblem` revisa que no quite horas ni fechas (si las quita, sale el texto de Nexus).
- **Acciones sensibles:** la purga exige la pantalla. La semana la aprueban la pantalla o la IA local cuando el usuario lo pide (no los agentes de Drive ni lo inferido).

## 7. Bibliotecas

- Piezas en `knowledge_pieces` (v23) y catálogo en `knowledge_libraries`. Un `piece_id` vive en una sola biblioteca.
- **Área de vida (R3):** `LIBRARY_AREAS` y `resolveLibraryArea` en `src/domain/knowledge/library-catalog.js`; se guarda como `spaces_json = [área]`. La ficha `.nexuslib` lleva `area`. Operaciones `knowledge.catalog.areas` y `knowledge.catalog.area.set`; al importar, la cabecera `x-nexus-area`.
- **Pantalla:** menú Bibliotecas (`renderLibrariesView` en `space-libraries-widget.js`) administra; los espacios solo consultan las de su área.
- **Preferencias por pieza (R4):** `src/domain/personal/piece-preferences.js` (niveles, receta = lo más restrictivo de sus ingredientes) y `src/application/personal/piece-preferences-service.js` (perfil `piecePreferences`, bitácora con deshacer). Las usan `nutrition-plan.js` y `training-plan.js` a través de `persona.preferencias`. Operaciones `preferences.list` y `preferences.set`; rutas `GET` y `PUT /api/preferences`.
- Tipos: alimento, receta, ejercicio, músculo, rutina, rutina semanal, tabla, fórmula, fuente, perfil de meta, entre otros.
- **Validación** completa al importar: `src/domain/knowledge/library-validator.js`.
- **Fórmulas:** la pieza describe la fórmula y trae casos de prueba; el cálculo vive en `src/domain/knowledge/formulas.js` y se comprueba contra esos casos.
- **Búsqueda** con cita de la fuente: `library-search.js`.
- Formato: `docs/bibliotecas/PROTOCOLO_BIBLIOTECAS.md`.

## 8. Conexiones externas

- **Puente por carpetas:** `bridge-service.js`. Versión 2 (vigente): `bridge-v2-service.js` y `src/domain/integration/bridge-contract-v2.js` (`nexus-puente/2`, `nexus-real-diario/1`, `nexus-plan/1`, `nexus-acuse/1`) sobre `AsistentePersonal/` (`AGemini/`, `AMuse/`, `NexusLunar/`). La versión 1 (`entrada/`, `salida/`) sigue si existe la carpeta. Lo nuevo queda aplicado, en cuarentena, rechazado o repetido; lo del agente queda en la bitácora como "llegó de un agente".
- **Publicación:** `plan-publication-service.js` + `domain/planning/plan-slots.js` (qué toca) y `domain/integration/plan-documents.js` (archivos). Cada plan se publica una sola vez y queda en `published_plans`; si el archivo falta o lo cambiaron, se reescribe desde lo guardado. El servidor corre `core.runScheduledTick` cada minuto: capturas → borrador del sábado → aprobación automática → vencimientos (`pending-expiry-service.js`) → publicación. Horas: `plan-schedule-service.js`. Los tickets entran por `inventory/ticket-purchase-service.js`. Encendido de fábrica: `core/factory-defaults.js`. Sincronización con Drive: `docs/integraciones/DRIVE_KUBUNTU.md` (rclone).
- **Carpetas solo de Drive:** `plan-archive-service.js` (vencidos) y `drive-backup-service.js` (copia semanal); `drive-sync-guard.js` no deja enviar nada si la sincronización instalada no las ignora.
- **Puerta de Atrium:** `src/interfaces/mcp/atrium-socket.js` (socket local). Herramientas y permisos en `docs/integraciones/HERRAMIENTAS_MCP.md`.
- **Herramientas de lo que se hace en pantalla:** `src/integration/mcp/nexus-mcp-admin-tools.js` (proyectos, cocina, dinero, trabajo, salud, ajustes y bitácora). Cada escritura dice cómo se deshace.
- **Qué sale:** `export-policy-service.js`. Sin apagadores por dato: la carpeta de planes lleva siempre todo y solo se enciende o apaga cada destino.
- **Checks y cuestionarios:** `domain/personal/questionnaires.js` (textos y puntajes) y `application/personal/checks-service.js`.
- **Despensa de tickets:** `ticket-purchase-service.js` (`syncPantry` recalcula lo consumido desde las comidas marcadas; se puede repetir sin duplicar).
- **Clima:** `weather-service.js` (Open-Meteo; ciudad por IP con ipapi.co, una vez al día, salvo que la hayas escrito). **Banco y actividad:** `src/integration/importers/`.
- Guía y esquemas: `docs/integraciones/`.

## 9. Respaldos

- `src/infrastructure/persistence/backup-service.js`: el usuario elige dónde guardar. No hay respaldos automáticos ni copias internas.
- Terminal: `npm run db:backup -- <carpeta>`, `db:verify`, `db:restore -- <archivo> --confirm-restore`.

## 10. Pruebas y comandos

| Comando | Qué hace |
|---|---|
| `npm test` | Todas las pruebas (carpetas temporales) |
| `npm run check` | Revisa la sintaxis |
| `npm run simular:semana -- 1,2` | Simula dos semanas con reloj ficticio |
| `npm run prueba:f114` | Semana de prueba completa contra R-01 a R-19 |
| `npm run seed:demo40` / `start:demo40` | Crea y abre la base de Demo 40 en `data-demo40/` (`--dir=RUTA`, `--no-reset`, `--seed=N`; opciones desconocidas no tocan nada) |
| `npm run seed:completo -- --dir=RUTA [--nuevo]` | Completa Demo 40 con datos para todas las pantallas (no repite si ya se corrió) |
| `npm run biblioteca -- exportar <biblioteca> <carpeta>` | Exporta una biblioteca |
