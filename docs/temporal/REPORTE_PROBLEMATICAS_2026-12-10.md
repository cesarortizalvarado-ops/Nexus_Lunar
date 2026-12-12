# Reporte para el equipo técnico — todo lo hecho después de la auditoría del 9 de diciembre de 2026

**Fecha:** 10 de diciembre de 2026 (actualizado al cierre del plan de acción A–G)
**Para:** equipo técnico
**Alcance:** todo el trabajo hecho después de `AUDITORIAFINAL01/02` (9 de diciembre de 2026): qué se construyó y por qué (sección 1.2), qué decidió el dueño y qué cambió eso en el código (sección 1.3), los problemas encontrados y cómo se resolvieron (secciones 2 a 4), y todo lo que queda pendiente (sección 7). En detalle: lo encontrado al construir los pasos 1 a 13 de `PRUEBA_PUNTA_A_PUNTA.md`, las funciones F-1 a F-5, el retiro del motor anterior (O-28), la entrega de Demo 40 con sus bibliotecas, los respaldos a archivo del usuario (R-1 a R-6) y las bibliotecas unificadas (L-1 a L-6) y el plan de acción A–G (núcleo, seguridad, puente con agentes, mes y quincena, integraciones, espacios de vida y validación final; sección 2.4g). Todo se probó con datos ficticios.

> **Ids.** Los hallazgos de este reporte (H-1 a H-53) son de la prueba de punta a punta. **No** son los H-01 a H-11 de `docs/temporal/AUDITORIAFINAL02_2026-12-09_reorientacion.md`, aunque se parecen. Al trabajarlos conviene citarlos como "PP H-n".

---

## 1. Resumen

| | Cantidad |
|---|---|
| Hallazgos registrados | 53 |
| Resueltos y con prueba automática | 52 (todos menos H-15, que se descartó al revisarlo) |
| Abiertos, esperando decisión | 0 (H-4, H-5 y H-34 se resolvieron en el plan A–G) |
| Observaciones menores | 50 (sección 4; resueltas: O-13, O-18, O-19, O-28, O-35, O-37, O-38, O-40 a O-46) |
| Piezas construidas que aún no usa la app | 4 (sección 5) |

Estado de la suite al cierre: **282 pruebas, 0 fallas** (incluye 6 pruebas de aceptación: Ollama apagado, sin internet, proveedor caído, eventos repetidos o inválidos, IA que inventa cifras y restaurar); semana de prueba F1.14: **49 de 49 ✅, R-01 a R-19 completos**; `npm run check` sin errores. Simulación de las semanas 1 y 2: **44 de 44 ✅**. Esquema de la base: **v33**.

**El problema de fondo** (sección 3): cinco de los hallazgos más graves (H-7, H-11, H-18, H-21 y la parte de datos de H-6) vienen de lo mismo. Un mismo dato vive en dos formatos y nadie lo comprueba entre capas, así que el error no truena: **el dato se pierde en silencio.**

## 1.1 Cómo se trabajó: código, commits y push

| Pregunta | Respuesta |
|---|---|
| ¿Se modificó código? | **Sí.** Cada hallazgo resuelto cambió código y agregó o ajustó su prueba automática. La columna "Solución aplicada" de cada tabla dice qué se cambió, y la columna "Commit" dice dónde |
| ¿Se hizo commit? | **Sí.** 73 commits desde la auditoría (contando el de esta versión del reporte), todos en la rama `main` de la computadora del dueño. La lista completa está en la sección 6. Cada mensaje cita el requisito del plan técnico que cumple (R-xx) y el hallazgo (H-n u O-n) |
| ¿Se hizo push? | **No.** No se subió nada a GitHub. Al cierre del plan A–G, la rama local `main` va 73 commits adelante de `origin/main`. En total cambiaron unos 270 archivos (≈ 28,700 líneas agregadas y 6,900 quitadas) |
| ¿Se tocaron los datos reales? | **No.** Todo se probó con la persona ficticia Demo 40 en carpetas temporales. La base real (`data/`) solo se leyó una vez, en una copia de solo lectura, para contar qué tenía. Ningún cambio de respaldos ni de bibliotecas se probó sobre ella |
| ¿Se cambió algo sin probar? | No. Antes de cada commit pasaron `npm test` (282 pruebas al cierre) y `npm run check`, y la simulación de las semanas 1 y 2 quedó en 44 de 44 ✅. Lo que también se revisó a mano en el navegador se indica en cada sección |
| ¿Cómo se decidió qué corregir? | Por indicación del dueño: cada hallazgo nuevo se corrige con la solución más conveniente y se anota aquí. Los cambios grandes se mostraron antes como plan corto y se hicieron con su aprobación. Desde el plan A–G, el dueño aprueba **un solo plan completo** y se ejecuta sin pedir aprobación por paso. Los que necesitan una decisión de diseño de datos o tocan la purga se dejaron abiertos, con su propuesta |

## 1.2 Qué se construyó y por qué

Antes de este trabajo, la auditoría (`AUDITORIAFINAL01/02`) encontró que Nexus tenía **dos motores de semana**, ninguno cumplía de punta a punta lo que pide `VISION.md` (semana domingo–sábado armada por reglas, revisada conversando, aprobada y sellada, con noche y mañana) y no había forma de probarlo con datos creíbles. Todo lo de abajo responde a eso, en el orden del plan técnico (fase 0 y fase 1).

| Etapa | Commits | Qué se cambió en el código | Por qué |
|---|---|---|---|
| **Fase 0** | `27f7426` | Purga aislada (solo con el token de la pantalla y frase), orden de documentos. *En ese momento* también respaldo diario con retención; **se quitó después** por decisión del dueño (etapa 9) | R-19: la purga es solo del usuario. Ordenar qué documentos son vigentes |
| **Base de la agenda nueva** | `67706ac`, `25c765c` | Migración v22: tablas de 3 capas (`week_plans`, `week_items`, `day_adjustments`, `reality_entries`, `daily_checkins`) y `action_log`. Contrato de "demandas" por área y armado puro `buildWeekDraft` de domingo a sábado | R-01, R-02, R-04, R-05, R-06: una sola agenda, determinista, que parte de anclajes y llena el tiempo |
| **Bibliotecas de conocimiento** | `12439f3` a `4339abf` | Protocolo y plantillas, registro único de fórmulas con casos de prueba, validador con mensajes en español, bibliotecas ficticias completas, migración v23 (`knowledge_pieces`) y cargador | R-21, R-07: el menú y la rutina necesitan cifras (kcal, gramos, series, MET) que el código no debe inventar. Se probaron primero con datos ficticios para fijar el formato antes de armar las reales |
| **Persona ficticia Demo 40** | `111113b` | Semilla con 4 meses de historia y 14 patrones sembrados (mal sueño, rodilla, brócoli, presupuesto…) | Probar reacciones reales del motor sin usar datos personales |
| **Nutrición y entrenamiento** | `72d59f0`, `445e03e`, `aea6ed6` | `planNutritionWeek` (metas, menú de 5 comidas, libro de cantidades, lista de compras, presupuesto) y `planTrainingWeek` (rutina, cambio por dolor, series por músculo) como funciones puras | R-07 y R-11: entrelazar ejercicio y comida según la meta, y entregar menú, compras y rutina |
| **Pagos, ahorro y fechas** | `0736a43` | Acciones con fecha: pagos fijos con aviso previo, regla de ahorro, cumpleaños | R-08 |
| **Ajustes del armado** | `94818dd`, `8726e99`, `9ea8f02` | "Sin espacio" con motivo; hábitos como una sesión por día, con sus días fijos y su hora | H-8 a H-12 (sección 2.2), decididos por el dueño (sección 1.3) |
| **Alivio y aprendizaje** | `7deedae`, `1ef6274` | Carga de la semana (sueño, ánimo, caída del ejercicio) y aprendizaje plan contra realidad (duraciones, horarios, sugerencias) | R-09, R-10 |
| **Bitácora** | `ac9ad08` | Migración v24: origen de cada cambio, deshacer genérico, papelera | R-15, R-16, R-18: todo reversible y lo inferido marcado |
| **Noche** | `0ed60dd` | Sesión nocturna por chat y por formulario, reglas de ajustes para mañana | R-12, R-14 |
| **Mañana** | `209543b` | Resumen calculado por reglas; la IA solo redacta y se rechaza si cambia una cifra | R-13 |
| **Revisión y sello** | `980c74f`, `8a0ee07` | Migración v25: borrador por versiones, ediciones, aprobación solo con frase del usuario, sello SHA-256 y disparadores que impiden cambiar lo sellado. Vista "Semana" con 3 capas, "Cerrar el día" y "Tu día" | R-01 a R-04, R-11 |
| **Inferencias** | `74e4a21` | Migración v26: política por tipo (aplicar, destacar, solo mencionar) y tabla en Ajustes | R-16, R-17 |
| **Simulador y sábado automático** | `c9247a3`, `849d68e` | Reloj ficticio, guiones de 2 semanas, informe; armado automático el sábado 21:00 | F1.14, R-01. El simulador encontró H-23 a H-27 |
| **F-1 a F-5** | `2f2253b` a `81a1721` | Comidas del día contra el menú, cuenta real del día y la semana, gasto real en el borrador, bitácora en la app | Lo pedía el guion y no existía (decisiones C-1 a C-7) |
| **Retiro del motor anterior** | `ef46919` a `1253c7e` | Se quitaron el motor del sábado, sus rutas, herramienta, comando y archivos; chat, diagnóstico y calendario usan el nuevo | O-28: dos motores era el riesgo crítico de la auditoría |
| **Respaldos a archivo del usuario** | `2f9c628` | Migración v27. Sin respaldos automáticos ni copias internas; "Guardar como" y restaurar desde archivo en la app; antes de borrar o restaurar se pregunta si respaldar | Decisión del dueño R-1 a R-6 (sección 1.3) |
| **Bibliotecas unificadas** | `ca99943`, `24334d3`, `0fda00a` | Un solo catálogo; crear, exportar, importar y borrar `.nexuslib` desde cada espacio; contenido con imagen, video y texto; etiquetas que avisan sin bloquear; rechazo de archivos dañados; protección de dependencias | Decisión del dueño L-1 a L-6 (sección 1.3) |
| **Semana de prueba F1.14** | `4ea5959` | `npm run prueba:f114`: semana completa por pantalla y chat con R-01 a R-19 (49 de 49 ✅). Aprobar por HTTP exige el token de la pantalla | Cierre de la fase 1; H-46 |
| **"¿Sigue la molestia?"** | `b7ed5f1` | La noche pregunta por las molestias activas; "ya no" devuelve la rutina normal | Decisión del dueño sobre O-45 |
| **Errores de los documentos de convergencia** | `7131d23` a `6418a32` | Apagado limpio, pantallas que guardaban fuera de la agenda, retiro de la preagenda, prueba F1.1 sin datos reales | H-47 a H-50 (sección 2.4f) |
| **Plan A: pendientes del núcleo** | `55c158b` a `1511881` | Causa externa al cerrar el día (dato en `details`), validación del perfil, precios reales (v28, `food_product_links`), token de la pantalla en toda ruta que cambia datos, una sola bitácora (v29), retiro de la pantalla vieja de bibliotecas, formularios de rutinas y tablas y edición de datos, comando para pasar notas viejas | H-4, H-5, H-34, O-13, O-19, O-40, O-41, O-43, O-44, O-46 |
| **Plan B: seguridad antes de conectar** | `eb7c98c`, `0eb91ef`, `4877ebd` | v30 `external_events`: un evento de fuera repetido no se aplica dos veces. "Qué sale de tu computadora" por destino y por dato, con lista de datos que **nunca** salen. La purga cubre toda tabla (prueba que falla si aparece una tabla nueva sin clasificar). Bóveda de tickets en su propio archivo | Requisito previo de cualquier integración: que nada salga ni entre sin control |
| **Plan C: puente por carpetas** | `a337685` | v31: origen nuevo "Llegó de un agente" en la bitácora. Carpeta elegida por el usuario con `entrada/`, `salida/`, `cuarentena/` y `procesados/`; formato `nexus-puente/1` validado; lo dudoso espera decisión; acuses sin datos personales; salida del plan solo con datos permitidos | Integrar Gemini Tasks, Meta Muse u otro agente sin que Nexus se conecte a internet ni pierda la custodia de los datos |
| **Plan D: mes y quincena** | `1a0178f` | v32 `period_archives`: vistas calculadas desde las semanas, archivadas e inmutables al cerrar el periodo. Días de pago configurables (15 y último por defecto) | Decisión del dueño: mes y quincena como vista, no como plan sellado |
| **Plan E: integraciones** | `18d6d2e`, `9d5bf07` | v33 `activity_daily`. CSV del banco con vista previa y sin duplicados; pasos de Google Fit/Health Connect y uso de la computadora de ActivityWatch; clima de Open-Meteo solo como aviso y solo con permiso de salida; guía, esquema JSON y ejemplos para agentes | Datos externos útiles sin depender de ellos: todo funciona igual sin internet |
| **Plan F: espacios de vida** | `fab826d` | Los espacios (Aprendizaje, Creativo, Hogar, Trabajo, Vida y Ocio, citas médicas) ponen tiempo en el borrador semanal con su explicación. Búsqueda en bibliotecas con cita de biblioteca, versión y fuente (`nexus_search_libraries`) | `VISION.md` fase 2; H-51 |
| **Plan G: validación final** | `9e48282`, `ecefffb` | Pruebas de aceptación, revisión en el navegador, entrega regenerada en v33 | Cierre; H-53 |

## 1.3 Decisiones del dueño y qué cambiaron en el código

El dueño revisó un plan corto antes de cada cambio grande y lo aprobó o lo corrigió. La tabla completa de decisiones de cada paso (E, G, K, L, N, M, S, V, I, T y C) está en `PRUEBA_PUNTA_A_PUNTA.md` §9. Estas son las que **cambiaron el diseño** o se apartan del plan técnico:

| Decisión del dueño | Qué cambió en el código | Dónde |
|---|---|---|
| **Sin respaldos automáticos ni copias internas** (R-1 a R-6). "Si el disco falla, todo se pierde": el usuario elige dónde guardar y Nexus nunca ocupa espacio sin avisar | Se quitaron el respaldo diario, los previos a migrar, a restaurar, a purgar y a borrar. Exportar abre "Guardar como"; restaurar se hace desde Ajustes → Respaldos con el archivo; antes de borrar o reemplazar, Nexus pregunta si respaldar y dónde | `2f9c628`. **Contradice `VISION.md` §10 ("Respaldos: automático diario")**: el dueño debe corregir esa línea |
| **Las bibliotecas no se bloquean por su origen** (ficticia, propia, sin comprobar); solo se **etiquetan**, para que quien la importe decida | Se quitó el bloqueo de bibliotecas ficticias en `data/`. Nivel de confianza nuevo `propia`. La etiqueta (Ficticia, En construcción, Datos propios, Verificada) se muestra al importar | `ca99943` (H-37, H-38) |
| **Un archivo dañado o con formato incompatible sí se rechaza**, para que nunca parezca que funciona | El importador valida todo antes de cargar y no carga nada si hay un error, diciendo qué pieza falla | `ca99943` |
| **Las bibliotecas se manejan desde cada espacio**, no en una pantalla aparte, y se pueden **crear desde cero** con datos para Nexus y contenido para la persona (videos, imágenes, textos) | Un catálogo único enlazado a los espacios; formularios de alimento, receta y ejercicio; contenido con archivos | `ca99943`, `24334d3` |
| **Restaurar sin dar motivos**: importar el `.tar.gz`, restaurar, y que Nexus pregunte si respaldar lo actual | Botón de restaurar en Ajustes → Respaldos con esa pregunta | `2f9c628` |
| **Solo datos ficticios hasta que Nexus esté terminado** | Todo se probó en carpetas temporales; nada se sembró en `data/` | Todo el trabajo |
| **H-8: reportar como "sin espacio"** lo que no llena un bloque (en vez de redondear) | El armado anota en `unplaced` los minutos sobrantes con su motivo | `94818dd` |
| **H-9: una sesión por día** para hábitos diarios | Opción `sessionsPerWeek` en el contrato de demandas | `8726e99` |
| **O-45: preguntar en la noche "¿sigue la molestia?"** | `answerMolestia`, `activeMolestias`, pregunta en "Cerrar el día" y herramienta del asistente | `b7ed5f1` |
| **Construir F-1 a F-5** (decisiones C-1 a C-7) | Comidas, cuenta real, gasto real y bitácora en la app | `2f2253b` a `81a1721` |
| **Retirar el motor anterior** sin borrar los datos viejos | Código retirado; tablas viejas conservadas | `ef46919` a `1253c7e` |
| **I-1: la política de inferencias decide en el 6.º caso**, no en el 5.º como dice el plan técnico 7.3 | Umbral en `tabla.reglas_inferencia` | `74e4a21` (O-32) |
| **Cada hallazgo nuevo se corrige sin preguntar** y se anota aquí | — | Forma de trabajo |
| **Un solo plan de acción, aprobado una vez y ejecutado completo** (plan A–G) | Sin aprobaciones por paso; solo se detiene ante datos reales, push, `VISION.md`, purga o algo fuera del plan | Forma de trabajo desde el plan A–G |
| **Ecosistema como capa opcional**; Nexus sigue siendo el centro y **se conserva Ollama** | Todas las integraciones empiezan apagadas y Nexus funciona igual sin ellas (pruebas de aceptación) | Plan B a E |
| **Qué sale de la computadora:** horarios, comidas y ejercicio en forma general; **nunca** salud clínica, molestias, ánimo, peso, finanzas ni notas | `EXPORT_FIELDS` con los datos prohibidos fijos en código: ni el usuario ni la IA pueden activarlos | `0eb91ef` |
| **Mes y quincena como vista calculada**, archivada al cerrar; días de pago 15 y último, configurables | `periods.js`, `period_archives` con disparador que impide cambiar | `1a0178f` |
| **H-4: reglas de validación, sin tabla nueva** | El perfil rechaza formatos que la agenda no entendería, con campo y motivo | `7f1ef5e` |

---

## 2. Hallazgos

### 2.1 Datos que se pierden o no se leen (graves)

| Id | Problema | Impacto | Estado | Solución aplicada | Commit |
|---|---|---|---|---|---|
| **H-11** | El adaptador de hábitos para el armado de la semana leía `weekdays`, `reminder_time`, `target_minutes` y `status: 'active'`. La app guarda `frequency.weekdays`, `preferred_time_window` y `status: 'ACTIVE'`. Además, las dos semillas demo creaban hábitos con campos que `createHabit` descarta al guardar | **Con hábitos reales, el armado los descartaba todos** (el filtro de estado no coincidía). Con el formato viejo, cualquier frecuencia distinta de diaria se volvía "3 veces por semana" | Resuelto | El adaptador lee el formato de la app (DAILY, SPECIFIC_DAYS, WEEKLY, TIMES_PER_WEEK, INTERVAL; la duración sale de la ventana) y sigue aceptando el viejo. Las semillas usan `preferred_time_window` | `9ea8f02` |
| **H-7** | La semilla Demo 40 guardaba los pagos fijos como `dayOfMonth` y `amountMinor`. El contrato del perfil y `detectUnpaidCommitments` esperan `dueDayOfMonth`, `amount` y `frequency`. Los pagos se registraban solo como gastos, nunca como "pago del compromiso" | Ningún pago fijo se detectaba. No se podía saber qué renta se pagó ni con cuánto retraso (P9) | Resuelto | Formato del perfil; cada pago queda registrado en `specialized_commitment_payments` con su fecha real | `0736a43` |
| **H-8** | El armado (`placeDemands`) trabaja en bloques de 30 min. Los minutos que no llenan un bloque se descartaban **sin aparecer en "sin espacio"** | Un pendiente de 15 min no salía nunca, y nadie se enteraba | Resuelto | Los minutos sobrantes van a `unplaced` con el motivo "Quedan N min, menos que un bloque de 30 min" | `94818dd` |
| **H-18** | La fuente de metas, proyectos y tareas del armado esperaba `status: 'active'`/`'pending'`, `estimated_minutes` y `priority: 'high'`. La app guarda `ACTIVE`/`PLANNING`, `PENDING`, `estimated_duration_minutes` y `priority_id: 'prio_high'`; las semillas creaban tareas con campos que la app descarta | **Con proyectos y tareas reales, el armado no colocaba ninguno** (la tarea "Mezcla" de Demo 40 no salía en el borrador) | Resuelto | La fuente acepta el formato de la app y el antiguo; proyectos en `PLANNING` también cuentan; semillas con los campos de la app | `980c74f` (paso 11a) |
| **H-21** | La app guarda el perfil con su contrato (`biometrics`, empleos con `workingHoursWindows`); las semillas lo guardaban plano y el borrador y los pagos leían ese formato plano | Con el perfil real de la app, el borrador no tendría sexo, estatura ni trabajo. Con Demo 40, **Inicio no cargaba** ("biometrics debe ser un objeto válido") | Resuelto | `planning-profile.js` lee los dos formatos; las semillas guardan y validan el perfil con el contrato | `8a0ee07` (paso 11b) |
| **H-20** | Las sesiones de ejercicio del borrador no guardaban `rutina_semanal`, que la regla nocturna de la molestia necesita | **En una semana real, la noche nunca cambiaba la rutina por la rodilla**; solo funcionaba con la semana de prueba hecha a mano | Resuelto | La sesión guarda su rutina semanal; prueba HTTP de punta a punta | `8a0ee07` (paso 11b) |
| **H-9** | Consecuencia de H-8: un hábito diario de 20 min ocupaba bloques de 30 y solo quedaba en 4 de los 7 días | La lectura diaria aparecía 4 días | Resuelto | `sessionsPerWeek` (opcional) en el contrato de demandas: N sesiones, cada una redondeada hacia arriba al bloque | `8726e99` |

### 2.2 Armado de la semana: reglas que faltaban

| Id | Problema | Estado | Solución aplicada | Commit |
|---|---|---|---|---|
| **H-10** | Un hábito con días fijos (lun-mié-vie) se colocaba en los primeros días con espacio | Resuelto | Los días van como `preferredDays`; pesan +4, más que la parte del día (+3) | `9ea8f02` |
| **H-12** | La hora preferida solo se usaba para elegir mañana, tarde o noche; se tomaba el primer bloque libre (la lectura de las 21:30 quedaba a las 18:00) | Resuelto | `preferredStart` (opcional) en el contrato: +3 a la hora exacta, +2 a 1 h, +1 a 2 h | `9ea8f02` |
| **H-13** | La regla de alivio por ejercicio "menos de 50 % cumplido" confundía un mal horario constante (P2) con cansancio: casi todas las semanas de agosto a octubre salían de alivio | Resuelto | Solo penaliza una caída clara frente a lo habitual (habitual ≥ 50 % y −25 puntos); sin historial no compara | `7deedae`, `1ef6274` (paso 7) |
| **H-14** | La regla general "mucha energía → mañana" pesaba más que lo aprendido; el ejercicio volvía a las 06:00 | Resuelto | Con historial de ese tipo de actividad, manda lo aprendido | `7deedae`, `1ef6274` (paso 7) |
| **H-15** | Parecía que el asistente necesitaba autorización explícita para registrar, contra R-15 | **Descartado** | Al revisar en el paso 9: las herramientas ponen la autorización según el permiso del área en Ajustes (por defecto "captura automática con deshacer"). R-15 se cumple | `ac9ad08`, revisado en `0ed60dd` |
| **H-17** | Los rechazos de comida de P7 solo existían como texto libre en el motivo; ninguna regla podía contarlos | Resuelto | La realidad guarda el rechazo estructurado y la sesión nocturna lo cuenta (N-5) | `0ed60dd` (paso 9) |
| **H-16** | La semilla guardaba las inferencias de P12 con un tipo fuera del catálogo (`exceso_cena`) | Resuelto | Tipo `exceso_comida`, validado con las reglas de la bitácora | `ac9ad08` (paso 8) |
| **H-22** | Con una semana del borrador, la noche pedía registrar sueño, trabajo, descansos y tiempo libre (unos 10 bloques por día) | Resuelto | Solo se pide registrar lo accionable | `8a0ee07` (paso 11b) |
| **H-19** | Al rearmar con una sesión fijada por el usuario, el armado volvía a numerar las sesiones y repetía un id; la base rechazaba la versión | Resuelto | El armado salta los ids ya ocupados | `980c74f` (paso 11a) |
| — | (Encontrado en el paso 5b, sin id) Dos sesiones de entrenamiento el mismo día y días sugeridos ignorados | Resuelto | `preferredDays` y `tagGapHours` en el contrato: una sesión por día (20 h) y 48 h por músculo | `445e03e` |

### 2.3 Bibliotecas de conocimiento

| Id | Problema | Estado | Solución aplicada | Commit |
|---|---|---|---|---|
| **H-6** | La rutina alterna por dolor de rodilla se quedaba corta de series (pantorrillas 0/4, hombro lateral 0/4, pecho y espalda 9/10). La revisión de series contra la tabla solo cubría las rutinas normales | Resuelto | Rutina versión 2 en `conocimiento-demo`. La prueba revisa también la alterna, y el plan avisa qué músculos quedan "en pausa por dolor" | `aea6ed6` |

### 2.4 Encontrados por el simulador (resueltos)

Informe: `docs/pruebas/informes/SIMULACION_SEMANA_1-2_2026-12-10.md`. Primera corrida: 34 de 44 ✅; tras corregir H-23 a H-26: 38 de 44 ✅, 0 ❌; tras construir F-1 a F-5: **44 de 44 ✅**.

| Id | Problema | Impacto | Solución aplicada |
|---|---|---|---|
| **H-23** | La noche compara la fecha local con la hora de la bitácora guardada en UTC | Lo inferido después de las 18:00 (UTC−6) no sale esa noche en "sin revisar" ni en las menciones del paso 12 | Resuelto: filtra con los límites UTC del día local (`clock.dateBoundsUtc`) |
| **H-24** | La regla de la molestia solo ajusta el día siguiente | Si mañana no hay ejercicio, la sesión que carga la rodilla dos días después sigue igual | Resuelto: si mañana no hay ejercicio, se ajusta la siguiente sesión de la semana que cargue esa zona |
| **H-25** | El resumen matutino no usa el sueño de la noche anterior | Con 5.2 h no lo menciona ni sugiere bajar la intensidad | Resuelto: con menos de 6 h (`sueno_sugerir_h`) lo dice y sugiere bajar la intensidad; el plan no cambia |
| **H-26** | Sin pesarse en la semana, el borrador siguiente no avisa con qué peso calculó | La meta se calcula con un peso viejo sin decirlo | Resuelto: el borrador siempre dice el peso usado y, si es viejo, su fecha |
| **H-27** | La vista "Semana" no mostraba los avisos de nutrición | El aviso de presupuesto y el del peso solo llegaban por el chat | Resuelto: se muestran arriba del menú |

**Funciones que el guion pedía y no existían** (construidas con la aprobación del usuario, decisiones C-1 a C-7):

| Id | Qué se construyó | Comprobación del guion | Commit |
|---|---|---|---|
| F-1 | "Comidas de hoy" en "Cerrar el día" y la herramienta `nexus_night_record_meals`: "comí todo" o comida por comida (comí / no comí / cambié por otra) contra el menú sellado. No son bloques del plan (C-1) | Lun 7 ✅ | `2f2253b` |
| F-2 | Cuenta real del día (`real-intake.js`): energía, proteína y fibra de lo comido; lo estimado se marca y lo que no trae cifra queda "sin datos" (C-3, C-4) | Mié 9 ✅ | `763518b` |
| F-3 | Tolerancia ±5 % por día y total de la semana (D-3): informa sin recortar los días siguientes (C-5) | Sáb 12 ✅ | `763518b` |
| F-4 | El borrador lee lo gastado en comida la semana anterior; si se pasó, la lista apunta a menos (piso 80 %), sin quitar proteína ni energía (C-6) | Sáb 12 y Sáb 19 ✅ | `db4a7d4` |
| F-5 | Bitácora nueva y papelera en Ajustes: filtros, Deshacer, "Lo dejo" y Recuperar (C-7); la vieja ya no se muestra | Mié 16 ✅ | `e150755` |

**Hallazgos al construirlas (resueltos):**

| Id | Problema | Causa | Estado |
|---|---|---|---|
| **H-28** | La calibración del gasto con peso y comida reales (P4) nunca recibía datos de la base: solo la usaba su prueba | El lector del borrador no juntaba la comida real; no existía la cuenta de F-2 | Resuelto: usa las 4 semanas anteriores (mín. 14 días completos). Con Demo 40, tras el estancamiento el gasto base baja de 2,033 a 1,875 kcal/día y el borrador lo avisa |
| **H-29** | Deshacer, revisar o recuperar desde la app dejaba además una entrada genérica "actionlog.undo" que decía "Deshacer aún no disponible" | El despachador anota toda operación que no se marcó como ya registrada | Resuelto: esas tres acciones se marcan como registradas; queda solo su entrada propia |

También se corrigieron las etiquetas de las colaciones en la vista Semana (mostraban el nombre interno).

### 2.4b Retiro del motor anterior (O-28)

Se quitaron el orquestador del sábado, el optimizador multidominio, el ensamblador de contexto, el rastreador de ejecución y el contrato de "baselines", con sus rutas (`/api/planning/saturday/*`, `/api/planning/baselines*`), operaciones, la herramienta `nexus_prepare_saturday_review`, el comando `saturday`, las propuestas `log_execution` y las subpestañas viejas de la vista Plan. **Las tablas del motor anterior y sus datos se conservan intactos**; el código ya no las lee ni las escribe. Commits `ef46919`, `5b8fd74`, `ca6ded8` y el de cierre.

| Id | Problema | Impacto | Solución aplicada |
|---|---|---|---|
| **H-30** | "Plan semanal" u "organizar mi semana" en el chat seguía armando la semana con el motor anterior | El riesgo de "dos motores" seguía vivo desde el chat | Resuelto: el chat arma (o muestra) el borrador nuevo de la semana siguiente, nunca lo sella, y "semana actual" responde con el motor nuevo |
| **H-31** | La semilla de Demo 40 sellaba su historia con un formato propio | Al verificar sellos, las 17 semanas de historia salían "alteradas" | Resuelto: la semilla usa `sealSnapshot`, el mismo formato de la app |
| **H-32** | La frescura del peso solo miraba el peso del perfil, no el del registro del día | El diagnóstico decía "118 días sin actualizar" aunque Demo 40 se pesa casi a diario | Resuelto: cuenta el último peso del registro del día |
| **H-33** | Las semanas que copió la migración v22 conservan el sello del motor anterior | El diagnóstico las habría marcado como "sello inválido" (incluida una semana real) | Resuelto: `legacy-seal.js` las verifica con la regla vieja y detecta alteraciones |
| **H-34** | El motor anterior no contaba como falla una ausencia por causa externa (P0-3: "emergencia médica"); el aprendizaje nuevo sí la cuenta | Una emergencia puede enseñar "evita este horario" | **Abierto** (ver O-38): hoy `missed_with_reason` mezcla causas del horario ("sin energía tan temprano", P2) con causas externas; hace falta un dato que las distinga |
| **H-35** | El armado nuevo no reservaba los eventos del calendario ni los compromisos con hora (el anterior sí) | Podía encimar ejercicio o tareas sobre una clase o una cita | Resuelto: `fixed-anchors.js` los pasa a anclajes fijos en hora local; si chocan con el trabajo o el sueño salen en "sin espacio" con su motivo |
| **H-36** | El botón "Abrir en Semana" del chat abría la semana actual, no la del borrador | Se veía "Aún no hay borrador" justo después de armarlo | Resuelto: abre la semana del borrador |

### 2.4c Entrega de Demo 40 y bibliotecas (resueltos)

Al preparar la entrega se encontraron tres problemas. El dueño decidió cómo resolverlos (plan R-1 a R-6 y L-1 a L-6) y quedaron resueltos con prueba automática.

| Id | Problema | Impacto | Solución aplicada | Commit |
|---|---|---|---|---|
| **H-37** | La purga no borraba las bibliotecas y no había forma de quitar una | Las piezas ficticias se quedaban y se podían mezclar con las reales | **Borrar biblioteca** en el apartado Bibliotecas de cada espacio (y `npm run biblioteca -- borrar`): pregunta si respaldar antes, pide escribir el nombre, borra datos, contenido, imágenes y videos, y queda en la auditoría. La purga sigue sin tocar bibliotecas: se borran aparte | `ca99943` |
| **H-38** | La carga bloqueaba las bibliotecas ficticias según la carpeta | No se podía probar con bibliotecas ficticias; tampoco cabían datos propios que no se pueden comprobar (por ejemplo, de un trabajo) | El origen **ya no bloquea nada**: se calcula una **etiqueta** (Ficticia, Datos propios, En construcción, Verificada) que se muestra en la biblioteca y al importarla. Nuevo nivel de confianza `propia`. Faltar fuente o no tener dos fuentes pasa de error a aviso | `ca99943` |
| **H-39** | La app importaba un respaldo pero no lo restauraba | No se podía recuperar un respaldo sin la terminal | **Restaurar desde archivo** en Ajustes → Respaldos: elegir el `.tar.gz`, revisión, pregunta "¿Respaldar lo actual antes?" (con "Guardar como"), escribir `RESTAURAR` y recarga | `2f9c628` |

Comprobado en una instalación vacía con la entrega nueva: el respaldo de Demo 40 (esquema v27) se verifica y se restaura, y `conocimiento-demo.nexuslib` se importa sola con su etiqueta "Ficticia".

### 2.4d Respaldos y bibliotecas (resueltos)

| Id | Problema | Impacto | Solución aplicada | Commit |
|---|---|---|---|---|
| **H-40** | Nexus hacía **respaldos automáticos ocultos** en `backups/`, dentro de la carpeta de la app: uno diario y otros antes de actualizar la base, restaurar, purgar y borrar. El de la purga nunca se borraba | Ocupaban espacio sin que el usuario lo supiera, en el mismo disco que los datos (si el disco falla, se pierden juntos), y había que buscarlos a mano | Sin respaldos automáticos (R-1). **Respaldar ahora** arma el `.tar.gz` y abre "Guardar como" (R-2). Antes de restaurar, purgar o borrar una biblioteca, Nexus **pregunta** si respaldar y dónde (R-3, R-4). La actualización de la base usa una copia temporal que se borra si sale bien (R-5). Los respaldos viejos se listan para guardarlos donde el usuario quiera o borrarlos (R-6). Terminal: `npm run db:backup -- <carpeta>` | `2f9c628` |
| **H-41** | Había **dos sistemas de bibliotecas**: el viejo (documentos en `knowledge_libraries`, por espacio) y el nuevo (piezas en `knowledge_pieces`, solo por terminal). La pantalla mostraba el viejo; el motor usaba el nuevo | Lo que se veía en Bibliotecas no era lo que usaba la agenda | **Catálogo único** (esquema v27): cada biblioteca tiene datos para Nexus y contenido para ti, y dice en qué espacios se muestra. Formato de un solo archivo `.nexuslib` con huella SHA-256 por archivo | `ca99943` |
| **H-42** | `apiFetch` (interfaz) perdía el token de la sesión y el tipo de contenido cuando una llamada mandaba cabeceras propias | Cualquier llamada con cabeceras propias fallaba con 403 | Primero se copian las opciones y después se combinan las cabeceras | `ca99943` |
| **H-43** | La prueba del respaldo portátil creaba una meta con `title` en vez de `name`; fallaba sin avisar y la prueba **no comprobaba nada** | Un respaldo roto habría pasado la prueba | Se corrigió el campo y ahora comprueba que la meta vuelve | `2f9c628` |
| **H-44** | Borrar una biblioteca cuyos datos usa otra (por ejemplo, una receta propia con un alimento de la biblioteca demo) dejaba esa receta rota | El menú podía fallar o perder recetas sin aviso | No se deja borrar y se dice qué biblioteca y qué datos la usan. La biblioteca abierta muestra quién la usa | `24334d3` |
| **H-45** | Después de restaurar se perdía la fecha del último respaldo, porque la base restaurada no la tenía | "Último respaldo" decía "nunca" justo después de restaurar uno | Al restaurar se anota ese respaldo en la base restaurada | `2f9c628` |

### 2.4e Semana de prueba F1.14 (resuelto)

La semana completa (sábado 5 a sábado 12 de diciembre, persona ficticia) se recorrió por la pantalla (rutas HTTP con el token de la interfaz) y por el chat (herramientas del asistente), revisando R-01 a R-19 uno por uno. Informe: `docs/pruebas/informes/F1.14_SEMANA_DE_PRUEBA_2026-12-10.md`; se repite con `npm run prueba:f114`.

| Id | Problema | Impacto | Solución aplicada | Commit |
|---|---|---|---|---|
| **H-46** | `POST /api/week/draft/approve` aprobaba y **sellaba** la semana sin el token de la pantalla. La prueba lo encontró: la llamada "sin token" selló la semana | Cualquier programa de la computadora podía aprobar tu semana, aunque R-03 dice que solo tú apruebas | La ruta exige el token de la interfaz (`uiOnly`); la pantalla ya lo manda. El chat sigue necesitando la frase de aprobación del usuario | `4ea5959` |

### 2.4f Errores señalados por los documentos de convergencia (resueltos)

El dueño compartió cinco documentos de expertos externos sobre integrar Nexus con un ecosistema híbrido (Gemini Tasks, Meta Muse, Drive, Tasker). Se revisaron en el código los errores que señalaban. Estos cuatro eran reales y se corrigieron. Los demás (idempotencia del buzón móvil, interruptor único de salida de datos, cobertura de la purga) quedan para el trabajo de integración, si se aprueba.

| Id | Problema | Impacto | Solución aplicada | Commit |
|---|---|---|---|---|
| **H-48** | `src/index.js` detenía un temporizador de respaldos diarios que ya no existe (quedó al quitar los respaldos automáticos, R-1). **Error introducido en este trabajo** | Al apagar con Ctrl+C, Nexus lanzaba un error y no cerraba bien la base | Se quitó la línea. Prueba nueva `test/server-shutdown.test.js`: arranca el servidor, manda Ctrl+C y comprueba salida limpia | `7131d23` |
| **H-47** | Inicio, Salud Mental, Salud Física y Nutrición guardaban el sueño y la comida como notas sueltas (`memory_records`), y el ánimo del check-in en `mood_entries`. La agenda lee `daily_checkins` y `reality_entries` | Lo que el usuario registraba en esas pantallas no llegaba a la semana de alivio ni a la cuenta real de comida: **se perdía en silencio** (el mismo patrón de la sección 3). La semana de prueba no lo vio porque solo usó "Cerrar el día" | El sueño (con calidad 1–5) y el ánimo van al registro del día; la comida de Nutrición, a lo que pasó, fuera del menú, con sus kcal estimadas. Las pantallas y el aviso de descanso insuficiente leen de esas tablas. Rutas nuevas: `PATCH /api/night/checkin`, `PATCH /api/night/reality`, `GET /api/night/checkins` y `GET /api/night/food-log` | `ec4a8e0` |
| **H-49** | La "preagenda" anterior (`planning-engine.js` y `planning-services.js`) seguía activa con 16 operaciones, 5 rutas `/api/planning/*` y el comando de terminal `planning` (era O-37) | Una segunda forma de armar la agenda, contra la regla de un solo motor. Ninguna pantalla la usaba | Se quitaron los dos archivos, las operaciones, las rutas y el comando. Las tablas antiguas se quedan en la base sin tocar. La prueba de seguridad HTTP pasa a usar `/api/week/draft` | `ba45136` |
| **H-50** | La prueba F1.1 copiaba la base **real** (`data/real/db/nexus-lunar.sqlite`) | Usaba datos personales en una prueba y fallaba en una instalación limpia | Ahora arma, en una carpeta temporal, una base v21 con una semana sellada ficticia y comprueba la migración hasta v27 | `6418a32` |

**Datos antiguos:** las notas de sueño y comida que ya estuvieran en `memory_records` no se copiaron a las tablas nuevas. Con Demo 40 no hay ninguna. Con datos reales habría que decidir si se migran.

### 2.4g Plan de acción A–G (resueltos)

| Id | Problema | Impacto | Solución aplicada | Commit |
|---|---|---|---|---|
| **H-51** | La tabla `food_product_links` (creada en este mismo plan para H-5) no estaba en la lista de la purga. **Error introducido en este trabajo** | Una purga total dejaba los enlaces alimento ↔ producto | Se agregó al grupo de finanzas. Prueba nueva `test/purge-coverage.test.js`: toda tabla de la base debe estar en un grupo de la purga o en la lista de tablas que se conservan con su motivo (`PURGE_KEPT_TABLES`), así una tabla nueva sin clasificar hace fallar la suite | `0eb91ef` |
| **H-52** | Los espacios de vida ya tenían una regla para generar pendientes (`demand-sources/spaces.js`), pero `week-inputs-service` nunca les pasaba sus elementos. El mensaje del commit lo llama H-48 por error | Cursos, mantenimientos, trámites, contactos y citas registrados en los espacios **nunca llegaban a la agenda**: otra pérdida silenciosa (sección 3) | El armado lee los elementos (con la fecha de su último evento). Reglas nuevas puras en `space-demands.js`, con explicación y avisos cuando falta un dato. Las citas con hora entran como anclajes fijos; las médicas privadas salen como "Cita médica". Campos nuevos en la pantalla de cada espacio | `fab826d` |
| **H-53** | La importación de Google Fit no reconocía encabezados con guion bajo (`minutos_activos`). Encontrado en la revisión en el navegador. El mensaje del commit lo llama H-49 por error | Los minutos activos se descartaban sin aviso | Los encabezados se normalizan (guion bajo y guion valen como espacio). Prueba nueva | `ecefffb` |

> **Aviso de numeración:** los commits `fab826d` y `ecefffb` citan "H-48" y "H-49" porque se escribieron antes de revisar este reporte, donde esos números ya existían. Los correctos son **H-52** y **H-53**. No se reescribió el historial de Git para no alterar commits.

Además se cerraron los tres abiertos de la sección 2.5 (H-4, H-5, H-34) y las observaciones O-13, O-19, O-38, O-40, O-41, O-43, O-44 y O-46 (sección 4).

### 2.4h Auditoría de 8 perfiles ficticios (`test/perfiles/`, 2026-12-11)

Otro modelo armó 8 personas ficticias (estudiante, familia, enfermero con turnos, músico, adulto mayor, corredor, instalación vacía y persona sobrecargada) y revisó 6 semanas de cada una con 13 reglas (I-1 a I-13). Primer resultado: 151 hallazgos. Se volvió a correr sobre el código actual (los mismos 151) y se corrigió la causa de cada patrón. **Resultado final: 624 reglas aprobadas, 0 fallas y 0 hallazgos.**

| Id | Problema | Impacto | Estado | Solución aplicada | Commit |
|---|---|---|---|---|---|
| **H-54** | El armado suponía que el sueño siempre cruza la medianoche (23:00–06:00). Con sueño de 00:00 a 07:00 apartaba también de 00:00 a 24:00 | **La semana quedaba llena de "sueño"**: no entraban clases, tareas ni pagos (39 hallazgos del perfil estudiante) | Resuelto | Si el sueño no cruza la medianoche (o es de día tras un turno), se aparta solo ese tramo | `d14e8b7` |
| **H-55** | Un evento real (cita, clase, reunión, guardia) que caía en el horario habitual de sueño o trabajo se iba a "sin espacio"; una guardia nocturna se cortaba a las 23:59 y un evento de todo el día ocupaba o perdía el día | Guardias, reuniones en horario de oficina y clases quedaban fuera de la agenda | Resuelto (**decisión del dueño**: el evento real gana) | El evento entra; el sueño o el trabajo de ese día se recorta y se avisa en "Ajustes a tu horario de siempre". La guardia se parte en los dos días. El evento de todo el día es una nota (`day_note`) que no ocupa horas. Dos eventos reales que chocan siguen en "sin espacio" | `9e95e31` |
| **H-56** | Las horas por semana de un proyecto no tenían dónde guardarse (la tabla `personal_projects` no tenía la columna), aunque el armado las pedía | **Todo proyecto con horas desaparecía de la agenda sin aviso** (I-3 en 7 de 8 perfiles). Mismo patrón que H-7, H-18 y H-21 | Resuelto | Migración v34 `hours_per_week` (0 a 80); formulario de proyectos y tipo nuevo `proyecto` en el puente | `2f8b8ed` |
| **H-57** | Una tarea de un proyecto que ya no cabía en las horas por semana del proyecto, o cuyo proyecto no estaba activo, no generaba demanda ni aviso | Tareas que se perdían en silencio | Resuelto | **Revisión de inventario** al final de cada armado (`src/domain/planning/inventory.js`): toda demanda no colocada sin motivo, y toda tarea pendiente sin demanda, va a "sin espacio" con su motivo; proyectos activos sin horas ni tareas se avisan | `b219050` |
| **H-58** | Un hábito con días fijos (lunes a viernes) se colocaba en otro día si sus días estaban llenos; `preferredDays` solo sumaba puntos | Hábitos en días no permitidos | Resuelto | Campo `onlyDays` (estricto) en el contrato de demandas; los hábitos con días fijos lo usan | `8ad68e4` |
| **H-59** | Los avisos y ajustes del menú mostraban códigos internos (`receta.tacos_pollo`, `colacion_manana`, "centavos") | Textos que la persona no entiende (I-12) | Resuelto | Nombres de receta, día y comida; montos en pesos. Prueba que falla si aparece un código | `8ad68e4` |
| **H-60** | Las alergias del perfil (`allergies`) no llegaban al armado del menú | **El menú del adulto mayor incluía leche descremada siendo alérgico.** Grave por salud | Resuelto | Las alergias cuentan como preferencia "nunca", que no se relaja | `71bbf55` |
| **H-61** | En semana de alivio cada pendiente se reducía al 85 % y se redondeaba hacia abajo al bloque de 30 min | Un pendiente de 30 min quedaba en 0 y desaparecía (trámites, contactos) | Resuelto | Nunca baja de un bloque | `71bbf55` |
| **H-62** | En 2 días de cada semana el menú del corredor queda 7 % a 14 % abajo de su meta de energía aunque las porciones ya están al máximo de la receta (1.5) | El día no llega a la meta y antes no se avisaba | Resuelto | Si las porciones al máximo (o al mínimo) no alcanzan, Nexus cambia la receta que más acerca el día a la meta, sin perder la proteína y respetando "mejor evitar" (como D-2). Si ni así llega, el borrador lo avisa | `71bbf55` (aviso), este commit (cambio de receta) |
| **H-63** | Los topes de 3 usos por receta y 2 por favorita impedían repetir la misma comida toda la semana | Contra la decisión del dueño (semana estandarizada, cocinar el domingo) y causa de comidas vacías con bibliotecas chicas | Resuelto (**decisión del dueño**) | Sin topes: la semana tipo se respeta; una comida solo cambia por preferencia o por una meta | `74afb20`, `cb83d1b` |

Ajustes al revisor de la auditoría (`pruebas-perfiles/comun.js`), por decisiones del dueño: las notas de todo el día no cuentan como choque, y el trabajo partido por un evento real cuenta como respetado.

Sobre el informe del otro modelo: dijo que `npm test` fallaba en 31 de 73 archivos. En este equipo pasan todas (311 pruebas); lo más probable es un límite de su entorno. Su auditoría se hizo antes de las bibliotecas por área, pero sus hallazgos se reprodujeron igual con el código nuevo.

### 2.4i Plan de cierre C1–C7 (2026-12-11)

Objetivo: que el motor use lo que recomendaron los expertos, que cada espacio tenga sus reglas y que todo llegue a la agenda. Cada parte tiene su commit (sección 6). Validación final: 328 pruebas, simulación de 2 semanas 44/44, semana F1.14 49/49 (19 de 19 requisitos) y 8 perfiles con 0 hallazgos.

| Parte | Qué se hizo y por qué | Origen |
|---|---|---|
| C1 | Sueño mínimo 7 h, carga máxima 75 % con aviso arriba de 90 %, 15 min de margen y traslados; la noche pregunta solo por excepción (máximo 8 preguntas) | Investigación de los expertos |
| C2 | Tareas con dependencias, proyectos por etapas, ritmo de peso seguro, IMC como referencia y "Qué leyó Nexus" en cada borrador | Expertos + petición del dueño (condicionantes de salud) |
| C3 | Reglas por espacio: repasos espaciados, límite de proyectos creativos, avisos de trámites, cumpleaños, viajes y citas; rutinas de domingo, quincena, compras y cocina por lotes; avisos de bienestar; versión mínima de un hábito fallado 2 días | Expertos |
| C4 | Espacios "Familia, cuidados y mascotas" y "Fiscal y trámites"; vida digital y movilidad dentro de Hogar. Migración v36 (área abierta en `space_items`, conservando eventos) | Expertos + decisión del plan |
| C5 | **R-22 resuelto:** los registros de espacio de la API vieja, el asistente y el ecosistema se guardan como elementos de espacio (antes no llegaban a la agenda). Migración v37 copia las notas viejas y archiva la original. Puente: `medicion` (historial clínico, aviso fuera de rango, sin diagnóstico) y `avance_proyecto` (cambia etapa o estado). Se retiró el ajuste de búsqueda por significado, que nada usaba | Plan técnico R-22, R-21 |
| C6 | Limpieza: servicios solo usados por pruebas, el aprendiz del motor viejo (su tarjeta en Metas y Hábitos leía una tabla que ya nadie llenaba), la semilla vieja de 4 semanas y la comparación de modelos. La auditoría de perfiles pasó a `test/perfiles/` | PENDIENTES §4 |

Hallazgos de este cierre (corregidos):
- **H-64:** la barra lateral no se podía desplazar en pantallas de 768 px de alto; con los espacios nuevos, "Fiscal" quedaba fuera de vista. Se agregó desplazamiento vertical.
- **H-65:** la tarjeta "Aprendizaje de horarios productivos" de Metas y Hábitos leía las ejecuciones del motor viejo, que ya no se registran: siempre decía "pocos datos". Se retiró junto con el aprendiz.

Queda a propósito (con motivo, ver `PENDIENTES.md` §4): el sistema viejo de bibliotecas (`knowledge_documents`), que todavía usan el catálogo, la purga y la revisión de preparación (O-50), y unas 20 rutas sin pantalla que usan el chat, los agentes o pruebas.

### 2.4j Limpieza enfocada y ventana propia con Electron (2026-12-11)

Objetivo: dejar el código listo para rediseñar las pantallas y probar si una ventana propia gasta menos que la del navegador. Validación: 328 pruebas, simulación de 2 semanas, F1.14 y 8 perfiles (sección 6).

| Parte | Qué se hizo y por qué | Origen |
|---|---|---|
| L1 | La Semana muestra el sueño en una línea por día. El dueño creyó que se había borrado: el plan siempre lo tuvo, pero la pantalla lo ocultaba para no llenarse de bloques largos. Solo cambia lo que se ve; el plan sellado no se toca | Pregunta del dueño |
| L2 | Retirada la "Semilla MX" (botones en Inicio, Nutrición y bibliotecas; ruta, operación, comando, datos y su prueba). Guardaba recetas como documentos JSON que el menú no lee; el menú usa las bibliotecas de piezas | O-50 |
| L3 | Rutas HTTP clasificadas por quién las usa. Se quitaron 4 que ninguna pantalla, agente ni prueba usaba: `GET`/`POST /api/availability`, `GET /api/adaptation/suggestions` y `POST /api/bridge/export`. Sus operaciones siguen para la terminal y las pruebas | Plan de limpieza |
| L4 | `docs/INTERFAZ.md`: reglas del canal (token, origen, formato de respuesta y error, idempotencia, archivos), flujos principales y las 186 rutas con la pantalla que usa cada una. `scripts/tabla-rutas.js` la regenera | Base para la interfaz propia |
| E1–E4 | Ventana con Electron 45 (`electron/main.js`): arranca el motor con el Node.js del sistema, espera `/health` y abre la interfaz. Seguridad: sin Node en la ventana, solo navega en `127.0.0.1`, enlaces externos al navegador del sistema, una sola copia, permisos negados salvo micrófono; al cerrar apaga el motor con SIGINT. El lanzador y el `.desktop` la usan; `NEXUS_LUNAR_VENTANA=navegador` vuelve a la ventana anterior | Decisión del dueño (probar Electron) |
| E5 | Medición con una copia de Demo 40 (motor incluido). Electron: 7 procesos, 340–385 MB y 0.5 % de procesador en reposo; 424–435 MB y 13 % navegando 10 pantallas. Vivaldi `--app`: 13 procesos, 625 MB y 1.9 % en reposo; 663 MB y 20 % navegando. Electron ocupa unos 280 MB en disco | Decisión del dueño |

Correcciones a lo que se creía:
- **O-50 corregida:** `knowledge_documents` no es un sistema viejo. El catálogo único guarda ahí el "contenido para ti" de cada biblioteca, y `nexus_search_knowledge` busca ese contenido. Lo viejo era solo la Semilla MX.
- **~~O-39~~ (cerrada el 2026-12-12, B6):** `data/` se reemplazó con Demo 40 completo por decisión del dueño; la aprobación quedó arriba (H-67). Antes: se marcó como resuelta porque el dueño dijo que había aprobado la semana del 13 al 19, pero la base la tiene como borrador, sin fecha de aprobación ni registro en la bitácora. La aprobación funciona (probada en una copia con la ventana de Electron), así que la causa es H-67.

Hallazgos de este bloque:
- **H-66 (corregido antes del commit):** la primera versión de la ventana escribía su registro en `data/logs/` aunque el motor usara otra carpeta de datos. Ahora va en `logs/` de la carpeta de datos en uso.
- **~~O-51~~ (B5, `7e72576`):** `unzipper` 0.12.5 y `uuid` 11 con `overrides`; se probó leer un Excel real. Quedan 5 avisos moderados de `glob`, solo al escribir Excel. Antes: `npm audit` marca 8 avisos (2 altos) en dependencias de `exceljs` (`unzipper`, `uuid`, `glob`). No vienen de Electron. Propuesta: revisarlos al actualizar `exceljs`, que solo se usa para importar Excel.
- **~~H-67~~ (B5, `7e72576`):** la aprobación está arriba del borrador; el aviso en Inicio queda para el rediseño de la interfaz. Antes: el botón "Aprobar y sellar" queda al final de la Semana, a unos 6 800 px de altura, y pide marcar una casilla antes. El dueño creyó haber aprobado y no se guardó. Propuesta: poner la aprobación arriba (junto al título del borrador) o en una barra fija, y que Inicio avise si la semana que empieza mañana sigue sin aprobar.
- **~~O-53~~ (B5, `7e72576`):** opción `quietWhen` en el registro de operaciones; sin cambios no hay entrada. Antes: el armado automático y el puente escriben en la bitácora cada 15 minutos aunque no hagan nada (44 entradas de `week.draft.auto` en un día). Propuesta: registrar solo cuando armen o lean algo.
- **~~O-54~~ (B5, `7e72576`):** opciones desconocidas salen con código 2 sin tocar nada; acepta `--dir` y `NEXUS_LUNAR_DATA_DIR`. Antes: `scripts/seed-demo-40.js` ignora argumentos desconocidos y `NEXUS_LUNAR_DATA_DIR`; con `--help` borró y regeneró `data-demo40`. Propuesta: rechazar argumentos desconocidos.
- **O-52 (abierta):** quedan dos módulos anteriores al armado actual sin pantalla: ventanas de disponibilidad (`availability_*`) y adaptación (`adaptation.*`). El armado no los lee. Propuesta: retirarlos en una limpieza propia, revisando antes sus tablas y la purga.
- **~~H-68~~ (B1, `978f3e5`):** al aprobar no llegaba nada a Drive porque la bandeja de salida venía apagada. Ahora viene encendida, se publica al aprobar y, si no hay carpeta, la pantalla la pide (selector nativo en Electron por `electron/preload.cjs`).
- **~~H-69~~ (B2, `1da9147`):** la noche podía inferir "no le gusta" sobre una receta marcada como favorita. Ahora toda etiqueta de la biblioteca manda y se retiró el ajuste manual de inferencias (operación, ruta y tarjeta).
- **~~H-73~~ (corregido, `959aab5`):** los planes quincenal y mensual escribían "Ahorro CETES: $500" aunque la política no deja salir montos: el monto venía dentro del título. Se quita y la prueba H-68 revisa los cuatro planes.
- **~~H-70~~ (corregido):** pagos con fecha desde `datedActionsFn` y semana de mañana en el contexto del sábado. Antes: el chat (Ollama `qwen2.5:7b`) un sábado no ve el borrador de la semana que empieza mañana y, al preguntar por pagos, busca en las bibliotecas. Contestó que no había pagos (había dos).
- **~~H-71~~ (corregido):** molestia en primera persona registrada sin IA (`detectMolestia` + `nexus_night_add_molestia`, origen pedido). Antes: "Anota que hoy me dolió la rodilla un poco" no se registró; el modelo pidió zona e intensidad que ya venían en la frase.
- **~~H-72~~ (corregido):** calendario resuelto en el contexto, agenda del día calculada por Nexus, IA sin herramientas en esas preguntas y revisión de horas y fechas (`groundedReplyProblem`). Antes: "¿Qué tengo el martes en la tarde?" respondió con la comida del viernes 18 ("martes 18"). El modelo no recibe los días de la semana con su fecha ya resueltos.
- **Idea anotada:** hábitos de un momento (tomar agua, vitamina) ocupan 30 min; podrían ser avisos puntuales como los pagos.

### 2.5 Modelo de datos (resueltos en el plan A–G)

| Id | Problema | Cómo se resolvió por ahora | Propuesta para el equipo |
|---|---|---|---|
| ~~H-2~~ | **Resuelto (C-2):** "cambié por otra" se guarda en `details.comida` con la receta real, sin estado nuevo; "no me gusta" cuenta para la regla de 3 rechazos | — | — |
| ~~H-3~~ | **Resuelto (C-3):** estimación solo para lo que no está en el menú, siempre marcada; sin cifra cuenta como "sin datos" y nunca se inventa; entra al total semanal marcada como estimada | — | — |
| ~~H-4~~ | **Resuelto (`7f1ef5e`, decisión del plan: validar sin tabla nueva).** Gustos, equipo e historial de perfil de meta no tienen tabla propia | Campos dentro del JSON del perfil (`dislikedFoods`, `equipment`, `bodyGoalHistory`, `savingsRules`…) | Decidir si merecen tabla propia. El JSON del perfil crece sin validación, y es el mismo patrón que causó H-7 |
| ~~H-5~~ | **Resuelto (`4e90274`, migración v28 `food_product_links`).** Los precios de los tickets no se podían unir con los alimentos de la biblioteca | No se sembraron precios de ticket | Tabla de relación `alimento de biblioteca ↔ producto`. Sin ella, el costo del menú sale solo de los precios de referencia de la biblioteca |

---

## 3. Patrones y recomendaciones

1. **Formatos duplicados sin contrato entre capas (H-7, H-11).** El mismo concepto (pago fijo, hábito) tiene un formato al guardarse y otro al leerse para planear. Nada lo comprueba, así que el error no truena: el dato desaparece.
   *Recomendación:* que cada adaptador de demandas valide su entrada con el validador de dominio que ya existe (`validateHabitFrequency`, `validateRecurringCommitments`), y pruebas de contrato que pasen datos **creados por el servicio real** (no objetos armados a mano) por el adaptador.
2. **Pérdidas silenciosas (H-8).** Cualquier paso que descarte algo debe dejarlo en `unplaced`, `avisos` o `sin_datos` con su motivo. Este principio ya se cumple en las funciones nuevas (nutrición, entrenamiento, acciones con fecha).
3. **Reglas de calidad de bibliotecas que solo viven en pruebas (H-6).** La revisión "series de la rutina contra la tabla" está en `test/knowledge-demo-libraries.test.js`, no en el validador (`npm run conocimiento:validar`).
   *Recomendación:* moverla al validador **antes** de armar las bibliotecas reales, para que también aplique a ellas.
4. **El JSON del perfil como cajón (H-4, H-7).** `specialized_spaces_profile.profile_json` acumula campos sin esquema. Es el mismo patrón que AUDITORIAFINAL02 señala en su H-04 para `memory_records`.

---

## 4. Observaciones menores (sin corregir)

| Id | Observación | Sugerencia |
|---|---|---|
| O-1 | El plan de nutrición **reporta** la fibra baja, pero no la corrige: el orden de ajustes fijo (porciones → proteína D-2 → presupuesto) no la incluye | Decidir si la fibra entra al orden de ajustes del protocolo |
| O-2 | Cuando varios bloques empatan en puntuación, el armado toma el primero. La cocina del domingo queda a las 06:00 y un pago queda el primer día de su ventana | Añadir una preferencia de hora a la cocina o una penalización a los bloques al borde del sueño |
| O-3 | Constantes elegidas sin fuente: 6 sesiones mínimas para confiar en el horario (P2), máximo 3 repeticiones por receta, 20 h entre sesiones de entrenamiento, aviso de pago de 2 días, aviso de fecha de 7 días | Moverlas a reglas configurables (`rules`) o a las bibliotecas |
| O-4 | La cocina del domingo solo cuenta el tiempo activo; el pasivo (horno, olla) se supone en paralelo | Aceptable; confirmarlo con el usuario |
| O-5 | La biblioteca demo no tiene ningún ejercicio de cuádriceps sin carga de rodilla, así que con dolor queda "en pausa". Es intencional en la demo | Las bibliotecas reales deberían incluir alternativas para cada zona de dolor común |
| O-6 | Los pagos semanales (`frequency: weekly`) no tienen un campo de día en el contrato del perfil. El plan usa `dueWeekday` si existe y, si no, el lunes; pero `validateRecurringCommitments` descarta `dueWeekday` al guardar | Agregar `dueWeekday` al contrato `validateRecurringCommitments` |
| O-7 | Pagos y ahorro ocupan 30 min aunque bastan 15, por el tamaño del bloque | Aceptable mientras la cuadrícula sea de 30 min |
| O-8 | `semana_tipo`, gustos y presupuesto llegan al plan de nutrición como parámetros; todavía no se leen de la base | Ver sección 5 |
| O-9 | Las carpetas demo ya sembradas (`data-demo40`) tienen el formato viejo de pagos y hábitos | Volver a sembrar con `npm run seed:demo40` |
| O-11 | El aprendiz anterior (`productivity-learner.js`) lee el formato del motor viejo; el paso 7 creó uno nuevo (`learning.js`) sobre `week_items` y `reality_entries`. Conviven dos | Retirar el viejo cuando el armado nuevo reemplace al anterior |
| O-12 | El multiplicador por tipo aprende también de actividades como el súper (1.17×); se aplica a todo lo de ese tipo | Revisar si conviene limitarlo a tareas y proyectos |
| O-13 | **Resuelta en el plan A–G (`9d7ad65`).** Conviven dos bitácoras: la vieja del asistente (`recordAiAction` en `ecosystem-hub-service.js`, con un deshacer por herramienta) y la nueva `action_log` con deshacer genérico | Pasar el asistente a la nueva y retirar la vieja (AUDITORIAFINAL02, H-05) |
| O-14 | Deshacer un cambio hecho por un servicio depende de que el objeto que audita coincida con la fila guardada; si no coincide, queda "sin foto exacta" y no se deshace | Ir agregando entidades a `UNDOABLE_ENTITIES` con su prueba |
| O-15 | La papelera no tiene todavía función de vaciar ni pantalla; tampoco hay ruta HTTP para la bitácora | Vaciar debe ser exclusivo del usuario (como la purga). Pantalla y ruta en los pasos 11 y 13 |
| O-16 | La semilla de Demo 40 escribe su historia de inferencias directo en la base (sin foto de antes y después); por eso esas entradas no se pueden deshacer | Aceptable: es historia sembrada |
| O-17 | `CLAUDE.md` dice "esquema v21" y "102 pruebas"; hoy son v24 y 195 | Actualizar cuando el dueño lo indique |
| O-18 | Ningún servicio crea ni sella todavía el plan semanal en la base; las pruebas de la sesión nocturna usan una semana aprobada ficticia insertada a mano | **Resuelto en el paso 11a:** `weekDraftService` crea, aprueba y sella la semana |
| O-19 | **Resuelta en el plan A–G (`9d7ad65`).** Las herramientas de la noche escriben en las dos bitácoras: la nueva (`action_log`, con deshacer) y la vieja del asistente (`recordAiAction`) | Ver O-13: retirar la vieja |
| O-20 | Las herramientas de la noche usan el permiso del área `inbox` (registrar realidad, inferir, cerrar) y `health` (registro del día); no hay un área "plan del día" en Ajustes | Decidir si se agrega un área propia para la sesión nocturna |
| O-21 | El cambio por molestia usa la rutina semanal alterna (`rutina.semana_sin_rodilla`); si el día de mañana no está en la alterna, toma su primera sesión | Aceptable para la demo; con más rutinas alternas, elegir por músculos |
| O-22 | El "resumen matutino" que muestra hoy la app (`listMorningReview`, ruta `/api/ai/morning-review`) son en realidad los resultados de tareas de IA de la noche; el resumen nuevo (`morning.brief`) aún no tiene pantalla | Renombrar el viejo "Resultados de tareas de fondo" y mostrar el nuevo en la pantalla de inicio (pasos 11 y 13) |
| O-23 | La revisión de la IA (M-2) compara cifras y horas, no palabras: una IA podría cambiar un título sin cambiar números | Aceptable: los títulos van también en los datos; si hiciera falta, comparar también los títulos de los bloques |
| O-24 | Las herramientas del borrador usan el permiso del área `inbox`, igual que la noche (O-20); no hay un área "agenda" en Ajustes | Decidir junto con O-20 si se agrega un área propia |
| O-25 | El borrador no aprende "no me gusta" de la historia por sí solo: los rechazos cuentan cuando corre la sesión nocturna (N-5). Con Demo 40, si no se cierra ninguna noche, el menú todavía trae el pollo con brócoli | Aceptable: así la inferencia queda en la bitácora. La simulación de semanas (paso 13) cerrará las noches |
| O-26 | Las semillas guardan semanas cerradas de un jalón; con los disparadores de v25 ahora guardan el plan como borrador, después sus bloques, y al final lo cierran | Cualquier importador futuro de semanas cerradas debe seguir ese orden |
| O-27 | El borrador guarda en cada versión la lista completa de bloques (unos 75 por semana); con muchas ediciones crece la tabla `week_items` | Aceptable para uso personal; si crece mucho, guardar solo las diferencias |
| ~~O-28~~ | **Resuelta** (sección 2.4b): el motor anterior se retiró. Sus tablas siguen en la base, sin uso | Decidir con el dueño si se borran (con respaldo) |
| O-29 | Sin semana aprobada, "Tu día" dice "No hay bloques en el plan de hoy" | Que invite a armar y aprobar la semana |
| O-30 | La vista "Semana" muestra unos 10 bloques por día (relleno incluido); en pantallas angostas la cuadrícula de 7 días se desplaza a lo ancho | Ocultar o plegar el relleno y probar en ventana chica |
| O-32 | El plan técnico (7.3) fija 5 casos para que la política decida; su propia prueba (5 de 6 deshechas) exige 6. Se usó 6 (I-1) | Corregir 7.3 o confirmar el valor en la tabla `tabla.reglas_inferencia` |
| O-33 | `renderPermissionsAndAiQueueCards` en `system-view.js` no se usa (la pantalla usa `renderPermissionsAndAuditCards`); duplica la tarjeta de permisos | Borrarla en una limpieza de interfaz |
| O-34 | Una mención de "no me gusta" no se repite cada noche, pero un ajuste para mañana en "solo mencionar" se vuelve a calcular cada noche que se cumpla la regla (una mención por noche) | Aceptable por ahora; revisar en la semana de prueba si molesta |
| O-31 | Las preferencias del contrato (`preferences.dislikedIngredients`, nombres libres) no se cruzan con `dislikedFoods` (ids de la biblioteca) que usa el menú | Unificar al definir el modelo de gustos (ligado a H-2 a H-5) |
| O-35 | **Resuelta en parte** (`ca99943`, `24334d3`): las bibliotecas de piezas ya se importan, exportan, crean y borran desde la app. Queda que la semilla base (`knowledge.seedStarter`, 15 recetas como documentos) no alimenta el menú | Convertir la semilla base a piezas, o retirarla |
| O-36 | Quedan dos aprendizajes: el de la agenda (`week-signals-service`, paso 7) y el de la tarjeta "Aprendizaje de horarios productivos" en Crecimiento (`productivity-learner`, con ejecuciones genéricas y señales de otras apps). Al de Crecimiento solo se le quitó la lectura de baselines | Unificarlos: que la tarjeta muestre el aprendizaje de la agenda y sume las señales de otras apps |
| O-37 | **Resuelta en parte** (`ba45136`, H-49): la preagenda se retiró. Siguen sin uso tras el retiro, con pruebas propias: `clinical-nutrition-filter.js`, `recipe-nutrition-service.js` y `pantry-planner-service.js` | Decidir si se borran o se integran; revisar si la preagenda contradice el plan del día |
| O-38 | **Resuelta en el plan A–G (`55c158b`).** Detalle de H-34: `missed_with_reason` no distingue "el horario no me funciona" de "pasó algo externo" | Agregar un campo de causa (horario / externa) en "Cerrar el día" y excluir las externas del aprendizaje |
| O-39 | **Dato real:** la base real tiene una semana sellada con el motor anterior (13 al 19 de diciembre de 2026). Al abrir la app, la migración la copia como semana **aprobada**: el armado del sábado no hará borrador para esa semana y se verá el plan viejo | Que el dueño decida si se conserva como está o si, con respaldo, se deja esa semana sin plan para que Nexus arme una nueva |
| O-40 | **Resuelta en el plan A–G (`7a0facb`).** Desde la app se crean alimentos, recetas y ejercicios; rutinas, tablas, fórmulas y perfiles de meta solo se agregan importando un archivo | Agregar sus formularios cuando se definan las bibliotecas reales |
| O-41 | **Resuelta en el plan A–G (`7a0facb`).** No hay edición de un dato desde la app: se quita y se vuelve a crear (el id cambia si ya existía) | Formulario de edición que cree una versión nueva del mismo dato |
| O-42 | **Resuelta** (después de `2357ac3`): al importar una versión nueva que ya no trae un dato que otra biblioteca usa, la importación se rechaza y dice cuál | — |
| O-43 | **Resuelta en el plan A–G (`28b76b2`).** La vista "Bibliotecas" vieja (`libraries-view.js`, `/api/libraries`) y los formularios antiguos de documentos siguen en el código, aunque el apartado de cada espacio ya usa el catálogo | Retirarlos en una limpieza de interfaz |
| O-44 | **Resuelta en el plan A–G (`7a0facb`).** Con molestia de rodilla, la rutina alterna de la biblioteca demo repite la misma sesión ("Cuerpo completo C sin carga de rodilla") 3 veces en la semana | Contenido de biblioteca: que la biblioteca real traiga al menos dos sesiones alternas distintas |
| O-45 | ~~Una molestia registrada en los últimos 7 días cambiaba **toda** la semana siguiente a la rutina sin esa zona, aunque ya no doliera~~ **Resuelta (decisión del usuario: preguntar en la noche).** Cada noche, Nexus pregunta "¿Sigue la molestia en <zona>?" por las molestias activas de los 7 días anteriores (pantalla "Cerrar el día", ruta `PATCH /api/night/molestia` y herramienta del asistente `nexus_night_molestia_sigue`). "Sí, sigue" la mantiene; "Ya no" la cierra, descarta los cambios de rutina pendientes por esa zona y la semana siguiente vuelve a la rutina normal. Sin respuesta se mantiene (conservador) y se vuelve a preguntar. Queda en la bitácora y se puede deshacer. Commit `b7ed5f1` |
| O-46 | **Resuelta en el plan A–G (`267a840`).** Las demás rutas que cambian datos (cerrar el día, mover bloques, deshacer) no exigen el token de la pantalla; solo lo exigen aprobar, purgar, restaurar y las bibliotecas | Decidir si se exige el token a todas (la opción `requireUiToken` ya existe) revisando antes qué otros clientes locales las usan |
| O-10 | `docs/auditoria/UNIFICACION_PROPUESTAS_CONOCIMIENTO_EXTERNO_2026-12-09.md` está en el repositorio sin versionar; no lo creó este trabajo y no se tocó | Que el dueño decida si se versiona |
| O-47 | El paquete de sincronización móvil incluye un resumen de finanzas | Solo se sirve en 127.0.0.1; si algún día se expone fuera de la computadora, debe pasar por "Qué sale de tu computadora" |
| O-48 | Las acciones viejas del asistente en `memory_records` (tipo `ai_agent_action`) se quedan como historial; ya no se escriben ni se deshacen desde ahí | Decidir si se migran a `action_log` o se archivan |
| O-49 | La vista Semana pide el borrador de semanas que no tienen y el servidor responde 404; la consola del navegador lo muestra como error | Responder 200 con `null` o no registrar el 404 como error |
| ~~O-50~~ | **Resuelta (L2, `f1e47d3`):** se retiró la Semilla MX. `knowledge_documents` no era viejo: guarda el "contenido para ti" del catálogo único, y `nexus_search_knowledge` busca ese contenido | — |

---

## 5. Lo construido que la app todavía no usa

Es el punto más importante para planear lo que sigue:

1. **`buildWeekDraft` es el único motor de la semana** (pasos 11a y 11b, y el retiro de O-28): vista "Semana", chat, rutas HTTP, herramientas del asistente, diagnóstico y sincronización móvil. Se cerró el riesgo de "dos motores" que AUDITORIAFINAL02 marca como crítico (su H-01). La "preagenda" diaria anterior también se retiró (H-49).
2. **`planNutritionWeek` y `planTrainingWeek` ya reciben los datos de la base** a través de `week-inputs-service.js` (paso 11a): perfil, pesos, molestias, historial de ejercicio y piezas cargadas.
3. **La noche y la mañana ya tienen pantalla** (paso 11b): "Cerrar el día" en la vista Semana y "Tu día" en Inicio. La política de inferencias (paso 12) tiene su tabla en Ajustes y sus menciones en "Cerrar el día". La bitácora nueva y la papelera ya tienen pantalla en Ajustes (F-5).
4. **Las piezas cargadas en `knowledge_pieces`** (v23) ya las lee el borrador semanal (paso 11a), y desde el plan F también el asistente, con cita de la fuente.
5. **Los espacios de vida** ya ponen tiempo en el borrador (plan F, H-52). La bitácora vieja del asistente dejó de escribirse (O-13, O-19).

---

## 6. Commits de este trabajo

| Commit | Qué |
|---|---|
| `27f7426` | Fase 0: purga aislada con token de la pantalla, orden de documentos (y el respaldo diario que después se quitó) |
| `67706ac` | Migración v22: 3 capas y bitácora; semilla demo de 4 semanas |
| `25c765c` | Contrato de demandas y armado `buildWeekDraft` de domingo a sábado |
| `12439f3`, `3b92c73`, `4964cf3`, `4824587` | Protocolo de bibliotecas, decisiones D-1 a D-5, lista de investigación y plan de la prueba (solo documentos) |
| `94629fe` | Registro único de fórmulas con casos de prueba |
| `9a9ea9b` | Validador de bibliotecas con mensajes en español |
| `79f244b` | Bibliotecas ficticias y 3 fórmulas nuevas |
| `111113b` | Escenario Demo 40 con 4 meses de historia y 14 patrones |
| `4339abf` | Migración v23, piezas de conocimiento en SQLite, `details_json` (H-1) |
| `72d59f0` | Plan de nutrición (paso 5a) |
| `445e03e` | Plan de entrenamiento y demandas de sesiones y cocina (paso 5b) |
| `aea6ed6` | Rutina sin rodilla corregida (H-6) |
| `0736a43` | Pagos, ahorro y fechas (paso 6, H-7) |
| `94818dd` | Minutos sobrantes reportados (H-8) |
| `8726e99` | Una sesión por día para hábitos (H-9) |
| `9ea8f02` | Hábitos con su formato real, días fijos y hora preferida (H-10, H-11, H-12) |
| `7deedae`, `1ef6274` | Semana de alivio y aprendizaje (paso 7, H-13, H-14) |
| `ac9ad08` | Bitácora con origen, deshacer y papelera (paso 8, H-16) |
| `0ed60dd` | Sesión nocturna y ajustes del día siguiente (paso 9, H-17; H-15 descartado) |
| `209543b` | Resumen matutino (paso 10) |
| `980c74f` | Borrador semanal por versiones, aprobación y sello (paso 11a, H-18, H-19) |
| `8a0ee07` | Vista "Semana", 3 capas, cierre del día y "Tu día" (paso 11b, H-20 a H-22) |
| `74e4a21` | Política de inferencias: aplicar, destacar o solo mencionar (paso 12) |
| `c9247a3` | Simulador de semanas y armado automático del sábado (paso 13) |
| `849d68e` | Correcciones H-23 a H-27 encontradas por el simulador |
| `2f2253b` | Comidas del día y "comí todo" (F-1, H-2) |
| `763518b` | Cuenta real del día y de la semana, calibración con datos reales (F-2, F-3, H-3, H-28) |
| `db4a7d4` | Gasto real en el borrador (F-4) |
| `e150755` | Bitácora nueva en la app (F-5) |
| `81a1721` | Guiones con F-1 a F-3 (44 de 44 ✅), H-29 y documentos |
| `ef46919` | El chat usa el borrador nuevo (H-30) |
| `5b8fd74` | Diagnóstico, calendario y contador con las semanas nuevas (H-31, H-32) |
| `ca6ded8` | Retiro del motor anterior (O-28, H-33, H-35; H-34 anotado) |
| `1253c7e` | Botón del chat a la semana del borrador (H-36) y documentos |
| `55e12f3` | Guía de Demo 40 y bibliotecas, H-37 a H-39 y la sección 1.1 de este reporte (solo documentos) |
| `2f9c628` | Respaldos sin copias internas: respaldar y restaurar con archivos del usuario (R-1 a R-6, H-39, H-40, H-43, H-45) |
| `ca99943` | Catálogo único de bibliotecas: exportar, importar y borrar `.nexuslib`, etiquetas sin bloqueos (L-1, L-3 a L-6, H-37, H-38, H-41, H-42) |
| `24334d3` | Crear bibliotecas desde cero con datos para Nexus y contenido para ti (L-2, L-3, H-44) |
| `2357ac3` | Guía y reporte actualizados, entrega regenerada en los formatos nuevos (solo documentos) |
| `0fda00a` | Importar una versión nueva no puede quitar datos que otra biblioteca usa (O-42) |
| `4ea5959` | Semana de prueba F1.14: R-01 a R-19 por pantalla y chat (48 de 48 ✅); aprobar exige el token de la pantalla (H-46) |
| `b7ed5f1` | La noche pregunta "¿sigue la molestia?" y el plan solo cuida las zonas que siguen (O-45) |
| `9a43fc9` | Este reporte: secciones 1.2, 1.3 y 7 (solo documentos) |
| `7131d23` | Apagar con Ctrl+C ya no falla (H-48) |
| `ec4a8e0` | Sueño, ánimo y comidas de las pantallas llegan a la agenda (H-47) |
| `ba45136` | Retiro de la preagenda anterior: un solo motor de agenda (H-49, O-37) |
| `6418a32` | F1.1 usa una base antigua ficticia, no datos reales (H-50) |
| `ab7d233` | Este reporte: sección 2.4f y pendientes de la integración (solo documentos) |
| `110893e` | CLAUDE.md al día (solo documentos) |
| `55c158b` | Causa externa al cerrar el día (H-34, O-38) |
| `7f1ef5e` | Validar gustos, equipo, metas y ahorro del perfil (H-4) |
| `4e90274` | Precio real de lo comprado en la lista del súper (H-5, v28) |
| `267a840` | Token de la pantalla en todo cambio de datos por HTTP (O-46) |
| `9d7ad65` | Una sola bitácora (O-13, O-19, v29) |
| `28b76b2` | Retiro de la pantalla vieja de bibliotecas (O-43) |
| `7a0facb` | Rutinas, tablas y datos avanzados desde la app; editar sin quitar (O-40, O-41, O-44) |
| `1511881` | Comando para pasar notas viejas de sueño, comidas y ánimo al registro del día |
| `eb7c98c` | Eventos externos sin duplicados (v30) |
| `0eb91ef` | Qué sale de la computadora por destino y dato; la purga cubre toda tabla (H-51) |
| `4877ebd` | Bóveda de tickets en su propio archivo |
| `a337685` | Puente por carpetas para agentes (v31) |
| `1a0178f` | Mes y quincena (v32) |
| `18d6d2e` | CSV del banco, actividad y clima (v33) |
| `9d5bf07` | Guía y kit de integraciones (solo documentos y una prueba) |
| `fab826d` | Espacios de vida en la agenda y búsqueda con cita (H-52; el mensaje dice H-48) |
| `9e48282` | Pruebas de aceptación de la fase G |
| `ecefffb` | Encabezados con guion bajo en la importación de actividad (H-53; el mensaje dice H-49) |
| (este) | Este reporte y CLAUDE.md al cierre del plan A–G (solo documentos) |
| `74afb20`, `cb83d1b` | Sin topes de repetición de comidas (H-63) |
| `d14e8b7`, `9e95e31`, `2f8b8ed`, `b219050`, `8ad68e4`, `71bbf55` | Auditoría de 8 perfiles: H-54 a H-62 |
| `3e036a5` | Respaldo semanal directo a Drive con rclone; VISION.md actualizado |
| `3df0068` | Plan de cierre C1–C7 en PENDIENTES |
| `17f026a` | C1: reglas de agenda de los expertos |
| `08768c4` | C2: dependencias, etapas, ritmo de peso, IMC y "Qué leyó Nexus" |
| `f42a7ed` | C3: reglas por espacio de vida |
| `03302e9` | C4: espacios Familia y Fiscal; barra lateral desplazable (H-64) |
| `62e8876` | C5: un solo sistema de espacios (R-22), mediciones y avance de proyectos por el puente |
| `c975169` | C6: limpieza de código sin uso (H-65) y auditoría en `test/perfiles/` |
| `efd9efd` | L1: el sueño en una línea por día en la Semana |
| `f1e47d3` | L2: retiro de la Semilla MX (O-50) |
| `6577c1c` | L3–L4: 4 rutas sin uso retiradas y `docs/INTERFAZ.md` |
| (este) | E1–E5: ventana con Electron, medición y documentos |

El detalle de cada hallazgo, con la decisión tomada, está en `PRUEBA_PUNTA_A_PUNTA.md` §6.1 y §9.

---

## 7. Pendientes (todo junto)

Al cierre del plan C1–C7 (2026-12-11) no quedaba ningún hallazgo abierto. Tras la limpieza y Electron (2.4j) quedan abiertas O-51 (avisos de `npm audit` en dependencias de `exceljs`) y O-52 (módulos de disponibilidad y adaptación sin uso). La rama `pruebas/perfiles` se une a `main` en cada cierre. Lo pendiente es esto:

**Esperan una decisión del dueño:**

| Id | Qué falta decidir | Propuesta |
|---|---|---|
| O-39 | La semana del 13 al 19 sigue como borrador (la aprobación no se completó, ver H-67) | El dueño la aprueba desde Agenda Semanal → Semana → semana del 13, al final de la página |

**Observaciones menores abiertas** (sección 4, cada una con su propuesta): las que no dicen "Resuelta". Las nuevas de este cierre son O-47 a O-50.

**No probado con servicios reales** (todas las pruebas usan respuestas simuladas):
- Ollama real redactando el resumen de la mañana y conversando en la noche.
- Open-Meteo real (la prueba simula sus respuestas, incluidos error 500 y respuesta basura).
- Archivos reales de un banco, de Google Takeout (Fit) y de ActivityWatch: los formatos se tomaron de su documentación pública; un archivo real puede traer columnas con otro nombre. Nexus avisa qué no entendió y no carga nada que no entienda.
- Gemini y Muse enviando `medicion` y `avance_proyecto` reales (las instrucciones ya están en `docs/integraciones/INSTRUCCIONES_AGENTES.md`).
- rclone o Insync sincronizando la carpeta del puente, y `rclone moveto` del respaldo semanal a Drive (la prueba simula rclone; no se activó en el equipo del dueño para no subir datos ficticios a su Drive real).

**Mejoras anotadas, sin empezar (amplían el alcance):**

| Qué | Nota |
|---|---|
| Retirar los módulos de disponibilidad y adaptación (O-52) | El armado no los lee; revisar antes sus tablas y la purga |
| Empaquetar la ventana (AppImage o .deb) y rediseñar las pantallas | Sobre `docs/INTERFAZ.md`, con la medición de E5 a favor de Electron |
| Caducidad del inventario en el menú, ocio protegido, pausa de 10 min tras 6 h y cuestionarios PHQ-9/GAD-7/WHO-5 (apagados) | Reglas de los expertos que no entraron en C3 |
| Vista visual de avances por espacio | Se diseña con la interfaz propia, para no diseñar dos veces |
| Mapa de lugares visitados | Importando el historial de ubicaciones de Google Takeout; decidir antes si es dato sensible |
| Más tipos de evento en el puente (pasos, peso, sueño enviados por un agente) | Cada uno necesita decidir si es dato clínico y si puede entrar sin revisión |
| Captura guiada de los datos reales (`VISION.md` fase 3) | Solo cuando el dueño dé Nexus por terminado |
| Sincronización y Android (`VISION.md` fase 4) | El puente por carpetas y la PWA cubren parte; una app nativa no se ha decidido |

**Lo que sigue del producto** (`VISION.md` §10): fase 1 terminada y comprobada (F1.14); fase 2 (espacios que generan pendientes) construida en el plan F; integraciones opcionales del ecosistema construidas en el plan B a E. Antes de usar datos reales conviene **una semana en tiempo real con Demo 40**, ahora con los espacios y las integraciones, usando la entrega de abajo.

**Entrega para probar** (carpeta no versionada `entregas/2026-12-10_demo40/`, regenerada al cierre del plan A–G):
- `respaldo/bkp_2026-12-11T05-38-25-150Z_d872474e.tar.gz`: Demo 40 en esquema v33, con su biblioteca y 4 elementos ficticios en los espacios (curso, filtro de agua, verificación del auto y un contacto). Se comprobó en una instalación vacía: se verifica, se restaura y trae 141 piezas, los 4 elementos y el esquema v33.
- `bibliotecas-ficticias/conocimiento-demo.nexuslib` (141 datos, etiqueta "Ficticia") y los `.json` sueltos.
- `respaldo/SHA256.txt` con las huellas de los dos archivos, y `LEEME_GUIA.md` con los pasos.

---

## Anexo — Reorganización de la documentación (2026-12-11)

Decisión del dueño: dejar en `docs/` solo la documentación vigente del proyecto y llevar lo de trabajo a `docs/temporal/`, que se borra al terminar Nexus.

| Antes | Ahora |
|---|---|
| `docs/conocimiento/PROTOCOLO_BIBLIOTECAS.md`, `plantillas/`, `guias/` | `docs/bibliotecas/` |
| `docs/conocimiento/PRUEBA_PUNTA_A_PUNTA.md` e informes | `docs/pruebas/DEMO40.md` y `docs/pruebas/informes/` (solo la versión más reciente) |
| `docs/auditoria/AUDITORIAFINAL01/02`, este reporte, investigación y guía de Demo 40 | `docs/temporal/` |
| `docs/historico/`, reportes de comparación de modelos, volcados de código (`docs/compilado_nexus_lunar/`) | Borrados (quedan en el historial de Git, salvo los volcados, que nunca se versionaron) |
| Carpetas `data-demo/`, `data-demo40/`, `backups-demo/`, `backups-demo40/`, `backups/` | Borradas; se recrean con las semillas |

Documentos nuevos: `docs/NEXUS.md` (qué hace hoy), `docs/ARQUITECTURA.md` (cómo está hecho), `docs/temporal/PENDIENTES.md` (qué falta) y `AGENTS.md` (reglas para cualquier agente). `VISION.md` y `CLAUDE.md` se actualizaron con las decisiones del 2026-12-11. Las rutas en código y pruebas se ajustaron; 282 de 282 pruebas, simulación 44/44 y F1.14 49/49.
