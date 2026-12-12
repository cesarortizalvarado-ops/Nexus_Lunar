# Pendientes de Nexus Lunar

Lista viva. Al terminar Nexus, este archivo se borra junto con `docs/temporal/`.
Actualizado: 2026-12-11 (después de R0 a R6).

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

1. **Semana real del 13 al 19 de diciembre (O-39):** sellada con el motor viejo. Aplica solo si vuelves a tu base real.

(Resueltas el 2026-12-11: respaldo semanal directo a Drive sin contraseña, y la línea de respaldos de `VISION.md`.)

## 2. A medias


| Tema | Qué pasa hoy |
|---|---|
| **Un solo sistema de espacios (R-22)** | ✅ Resuelto en C5: todo se guarda en `space_items`; las notas viejas se migraron (v37) y quedaron archivadas |
| **Búsqueda en bibliotecas** | Por palabras, con cita. La búsqueda por significado (R-21) se retiró de Ajustes en C5 porque nada la usaba; se retoma si hace falta |
| **Servicios reales sin probar** | Ollama conversando, Open-Meteo, CSV de un banco real, Google Fit, ActivityWatch, y Gemini Tasks/Neon y Meta Muse escribiendo en Drive a través de rclone. Las pruebas simulan sus respuestas |
| **Experiencia** | Varias pantallas parecen panel administrativo; los espacios abren en formularios, no en una vista de avances |
| **Tipos reservados del puente** | `medicion` (salud) y `avance_proyecto` (ecosistema) se rechazan como "todavía no activo" |

## 3. Huecos de la agenda determinista

| Hueco | Efecto |
|---|---|
| Tareas sin dependencias | Una tarea B que depende de A se puede agendar antes que A |
| Proyectos sin etapas | Una canción con letra → borrador → producción → final no se puede seguir por etapas |
| Meta de peso sin límite de ritmo | El déficit es fijo por objetivo; no hay tope de kg por semana ni fecha meta |
| Datos clínicos a medias | Panel clínico con rangos fijos en el código (`clinical-reference-library.js`) que solo usa el motor viejo de espacios; no hay IMC |
| Preferencias por pieza (R4, lo que falta) | El asistente y el puente todavía no pueden marcar preferencias (solo la pantalla). La variedad por días se descartó: solo contaría si el usuario crea una meta de variedad |
| Precios de tickets (H-5) | Los conceptos de un ticket todavía no ajustan el precio de los alimentos de la lista de compras |
| Sin manifiesto de entradas | El borrador no muestra qué datos leyó, cuántos y cuáles ignoró. El patrón "dato que se pierde en silencio" apareció 6 veces (H-7, H-11, H-18, H-21, H-28, H-52) |

## 4. Código que sobra

Retirado en C6 (2026-12-11): `pantry-planner-service.js`, `recipe-nutrition-service.js`, el aprendiz del
motor viejo (`productivity-learner.js`, su ruta, su herramienta y su tarjeta en Metas y Hábitos, que leía
una tabla que la noche nueva ya no llena), la semilla vieja (`seed-demo.js`, `seed:demo`, `start:demo`)
y la comparación de modelos (`benchmark-models.js`). La auditoría de perfiles vive en `test/perfiles/`.

Se queda, con motivo (para el equipo técnico):
- **`knowledge_documents`**: no es un sistema viejo. Es donde el catálogo único guarda el "contenido para ti"
  (textos, guías y multimedia de cada biblioteca); `nexus_search_knowledge` busca ahí. La "Semilla MX", que sí
  era vieja (recetas en JSON que el menú no lee), se retiró en L2 (2026-12-11).
- **Rutas sin pantalla** (29 de 186): las usa el chat o los agentes, o las necesitará la interfaz nueva.
  En L3 se quitaron las 4 que nadie usaba. Lista completa en `docs/INTERFAZ.md`.
- **Módulos anteriores al armado actual, sin pantalla:** ventanas de disponibilidad (`availability_*`) y
  adaptación (`adaptation.*`: observaciones, sugerencias, patrones). El armado no los lee. Siguen por la
  terminal y las pruebas; retirarlos es una limpieza propia con revisión de sus tablas.
- `inferLibrarySpaces` y `normalizeSpaces`: siguen en uso (importar bibliotecas y migración v27).

## 5. Siguientes pasos propuestos

- Espacios nuevos que salen de la investigación: Vida digital y seguridad, Familia/cuidados/mascotas, Fiscal y trámites, Movilidad (ver `SINTESIS.md`).
- Métricas y reglas de agenda por espacio (síntesis de expertos): 7 h de sueño, carga máxima 75 %, aviso arriba de 90 %, 15 min de margen.
- Preguntas de la noche: máximo 8, solo por excepción.
- Condicionantes y fórmulas de salud (ritmo de peso, IMC) y perfil de salud ampliado y opcional.
- Proyectos con etapas y tareas con dependencias (base para el ecosistema).
- Espacios como vista de avances, con pestañas para editar a mano.
- Contratos del ecosistema (Efecto Luna Music, Animación, Motion, Escuela).
- Limpieza del código sobrante (sección 4).
- Interfaz propia (fuera del navegador) cuando el núcleo esté terminado.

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
- **O-39 sigue abierta (corrección del 2026-12-12):** la semana del 13 al 19 está como BORRADOR en `data/` (sin `approved_at` ni registro de aprobación). La aprobación funciona (probada en una copia), pero el botón "Aprobar y sellar" queda al final de una página de unos 7 000 px y pide marcar una casilla antes (H-67).
- **H-68 (2026-12-12): al aprobar no llega nada a Drive.** El usuario aprobó la semana del 13 al 19 (07:34Z) y no apareció nada en Drive. Causa: los dos interruptores están apagados de fábrica: (1) "Qué sale de tu computadora" → bandeja de salida (sin ella `bridge.publish` no escribe `NexusLunar/planes/`, que está vacía) y (2) "Respaldo semanal a Drive" (sin configurar). La sincronización con rclone sí funciona (temporizador cada hora, último OK 01:01). Falta en producto: publicar y respaldar en cuanto se aprueba (hoy espera hasta 15 min) y avisar al aprobar si la salida o el respaldo están apagados.
- **O-53:** el armado automático y el puente escriben una entrada en la bitácora cada 15 minutos aunque no hagan nada (44 entradas de `week.draft.auto` en un día).
- **O-54:** `scripts/seed-demo-40.js` ignora argumentos desconocidos y `NEXUS_LUNAR_DATA_DIR`; con `--help` borró y regeneró `data-demo40`.
- Aviso de `npm audit`: 8 avisos (2 altos) en dependencias de `exceljs` (`unzipper`, `uuid`, `glob`), no de Electron. Revisar al actualizar `exceljs`.
