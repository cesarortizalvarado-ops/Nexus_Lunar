# Pendientes de Nexus Lunar

Lista viva: solo lo que falta hoy. Actualizado: 2026-12-16. Lo ya hecho está en el historial de Git.
Se borra con `docs/temporal/` al terminar Nexus.

## Interfaz definitiva, en tres olas (aprobado el 2026-12-16)

Base: la Especificación v1.0 (estructura) y la guía para el equipo técnico (cifras y uso).

- **Ola 1:**
  - Implementado: un solo peso con su fecha; disponible, saldo y comprometido con su cuenta a la vista; sin
    peso en 14 días el menú usa el último que haya.
  - Parcial (2026-12-17): semáforo en Finanzas, Inicio (hábitos) y Nutrición (comidas, existencias); estados vacíos
    con guía en Inicio, Agenda del día, movimientos y Nutrición (`public/js/ui-kit.js`, para usarlos en el resto);
    iconos de línea en menú y títulos de Inicio (faltan los demás títulos); letra de 13 px (la agenda conserva etiquetas
    pequeñas para no recortar y quedan textos fijos pequeños en algunas plantillas).
- **Ola 2:**
  - Implementado: tablero de Finanzas (disponible, gastado contra presupuesto, por pagar, en qué se fue,
    último anotado); «Pagado» en un toque con deshacer (aviso, o «Quitar» el mismo día); gasto y cobro en uno o dos toques con deshacer.
  - Hecho el 2026-12-16 (bloques 1 a 3): «Anotar rápido» en Inicio (gasto en dos toques con deshacer y peso del día);
    monto editable al marcar «Pagado»; el mes de «Gastado» se corta en hora local; herramienta MCP para quitar un
    movimiento (`nexus_void_transaction`).
- **Ola 3:**
  - Implementado: tablero común de los espacios con «Lo que toca» (lo calcula el motor, `proximos` del resumen),
    anotar en dos toques, «Hecho hoy» con «Quitar» y deshacer de cada registro (Hogar, Familia, Vida, Aprendizaje,
    Trabajo y Creador; Fiscal usa el mismo código, pero su pestaña solo aparece si el espacio está encendido).
    Nombres de las cifras en lenguaje simple. Proyectos, Metas y Hábitos: cifras del panorama, estados en español,
    deshacer al marcar hecha una tarea o archivar, y una marca de hábito equivocada se puede quitar.
  - Parcial: una persona sin «cada cuántos días contactarla» no aparece en «Lo que toca»; el tablero de Fiscal no
    se probó en el navegador; el tablero no recomienda cuánto tiempo dedicar (eso lo decide el motor semanal).
  - Pendiente: revisión tuya de estos tableros. Hecho después: Fiscal probado en el navegador y herramienta MCP para quitar un registro suelto de un espacio (`nexus_space_undo_event`).

Decisiones del 2026-12-16:

- Comprometido = pagos que vencen hasta el próximo ingreso, más lo vencido sin pagar.
- Un trámite que no cabe no se parte solo: queda en «sin espacio».
- Cuando las quincenas queden fijas, un pago que cambie muestra un aviso sin reescribir el plan.

**Bloque 1 (motor), hecho el 2026-12-16:** la quincena y el mes quedan fijos al publicarse (`period_plans`, esquema v42)
y lo que cambie después solo se avisa en la pantalla del periodo; los pagos fijos y los compromisos con fecha pueden ser de monto
**estimado** (`estimated` / `amount_estimated`, «≈» en pantalla; casilla «monto aproximado» en el editor de pagos fijos
y `estimated` en `nexus_add_commitment`). Parcial: las suscripciones y las compras aún no tienen esa marca, ni hay
casilla en pantalla para los compromisos con fecha. Leer un periodo no escribe nada: el reloj interno lo fija (cada minuto, sin depender de Drive).

**Bloque 2, hecho el 2026-12-16:** siete paneles con datos de Nexus (`GET /api/panels?id=`): dinero (ahorro del
mes, colchón en meses, inversiones aparte), cuidado y contactos de emergencia, para tu contador (deducibles, guía
por régimen y descarga del año), desperdicio de la despensa, lo que te ayuda, aciertos por tema y proyectos de la
quincena. Cada panel dice cómo llenarlo si faltan datos. Parcial: «Aciertos por tema» se llena por el puente
(`registro_espacio` con `tema`) o por MCP; falta el campo «tema» en el formulario de Aprendizaje.

**Bloque 3, hecho el 2026-12-16:** el puente acepta `tarea_hecha`, `pago_hecho` y `registro_espacio` (con deshacer);
herramientas MCP `nexus_void_transaction`, `nexus_archive_habit` y `nexus_space_undo_event`; el ticket viaja con
su foto en el respaldo (probado). Los hábitos, el ánimo, el sueño, las comidas y el entrenamiento ya llegaban por
`real-diario`. Guía del `client_id` propio de rclone en `DRIVE_KUBUNTU.md`.

## Que el usuario pruebe la interfaz nueva (2026-12-13)

Aprobado y hecho: hábitos con casillas y extras del día en Inicio; pagos en ventanilla con 30 min; charla de
actualización configurable; sin pausas; rutinas con el día real; una línea por hábito; «sin espacio» como
tarjetas; sugerencias con botón; tableros de Salud física, Nutrición y Salud mental; tarjetas grandes;
bibliotecas solo en su sección, con plantillas; Quincena solo dinero y Mes de fechas.

Falta de ese plan:

- **Cada plan queda fijo al crearse** (hoy la quincena y el mes se recalculan hasta que terminan): requiere motor.
- **Cantidad estimada o confirmada** en pagos, suscripciones y compras de la quincena: requiere motor.
- **Tableros de las demás áreas** (Finanzas, Trabajo, Aprendizaje, Familia, Hogar, Vida y ocio, Transversales),
  después de que el usuario revise los de Salud.

Detalles vistos al construir:

- Archivar un hábito todavía no tiene herramienta MCP.
- «Tengo que ir a pagarlo» solo se marca en el editor de compromisos.
- Las sugerencias con botón son solo para hábitos.

**Después:** limpieza del código (ver abajo).

## Formato de Gemini y Muse

**Hecho (2026-12-16 y 17):** el formato está cerrado y **probado de nuestro lado** (`test/formato-drive.test.js`: la tabla de
instrucciones contra el contrato, envíos válidos, malos, repetidos y corregidos, el real del día, y los errores comunes
de una IA: BOM, ```json, números como texto, `7:00`, mayúsculas y acentos, extensión equivocada). Nexus acepta lo
inequívoco y rechaza lo ambiguo (`"78,4"`, `14/12/2026`) con acuse. Las tres guías traen «Errores comunes». La hora del
clima de Muse: antes de las 05:00. Decidido: nada más por Drive por ahora.

**Falta (lo haces tú):** la prueba real con Gemini y Muse siguiendo `PROTOCOLO_PRUEBA_GEMINI_MUSE.md` (5 pruebas, 20
minutos), y actualizar la memoria de cada agente con las instrucciones vigentes. Las pruebas automáticas simulan a la IA; falta ver cómo
escribe de verdad.

## Werewolf Atrium (chat e IA)

**Actualización 2026-12-19:** el equipo de Atrium renunció; se trabaja desde esta sesión. Plan por bloques en `PLAN_INTEGRACION_ATRIUM_NEXUS.md`. Ya se aceptó `nexus_leave_pending` inferido y se documentó la visión de varios chats con perfiles, modelo por chat y cola única.

- Decidido el 2026-12-13: el chat y la IA pasan a Atrium **sin cambiar nada**: solo cambia dónde está el
  chat y quién controla el modelo; los permisos por área son los mismos. Se hace entre las dos sesiones
  cuando Atrium esté listo para recibirlo, paso a paso.
- Atrium debe poder deshacer lo mismo que el chat de Nexus (hoy solo lo suyo; fue precaución de diseño, no
  una decisión del usuario).
- Al trasladar, revisar además lo que hoy no es igual:
  cada escritura pide la frase del usuario y lo inferido solo entra por `nexus_infer`. Además viven en el
  chat de Nexus las respuestas sin IA, la elección de herramientas, el resumen de la mañana y la lectura
  de tickets.
- Al final: quitar el chat de Nexus (N7). Mientras tanto, falta probar las herramientas MCP nuevas con el
  modelo de verdad (el chat de Nexus recibe como mucho 12 por mensaje).

## Orden decidido el 2026-12-17

Primero lo pequeño, para que se cierre y no se pierda; luego la interfaz; después, en este orden, **quitar el chat y la
IA de Nexus (N7, cuando Atrium pase su aceptación)** y **probar con Gemini y Muse el formato** (la parte de Nexus ya está
probada: 431 pruebas). **Cargar los datos reales es lo último**, con Nexus completo al 100 %.

## Medición de lo que falta por MCP (2026-12-17)

Medido contra el código, no contra `TRES_VIAS.md` (que es del 12 de diciembre). Hay 253 operaciones que escriben; 105 herramientas MCP (tras las agregadas ese día). De las 253, **93 de uso diario no tienen herramienta propia** (sin contar sistema, respaldos, bibliotecas ni IA, que quedan fuera a propósito). Ojo: algunas se cubren de otra forma (por ejemplo, `nexus_propose_operation` deja una propuesta que tú aceptas), así que **no se puede decir «todo se puede por MCP»**. Lo que falta, por área:

- **Agenda y tiempo:** crear, mover y confirmar eventos del calendario; pagos fijos (completar y cancelar); ventanas de disponibilidad y bloques de tiempo.
- **Ejecución:** iniciar, pausar y terminar una ejecución o sesión de trabajo; resultados y observaciones.
- **Finanzas:** transferencias entre cuentas, reembolsos, corregir un movimiento, presupuestos, reservas, liquidar compromisos, importar CSV del banco.
- **Inventario y compras:** crear y recibir compras, ajustar existencias, pagos y correcciones de consumo.
- **Hábitos y rutinas:** pausar y reanudar hábitos, cambiar su frecuencia, corregir una ocurrencia; editar rutinas, agregar y reordenar pasos, ejecutarlas.
- **Metas, proyectos y tareas:** cambiar estado y etapa de proyectos, relacionarlos con metas y tareas, dependencias, actividades, prioridades, relaciones entre personas.
- **Memoria:** corregir, relacionar y retirar recuerdos; registrar fuentes y evidencias.
- **Noche y planeación:** confirmar el ajuste de la noche; el borrador automático.

**Ya agregado el 2026-12-17 (105 herramientas, todas con bitácora y deshacer):** `nexus_calendar_event` (crear, editar, mover, confirmar, cancelar), `nexus_pause_habit`, `nexus_record_transfer`, `nexus_save_reserve` (crear y liberar) y `nexus_correct_memory`.

**Sigue sin herramienta, y por qué:** lo que hoy **no tiene operación inversa** (no se podría deshacer, y cada herramienta debe poder): relacionar proyectos, metas y tareas, dependencias entre tareas, pasos de rutinas (agregar y reordenar), retirar recuerdos, presupuestos, compras de despensa, pagos de despensa, ejecuciones y sesiones de trabajo, bloques de tiempo y disponibilidad. Para cada una hay que crear primero su operación inversa y luego la herramienta. Cuando Atrium lo necesite, se hacen por tandas; mientras tanto, esas cosas se hacen en pantalla o con `nexus_propose_operation`.

## Decisiones del usuario (2026-12-16 y 17) y su estado

- **Construido el 2026-12-17:**
  - Permisos de la IA: automático con deshacer en todas las áreas, con bitácora. **Finanzas pide confirmación** con aviso
    visible hasta confirmar, cancelar o vencer (7 días); la IA deja dudas pendientes con el mismo aviso y las resuelve con
    tu «sí». Menciones vencen a las 48 h y propuestas a los 7 días.
  - Sin «modo datos reales»: solo la purga, con una sola frase.
  - Carpeta compartida: sin cambios (cero fricción).
  - `VISION.md` actualizado: varios modelos, solo el usuario los cambia; la nube va por Atrium con su autorización.
- **Sigue abierto:** qué datos de Nexus puede leer un modelo de nube (mientras tanto Atrium lo trata como datos que salen
  del equipo). Los datos reales se cargan solo con Nexus al 100 %; Demo 40 es la fuente.
- Cambiar tú el `client_id` propio de rclone antes de abril de 2027: **lo hará después**; la guía quedó reescrita
  paso a paso en `DRIVE_KUBUNTU.md`.
- Qué más debe llegar por Drive: **decidido el 2026-12-16: nada más por ahora** (la configuración queda fuera).
- Pasar al equipo de Atrium `docs/temporal/atrium/MENSAJE_PARA_ATRIUM_2026-12-17.md` (trae la respuesta de Nexus, la
  novedad de la confirmación de Finanzas y qué les falta) y autorizar la conexión cuando cierren su auditoría.

**Revisado el 2026-12-16:** pantallas nuevas (Inicio «Anotar rápido», paneles, aviso de cambios en Mes y quincena):
el usuario dice que están bien. Subir `main` a GitHub: **autorizado**.

**Hecho el 2026-12-16 (bloque 5):** Atrium recibe la fecha local y la zona horaria (`nexus/clock`, `initialize`);
pruebas de las reglas de la semana y de que el resumen de la mañana no llama a modelos; pruebas del formato que llega
por Drive (`test/formato-drive.test.js`: la tabla de `INSTRUCCIONES_AGENTES.md` contra el contrato, envíos válidos,
malos, repetidos y corregidos, y el real del día). Hallazgo corregido: el tipo `proyecto` no estaba en las
instrucciones de Gemini. 415 pruebas, `prueba:f114` 49/49, `simular:semana` 44/44.

**Decidido el 2026-12-16:** sale todo a Drive y se respalda todo; la foto del ticket se conserva y viaja en el
respaldo; se conservan la adaptación (`adaptation.*`), las ventanas de disponibilidad (`availability_*`) y el
panel clínico con rangos fijos (`clinical-reference-library.js`) como base de la «semana de alivio» de
`VISION.md` §5 (se reutilizan en la fase 2; no hay que borrarlos). Se borraron `entregas/`, `data-demo40/` y
`test/perfiles/` (siguen en el historial de Git; `data-demo40/` se recrea con `npm run seed:demo40`).
Quedan sin tocar `data/app-window-profile/` (287 MB, caché de la ventana) y `docs/temporal/`, que se borra al
terminar Nexus.

## Detalles pendientes

- Hora en que se aprueba la semana: **decidido, solo en pantalla**.
- Fuera por decisión previa (no por MCP): importar archivos y bibliotecas, borrar definitivo, restaurar y purga.
- Despensa: solo descuenta las comidas marcadas y los productos enlazados a un alimento.
- Vencido y rechazado usan el mismo estado; hoy nada aprende de ellos.

## A mediano plazo (decidido el 2026-12-13)

Archivo del banco (CSV), Google Fit y ActivityWatch con datos reales.

## Sin probar con servicios reales

Ollama con las herramientas nuevas (105), Open-Meteo y Gemini y Muse escribiendo en Drive de verdad. Las pruebas simulan sus respuestas.

## Limpieza del código

- Revisado el 2026-12-16: no hay archivos de código huérfanos (que nadie importe).
- Módulos anteriores sin pantalla (`availability_*`, `adaptation.*`, panel clínico fijo): se **conservan** como base
  de la semana de alivio (decidido el 2026-12-16).
- Se queda: `knowledge_documents` (contenido de las bibliotecas), `inferLibrarySpaces` y `normalizeSpaces`.

## Interfaz y limpieza: lo que queda (2026-12-17)

- Extender semáforo, estados vacíos con guía e iconos de línea (`public/js/ui-kit.js`, `semaforo.js`) a Salud, Metas y
  hábitos, Aprendizaje, Mente y los demás espacios; letra de 13 px en algunas plantillas.
- Revisión tuya de los tableros de los espacios.
- Código: limpio (sin huérfanos). Queda decidir qué se borra con N7 (inventario en `atrium/N7_RETIRO_DEL_CHAT_Y_LA_IA.md`).

## Más adelante

- Espacios como vista de avances y más personalizados (fase 2 de `VISION.md`).
- Cargar los datos reales, cuando Nexus esté terminado.
- Apps del ecosistema (Efecto Luna Music, Animación, Motion, Escuela).


## Estado al 2026-12-19 (sesión de integración con Atrium)

**Hecho:**
- MCP: `nexus_task_dependency` y `nexus_time_block` (con operación inversa `timeBlocks.update`). 107 herramientas.
- Interfaz: iconos de línea y estados vacíos con guía en Salud (citas), Mente (sueño) y «Lo que toca» de los espacios.
- Atrium: perfiles de chat, modelo preferido por chat, cola única con prioridades y `snapshot()`, proveedores de nube
  (registro, activación visible por app con vencimiento, cola de nube aparte, sin respaldo automático al local),
  «sí»/«no» para un único aviso pendiente. Se quitó el panel «Propuestas» (vía única: avisos).

**Sigue pendiente (Nexus):**
- MCP sin herramienta (necesitan primero su operación inversa): relacionar proyectos/metas/tareas, pasos de rutinas,
  retirar recuerdos, presupuestos, compras y pagos de despensa, sesiones de trabajo, disponibilidad.
- Interfaz: semáforo, vacíos e iconos en Metas y hábitos, Aprendizaje y los demás espacios; los tableros los revisa el usuario.
- N7 (quitar chat e IA de Nexus): después de la aceptación §7 con el usuario presente.

**Sigue pendiente (Atrium):** falta construir las pantallas del selector de perfil/modelo/cola y de activación de nube
en la interfaz (la API local, el IPC y `preload` ya están), adaptadores reales de proveedores de nube (hoy solo la
interfaz común), borrador semanal/noche/alertas del espacio Nexus, comandos de voz, pruebas de errores (Nexus cerrado,
versión incompatible) y verificación de instalación limpia. Aceptación §7 y conexión real: con el usuario presente.

**Del usuario:** prueba real con Gemini y Muse; `client_id` de rclone; qué datos puede ver un modelo de nube; datos reales al final.
