# CLAUDE.md — Nexus Lunar

Este archivo se lee al inicio de cada sesión. Es corto a propósito.

## 1. Fuentes de verdad (en este orden)

1. **El código actual y su historial de Git** dicen lo que Nexus *es hoy*.
2. **`VISION.md`** dice hacia dónde *debe ir*. Es la guía de producto vigente. Léelo antes de cualquier tarea de diseño, planificación o auditoría.
3. **Mis instrucciones en la conversación** prevalecen sobre ambos.

### Documentos vigentes

- `docs/NEXUS.md`: qué hace Nexus hoy, pantalla por pantalla.
- `docs/INTERFAZ.md`: cómo habla la pantalla con el motor (reglas, flujos y todas las rutas). Base para rediseñar las pantallas.
- `docs/ARQUITECTURA.md`: cómo está hecho el código. Úsalo para decidir **cómo** construir lo que pide `VISION.md`.
- `docs/bibliotecas/`: formato de las bibliotecas, plantillas y guías.
- `docs/integraciones/`: contrato del puente con agentes externos, instrucciones de memoria para Gemini y Muse, banco, actividad y clima.
- `docs/pruebas/`: la persona ficticia Demo 40 y los informes de las semanas de prueba.
- `AGENTS.md`: las mismas reglas, resumidas para otros agentes de programación.

### Documentos temporales

`docs/temporal/` guarda documentos de trabajo: pendientes, el reporte para el equipo técnico y las auditorías del 9 de diciembre (con los requisitos R-01 a R-25). **No son especificación vigente** y se borran al terminar Nexus. La documentación histórica anterior se retiró; queda en el historial de Git.

- Al empezar una conversación nueva, lee `docs/temporal/CONTEXTO_SIGUIENTE_SESION.md` (dónde quedó Nexus y qué sigue).
- Usa `docs/temporal/PENDIENTES.md` para saber qué falta. Mantenlo al día.
- Si tomas una idea de un documento temporal o del historial de Git, **dime cuál y pregúntame si sigue vigente** antes de aplicarla.
- Si el código contradice `VISION.md`, repórtalo. No lo corrijas por tu cuenta.

## 2. Qué es Nexus Lunar (resumen)

Mi asistente personal para Kubuntu. Recuerda por mí y cada semana (de domingo a sábado) me entrega un **borrador de agenda** que cubre todas las áreas de mi vida, listo el sábado por la noche, que yo reviso conversando y apruebo. Cada mañana me da el plan del día y cada noche registra lo que realmente pasó. Todo el detalle está en `VISION.md`.

**Ante la duda, prioriza que la inteligencia determinista funcione sin fallos: si un paso falla o pierde un dato, la agenda sale mal (fase 3 de `VISION.md` §10).**

## 3. Estado técnico

- **Stack:** Node.js 24 (ESM, probado con v24.22.3), base de datos `node:sqlite` (archivo SQLite local, esquema v41), servidor `node:http`, interfaz HTML/CSS/JS nativos sin framework ni compilación, pruebas con `node:test`. Dependencia opcional: `exceljs` (importar Excel). Ventana propia: Electron 45 (dependencia de desarrollo, `electron/main.js`). IA opcional: Ollama local (`http://127.0.0.1:11434`), configurable en Ajustes.
- **Cómo instalar:** `cd /home/dante/PROYECTOS/Apps/Nexus_Lunar && npm install`
- **Cómo ejecutar:**
  - Con ventana propia: `./iniciar_nexus_lunar.sh` (o el acceso `Nexus_Lunar.desktop`). Abre la ventana de Electron y arranca el motor con tu Node.js; al cerrar la ventana se apaga el motor. Ventana del navegador como antes: `NEXUS_LUNAR_VENTANA=navegador ./iniciar_nexus_lunar.sh`. También `npm run app`.
  - Solo servidor: `npm start` → abrir `http://127.0.0.1:4318`.
  - Datos: `data/db/nexus-lunar.sqlite`. Nexus no guarda respaldos por su cuenta: se respalda desde Ajustes → Respaldos y el archivo lo guardas tú donde quieras.
  - Para probar sin tocar datos reales: `NEXUS_LUNAR_DATA_DIR=/ruta/temporal NEXUS_LUNAR_BACKUP_DIR=/ruta/temporal/backups NEXUS_LUNAR_PORT=4399 npm start`
- **Cómo correr pruebas:** `npm test` (377 pruebas, usan carpetas temporales; correrlas con `RCLONE_CONFIG=/dev/null NEXUS_LUNAR_SIN_RED=1` para que nada salga a Drive ni a internet). Semana de prueba completa: `npm run prueba:f114` y `npm run check` (revisa sintaxis).
- **Respaldos por terminal:** `npm run db:backup -- <carpeta>`, `npm run db:verify -- <archivo>`, `npm run db:restore -- <archivo> --confirm-restore`, `npm run db:list` (respaldos antiguos dentro de Nexus).
- **Estructura de carpetas:**
  - `src/domain/` reglas puras (cálculos, validaciones), sin base de datos.
  - `src/application/` casos de uso por área (planificación, metas, finanzas, comida…).
  - `src/infrastructure/` SQLite, migraciones, repositorios, respaldos, seguridad.
  - `src/integration/` IA (Ollama, chat, MCP), importadores, voz.
  - `src/interfaces/` HTTP (`http/`), terminal (`cli/`), MCP (`mcp/`).
  - `src/core/` arranque del núcleo, registro de operaciones, auditoría.
  - `public/` interfaz web (vistas en `public/js/views/`).
  - `test/` pruebas (`test/perfiles/`: auditoría de 8 perfiles ficticios; se corre con `node test/perfiles/<perfil>/sembrar.js`). `scripts/` utilidades (semilla Demo 40, exportar auditoría, simulador de semanas).
  - `conocimiento-demo/` biblioteca ficticia de las pruebas. `docs/` documentación (ver §1).
  - `data/` datos personales (no se versiona; hoy contiene Demo 40 completo, cargado con `npm run seed:completo`). `data-demo40/` se crea con `npm run seed:demo40` y no se versiona.
- **Hardware:** Kubuntu, RTX 3060 de 12 GB, unos 24 GB de RAM, Ollama instalado.

## 4. Reglas de trabajo

- **Respóndeme en español** y con lenguaje simple. No soy experto en terminal. Si necesito ejecutar algo, dame el comando exacto y explícame qué hace.
- **Antes de un bloque de trabajo, muéstrame un solo plan.** Lo ajustamos una vez y lo ejecutas completo, sin pedirme aprobación en cada paso. Solo te detienes ante algo que el plan no cubre, mis datos reales, la purga o subir a GitHub sin que lo haya pedido.
- Trabaja en **incrementos pequeños** que funcionen de verdad. Una pantalla sin datos persistidos o sin pruebas no cuenta como terminada.
- No amplíes el alcance por tu cuenta. Anota ideas en una lista de siguientes pasos.
- Al reportar, distingue siempre: **implementado / parcial / pendiente**.
- Ejecuta las pruebas antes y después de cambiar código.
- Haz commit al terminar cada cambio que funcione, con un mensaje claro en español. Si el cambio cumple un requisito del plan técnico, cítalo (por ejemplo, `R-09`).
- **Trabaja solo en `main`** (sin ramas aparte) y, tras las pruebas automáticas, comprueba el proceso en la app real: hoy `data/`, la carpeta compartida y Drive solo tienen datos ficticios (2026-12-13).
- **Trabaja y prueba solo con datos ficticios.** No uses mis datos personales reales en pruebas ni en ejemplos.
- **Nunca borres ni modifiques datos personales** sin mi autorización. Antes de borrar o reemplazar datos, Nexus pregunta si quiero respaldar y dónde guardar el archivo; nunca respalda en automático ni guarda copias internas.
- **La agenda la arma la inteligencia determinista** (código con reglas, sin IA). El modelo de IA conversa, interpreta, registra y traduce a lenguaje humano; nunca arma el plan por su cuenta.
- **Permisos de la IA dentro de Nexus:**
  - Lo que yo le pido se registra directo, sin confirmación, con bitácora y deshacer.
  - Lo que infiere sin que se lo pida también se aplica, pero **marcado como inferido** en la bitácora.
  - El plan semanal se sella con mi aprobación (en pantalla, o la IA local cuando se lo pido, sin frase) o, si no apruebo, solo el sábado a las 23:00. La IA nunca lo sella por su cuenta; Gemini y Muse no pueden. El plan aprobado y los planes publicados nunca se modifican: los cambios van al plan del día y a la agenda real.
- **La purga total** es un acceso exclusivo del usuario. No la conectes al modelo de IA, a la inteligencia determinista ni a APIs genéricas.

## 5. Estilo visual

Asistente, no panel administrativo. Oscuro, sobrio y premium, con acentos violeta y morado, sin rosa ni magenta dominante. Legible y navegable con teclado.
