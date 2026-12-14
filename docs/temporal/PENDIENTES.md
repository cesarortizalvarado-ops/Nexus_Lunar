# Pendientes de Nexus Lunar

Lista viva: solo lo que falta hoy. Actualizado: 2026-12-13. Lo ya hecho está en el historial de Git.
Se borra con `docs/temporal/` al terminar Nexus.

## Sigue ahora: revisión de la interfaz (observaciones del usuario, 2026-12-13)

Plan por bloques **propuesto, falta que el usuario lo apruebe**. Lo aprobado y sellado no cambia: se verá desde
el borrador siguiente.

**Bloque 1 · Inicio y agenda**
- Hábitos en una lista con casillas junto a avisos, próximos 7 días y bandeja; solo ocupan hora los que piden
  tiempo (leer sí, tomar agua no).
- Cumpleaños, pagos y ahorro como «extras del día», sin hora; si piden traslado (banco, OXXO) llevan 30 min.
  Las citas conservan su hora.
- «Sin espacio» como tarjetas: clic para elegir día, hora y minutos, sin perder el enlace con la tarea.
- Sugerencias con botón para aplicarlas.
- Pausas de 10 min a elección del usuario.
- Charla de actualización del día, con hora y duración en Ajustes.
- Rutinas con el día real; un hábito marcado, una sola línea en la bitácora.

**Bloque 2 · Quincena y mes**
- Quincena solo de dinero (ahorro, suscripciones, compras), con cantidad estimada o confirmada.
- Mes: vista general de fechas importantes, sin detalle.
- Cada plan queda fijo al crearse: cambiar una semana o quincena no cambia la quincena o el mes ya creados.

**Bloque 3 · Espacios y bibliotecas**
- Tarjetas grandes, con la forma de las imágenes (1280×800), agrupadas por color.
- Quitar las bibliotecas de cada área (quedan en Bibliotecas, con su área); no mostrar las vacías.
- Botón para descargar las plantillas (importar y exportar ya existen).

**Bloque 4 · Tableros visuales por área, de una en una**
- Avances en gráficas, cuadrículas y casillas para actualizar con clics, poco texto.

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
