# AGENTS.md — Nexus Lunar

Instrucciones para cualquier agente de programación que trabaje en este repositorio. `CLAUDE.md` tiene la versión completa; si algo choca, manda `CLAUDE.md` y, por encima de ambos, las instrucciones del dueño en la conversación.

## Qué es

Asistente personal local para Kubuntu. Cada semana arma un borrador de agenda de domingo a sábado con todas las áreas de la vida del usuario; el usuario lo revisa y lo aprueba, en pantalla o pidiéndoselo a la IA local (si el sábado a las 23:00 no lo hizo, Nexus lo sella solo) y queda sellado. Cada mañana da el plan del día y cada noche registra lo que pasó.

- Hacia dónde va: `VISION.md`.
- Qué hace hoy: `docs/NEXUS.md`.
- Cómo está hecho: `docs/ARQUITECTURA.md`.
- Al retomar: `docs/temporal/CONTEXTO_SIGUIENTE_SESION.md`. Qué falta: `docs/temporal/PENDIENTES.md`.

## Comandos

```bash
npm install          # instalar
npm test             # todas las pruebas (carpetas temporales)
npm run check        # revisar sintaxis
npm run prueba:f114  # semana de prueba completa (R-01 a R-19)
npm run simular:semana -- 1,2
npm start            # servidor en http://127.0.0.1:4318
```

Para probar sin tocar datos reales: `NEXUS_LUNAR_DATA_DIR=/ruta/temporal NEXUS_LUNAR_BACKUP_DIR=/ruta/temporal/backups NEXUS_LUNAR_PORT=4399 npm start`.

## Reglas que no se rompen

1. **La agenda la arma el código con reglas** (`src/domain/`, `src/application/planning/`). La IA conversa, registra y traduce; nunca arma ni cambia el plan.
2. **El plan aprobado y los planes publicados nunca se modifican.** Los cambios van al plan del día y a la agenda real. La IA local sella una semana solo cuando el usuario se lo pide (sin frase fija), nunca por su cuenta; Gemini y Muse no pueden.
3. **Todo cambio pasa por el registro de operaciones** y queda en la bitácora con su origen y con deshacer. Lo inferido se marca como inferido.
4. **La purga total es solo del usuario.** No la conectes a la IA, al motor ni a APIs genéricas.
5. **Nunca respaldar en automático ni guardar copias internas.** El usuario elige dónde guardar cada respaldo.
6. **Solo datos ficticios** en pruebas y ejemplos. Nunca leas, borres ni modifiques `data/` (datos personales) sin autorización.
7. **Lo externo entra por contratos validados** (`src/domain/integration/bridge-contract.js`). Lo que sale lo decide la política de salida (`export-policy.js`): el usuario pidió que salga todo por defecto; las áreas privadas se ajustan en `PRIVATE_AREAS`.
8. Un dato que se pierde en silencio es un error grave: si el motor no puede usar algo, debe avisarlo.

Además (2026-12-13): se trabaja solo en `main`, sin ramas aparte. La conexión de Werewolf Atrium y las herramientas MCP con sus permisos están en `docs/integraciones/HERRAMIENTAS_MCP.md`.

## Forma de trabajo

- Responde al dueño **en español y en lenguaje simple**.
- Corre las pruebas antes y después de cambiar código.
- Commit al terminar cada cambio que funcione, en español, citando el requisito o hallazgo (`R-09`, `H-52`). No subas a GitHub si no te lo pidieron.
- Reporta siempre qué quedó implementado, parcial o pendiente.
- Estilo visual: oscuro, sobrio y premium, acentos violeta y morado, sin rosa ni magenta dominante; legible y navegable con teclado.
