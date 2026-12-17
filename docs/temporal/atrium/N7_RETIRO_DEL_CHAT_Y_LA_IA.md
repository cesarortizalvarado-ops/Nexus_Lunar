# N7 · Retiro del chat y de la IA de Nexus (inventario listo, sin ejecutar)

Preparado el 2026-12-17. **No se ejecuta hasta que Atrium pase su aceptación completa (§7) y el usuario lo autorice.** Si se quita antes, el usuario se queda sin chat. Todo esto sale de leer el código; antes de ejecutar hay que volver a medirlo.

## Qué se queda (no se toca)
- El motor determinista (agenda, planes, cálculos), la bitácora y deshacer, los avisos de confirmación (`ai_pending_confirmations`), el socket MCP de Atrium, el puente de Drive y las 100 herramientas MCP.
- El resumen de la mañana y la lectura de tickets **sin IA** (ya funcionan así).
- Los permisos de la IA por área (siguen valiendo para Atrium).

## Qué se quita
| Pieza | Dónde | Nota |
|---|---|---|
| Chat y su panel | `public/js/chat-panel.js`, el `<aside id="copilot-panel">` y el botón «Asistente» de `public/index.html`, el estilo de chat en `public/css/`, y su arranque en `public/app.js` (`chatController`) | Hay que dejar el espacio libre en la pantalla y quitar el atajo Alt+C. |
| Control de Ollama en la barra | `#ollama-control` de `index.html` y `renderOllamaControl` en `app.js` | El encendido de Ollama pasa a Atrium. |
| Servicio del chat | `src/integration/ai/copilot-chat-service.js` (1311 líneas) y `copilot-proposal-bridge.js` | Revisar antes si algo de `formatWeekDraftBriefing` lo usa otra parte. |
| Motor de Ollama | `ollama-runtime-service.js`, `ollama-process-manager.js`, parte de `ai-services.js` | Ver «Se redacta con IA» abajo. |
| Operaciones y rutas | `copilot.*` (draft, chat.daily, chat.dailyClose, chat.send, proposals.*), `ai.ollama.*`, `ai.config.update`, `ai.providers.register`, `ai.conversations.create`, `ai.queue.*` y sus rutas `/api/copilot/*` y `/api/ai/*` correspondientes | Conservar `ai.permissions.*`, `ai.actions.*`, `ai.confirmations.*`, `ai.morningReview.resolve` y `mcp.rpc`. Actualizar `docs/INTERFAZ.md`. |
| Ajustes de IA | La sección de Ollama y modelo en `public/js/views/system-view.js` | Se conservan los permisos por área. |
| Arranque | `src/core/factory-defaults.js` (configura Ollama por defecto) y el cableado en `nexus-core.js` | |
| Pruebas | `ai-ollama-mcp-unification`, `copilot-chat-dates` y los casos de chat de `phase6-round2`, `phase7`, `phase8`, `planning/*` | Reescribir o borrar solo lo que probaba el chat. |

## Se redacta con IA hoy (hay que decidir)
Estas funciones usan Ollama si está encendido y, si no, caen al texto determinista:
1. `morning-brief-service.js`: redacta el resumen de la mañana más bonito.
2. `ecosystem-hub-service.js`: una respuesta con el modelo (línea ~306).
3. `receipt-vault-service.js`: lee tickets con visión (línea ~248).

**Recomendación:** quitar las tres llamadas a Ollama y dejar solo la ruta determinista (es lo que pidió Atrium: «Nexus sin IA para el resumen y los tickets»). Si el usuario quiere el texto más natural, lo pide Atrium por MCP.

## Orden para ejecutarlo
1. Confirmar con el equipo de Atrium que pasó la §7 y que su espacio «Nexus» tiene el chat.
2. Con Demo 40 temporal: quitar la interfaz del chat y comprobar que todas las pantallas cargan.
3. Quitar operaciones, rutas y servicios; correr `npm test` y `npm run check`.
4. Quitar Ollama de Ajustes, `factory-defaults` y las tres llamadas de redacción.
5. Actualizar `INTERFAZ.md`, `ARQUITECTURA.md`, `NEXUS.md`, `CLAUDE.md` (stack) y `VISION.md` si aplica.
6. Un commit por paso. Riesgo principal: dejar un botón o una ruta apuntando a algo que ya no existe; por eso se prueba la app real después de cada paso.
