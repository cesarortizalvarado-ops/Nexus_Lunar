# Pendientes de Nexus Lunar

Lista viva: solo lo que falta hoy. Actualizado: 2026-12-16. Lo ya hecho está en el historial de Git.
Se borra con `docs/temporal/` al terminar Nexus.

## Interfaz definitiva, en tres olas (aprobado el 2026-12-16)

Base: la Especificación v1.0 (estructura) y la guía para el equipo técnico (cifras y uso).

- **Ola 1:**
  - Implementado: un solo peso con su fecha; disponible, saldo y comprometido con su cuenta a la vista; sin
    peso en 14 días el menú usa el último que haya.
  - Parcial: semáforo (solo en Finanzas); estados vacíos (cifras «0 de 0» y cuenta sin crear); iconos de línea
    (solo el menú lateral; en lo demás se quitaron los emojis); letra de 13 px (la agenda conserva etiquetas
    pequeñas para no recortar y quedan textos fijos pequeños en algunas plantillas).
- **Ola 2:**
  - Implementado: tablero de Finanzas (disponible, gastado contra presupuesto, por pagar, en qué se fue,
    último anotado); «Pagado» en un toque con deshacer (aviso, o «Quitar» el mismo día); gasto y cobro en uno o dos toques con deshacer.
  - Pendiente: registro en un toque fuera de Finanzas (atajos en Inicio); cambiar el monto al marcar
    «Pagado»; herramienta MCP para anular un movimiento
    (la de pagar ya existe, `nexus_pay_due`, con deshacer); el mes de «Gastado» se corta en hora UTC.
- **Ola 3:**
  - Implementado: tablero común de los espacios con «Lo que toca» (lo calcula el motor, `proximos` del resumen),
    anotar en dos toques, «Hecho hoy» con «Quitar» y deshacer de cada registro (Hogar, Familia, Vida, Aprendizaje,
    Trabajo y Creador; Fiscal usa el mismo código, pero su pestaña solo aparece si el espacio está encendido).
    Nombres de las cifras en lenguaje simple. Proyectos, Metas y Hábitos: cifras del panorama, estados en español,
    deshacer al marcar hecha una tarea o archivar, y una marca de hábito equivocada se puede quitar.
  - Parcial: una persona sin «cada cuántos días contactarla» no aparece en «Lo que toca»; el tablero de Fiscal no
    se probó en el navegador; el tablero no recomienda cuánto tiempo dedicar (eso lo decide el motor semanal).
  - Pendiente: revisión tuya de estos tableros; herramienta MCP para quitar un registro suelto de un espacio.

Decisiones del 2026-12-16:

- Comprometido = pagos que vencen hasta el próximo ingreso, más lo vencido sin pagar.
- Un trámite que no cabe no se parte solo: queda en «sin espacio».
- Cuando las quincenas queden fijas, un pago que cambie muestra un aviso sin reescribir el plan.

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

## Decisiones que esperan al usuario

- Seguridad por MCP: permisos de la IA, qué sale de la computadora, carpeta compartida, respaldo a Drive,
  modo datos reales, resolver lo que está en duda, modelo de IA.
- Al borrar la información de un ticket, ¿se conserva la foto?
- Antes de abril de 2027: `client_id` propio para rclone.
- Paneles de los bocetos sin motor (hoy no se muestran; preguntar antes de construir): gasto de cuidado,
  contactos de emergencia, «lo que te ayuda», «para tu contador» (descargar todo), sugerir deducibles y
  lista por régimen, gasto y desperdicio, indicadores de dinero, inversiones aparte, aciertos por tema,
  avance de proyectos en la quincena.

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

## Limpieza del código (después de la revisión de la interfaz)

- Módulos anteriores sin pantalla: ventanas de disponibilidad (`availability_*`) y adaptación (`adaptation.*`).
- Panel clínico con rangos fijos en el código (`clinical-reference-library.js`).
- Se queda: `knowledge_documents` (contenido de las bibliotecas), `inferLibrarySpaces` y `normalizeSpaces`.

## Más adelante

- Espacios como vista de avances y más personalizados (fase 2 de `VISION.md`).
- Cargar los datos reales, cuando Nexus esté terminado.
- Apps del ecosistema (Efecto Luna Music, Animación, Motion, Escuela).
- Planes viejos de auditoría de perfiles: `test/perfiles/`.
