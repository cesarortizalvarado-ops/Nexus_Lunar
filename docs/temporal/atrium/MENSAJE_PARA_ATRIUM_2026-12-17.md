# Mensaje para el equipo técnico de Werewolf Atrium (2026-12-17)

Para pegar en la sesión que construye Atrium. Escrito desde Nexus Lunar con las decisiones del usuario.
Antecedentes: `PEDIDO_AL_EQUIPO_ATRIUM.md` (incluye la respuesta de Nexus a su solicitud del 2026-12-16 y cómo preparar Demo 40).

---

Hola, equipo de Atrium. Resumen de dónde está Nexus y qué les pedimos preparar.

## 1. Lo que ya está listo en Nexus (no hace falta que esperen nada)

- Socket `$XDG_RUNTIME_DIR/nexus-lunar/mcp.sock`, `POST /mcp`, JSON-RPC; `tools/list` dinámico (hoy 97 herramientas);
  `params._meta.nexus` con `app`, `conversacion`, `origen`, `peticion`, `modelo`, `permiso`, conservado en la bitácora;
  `nexus/actions` y `nexus/undo {actionId}` (solo lo que originó Atrium).
- **Nuevo:** `nexus/clock` y `initialize` (en `result.nexus`) devuelven `{hoy, hora_local, zona_horaria, ahora_utc}`. Abran la
  conversación diaria con `hoy`.
- Pruebas automáticas de lo que pidieron (semana sin frase, sin aprobar por inferencia, sin IA en el resumen de la mañana,
  herramientas prohibidas ausentes). 418 pruebas pasan.

## 2. Decisiones del usuario que afectan a Atrium

1. **Modelos de nube por API.** El usuario quiere poder añadirlos en Atrium y que **convivan con el modelo local**: mientras el
   local trabaja en algo, Atrium puede activar uno de nube para otros procesos, **solo con autorización del usuario**.
   Atrium es el centro de control de IA de todo el ecosistema. Pedimos: (a) que cada activación de un modelo de nube pida la
   autorización del usuario y quede visible cuál modelo está activo; (b) que en cada `tools/call` envíen siempre el
   `modelo` real (y `permiso`), para que la bitácora de Nexus diga qué modelo hizo cada cosa. *Por confirmar con el usuario:*
   qué datos de Nexus puede leer un modelo de nube. Hasta que lo diga, traten las lecturas por MCP como datos que salen de
   la computadora y avísenlo en pantalla.
2. **Permisos de la IA:** automático con deshacer en todas las áreas (con bitácora). **Finanzas pasará a «pedir
   confirmación»**: la acción no se ejecuta, queda un aviso visible en Nexus hasta que el usuario la confirme o cancele.
   *Hoy* (antes de construirlo) Nexus responde con un error «Autorización explícita ausente» a las escrituras de un área en
   «pedir confirmación». Cuando esté construido les avisamos la forma exacta de la respuesta (prevista: resultado con
   `pendiente: true` y el id de la propuesta). Prepárense para mostrar «esperando tu confirmación en Nexus» en vez de un error.
3. **Lo dudoso:** la IA lo deja pendiente con aviso. Las menciones de la IA vencen a las **48 h** y las propuestas a los
   **7 días**; vencer no es un «no». No asuman que un pendiente existe para siempre.
4. **No habrá «modo datos reales»**: solo la purga, y la purga nunca pasa por la IA.
5. **Datos reales:** se cargan al final, cuando Nexus esté completo. Todas las pruebas con Demo 40.
6. **Orden:** quitar el chat y la IA de Nexus (N7) está entre los siguientes pasos, no al final de todo. Cuando Atrium pase
   la lista de §7 de `PARA_WEREWOLF_ATRIUM.md` contra Nexus con Demo 40, con el usuario mirando, se traslada.

## 3. Qué les pedimos preparar (en este orden)

1. Cerrar o aceptar por escrito, con el visto bueno del usuario, los hallazgos A1–A3 y A5–A12 de su auditoría.
2. Fase 5: el espacio «Nexus» con paridad del chat (conversación diaria por fecha local, historial, comandos rápidos sin
   modelo, consultas de agenda y pagos con fechas exactas, propuestas aceptar/rechazar, deshacer, dictado y lectura en voz
   alta, aviso de crisis).
3. Mostrar en el chat los pendientes de confirmación de Nexus (punto 2.2) y los vencimientos (2.3).
4. Dejarnos dicho **qué falta y para cuándo**, para ordenar el traslado; y cualquier herramienta o campo nuevo que necesiten de
   Nexus: se lo piden al usuario y lo hace la sesión de Nexus (Atrium no modifica la carpeta de Nexus).
5. Cuando estén listos, el usuario autoriza la conexión y se prueba contra Demo 40 en carpeta y puerto aparte
   (`RCLONE_CONFIG=/dev/null NEXUS_LUNAR_SIN_RED=1`, con `NEXUS_LUNAR_SOCKET` temporal: pasos en `PEDIDO_AL_EQUIPO_ATRIUM.md`).

Recordatorios: Atrium nunca abre la base de Nexus; Nexus debe estar abierto; si no lo está, avisar con un error claro.

## Novedad: confirmación de Finanzas (agregada el 2026-12-17)

Las escrituras de Finanzas ya **no se ejecutan** al llamarlas. La respuesta de `tools/call` **no es un error**:

```json
{ "executed": false, "pendiente": true, "confirmacionId": "…", "mensaje": "Esperando tu confirmación en Nexus: Anotar un gasto de $450 en comida", "vence": "2026-12-24T…" }
```

- Atrium debe decirle al usuario que la acción espera su confirmación en Nexus (hay un aviso visible en todas las pantallas), y **no** reintentarla ni mostrarla como hecha.
- Si el usuario responde «sí» o «no» en la conversación de Atrium: `nexus_resolve_confirmation {id, confirm: true|false}`, solo con esa respuesta. Al confirmar se ejecuta con su bitácora y deshacer, atribuida a la conversación original.
- Para dejar algo en duda sin adivinar: `nexus_leave_pending {mensaje, herramienta?, argumentos?}`. `nexus_list_pending_confirmations` lista lo que espera. Los avisos vencen a los 7 días (vencer no cambia nada).
- Las lecturas ya no piden `origen` ni `peticion`. Ahora hay 105 herramientas (se sumaron `nexus_calendar_event`, `nexus_pause_habit`, `nexus_record_transfer`, `nexus_save_reserve` y `nexus_correct_memory`, todas con deshacer) (siempre se descubren con `tools/list`).
