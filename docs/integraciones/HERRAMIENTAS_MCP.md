# Herramientas MCP de Nexus y sus permisos

Generado con `node scripts/herramientas-mcp.js` (107 herramientas). No editar a mano.

## Conexión de Werewolf Atrium

- Socket de Linux `$XDG_RUNTIME_DIR/nexus-lunar/mcp.sock` (solo tu usuario; sin red, URL ni token). Existe mientras Nexus está abierto.
- `POST /mcp` con JSON-RPC del MCP. Si Nexus está cerrado, Atrium avisa con un error: no usar `npm run mcp`, que abre otro motor.
- Cada `tools/call` lleva `params._meta.nexus`: `{app: "werewolf-atrium", conversacion, origen: "pedido" | "inferido", peticion, modelo?, permiso?: "lectura" | "escritura"}`.
- `inferido` solo puede escribir con `nexus_infer`. Aprobar la semana exige `pedido`.
- `nexus/actions` lista lo que hizo Atrium y `nexus/undo {actionId}` lo deshace (solo lo suyo).
- **Pedir confirmación (Finanzas, desde 2026-12-17):** una escritura de un área en «pedir confirmación» no se ejecuta: la respuesta es `{executed: false, pendiente: true, confirmacionId, mensaje, vence}` (no es un error) y en Nexus queda un aviso visible hasta que el usuario lo confirme o cancele (o venza a los 7 días). Al confirmar se ejecuta con su bitácora y deshacer, atribuida a la conversación original. `nexus_leave_pending` deja una duda pendiente (con o sin acción); `nexus_resolve_confirmation {id, confirm}` resuelve un aviso solo con la respuesta del usuario; `nexus_list_pending_confirmations` los lista.
- `nexus/clock` (y el resultado de `initialize`, en `result.nexus`) devuelve la fecha y hora locales de Nexus y su zona horaria: `{hoy, hora_local, zona_horaria, ahora_utc}`. Atrium abre su conversación diaria con `hoy`.
- Nexus calcula sin IA el resumen de la mañana (`nexus_morning_brief`) y la lectura de tickets que ya llegan como texto. La IA no arma el plan semanal: edita el borrador que arma el motor. `nexus_week_approve` no pide ninguna frase y exige `origen: "pedido"` con la petición del usuario; sin aprobación, Nexus sella el sábado a las 23:00.

## Cómo auditar

- **Permisos:** Ajustes → Permisos y Bitácora. Por área: solo lectura, con confirmación, o automático con deshacer. Los tres niveles permiten leer. Vale lo más estricto entre eso y el `permiso` que declare Atrium.
- **Lo que hizo la IA:** la Bitácora; lo de Atrium dice "Atrium · pediste: «…»".
- **No existe herramienta** para borrar definitivamente, restaurar, purgar, respaldar, importar archivos o bibliotecas, agregar fichas ni cambiar permisos. Una prueba lo vigila.

## Herramientas

| Herramienta | Qué hace | Área del permiso | Para qué |
|---|---|---|---|
| `nexus_get_system_status` | Lee | — | Consulta el estado general del núcleo Nexus Lunar, versión de esquema SQLite y módulos. |
| `nexus_get_readiness_and_alerts` | Lee | — | Evalúa datos faltantes obligatorios/recomendados para la agenda semanal y alertas deterministas de estrés y gastos hormiga. |
| `nexus_get_sync_bundle` | Lee | — | Genera paquete compacto del día y plan semanal para sincronización con la app compañera de Android. |
| `nexus_get_ecosystem_feed` | Lee | — | Consulta el estado actualizado del ecosistema Nexus Lunar filtrado para una app satélite (academy_owl, efecto_luna_music, finance_app, etc.). |
| `nexus_list_operations` | Lee | — | Lista el catálogo de operaciones disponibles en el núcleo Nexus Lunar. |
| `nexus_get_dashboard_projects_goals` | Lee | — | Obtiene resumen de metas, proyectos, tareas pendientes, finanzas y factibilidad. |
| `nexus_get_dashboard_habits_mood` | Lee | — | Obtiene cumplimiento de hábitos, rachas y registros emocionales (ánimo, energía, estrés). |
| `nexus_get_master_calendar` | Lee | — | Consulta el calendario maestro del mes: fechas importantes, cumpleaños, pagos y bloques. |
| `nexus_get_finance_summary` | Lee | — | Consulta saldos, ingresos, gastos y dinero disponible por moneda. |
| `nexus_list_goals` | Lee | — | Lista objetivos personales y su impacto financiero/tiempo/salud (resourceImpact). |
| `nexus_list_projects` | Lee | — | Lista proyectos personales activos o archivados. |
| `nexus_list_tasks` | Lee | — | Lista tareas pendientes o completadas. |
| `nexus_list_habits` | Lee | — | Lista hábitos registrados y su frecuencia. |
| `nexus_list_routines` | Lee | — | Lista rutinas diarias/semanales con sus pasos. |
| `nexus_get_spaces_snapshot` | Lee | — | Consulta perfil personal, biometría, panel clínico, empleos y compromisos. |
| `nexus_get_unpaid_commitments` | Lee | — | Detecta pagos recurrentes o suscripciones vencidas sin registrar en el periodo actual. |
| `nexus_search_libraries` | Lee | — | Busca en las bibliotecas de conocimiento (alimentos, recetas, ejercicios, rutinas, tablas, fórmulas). |
| `nexus_search_knowledge` | Lee | — | Busca documentos en bibliotecas de conocimiento (recetas, nutrición, guías). |
| `nexus_search_memory` | Lee | — | Busca registros en la memoria personal. |
| `nexus_list_inventory_stock` | Lee | — | Consulta existencias actuales en despensa/inventario. |
| `nexus_list_pending_proposals` | Lee | — | Lista las propuestas estructuradas pendientes de confirmación humana. |
| `nexus_propose_operation` | Propone; tú aceptas | — | Registra una propuesta estructurada segura pendiente de confirmación humana (nunca modifica datos directamente). |
| `nexus_receive_ecosystem_signal` | Recibe avisos de otra app | — | Recibe un avance o señal informativa desde una aplicación del ecosistema (ej. |
| `nexus_create_task` | Escribe (bitácora y deshacer) | growth | Crea una nueva tarea en Metas y Hábitos (con registro automático para Deshacer). |
| `nexus_toggle_task_status` | Escribe (bitácora y deshacer) | growth | Marca una tarea como completada o cambia su estado (PENDING, IN_PROGRESS, COMPLETED, CANCELLED). |
| `nexus_create_goal` | Escribe (bitácora y deshacer) | growth | Crea una nueva meta personal (con impacto financiero o de tiempo opcional). |
| `nexus_log_habit` | Escribe (bitácora y deshacer) | growth | Registra el cumplimiento diario de un hábito por su ID o nombre. |
| `nexus_check_save` | Escribe (bitácora y deshacer) | health | Crea o cambia un check diario del usuario (una pregunta con respuestas para elegir). |
| `nexus_check_answer` | Escribe (bitácora y deshacer) | health | Anota la respuesta del usuario a un check del día (los checks vienen en nexus_night_context). |
| `nexus_questionnaire_answer` | Escribe (bitácora y deshacer) | health | Guarda un cuestionario contestado (phq9, gad7, who5; los pendientes vienen en nexus_night_context con sus preguntas y opciones). |
| `nexus_habit_momentary` | Escribe (bitácora y deshacer) | growth | Marca un hábito como "de un momento" (tomar agua, una vitamina): no aparta hueco en la agenda y solo se palomea en la noche. |
| `nexus_get_sleep_schedule` | Lee | — | Consulta a qué hora duerme y despierta el usuario: entre semana y, si tiene otro, sábado y domingo. |
| `nexus_set_sleep_schedule` | Escribe (bitácora y deshacer) | health | Cambia el horario de sueño que Nexus usa para armar la agenda. |
| `nexus_get_night_talk` | Lee | — | Consulta a qué hora es la charla de actualización del día y cuánto dura. |
| `nexus_set_night_talk` | Escribe (bitácora y deshacer) | inbox | Cambia la hora (HH:MM) o los minutos de la charla de actualización. |
| `nexus_record_finance_transaction` | Escribe (bitácora y deshacer) | finance | Registra un gasto o ingreso real en Finanzas usando una cuenta activa. |
| `nexus_pay_due` | Escribe (bitácora y deshacer) | finance | Marca como pagado un pago que viene (de committed_items del resumen de finanzas) y anota el gasto. |
| `nexus_log_mood` | Escribe (bitácora y deshacer) | mental | Registra check-in emocional en Salud Mental (ánimo, energía y estrés de 1 a 5). |
| `nexus_update_weight` | Escribe (bitácora y deshacer) | health | Actualiza el peso actual en Salud Física (en kg). |
| `nexus_capture_inbox` | Escribe (bitácora y deshacer) | inbox | Captura rápidamente una idea, pendiente o nota en la Bandeja de Entrada (Inbox). |
| `nexus_add_space_record` | Escribe (bitácora y deshacer) | learning | Agrega un elemento a un Espacio de Vida (learning, home_logistics, creative, career, social, family_care, fiscal). |
| `nexus_toggle_space_record` | Escribe (bitácora y deshacer) | learning | Marca/desmarca o edita un registro existente de un Espacio de Vida. |
| `nexus_morning_brief` | Lee | — | Resumen de la mañana calculado por Nexus: plan del día ya ajustado (con motivo de cada cambio), pagos, ahorro y fechas del día, semana de alivio, molestias y pendientes de anoche. |
| `nexus_week_draft` | Escribe (bitácora y deshacer) | inbox | Borrador de la semana (domingo AAAA-MM-DD): bloques con su id, entregables (menú, compras, rutina, pagos), lo que quedó sin espacio y qué cambió en la última versión. |
| `nexus_week_draft_edit` | Escribe (bitácora y deshacer) | inbox | Cambia el borrador de la semana por pedido del usuario: action move (item_id, start HH:MM, date opcional), resize (item_id, minutes), remove (item_id) o add (title, date, start, minutes, kind). |
| `nexus_week_draft_constraint` | Escribe (bitácora y deshacer) | inbox | Restricción del usuario para un día del borrador ("el miércoles nada después de las 20:00"): after y/o before en HH:MM. |
| `nexus_week_approve` | Escribe (bitácora y deshacer) | inbox | Aprueba y sella la semana. |
| `nexus_day_agenda` | Lee | — | Agenda de un día ya resuelta: plan aprobado con sus ajustes o, si no hay, el borrador. |
| `nexus_dated_payments` | Lee | — | Pagos, apartados de ahorro y avisos con fecha entre dos días. |
| `nexus_current_week` | Lee | — | La semana en curso: inicio, estado y versión aprobada. |
| `nexus_add_commitment` | Escribe (bitácora y deshacer) | finance | Agrega un pago recurrente (nombre, monto, día del mes). |
| `nexus_record_commitment_payment` | Escribe (bitácora y deshacer) | finance | Marca pagado un pago recurrente; con account_id registra además el gasto. |
| `nexus_adjust_goal` | Escribe (bitácora y deshacer) | growth | Cambia la fecha objetivo, la descripción o la prioridad de una meta. |
| `nexus_save_memory` | Escribe (bitácora y deshacer) | inbox | Guarda algo que el usuario pidió recordar. |
| `nexus_night_context` | Lee | — | Sesión nocturna: plan del día (con ajustes), bloques sin registrar, ajustes por confirmar e inferencias sin revisar. |
| `nexus_night_record_reality` | Escribe (bitácora y deshacer) | inbox | Sesión nocturna: registra lo que el usuario DIJO que pasó con un bloque del día (item_id del contexto) o algo fuera de plan (sin item_id, con title). |
| `nexus_night_record_checkin` | Escribe (bitácora y deshacer) | health | Sesión nocturna: registro del día que el usuario dijo (horas de sueño, ánimo 1-5, energía 1-5, estrés 1-5, peso, resumen). |
| `nexus_infer` | Escribe (bitácora y deshacer) | inbox | Obligatoria para todo lo que el usuario NO dijo explícitamente. |
| `nexus_night_record_meals` | Escribe (bitácora y deshacer) | inbox | Registra qué pasó con las comidas del menú del día. |
| `nexus_night_add_molestia` | Escribe (bitácora y deshacer) | health | Registra una molestia física que el usuario dijo con sus palabras ("me duele la rodilla un poco"). |
| `nexus_night_molestia_sigue` | Escribe (bitácora y deshacer) | health | Respuesta del usuario a "¿Sigue la molestia en <zona>?" (las pendientes vienen en molestias_por_confirmar del contexto de la noche). |
| `nexus_mention_resolve` | Escribe (bitácora y deshacer) | inbox | Resuelve algo que Nexus solo mencionó (no lo registró por la política de inferencias). |
| `nexus_night_close` | Escribe (bitácora y deshacer) | inbox | Cierra la sesión nocturna: confirma ajustes de hoy (answers: {id: true/false}), aprende gustos y deja los ajustes de mañana. |
| `nexus_add_important_date` | Escribe (bitácora y deshacer) | social | Guarda una fecha importante (cumpleaños, aniversario, renovación o plazo) en el Calendario Maestro. |
| `nexus_space_query` | Lee | — | Consulta elementos estructurados de los espacios Creativo, Trabajo/Carrera, Aprendizaje, Hogar/Trámites, Social/Ocio o Citas Médicas (excluye automáticamente registros marcados como sensibles). |
| `nexus_space_summary` | Lee | — | Obtiene los indicadores (KPIs), elementos que requieren atención y eventos recientes de un espacio temático (creative, career, learning, home_logistics, social, health_medical). |
| `nexus_space_save` | Escribe (bitácora y deshacer) | creative | Crea o actualiza un elemento estructurado en un espacio temático (ideas, piezas creativas, cursos, notas atómicas, entregables, bienes, documentos, personas, planes, ocio, viajes, citas médicas o medicación). |
| `nexus_space_log_event` | Escribe (bitácora y deshacer) | creative | Registra un evento sobre un elemento de espacio (sesión de estudio, servicio/mantenimiento que recalcula próxima fecha, contacto con persona, pago o hito) y opcionalmente enlaza gasto/ingreso en Finanzas. |
| `nexus_space_link` | Escribe (bitácora y deshacer) | creative | Conecta dos entidades dentro de Nexus Lunar (ej. |
| `nexus_save_project` | Escribe (bitácora y deshacer) | growth | Crea un proyecto o cambia uno: nombre, descripción, etapas, etapa actual, fechas y estado (ACTIVE, PAUSED, COMPLETED, ARCHIVED). |
| `nexus_set_goal_status` | Escribe (bitácora y deshacer) | growth | Pausa (ON_HOLD), retoma (ACTIVE), da por lograda (ACHIEVED, PARTIALLY_ACHIEVED), abandona (ABANDONED) o archiva (ARCHIVED) una meta. |
| `nexus_create_habit` | Escribe (bitácora y deshacer) | growth | Crea un hábito. |
| `nexus_create_routine` | Escribe (bitácora y deshacer) | growth | Crea una rutina (nombre, descripción, categoría y pasos). |
| `nexus_add_product` | Escribe (bitácora y deshacer) | nutrition | Da de alta un producto de la despensa (nombre, unidad, categoría y cantidad mínima). |
| `nexus_set_stock` | Escribe (bitácora y deshacer) | nutrition | Deja la existencia de un producto en la cantidad que hay hoy (con caducidad opcional AAAA-MM-DD). |
| `nexus_record_consumption` | Escribe (bitácora y deshacer) | nutrition | Anota que se gastó una cantidad de un producto de la despensa. |
| `nexus_set_food_preference` | Escribe (bitácora y deshacer) | nutrition | Marca un alimento, receta, ejercicio o rutina de las bibliotecas como favorita, neutral, evitar o nunca. |
| `nexus_link_food_product` | Escribe (bitácora y deshacer) | nutrition | Enlaza un alimento de las bibliotecas con un producto de la despensa (gramos por unidad). |
| `nexus_create_account` | Escribe (bitácora y deshacer) | finance | Crea una cuenta de dinero (nombre, tipo, moneda y saldo confirmado opcional). |
| `nexus_set_paydays` | Escribe (bitácora y deshacer) | finance | Cambia tus días de quincena (lista de días del mes). |
| `nexus_receipt_to_expense` | Escribe (bitácora y deshacer) | finance | Registra como gasto un ticket guardado que aún no tiene gasto. |
| `nexus_save_employment` | Escribe (bitácora y deshacer) | career | Agrega, cambia o quita (remove=true) un empleo o actividad, con su horario e ingreso. |
| `nexus_set_work_default` | Escribe (bitácora y deshacer) | career | Tipo de trabajo que se usa si no dices otro: empresa, independiente, creador, app, o null para ninguno. |
| `nexus_update_profile` | Escribe (bitácora y deshacer) | health | Cambia datos de tu perfil sin borrar lo demás: biometrics (peso, altura, etc.) y weeklyFoodBudgetMinor (presupuesto semanal de comida en centavos). |
| `nexus_record_clinical_panel` | Escribe (bitácora y deshacer) | health | Guarda los resultados de un análisis clínico (panel). |
| `nexus_set_weather_city` | Escribe (bitácora y deshacer) | home_logistics | Cambia la ciudad del clima. |
| `nexus_set_periods_publish_time` | Escribe (bitácora y deshacer) | home_logistics | Hora (HH:MM) en que se publican los planes de quincena y mes el último día del periodo. |
| `nexus_check_drive` | Escribe (bitácora y deshacer) | inbox | Solo cuando el usuario lo pida. |
| `nexus_publish_plans` | Escribe (bitácora y deshacer) | inbox | Solo cuando el usuario lo pida. |
| `nexus_void_transaction` | Escribe (bitácora y deshacer) | finance | Quita un movimiento de dinero (ya no cuenta). |
| `nexus_archive_habit` | Escribe (bitácora y deshacer) | growth | Archiva un hábito (deja de aparecer en el día y la semana; el historial se conserva). |
| `nexus_space_undo_event` | Escribe (bitácora y deshacer) | creative | Quita un registro suelto de un espacio (servicio, contacto, sesión…) y deja el elemento como estaba. |
| `nexus_leave_pending` | Escribe (bitácora y deshacer) | inbox | Cuando NO estés seguro de algo (un dato dudoso, una acción que el usuario no pidió claro), déjalo pendiente con un aviso visible en Nexus en vez de adivinar. |
| `nexus_calendar_event` | Escribe (bitácora y deshacer) | growth | Calendario: crea un evento (accion «crear»: title, start_at, end_at con zona horaria ISO), cambia sus datos («editar»), lo mueve («mover»: id, start_at, end_at), lo confirma («confirmar») o lo cancela («cancelar»). |
| `nexus_pause_habit` | Escribe (bitácora y deshacer) | growth | Pausa un hábito (accion «pausar») o lo reanuda («reanudar»). |
| `nexus_task_dependency` | Escribe (bitácora y deshacer) | growth | Hace que una tarea dependa de otra (accion «agregar») o quita esa dependencia («quitar»). |
| `nexus_time_block` | Escribe (bitácora y deshacer) | growth | Bloques de tiempo del día: crear (accion «crear»: start_at, end_at, block_type opcional), mover («mover»: id, start_at, end_at) o quitar («quitar»: id). |
| `nexus_record_transfer` | Escribe (bitácora y deshacer) | finance | Mueve dinero entre dos cuentas tuyas (de la misma moneda). |
| `nexus_save_reserve` | Escribe (bitácora y deshacer) | finance | Aparta dinero para algo (accion «crear»: name, amount, currency, purpose) o libera una reserva («liberar»: id o name). |
| `nexus_correct_memory` | Escribe (bitácora y deshacer) | inbox | Corrige el texto de un recuerdo que ya está guardado (id y content nuevo). |
| `nexus_undo_action` | Escribe (bitácora y deshacer) | inbox | Deshace una acción de la bitácora (id de nexus_list_actions). |
| `nexus_review_action` | Escribe (bitácora y deshacer) | inbox | Marca una acción como revisada: KEPT (la dejo) o MODIFIED (la cambié). |
| `nexus_recover_from_trash` | Escribe (bitácora y deshacer) | inbox | Recupera algo de la papelera (id de nexus_list_trash). |
| `nexus_resolve_confirmation` | Escribe (bitácora y deshacer) | inbox | Resuelve un aviso pendiente (id en nexus_list_pending_confirmations o en la respuesta «pendiente»). |
| `nexus_list_actions` | Lee | — | Últimas acciones de la bitácora, con su id y si se pueden deshacer. |
| `nexus_list_trash` | Lee | — | Lo que está en la papelera y se puede recuperar. |
| `nexus_list_pending_confirmations` | Lee | — | Avisos que esperan la decisión del usuario: acciones de áreas en «pedir confirmación» y dudas dejadas pendientes. |
