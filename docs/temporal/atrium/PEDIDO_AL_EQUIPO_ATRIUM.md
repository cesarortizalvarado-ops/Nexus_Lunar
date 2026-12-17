# Pedido al equipo técnico de Werewolf Atrium (2026-12-16)

Para pegar o compartir con la sesión que construye Atrium. Escrito desde Nexus Lunar. Nexus **ya está listo**
del lado suyo; lo que falta es de Atrium. Contexto completo: `docs/temporal/atrium/PARA_WEREWOLF_ATRIUM.md`
(§3 qué copiar, §7 qué significa «funciona tal cual», §8 cómo probar sin riesgo, §12 estado) y el contrato en
`docs/integraciones/HERRAMIENTAS_MCP.md`.

## Qué necesita Atrium para quedar listo para conectar con Nexus

1. **Cerrar la auditoría antes de conectar.** En su `PLAN.md`, Fase 4, queda abierto: «Resolver o aceptar
   explícitamente los hallazgos pendientes A1–A3 y A5–A12». Cada uno se corrige o se acepta por escrito, con el
   visto bueno del usuario. Su `CLAUDE.md` prohíbe conectar con Nexus antes de eso.
2. **Autorización expresa del usuario para conectar.** Sin ella no se abre ninguna conexión, ni de lectura.
3. **Fase 5: el espacio «Nexus» como módulo del SDK común**, sin lógica de Nexus en el núcleo de Atrium:
   conversación diaria por fecha local, historial, comandos rápidos sin modelo, consultas de agenda y pagos con
   fechas exactas, propuestas (aceptar y rechazar), deshacer, dictado y lectura en voz alta, aviso de crisis.
4. **Transporte hacia Nexus:** cliente MCP por el socket local `$XDG_RUNTIME_DIR/nexus-lunar/mcp.sock`
   (`POST /mcp`, JSON-RPC). Cada `tools/call` lleva `params._meta.nexus` con `app: "werewolf-atrium"`,
   `conversacion`, `origen` (`pedido` o `inferido`), `peticion` (lo que escribió el usuario), `modelo` y
   `permiso`. Descubrir las herramientas con `tools/list` (hoy son 97), no copiarlas a mano.
5. **Deshacer:** usar `nexus/actions` y `nexus/undo {actionId}`. Comprobar que alcanza para que el botón
   «Deshacer» del chat funcione igual que hoy (Atrium solo deshace lo suyo).
6. **Aviso de crisis emocional obligatorio** (`src/shared/crisis-guard.js` de Nexus como referencia). Nexus se
   queda con el suyo.
7. **Reglas que Atrium debe respetar** (decididas por el usuario):
   - Solo modelos locales (Ollama), elegidos por el usuario; sin nube.
   - La IA nunca arma el plan semanal. No hay aprobación por frase: la aprueba el usuario (o la IA local cuando
     él se lo pide) y, si no, se sella sola el sábado a las 23:00.
   - Lo que el usuario pide se registra directo; lo inferido se marca como inferido (`nexus_infer`).
   - Atrium **nunca abre la base de datos de Nexus**; solo habla por el socket.
   - Fuera del alcance de la IA: borrado definitivo, restaurar, purga, importar archivos y bibliotecas, agregar
     fichas, cambiar permisos.
8. **Probar sin riesgo:** solo con Demo 40, otra carpeta y otro puerto (`NEXUS_LUNAR_PORT=4399`), siempre con
   `RCLONE_CONFIG=/dev/null NEXUS_LUNAR_SIN_RED=1`; nunca con `~/AsistentePersonal` como carpeta del puente ni
   tocando `data/`. Una Nexus recién arrancada enciende sola el respaldo a Drive.
9. **Nexus debe estar abierto** para que Atrium funcione; si no, Atrium avisa con un error claro y no abre otro motor.

## Lo que NO es de Atrium

- Cambios en Nexus (más herramientas, permisos, quitar el chat de Nexus = N7): los pide el usuario en la sesión de
  Nexus. Atrium no modifica la carpeta de Nexus.
- N7 (quitar el chat y la IA de Nexus) se hace al final, cuando Atrium ya haga todo lo de la lista §7 del documento
  de arranque.

## Cómo sabrá el usuario que está listo

Cuando Atrium pase la lista de §7 de `PARA_WEREWOLF_ATRIUM.md` contra una Nexus con Demo 40, con el usuario
mirando, y los hallazgos A1–A12 estén cerrados o aceptados.

---

## Respuesta de Nexus a la solicitud de Atrium (2026-12-16)

Revisado contra el código (97 herramientas, 415 pruebas, `test/atrium-socket.test.js`). Solo se implementó lo que faltaba.

| # | Requisito | Estado |
|---|---|---|
| 1 | Socket `$XDG_RUNTIME_DIR/nexus-lunar/mcp.sock`, `POST /mcp`, JSON-RPC, atendido por el núcleo abierto | Ya estaba. Permisos 0600; no abre otro motor ni otra base |
| 2 | `tools/list` dinámico | Ya estaba (hoy 97; el número cambia, no lo copien) |
| 3 | `params._meta.nexus` (`app`, `conversacion`, `origen`, `peticion`, `modelo`, `permiso`) conservado en la bitácora | Ya estaba. En la bitácora: «Atrium · pediste: «…»» y la conversación `atrium:<conversacion>` |
| 4 | Fecha local y zona horaria | **Hecho ahora.** `nexus/clock` y `initialize` (en `result.nexus`) devuelven `{hoy, hora_local, zona_horaria, ahora_utc}`. La zona sale del sistema de la persona (o de `NEXUS_LUNAR_TIMEZONE`) |
| 5 | Contexto, agenda, pagos con fechas exactas, propuestas, procesos; pedido contra `nexus_infer` | Ya estaba (`nexus_morning_brief`, `nexus_day_agenda`, `nexus_dated_payments`, `nexus_current_week`, `nexus_list_pending_proposals`, `nexus_night_context`…). `inferido` solo escribe con `nexus_infer` |
| 6 | `nexus/actions` y `nexus/undo {actionId}` | Ya estaba, solo para lo que originó Atrium (`atrium:*`) |
| 7 | Fuera de la IA: borrado definitivo, restaurar, purgar, importar, fichas, permisos | Ya estaba, con una prueba que lo vigila. Aviso: `nexus_recover_from_trash` (sacar algo de la papelera) existe, pero Atrium lo tiene bloqueado; use `nexus/undo` |
| 8 | Semana: la IA no la arma; aprobar a pedido del usuario; sin aprobación, sella el sábado 23:00; sin frase | Ya estaba; **se agregaron pruebas**. `nexus_week_approve` no recibe ninguna frase y exige `origen: "pedido"` con la petición |
| 9 | Resumen matutino y lectura de tickets sin IA | Ya estaba; **se agregó una prueba** de que el resumen no llama a ningún modelo |

**Qué cambia para Atrium:** nada obligatorio salvo leer `result.nexus` de `initialize` (o llamar a `nexus/clock`) para la fecha de la conversación diaria.

### Cómo preparar Demo 40 sin riesgo (para la prueba integrada, cuando el usuario la autorice)

Nada de esto toca `data/` ni `~/AsistentePersonal`. Cambien `RUTA` por una carpeta temporal suya (no dentro de Nexus ni de Atrium).

```bash
cd /home/dante/PROYECTOS/Apps/Nexus_Lunar && RUTA=/tmp/atrium-demo40 && mkdir -p $RUTA && node scripts/seed-demo-40.js --dir=$RUTA/data
```

```bash
cd /home/dante/PROYECTOS/Apps/Nexus_Lunar && RUTA=/tmp/atrium-demo40 && RCLONE_CONFIG=/dev/null NEXUS_LUNAR_SIN_RED=1 NEXUS_LUNAR_DATA_DIR=$RUTA/data NEXUS_LUNAR_BACKUP_DIR=$RUTA/b NEXUS_LUNAR_PORT=4399 NEXUS_LUNAR_SOCKET=$RUTA/mcp.sock node src/index.js
```

- `NEXUS_LUNAR_SIN_RED=1` **apaga la puerta de Atrium** si no se da `NEXUS_LUNAR_SOCKET`; por eso la prueba lo pone con una ruta temporal. El socket real (`$XDG_RUNTIME_DIR/nexus-lunar/mcp.sock`) no se usa en la prueba.
- Con `RCLONE_CONFIG=/dev/null` el respaldo a Drive falla de forma segura (se ve «No se pudo subir a Drive» en el arranque y es lo esperado).
- Comprobado con curl: `nexus/clock` y `tools/list` responden; el socket queda con permisos `srw-------`.
- Al terminar: Ctrl+C y borrar la carpeta temporal.
- Atrium no abre la base por su cuenta ni arranca Nexus; el usuario lo arranca.
