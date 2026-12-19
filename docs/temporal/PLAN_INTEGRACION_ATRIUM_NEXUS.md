# Plan para integrar Atrium y Nexus (2026-12-19)

El equipo de Atrium renunció. Ahora Atrium (`/home/dante/PROYECTOS/Apps/Werewolf_Atrium`) también se trabaja desde esta sesión, con commit en cada repositorio, solo datos ficticios y sin abrir la conexión real hasta la aceptación (§7 de `atrium/PARA_WEREWOLF_ATRIUM.md`) con el usuario presente.

## Visión del usuario (centro de modelos y chats)
Atrium es el centro de modelos de IA y de chats del ecosistema: cada aplicación tiene su espacio, con **uno o varios chats propios** (por ejemplo «Qwl Parlamento» necesitará que el modelo tome varias personalidades, cada una con su historial y capacidades). El usuario controla qué modelo usa cada chat; una **cola única** evita cargar dos modelos o dos procesos locales a la vez; un modelo de nube (con su autorización) puede trabajar en paralelo al local; y Atrium conecta unas aplicaciones con otras. Ya está en `design_draft.md` de Atrium: espacios por aplicación, política de conversación, un modelo local y cola, nube aparte, router MCP. **Se agregó el 2026-12-19** la sección «Varios chats por espacio y perfiles de conversación» (perfiles, historial por perfil, modelo por chat, cola con prioridades). Falta construirlo (2 tareas nuevas en su `PLAN.md`).

## Bloques (en orden; cada uno con pruebas y commit)
| # | Bloque | Dónde | Estado |
|---|---|---|---|
| 1 | Revisar Atrium, corregir su verificación (tipos y una prueba), dejar el diseño de perfiles | Atrium | **Hecho** (118 pruebas, 22 de contrato) |
| 2 | Nexus acepta `nexus_leave_pending` inferido (Atrium lo pidió) | Nexus | **Hecho** |
| 3 | Unificar «propuestas» con los avisos de confirmación: una sola vía (`nexus_leave_pending` + `nexus_resolve_confirmation`). Atrium ya no usa propuestas (panel y herramientas quitados); `nexus_propose_operation` y `nexus_list_pending_proposals` siguen en Nexus solo hasta N7 | Nexus + Atrium | **Hecho** (2026-12-19) |
| 4 | Fase 5, espacio Nexus: chat diario con fecha local, lecturas y escrituras, avisos de Finanzas (confirmar/cancelar), deshacer solo lo suyo, borrador semanal y aprobación, noche, alertas, cola de IA | Atrium | Parcial: el cliente de Atrium ya se probó contra Nexus con Demo 40 (lecturas, escritura, aviso de Finanzas, duda inferida, deshacer); falta la interfaz completa y la aceptación |
| 5 | Perfiles de chat, modelo por chat y cola única con prioridades; guía y módulo ficticio con dos personalidades | Atrium | Pendiente |
| 6 | Proveedores API de nube intercambiables (activación visible, sin elegir proveedor) | Atrium | Pendiente |
| 7 | Prueba de punta a punta con Demo 40 (otra carpeta, otro puerto) y aceptación de §7 con el usuario presente | Ambos | Pendiente |
| 8 | N7: quitar el chat y la IA de Nexus (inventario en `atrium/N7_RETIRO_DEL_CHAT_Y_LA_IA.md`) | Nexus | Después del 7 |

## Lo que sigue en Nexus (independiente de Atrium)
- Herramientas MCP que faltan (necesitan operación inversa primero): relaciones proyecto-meta-tarea, pasos de rutinas, presupuestos, compras de despensa, sesiones de trabajo, bloques de tiempo.
- Interfaz: extender semáforo, estados vacíos e iconos a Salud, Metas, Aprendizaje, Mente y demás espacios; el usuario revisa los tableros.
- El usuario: prueba real con Gemini y Muse (`PROTOCOLO_PRUEBA_GEMINI_MUSE.md`), `client_id` de rclone (antes de abril de 2027).
- Decisión abierta: qué datos de Nexus puede leer un modelo de nube.
- Al final: cargar los datos reales.


## Avance al 2026-12-19
- Bloque 5 (perfiles, modelo por chat, cola única): **hecho** en la capa de datos, servicios, API local, IPC y renderer del espacio. Falta el selector visible de modelo y la vista de la cola en la ventana.
- Bloque 6 (nube): **hecho** el registro, la activación con confirmación nativa, el enrutador y la cola aparte; faltan adaptadores reales por proveedor y la pantalla de activación.
- Confirmar con «sí» (decisión del usuario): hecho en el espacio Nexus de Atrium.
- Bloques 7 y 8 (aceptación §7 y N7): siguen esperando al usuario presente.
