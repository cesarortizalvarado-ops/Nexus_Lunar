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

## Formato de Gemini y Muse (antes de probarlo)

Las pruebas con Gemini y Muse van **al final**. Antes hay que cerrar el formato: decidir cuáles de estas
cosas, que hoy se hacen en pantalla o por MCP, también deben llegar por Drive:

- horario de sueño (entre semana y fin de semana) y tipo de trabajo predeterminado;
- rutinas; productos, existencias y consumo de la despensa; favorito o evitar; enlace alimento-producto;
- cuentas, días de quincena, empleos y perfil;
- pausar o terminar metas.

Con eso decidido: agregar los eventos, fijar `LEEME_FORMATO.md`, el usuario actualiza la memoria de cada
agente y se prueban. Del clima solo falta **la hora a la que Muse lo manda** (sugerencia: antes de las 05:00).

## Werewolf Atrium (chat e IA)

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
probada: 418 pruebas). **Cargar los datos reales es lo último**, con Nexus completo al 100 %.

## Medición de lo que falta por MCP (2026-12-17)

Medido contra el código, no contra `TRES_VIAS.md` (que es del 12 de diciembre). Hay 253 operaciones que escriben; 100 herramientas MCP. De las 253, **93 de uso diario no tienen herramienta propia** (sin contar sistema, respaldos, bibliotecas ni IA, que quedan fuera a propósito). Ojo: algunas se cubren de otra forma (por ejemplo, `nexus_propose_operation` deja una propuesta que tú aceptas), así que **no se puede decir «todo se puede por MCP»**. Lo que falta, por área:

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

## Decisiones que esperan al usuario

- **Seguridad por MCP: decidida el 2026-12-16** (falta construir lo marcado «por construir»):
  - Permisos de la IA: **automático con deshacer** en todas las áreas, con bitácora de cada acción (ya existe).
    **Finanzas pasa a «pedir confirmación»**, pero cada caso debe dejar un **aviso visible** en pantalla que solo se
    quite al confirmar o cancelar. **Por construir:** hoy, con «pedir confirmación», la IA recibe un error
    («Autorización explícita ausente») y no queda nada pendiente para ti (comprobado con una prueba en el motor).
  - Lo que está en duda: la IA lo **deja pendiente con aviso visible** (mismo mecanismo que arriba) y se resuelve con
    tu «sí». **Decidido el 2026-12-17:** las menciones siguen venciendo a las 48 h y las propuestas a los 7 días.
  - Carpeta compartida: **sin cambios**: cero fricción; todo lo que pueda ser automático, lo es.
  - Modo datos reales: **no debe existir**. Solo la purga (una sola frase de confirmación). **Por construir:** quitar
    «Marcar inicio de datos reales» y el flag `productionDataStarted` (purge-service, ecosystem-hub-service, Ajustes).
  - Modelo de IA: **solo el usuario lo cambia**. **Decidido el 2026-12-17:** ya no se mantiene «solo local»: la conexión con
    modelos potentes ya existe por Drive (Muse y Gemini Tasks) y Atrium podrá sumar modelos de nube por API que convivan
    con el local, activados **solo con autorización del usuario**. Esto reemplaza «un solo modelo» y «solo local» de
    `VISION.md` (§6, §9, §10): falta que el usuario apruebe el cambio de texto de `VISION.md`. Por confirmar: qué datos
    de Nexus puede leer un modelo de nube. Mensaje para Atrium: `atrium/MENSAJE_PARA_ATRIUM_2026-12-17.md`.
  - Datos reales: se cargan **solo cuando Nexus esté completo al 100 %**; mientras, Demo 40 es la fuente.
- Cambiar tú el `client_id` propio de rclone antes de abril de 2027: **lo hará después**; la guía quedó reescrita
  paso a paso en `DRIVE_KUBUNTU.md`.
- Qué más debe llegar por Drive: **decidido el 2026-12-16: nada más por ahora** (la configuración queda fuera).
- Pedir al equipo de Atrium lo de `docs/temporal/atrium/PEDIDO_AL_EQUIPO_ATRIUM.md` (ya incluye la respuesta de Nexus
  a su solicitud) y autorizar la conexión cuando cierren su auditoría.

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

Ollama con las herramientas nuevas, Open-Meteo, Gemini y Muse escribiendo en Drive, y la lectura de
tickets con la IA dentro de Nexus. Las pruebas simulan sus respuestas.

## Limpieza del código

- Revisado el 2026-12-16: no hay archivos de código huérfanos (que nadie importe).
- Módulos anteriores sin pantalla (`availability_*`, `adaptation.*`, panel clínico fijo): se **conservan** como base
  de la semana de alivio (decidido el 2026-12-16).
- Panel clínico con rangos fijos en el código (`clinical-reference-library.js`).
- Se queda: `knowledge_documents` (contenido de las bibliotecas), `inferLibrarySpaces` y `normalizeSpaces`.

## Más adelante

- Espacios como vista de avances y más personalizados (fase 2 de `VISION.md`).
- Cargar los datos reales, cuando Nexus esté terminado.
- Apps del ecosistema (Efecto Luna Music, Animación, Motion, Escuela).
