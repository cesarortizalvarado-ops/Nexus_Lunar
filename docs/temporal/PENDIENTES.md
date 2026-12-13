# Pendientes de Nexus Lunar

Lista viva. Al terminar Nexus, este archivo se borra junto con `docs/temporal/`.
Actualizado: 2026-12-12 (después del bloque D). **Para retomar, empieza por `docs/temporal/CONTEXTO_SIGUIENTE_SESION.md`.**

---

## Plan bloque D (aprobado el 2026-12-12) ✅

Si una sesión se corta, retomar desde el primer paso sin ✅. Cada paso tiene su commit.
Decidido: solo motor (las pantallas van con la interfaz nueva); los tres cuestionarios cada 2 semanas el
domingo en la noche y los checks propios a diario; los checks no cuentan en las 8 preguntas; comida
"parcial" descuenta la mitad; ubicación por IP con `ipapi.co`.

| Paso | Qué es | Estado |
|---|---|---|
| D1 | Clima: ciudad por internet, corregir escribiendo solo el nombre | ✅ |
| D2 | Hábitos sin avisos; los de un momento no ocupan hueco; todos se marcan en la noche | ✅ |
| D3 | PHQ-9, GAD-7, WHO-5 y checks propios (app/MCP); Línea de la Vida | ✅ |
| D4 | Checks y hábitos en el archivo diario de Gemini y sus instrucciones | ✅ |
| D5 | Despensa de tickets descontada según las comidas marcadas | ✅ |
| D6 | Tickets: enlazar imagen, guardar renglones sin gasto, deshacer en un paso | ✅ |
| D7 | Demo 40, pruebas completas, documentos, unir a `main` y subir | ✅ |

---

## Plan de la interfaz (aprobado el 2026-12-13)

Hecho: paso 0 (bocetos en `bocetos/index.html`, sin comentarios del usuario todavía) paso 1 (menú, estilo B, fondo e imágenes) y paso 2 (Inicio y Cierre del día; la vista vieja de Inicio quedó como «Panorama»). Sigue el paso 3 (Agenda). Faltan 3 a 7. **Hecho el paso 3** (2026-12-13): Día, Semana (cuadrícula con arrastrar y estirar en el borrador), Quincena y Mes; los bocetos de la ronda 5 quedaron aprobados. «Horarios de trabajo y fechas» es una pestaña provisional de Agenda: en el paso 4 pasa a Trabajo y Familia. La tarjeta «Ritual mensual» se retiró (sus cifras están en Mes y Panorama). **Hecho el paso 4** (2026-12-13): Fiscal dentro de Finanzas y Creador de contenido dentro de Trabajo; jornada de app y tipo de trabajo predeterminado; visor de tickets y foto de ticket por la carpeta compartida (`gasto.foto`); calendario de 4 semanas en Familia; hábitos y ánimo por día en Salud mental; cada tarjeta con su dato. **Hecho el paso 5** (2026-12-13): Proyectos (con sus etapas), Metas y Hábitos en pantallas propias; semana de hábitos para marcar; «de un momento» al crear y después. **Hecho el paso 6** (2026-12-13): Bibliotecas por área y Ajustes en cinco grupos; un solo modelo (ya estaba). Sin hacer, por no tener motor: buscar en todas las bibliotecas y descargar plantilla desde esa pantalla. El horario distinto en fin de semana (bocetos) es motor nuevo y no está en los pasos: preguntar. Las tarjetas Fiscal y Creativo del menú Espacios son provisionales: en el paso 4 Fiscal entra en Finanzas y Creativo en Trabajo.

0. Bocetos de Bibliotecas y Ajustes (no existen); una sola revisión.
1. Base: menú, estilo B, fondo e imágenes de tarjetas.
2. Inicio y Cierre del día (hábitos, checks, cuestionarios; aviso de semana sin aprobar).
3. Agenda Día, Semana, Quincena y Mes, con aprobar arriba.
4. Espacios con pantalla propia (captura de jornada, tipo de trabajo predeterminado, visor de tickets).
5. Proyectos, Metas y Hábitos (incluye «de un momento»).
6. Bibliotecas y Ajustes (un solo modelo).
7. Quitar las pantallas viejas, pruebas y revisión en la app real.

Recomendaciones aceptadas: chat y Ollama se quedan como hoy hasta que Atrium funcione; los 7
paneles «falta motor» de los bocetos no se muestran; agregar la foto del ticket por Drive; las imágenes de
tarjetas van en una carpeta que ponga el usuario. Formato de Muse: hecho; falta confirmar la hora del clima.

---

## 0. Hecho en este bloque (R0 a R6, 11 de diciembre)

| Paso | Qué quedó |
|---|---|
| R0 | Resultados de los 4 expertos y su síntesis: `docs/temporal/expertos/SINTESIS.md` |
| R1 | Sincronizar `AsistentePersonal/` con Drive usando rclone: `docs/integraciones/DRIVE_KUBUNTU.md` |
| R2 | Puente versión 2 con `AGemini/`, `AMuse/` y `NexusLunar/`: capturas, lo real del día, diferencias, acuses y cambios al borrador |
| R3 | Bibliotecas: una por área de vida (lista cerrada), menú central **📚 Bibliotecas**, espacios solo de consulta. Demo dividida en 4 bibliotecas |
| R4 | Preferencias por pieza con 4 niveles (favorita, neutral, mejor evitar, nunca), guardadas en el perfil; las usan el menú y la rutina |
| R5 | Mes y quincena hacia adelante (pagos, apartados, prorrateo, margen libre) y su publicación en el puente sin montos |

## 1. Decisiones que esperan al usuario

Ninguna por ahora (los planes viejos de la carpeta compartida ya se borraron).

## 1.1 Después del bloque D: parcial o pendiente

- **Pantallas (van con la interfaz nueva):** marcar un hábito como "de un momento", checks y cuestionarios, hábitos en el cierre de la noche y visor de tickets. Hoy se hace conversando (MCP) o por Gemini.
- **Gemini y Muse, al final (decidido el 2026-12-12):** primero Nexus funcionando al 100; después el usuario actualiza la memoria de cada agente con **todo** lo que necesita saber (no solo la regla 9) y se hacen las pruebas de formato de entrega con los dos.
- **Despensa:** solo descuenta las comidas que se marcan y los productos enlazados a un alimento de la biblioteca.
- **Vencido y rechazado usan el mismo estado** (mención `DISMISSED`, propuesta `REJECTED`); se distinguen por la línea `pending.expire` de la bitácora. Hoy nada aprende de esos estados.
- **Marcar un bloque de hábito** deja dos líneas en la bitácora (lo que pasó y el hábito); cada una se deshace por separado.
- **Lectura de tickets con la IA real:** probada una vez fuera de Nexus con Gemma 4 12B; las pruebas simulan la respuesta.
- **Metas de la rutina en pantalla:** la lista de sesiones del borrador muestra el día que sugiere la biblioteca, no el día en que quedó en la agenda (los planes publicados ya usan la agenda). Va al rediseño.

## 1.2 Peticiones del usuario (2026-12-12, después del bloque C)

- ✅ **Ticket contado dos veces:** corregido (mismo importe y día: no se registra solo, decide el usuario). Desde D6 la imagen queda enlazada a ese gasto.
- **La imagen del ticket se conserva** (`data/files/vault/receipts/`, entra en los respaldos). Lo habitual es que Gemini o Muse manden solo texto; Nexus también debe leer la imagen si se la pasan.
- **Para la interfaz nueva:** ver la imagen; marcar la información como útil, pasarla a histórico o borrarla. Falta decidir si al borrar la información se conserva la imagen.
- **Subir `main` a GitHub** cuando se pida.
- Con la interfaz nueva: capturar la jornada de app y elegir el tipo de trabajo predeterminado (opcional).
- Atrium: conectar desde su lado (contrato en `docs/integraciones/HERRAMIENTAS_MCP.md`); en Nexus faltan N6 (más acciones para la IA) y N7 (quitar chat e IA, incluidos resumen de la mañana y tickets).
- **Werewolf_IA (centro de IA):** decidido separarlo; plan en `/home/dante/PROYECTOS/Apps/Werewolf_IA/PLAN.md`. Ahora se llama Werewolf Atrium (carpeta `../Werewolf_Atrium`); arranque en `docs/temporal/atrium/PARA_WEREWOLF_ATRIUM.md`, con N6 y N7 pendientes en Nexus.

## 2. A medias


| Tema | Qué pasa hoy |
|---|---|
| **Un solo sistema de espacios (R-22)** | ✅ Resuelto en C5: todo se guarda en `space_items`; las notas viejas se migraron (v37) y quedaron archivadas |
| **Búsqueda en bibliotecas** | Por palabras, con cita. La búsqueda por significado (R-21) se retiró de Ajustes en C5 porque nada la usaba; se retoma si hace falta |
| **Servicios reales sin probar** | Ollama conversando, Open-Meteo, CSV de un banco real, Google Fit, ActivityWatch, y Gemini Tasks/Neon y Meta Muse escribiendo en Drive a través de rclone. Las pruebas simulan sus respuestas |
| **Experiencia** | Varias pantallas parecen panel administrativo; los espacios abren en formularios, no en una vista de avances |

## 3. Huecos de la agenda determinista

Resueltos en C2: dependencias entre tareas, proyectos por etapas, ritmo de peso con tope semanal, IMC y manifiesto de entradas.

| Hueco | Efecto |
|---|---|
| Datos clínicos a medias | Panel clínico con rangos fijos en el código (`clinical-reference-library.js`) que solo usa el motor viejo de espacios |
| Preferencias por pieza (R4, lo que falta) | El asistente y el puente todavía no pueden marcar preferencias (solo la pantalla) |

## 4. Código que sobra

Retirado en C6 (2026-12-11): `pantry-planner-service.js`, `recipe-nutrition-service.js`, el aprendiz del
motor viejo (`productivity-learner.js`, su ruta, su herramienta y su tarjeta en Metas y Hábitos, que leía
una tabla que la noche nueva ya no llena), la semilla vieja (`seed-demo.js`, `seed:demo`, `start:demo`)
y la comparación de modelos (`benchmark-models.js`). La auditoría de perfiles vive en `test/perfiles/`.

Se queda, con motivo (para el equipo técnico):
- **`knowledge_documents`**: no es un sistema viejo. Es donde el catálogo único guarda el "contenido para ti"
  (textos, guías y multimedia de cada biblioteca); `nexus_search_knowledge` busca ahí. La "Semilla MX", que sí
  era vieja (recetas en JSON que el menú no lee), se retiró en L2 (2026-12-11).
- **Rutas sin pantalla** (30 de 185): las usa el chat o los agentes, o las necesitará la interfaz nueva.
  En L3 se quitaron las 4 que nadie usaba. Lista completa en `docs/INTERFAZ.md`.
- **Módulos anteriores al armado actual, sin pantalla:** ventanas de disponibilidad (`availability_*`) y
  adaptación (`adaptation.*`: observaciones, sugerencias, patrones). El armado no los lee. Siguen por la
  terminal y las pruebas; retirarlos es una limpieza propia con revisión de sus tablas.
- `inferLibrarySpaces` y `normalizeSpaces`: siguen en uso (importar bibliotecas y migración v27).

## 5. Siguientes pasos propuestos

**Orden decidido (2026-12-12):** (1) bloque C del motor ✅, (2) interfaz final, (3) limpieza del código. Detalle en `CONTEXTO_SIGUIENTE_SESION.md`.


- Espacios nuevos que salen de la investigación: Vida digital y seguridad, Familia/cuidados/mascotas, Fiscal y trámites, Movilidad (ver `SINTESIS.md`).
- Métricas y reglas de agenda por espacio (síntesis de expertos): 7 h de sueño, carga máxima 75 %, aviso arriba de 90 %, 15 min de margen.
- Preguntas de la noche: máximo 8, solo por excepción.
- Condicionantes y fórmulas de salud (ritmo de peso, IMC) y perfil de salud ampliado y opcional.
- Proyectos con etapas y tareas con dependencias (base para el ecosistema).
- Espacios como vista de avances, con pestañas para editar a mano.
- Contratos del ecosistema (Efecto Luna Music, Animación, Motion, Escuela).
- Limpieza del código sobrante (sección 4).
- Interfaz propia (fuera del navegador) cuando el núcleo esté terminado.

- **Planes más detallados en Drive** (petición del usuario, 2026-12-12): un archivo general y uno por área para la semana, y los 7 diarios juntos, con horario de subida. ✅ Hecho en el bloque C.

## 6. Peticiones entregadas

- `docs/temporal/peticiones/PETICION_EXPERTOS_ESPACIOS.md`: investigación por espacio (respuestas en `docs/temporal/expertos/`).
- `docs/temporal/peticiones/PETICION_PRUEBAS_PERFILES.md`: pruebas con 8 perfiles para otro modelo.
- `docs/integraciones/INSTRUCCIONES_AGENTES.md`: memoria de Gemini y Muse y puente versión 2.

## Plan en curso (2026-12-11): auditoría de perfiles y respaldo semanal

Si una sesión se corta, retomar desde el primer paso sin ✅. Cada paso tiene su commit.

| # | Paso | Estado |
|---|---|---|
| 1 | Quitar topes de repetición de comidas (3 por receta y 2 por favorita) | ✅ |
| 2 | Sueño que no cruza medianoche (00:00–07:00 apartaba 24 h) | ✅ |
| 3 | Eventos reales (citas, guardias, clases) ganan sobre sueño y trabajo; eventos de todo el día como nota | ✅ |
| 4 | Proyectos guardan horas por semana (migración v34) y llegan a la agenda; tipo "proyecto" en el puente | ✅ |
| 5 | Inventario al final del armado: nada se pierde en silencio | ✅ |
| 6 | Hábito en día no permitido; avisos con nombres, no códigos | ✅ |
| 7 | Respaldo semanal a Drive al aprobar la semana, con `rclone move` fuera de AsistentePersonal; si no hay internet queda uno solo pendiente y el nuevo reemplaza al viejo | ✅ |
| 8 | Volver a correr los 8 perfiles de `pruebas-perfiles/` (151 → 4 hallazgos), documentos, VISION.md y push | ✅ |

## Plan de cierre (aprobado el 2026-12-11)

Si una sesión se corta, retomar desde el primer paso sin ✅. Cada paso tiene su commit.
Decisiones tomadas: Familia/cuidados/mascotas y Fiscal/trámites como espacios propios; vida digital y movilidad como secciones de Hogar; cuestionarios de salud mental apagados hasta activarlos; el diseño visual de los espacios se deja para la interfaz propia (ahora: datos, reglas, conexión y vista básica).

| # | Paso | Estado |
|---|---|---|
| C1 | Reglas de agenda de los expertos: sueño ≥ 7 h, carga 75 % con aviso > 90 %, margen de 15 min entre lugares, noche por excepción (máx. 8 preguntas) | ✅ |
| C2 | Motor: dependencias entre tareas, proyectos por etapas, ritmo de peso con fecha meta, IMC y perfil de salud opcional, manifiesto de entradas del borrador | ✅ (el panel clínico se conecta en C5) |
| C3 | Reglas y datos de cada espacio según `SINTESIS.md` §6 | ✅ (sin hacer: caducidad de inventario, ocio protegido y cuestionarios PHQ-9/GAD-7/WHO-5; ver notas) |
| C4 | Espacios nuevos: Familia/cuidados/mascotas y Fiscal/trámites | ✅ (más Vida digital y Movilidad dentro de Hogar; migración v36) |
| C5 | Conexiones: espacios en un solo sistema (R-22), puente `medicion` y `avance_proyecto`, búsqueda por significado | ✅ (medicion → historial clínico con aviso; avance_proyecto → etapa; v37) |
| C6 | Limpieza del código sobrante (§4) y `pruebas-perfiles/` dentro de las pruebas | ✅ (ver §4: qué se quitó y qué se queda con motivo) |
| C7 | Validación completa, documentos, reporte, push y unir a `main` | ✅ (328 pruebas, 44/44, F1.14 49/49, 8 perfiles sin hallazgos; unido a `main`) |

### Notas de C3 (2026-12-11)

Hecho: repasos 1/3/7/14/30 días, semana de examen solo repaso, aprendizaje en bloques de 30 a 60 min,
máximo 3 proyectos creativos, pieza sin avance 14 días → "Destrabar", ideas al banco (no a la agenda),
trámites a 90/30/7 días con lo que tarda, cumpleaños (aviso 7 días antes y bloque el día), viaje
14/7/2 días antes, citas 14 y 2 días antes (sin nombre si es sensible), revisión del domingo, plan de
quincena en día de pago, compras y cocina por lote si hay menú, ánimo ≤ 2 tres días → sugerencia con
Línea de la Vida (no cambia nada), máximo 3 hábitos nuevos, hábito fallado 2 días → versión mínima,
150 min de actividad y 2 días de fuerza (OMS), jornada legal 48 h, aguinaldo, dolor ≥ 7/10 o molestia
de más de 14 días → ver a un profesional.

Queda para después (necesitan datos que Nexus todavía no guarda):
- Caducidad del inventario de comida (no hay fecha de caducidad en la despensa).
- Ocio protegido como bloque fijo (falta definir cuántas horas pide cada persona).
- Cuestionarios PHQ-9, GAD-7 y WHO-5 (apagados; se construyen cuando los actives).
- Pausa de 10 min después de 6 h seguidas (la agenda aún no junta bloques continuos de trabajo).

## Plan limpieza enfocada + Electron (2026-12-11) ✅

- L1 ✅ La Semana muestra el sueño en una línea por día ("Despertar 06:00", "Dormir 23:00"). El plan siempre lo tuvo.
- L2 ✅ Retirada la Semilla MX. `knowledge_documents` se queda (es el contenido del catálogo único).
- L3 ✅ Rutas clasificadas; quitadas 4 sin uso (`/api/availability` ×2, `/api/adaptation/suggestions`, `/api/bridge/export`).
- L4 ✅ `docs/INTERFAZ.md` y `scripts/tabla-rutas.js`.
- E1–E4 ✅ Ventana con Electron (`electron/main.js`, `npm run app`, lanzador y `.desktop` la usan; `NEXUS_LUNAR_VENTANA=navegador` para la ventana de antes).
- E5 ✅ Medición con Demo 40 (copia temporal, puerto 4399), motor incluido:

| | Electron | Vivaldi `--app` |
|---|---|---|
| Procesos | 7 | 13 |
| Memoria en reposo | 340–385 MB | 625 MB |
| Procesador en reposo | 0.5 % | 1.9 % |
| Memoria navegando 10 pantallas | 424–435 MB (máx. 451) | 663 MB (máx. 688) |
| Procesador navegando | 13 % | 20 % |

  El motor solo usa unos 70 MB. Electron ocupa unos 280 MB en disco (`node_modules/electron`).
- Siguiente: empaquetar (AppImage o .deb) y rediseñar las pantallas sobre `docs/INTERFAZ.md`.
- ~~O-39~~ cerrada: `data/` ya es Demo 40 completo y la aprobación quedó arriba (H-67).
- (Histórico) **O-39 (corrección del 2026-12-12):** la semana del 13 al 19 está como BORRADOR en `data/` (sin `approved_at` ni registro de aprobación). La aprobación funciona (probada en una copia), pero el botón "Aprobar y sellar" queda al final de una página de unos 7 000 px y pide marcar una casilla antes (H-67).
- **H-68 (2026-12-12): al aprobar no llega nada a Drive.** El usuario aprobó la semana del 13 al 19 (07:34Z) y no apareció nada en Drive. Causa: los dos interruptores están apagados de fábrica: (1) "Qué sale de tu computadora" → bandeja de salida (sin ella `bridge.publish` no escribe `NexusLunar/planes/`, que está vacía) y (2) "Respaldo semanal a Drive" (sin configurar). La sincronización con rclone sí funciona (temporizador cada hora, último OK 01:01). Falta en producto: publicar y respaldar en cuanto se aprueba (hoy espera hasta 15 min) y avisar al aprobar si la salida o el respaldo están apagados.
- **O-53:** el armado automático y el puente escriben una entrada en la bitácora cada 15 minutos aunque no hagan nada (44 entradas de `week.draft.auto` en un día).
- **O-54:** `scripts/seed-demo-40.js` ignora argumentos desconocidos y `NEXUS_LUNAR_DATA_DIR`; con `--help` borró y regeneró `data-demo40`.
- Aviso de `npm audit` (O-51): resuelto en B5 lo alto; quedan 5 avisos moderados de `glob` dentro de `exceljs`.

## Plan del motor B1 a B8 (aprobado el 2026-12-12) ✅

Interfaz y limpieza de código quedan como procesos aparte (decisión del usuario).

| Paso | Qué quedó | Commit |
|---|---|---|
| B1 (H-68) ✅ | La entrega de planes viene encendida. Al aprobar, Nexus publica al momento los planes diario, semanal, quincenal y mensual; si no hay carpeta, lo dice y ofrece elegirla (en la ventana propia, con el selector del sistema) | 978f3e5 |
| B2 (H-69) ✅ | Tu etiqueta de la biblioteca manda: lo que marcaste nunca se infiere. Se retiró de Ajustes la tarjeta de los 4 modos de inferencia | 1da9147 |
| B3 ✅ | Pagos y ahorro son avisos puntuales a las 10:00: no ocupan tiempo ni cuentan en la carga | c6a717c |
| B4 ✅ | Despensa con fecha de caducidad (v38): lo que vence en 2 días entra al menú y se descuenta de la lista de compras. Ocio protegido en el perfil. Pausa de 10 min tras 6 h seguidas | 0ed4b50 |
| B5 (O-53, O-54, H-67, O-51) ✅ | Bitácora sin entradas vacías del armado automático y el puente; `seed-demo-40` rechaza opciones raras; aprobar arriba del borrador; `unzipper` y `uuid` actualizados (quedan 5 avisos moderados de `glob`, solo al escribir Excel) | 7e72576 |
| B6 ✅ | `npm run seed:completo`: completa Demo 40 con datos para todas las pantallas (97 registros, los 8 espacios). `data/` reemplazado; se conservaron la carpeta compartida y Ollama `qwen2.5:7b` | f64bc9d |
| B7 ✅ | Ciclo completo en una copia de los datos nuevos (aprobar → mañana → noche → cierre → publicar: el diario sale lleno, la noche no pregunta por las pausas, cumplimiento 89 % sin errores) y 335 pruebas, F1.14 49/49, simulación 44/44, 8 perfiles con 0 hallazgos. Planes publicados en `~/AsistentePersonal/NexusLunar/planes/` y subidos a Drive con rclone (14 archivos). Corregida una fuga (H-73): la quincena y el mes escribían "Ahorro CETES: $500" | 959aab5 |
| B8 ✅ | Documentos al día | — |

Pendiente para después del rediseño: el aviso en Inicio de "semana sin aprobar" (parte de H-67) y retirar módulos viejos (O-52, va a la limpieza).

### Hallazgos de la prueba real con Ollama (`qwen2.5:7b`, copia de Demo 40, 2026-12-12) ✅ corregidos

- ~~H-70~~: los pagos con fecha salen de las mismas reglas que la agenda y la quincena (`datedActionsFn`); un sábado "esta semana" incluye la que empieza mañana y el chat sabe que su borrador está listo. Un pago en particular ("¿cuándo pago la tenencia?") se busca en 60 días. Los "vencidos" de semanas futuras (proyección) no se muestran.
- ~~H-71~~: "me duele/me dolió…" se registra directo, sin IA, con zona, intensidad y día de la frase (herramienta nueva `nexus_night_add_molestia`, origen "pedido", con deshacer).
- ~~H-72~~: el chat recibe los días con su fecha ya resueltos (`src/domain/actions/chat-dates.js`) y, si preguntas por un día y franja, Nexus trae esa agenda. En esas preguntas la IA solo redacta, sin herramientas; si quita una hora o fecha, sale la respuesta de Nexus tal cual.
- Observación: `qwen2.5:7b` suele quitar renglones de una lista. Desde el 2026-12-12 el modelo es `gemma4:12b` (decisión del usuario), que repite las listas completas y acierta las fechas (probado en copia; la primera respuesta tarda unos 40 s mientras carga).
- **Dos ajustes de modelo (para el rediseño de Ajustes):** el chat usa el modelo de "Ollama" (`ollama.model`) y existe aparte un "enrutador" (`modelRouter`: diario, visión, noche) que solo usa la bóveda de tickets. Conviene dejar uno solo en la pantalla nueva.
- Observación: el borrador llama "Ocio y recarga de domingo" a un bloque que puede caer otro día (el martes en Demo 40).
- Observación: cada mensaje al chat deja una línea `copilot.chat.send` en la bitácora, sin deshacer (ruido parecido a O-53).
- rclone avisa que el `client_id` compartido de Google tendrá límites desde el 1 de abril de 2027; conviene crear uno propio (`docs/integraciones/DRIVE_KUBUNTU.md`).
