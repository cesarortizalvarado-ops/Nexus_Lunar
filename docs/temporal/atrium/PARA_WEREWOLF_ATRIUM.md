# Documento de arranque: Werewolf Atrium (chat y centro de IA)

Escrito el 2026-12-12 desde Nexus Lunar. Es para la conversación que construya la nueva aplicación.
Se basa en el código de Nexus de esa fecha (rama `pruebas/perfiles`). Si el código dice otra cosa, manda el código.

## 0. Antes de tocar nada: preguntar

1. Werewolf Atrium, ¿es el mismo proyecto que `/home/dante/PROYECTOS/Apps/Werewolf_IA` con otro nombre? Ahí hay un `PLAN.md` con 18 decisiones del usuario: **léelo**.
2. ¿En qué carpeta va la aplicación? No crearla ni renombrar nada sin respuesta.

El usuario lo ha pedido muchas veces: **no suponer nada**. Si algo no está claro, se pregunta.

## 1. Qué se pide

Que el chat y la IA local que hoy viven en Nexus pasen a Werewolf Atrium y **funcionen igual que hoy**, conectados a Nexus desde fuera. Nexus queda sin IA. En esta primera etapa solo se **copia**; en Nexus no se borra nada hasta que Atrium funcione y el usuario lo apruebe.

## 2. Lo más importante: hoy no se puede solo copiando

El chat actual está metido dentro del motor de Nexus. Desde otra aplicación faltan cosas que **hay que cambiar en Nexus** (sección 5). Atrium puede copiar y armar su parte, pero no quedará «tal cual» hasta que esos cambios existan.

Comprobado el 2026-12-12: `POST /api/mcp` sin el token de la ventana de Nexus responde **403**. La otra vía, `npm run mcp` (stdio), abre un **segundo motor** sobre la misma base de datos: no usarla contra una Nexus abierta ni contra `data/`.

## 3. Lo que se copia a Atrium

Rutas dentro de `/home/dante/PROYECTOS/Apps/Nexus_Lunar`.

| Pieza | Archivos |
|---|---|
| Ciclo de conversación, instrucciones al modelo, elección de herramientas, comandos rápidos sin modelo, comprobación de que la respuesta no invente | `src/integration/ai/copilot-chat-service.js` |
| Propuestas (aceptar o rechazar) | `src/integration/ai/copilot-proposal-bridge.js` |
| Conversaciones y contexto | `src/integration/ai/ai-services.js` y sus tablas (buscar `createAIRepository` en `src/core/nexus-core.js`) |
| Ollama: conexión, modelos, cargar y descargar | `src/integration/ai/ollama-runtime-service.js` |
| Ollama: encender y apagar | `src/integration/ai/ollama-process-manager.js`, interruptor en `public/app.js` |
| Voz | `src/integration/voice/local-voice-service.js`, `public/js/voice-bridge.js` |
| Panel del chat | `public/js/chat-panel.js`, su HTML en `public/index.html` (`#copilot-panel`), estilos en `public/styles.css` y `public/css/` |
| Fechas dichas en palabras («el jueves») | `src/domain/actions/chat-dates.js` |
| Aviso de crisis emocional (**obligatorio**) | `src/shared/crisis-guard.js` (Nexus también se queda con el suyo) |
| Tarjetas de Ajustes de IA y cola de tiempos muertos | `public/js/views/system-view.js`, `src/application/system/ecosystem-hub-service.js` |
| Pruebas | `test/ai-ollama-mcp-unification.test.js`, `test/copilot-chat-dates.test.js`, `test/dashboards-wellbeing-and-chat.test.js`, `test/phase4-agentic-ai-undo-and-notion-ui.test.js` |

Cada archivo importa otras cosas (reloj, errores, enumeraciones): revisar sus `import` y copiar o rehacer lo mínimo.

## 4. Lo que se queda en Nexus (Atrium lo pide, no lo copia)

- Los datos y su base SQLite. Atrium **nunca** abre esa base.
- Las herramientas MCP (`src/integration/mcp/nexus-mcp-server.js`).
- Todo lo que calcula la inteligencia determinista: agenda de un día, pagos y ahorro, borrador y aprobación de la semana.
- Permisos de la IA por área, bitácora y deshacer.
- Borrado definitivo, restaurar, purga, respaldos y permisos: **solo el usuario a mano**.

## 5. Cambios que faltan en Nexus (se hacen en la sesión de Nexus, tras aprobarlos)

| # | Cambio | Sin esto |
|---|---|---|
| N1 | (Reemplazado por la puerta local de §10, sin llave) | Atrium no puede usar MCP en absoluto, ni para leer (403) |
| N2 | Que la puerta reciba el mensaje del usuario, la conversación, el origen y el modelo | No se sabe qué pidió el usuario ni qué hizo la IA |
| N3 | Deshacer desde Atrium | El botón «Deshacer» del chat no funciona |
| N4 | Herramientas de lectura para agenda de un día, pagos con fecha y semana actual | El chat no contesta «¿qué tengo el jueves?» con horas exactas |
| N5 | Herramientas para lo que hoy el chat hace por dentro: metas, memoria, biometría, pagos de compromisos | Aceptar esas propuestas falla |
| N6 | Ampliar MCP según la regla del usuario (abajo) | La IA local no puede hacer casi todo |
| N7 | Quitar el chat y la IA de Nexus | Al final, cuando Atrium ya funcione |

Sobre N2: el mensaje lo manda Atrium, así que Nexus confía en que es lo que de verdad escribiste. Por eso la llave de N1.

## 6. Reglas del usuario (2026-12-12)

- Solo modelos locales, siempre a través de Atrium.
- Por MCP la IA puede hacer todo lo de dentro de Nexus **menos**: borrado definitivo, restaurar, purga, importar archivos y bibliotecas. Tampoco agregar una sola ficha: `nexus_add_knowledge_entry` y la creación desde propuestas se quitan en Nexus.
- La IA nunca arma el plan. **No habrá aprobación por frase** (2026-12-12): el usuario revisa el borrador y aprueba, o se aprueba solo el sábado a las 23:00. La IA local puede aprobar cuando el usuario se lo pida, sin frase; `nexus_week_approve` hoy exige la frase y va a cambiar en Nexus.
- Lo que el usuario pide se registra directo; lo inferido se marca como inferido.

## 7. «Funciona tal cual» quiere decir

- [ ] Conversación del día, varias conversaciones, historial y «Cerrar día».
- [ ] Comandos rápidos que responden sin el modelo (peso, tarea, bandeja, molestia).
- [ ] «¿Qué tengo el jueves?» y «¿qué pagos vienen?» con horas y fechas exactas.
- [ ] Ver el borrador de la semana y aprobarlo cuando el usuario lo pida.
- [ ] Propuestas: aceptar y rechazar. Deshacer lo hecho.
- [ ] Dictado y lectura en voz alta.
- [ ] Encender y apagar Ollama, elegir modelo, cargarlo y descargarlo. Sin modelo impuesto.
- [ ] Aviso de crisis.
- [ ] Sin Ollama, el chat sigue contestando lo determinista.

## 8. Cómo probar sin riesgo

**Peligro:** una Nexus recién arrancada enciende sola el respaldo a Drive, y los sábados desde las 23:00 aprueba la semana al arrancar. Sin protección, una prueba puede subir su base al Drive real del usuario, junto a sus respaldos. Por eso `rclone` se deja sin configuración (`RCLONE_CONFIG=/dev/null`) al probar.

Solo con Demo 40, en otra carpeta y puerto:

```bash
cd /home/dante/PROYECTOS/Apps/Nexus_Lunar && npm run seed:demo40
```

```bash
cd /home/dante/PROYECTOS/Apps/Nexus_Lunar && RCLONE_CONFIG=/dev/null NEXUS_LUNAR_SIN_RED=1 NEXUS_LUNAR_PORT=4399 npm run start:demo40
```

- No arrancar nunca la prueba sin `RCLONE_CONFIG=/dev/null`.
- En la prueba, no poner `~/AsistentePersonal` como carpeta del puente.
- No leer ni copiar `data/`, no tocar `~/AsistentePersonal` ni la carpeta de modelos `/home/dante/PROYECTOS/ollama/models`.
- Cambiar el servicio de Ollama pide contraseña de administrador: eso lo hace el usuario.

## 9. Ojo

- Nexus todavía le pide cosas al modelo en dos sitios además del chat: redactar el resumen de la mañana (`morning-brief-service.js`) y leer la imagen de un ticket (`receipt-vault-service.js`). La regla actual es «Nexus sin IA»: preguntar si se quitan con N7.
- Nexus tiene que estar abierto para que Atrium funcione.
- Peticiones remotas por Drive, conexiones con otras aplicaciones y automatizaciones están en `PLAN.md`: **después** de que el chat funcione.

## 10. Conexión pedida por Atrium (2026-12-13): plan, sin hacer

Es posible. Reemplaza a N1: no hay llave ni token.

1. **Puerta local:** el motor abierto de Nexus escucha además en un socket de Linux (`$XDG_RUNTIME_DIR/nexus-lunar/mcp.sock`, solo para tu usuario). No usa la red, no abre otro motor ni otra base.
2. **Contexto por llamada:** aplicación, conversación, origen y texto de la petición. Sin ellos, las escrituras se rechazan.
3. **Permisos:** vale lo más estricto entre Nexus (por área, en Ajustes) y lo que declare Atrium. Hoy Nexus solo limita las escrituras: hay que limitar también las lecturas por área.
4. **Bitácora y deshacer:** guardar ese contexto y ofrecer deshacer desde Atrium (N3).
5. **Lo prohibido:** lista cerrada de herramientas y una prueba que falle si aparece borrado definitivo, restaurar, purga, importar archivos o bibliotecas, o agregar fichas. `nexus_propose_operation` hoy solo admite cuatro tipos de propuesta y requiere que el usuario acepte: se mantiene así.
6. **Inventario auditable:** `docs/integraciones/HERRAMIENTAS_MCP.md` generado desde el código, antes de conectar.
7. Después: N4 y N5. El chat y la IA de Nexus se conservan (N7 se revisa cuando Atrium funcione y el usuario lo apruebe).

Además: Atrium dice en cada llamada si es **pedido** o **inferido**, y solo lo pedido puede aprobar la semana. Si Nexus está cerrado, Atrium avisa con un error claro y nunca usa `npm run mcp`.

Límite: cualquier programa de tu mismo usuario podría decir que es Atrium. Sin token no hay forma de impedirlo.
