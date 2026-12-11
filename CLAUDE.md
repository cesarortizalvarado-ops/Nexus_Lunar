# CLAUDE.md — Nexus Lunar

Este archivo se lee al inicio de cada sesión. Es corto a propósito.

## 1. Fuentes de verdad (en este orden)

1. **El código actual y su historial de Git** dicen lo que Nexus *es hoy*.
2. **`VISION.md`** dice hacia dónde *debe ir*. Es la guía de producto vigente. Léelo antes de cualquier tarea de diseño, planificación o auditoría.
3. **Mis instrucciones en la conversación** prevalecen sobre ambos.

### Plan técnico vigente

`docs/auditoria/AUDITORIAFINAL02_2026-12-09_reorientacion.md` es el plan técnico de reorientación: requisitos R-01 a R-25, arquitectura objetivo y plan por fases. Úsalo para decidir **cómo** construir lo que pide `VISION.md`. `AUDITORIAFINAL01_2026-12-09.md` es el diagnóstico previo.

### Documentación histórica

`SPECS.md`, `docs/referencias/` y los volcados de código `docs/auditoria/0*_*.md` son documentación inicial o de procesos anteriores (se moverán a `docs/historico/`). **No son especificación vigente.** Mezclan ideas de intentos anteriores que ya se eliminaron y no reflejan el Nexus actual.

- No la trates como requisito ni la uses para decidir qué construir.
- Consúltala solo si yo te lo pido, o como fuente de ideas cuando `VISION.md` no cubra un tema. En ese caso, **dime qué idea tomaste de ahí y pregúntame si sigue vigente** antes de aplicarla.
- Si el código sigue algo de esos documentos que contradice `VISION.md`, repórtalo. No lo corrijas por tu cuenta.

## 2. Qué es Nexus Lunar (resumen)

Mi asistente personal para Kubuntu. Recuerda por mí y cada semana (de domingo a sábado) me entrega un **borrador de agenda** que cubre todas las áreas de mi vida, listo el sábado por la noche, que yo reviso conversando y apruebo. Cada mañana me da el plan del día y cada noche registra lo que realmente pasó. Todo el detalle está en `VISION.md`.

**Ante la duda, prioriza lo que acerque a la agenda semanal funcional (fase 1 de `VISION.md` §10).**

## 3. Estado técnico

- **Stack:** Node.js 24 (ESM, probado con v24.22.3), base de datos `node:sqlite` (archivo SQLite local, esquema v33), servidor `node:http`, interfaz HTML/CSS/JS nativos sin framework ni compilación, pruebas con `node:test`. Dependencia opcional: `exceljs` (importar Excel). IA opcional: Ollama local (`http://127.0.0.1:11434`), configurable en Ajustes.
- **Cómo instalar:** `cd /home/dante/PROYECTOS/Apps/Nexus_Lunar && npm install`
- **Cómo ejecutar:**
  - Con ventana propia: `./iniciar_nexus_lunar.sh` (o el acceso `Nexus_Lunar.desktop`).
  - Solo servidor: `npm start` → abrir `http://127.0.0.1:4318`.
  - Datos: `data/db/nexus-lunar.sqlite`. Nexus no guarda respaldos por su cuenta: se respalda desde Ajustes → Respaldos y el archivo lo guardas tú donde quieras.
  - Para probar sin tocar datos reales: `NEXUS_LUNAR_DATA_DIR=/ruta/temporal NEXUS_LUNAR_BACKUP_DIR=/ruta/temporal/backups NEXUS_LUNAR_PORT=4399 npm start`
- **Cómo correr pruebas:** `npm test` (282 pruebas, usan carpetas temporales). Semana de prueba completa: `npm run prueba:f114` y `npm run check` (revisa sintaxis).
- **Respaldos por terminal:** `npm run db:backup -- <carpeta>`, `npm run db:verify -- <archivo>`, `npm run db:restore -- <archivo> --confirm-restore`, `npm run db:list` (respaldos antiguos dentro de Nexus).
- **Estructura de carpetas:**
  - `src/domain/` reglas puras (cálculos, validaciones), sin base de datos.
  - `src/application/` casos de uso por área (planificación, metas, finanzas, comida…).
  - `src/infrastructure/` SQLite, migraciones, repositorios, respaldos, seguridad.
  - `src/integration/` IA (Ollama, chat, MCP), importadores, voz.
  - `src/interfaces/` HTTP (`http/`), terminal (`cli/`), MCP (`mcp/`).
  - `src/core/` arranque del núcleo, registro de operaciones, auditoría.
  - `public/` interfaz web (vistas en `public/js/views/`).
  - `test/` pruebas. `scripts/` utilidades (benchmark, exportar auditoría, simulador de semanas).
  - `docs/integraciones/` guía del puente con agentes, banco, actividad y clima.
  - `data/` datos personales (no se versiona). `backups/` respaldos antiguos de antes de R-1 (no se versiona; Nexus ya no escribe ahí).
- **Hardware:** Kubuntu, RTX 3060 de 12 GB, unos 24 GB de RAM, Ollama instalado.

## 4. Reglas de trabajo

- **Respóndeme en español** y con lenguaje simple. No soy experto en terminal. Si necesito ejecutar algo, dame el comando exacto y explícame qué hace.
- **Antes de cambios grandes, muéstrame un plan corto y espera mi aprobación.**
- Trabaja en **incrementos pequeños** que funcionen de verdad. Una pantalla sin datos persistidos o sin pruebas no cuenta como terminada.
- No amplíes el alcance por tu cuenta. Anota ideas en una lista de siguientes pasos.
- Al reportar, distingue siempre: **implementado / parcial / pendiente**.
- Ejecuta las pruebas antes y después de cambiar código.
- Haz commit al terminar cada cambio que funcione, con un mensaje claro en español. Si el cambio cumple un requisito del plan técnico, cítalo (por ejemplo, `R-09`).
- **Trabaja y prueba solo con datos ficticios.** No uses mis datos personales reales en pruebas ni en ejemplos.
- **Nunca borres ni modifiques datos personales** sin mi autorización. Antes de borrar o reemplazar datos, Nexus pregunta si quiero respaldar y dónde guardar el archivo; nunca respalda en automático ni guarda copias internas.
- **La agenda la arma la inteligencia determinista** (código con reglas, sin IA). El modelo de IA conversa, interpreta, registra y traduce a lenguaje humano; nunca arma el plan por su cuenta.
- **Permisos de la IA dentro de Nexus:**
  - Lo que yo le pido se registra directo, sin confirmación, con bitácora y deshacer.
  - Lo que infiere sin que se lo pida también se aplica, pero **marcado como inferido** en la bitácora.
  - El plan semanal solo se sella con mi aprobación, y el plan aprobado nunca se modifica: los cambios van al plan del día y a la agenda real.
- **La purga total** es un acceso exclusivo del usuario. No la conectes al modelo de IA, a la inteligencia determinista ni a APIs genéricas.

## 5. Estilo visual

Asistente, no panel administrativo. Oscuro, sobrio y premium, con acentos violeta y morado, sin rosa ni magenta dominante. Legible y navegable con teclado.
