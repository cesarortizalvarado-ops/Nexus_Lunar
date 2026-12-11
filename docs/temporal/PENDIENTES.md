# Pendientes de Nexus Lunar

Lista viva. Al terminar Nexus, este archivo se borra junto con `docs/temporal/`.
Actualizado: 2026-12-11.

---

## 1. A medias

| Tema | Qué pasa hoy |
|---|---|
| **Dos formas de guardar los espacios (R-22)** | Los "elementos" (`space_items`) alimentan la agenda; los "registros de dominio" viejos (notas en `memory_records`) no llegan a nada |
| **Bibliotecas por espacio** | Una biblioteca con varios tipos de datos aparece completa en cada espacio que toca; importar desde un espacio suma ese espacio a la biblioteca |
| **Búsqueda en bibliotecas** | Por palabras, con cita. La búsqueda por significado (embeddings / RAG, R-21) está configurada pero nada la usa |
| **Servicios reales sin probar** | Ollama conversando, Open-Meteo, CSV de un banco real, Google Fit, ActivityWatch, Gemini Tasks y Meta Muse con Drive. Las pruebas simulan sus respuestas |
| **Experiencia** | Varias pantallas parecen panel administrativo; los espacios abren en formularios, no en una vista de avances |

## 2. Huecos de la agenda determinista

Encontrados al revisar qué lee el armado de la semana (2026-12-11):

| Hueco | Efecto |
|---|---|
| Tareas sin dependencias | Una tarea B que depende de A se puede agendar antes que A |
| Proyectos sin etapas | Una canción con letra → borrador → producción → final no se puede seguir por etapas |
| Meta de peso sin límite de ritmo | El déficit es fijo por objetivo; no hay tope de kg por semana ni fecha meta |
| Datos clínicos a medias | Existe un panel clínico en el perfil (glucosa, colesterol, triglicéridos, presión) con rangos fijos en el código (`clinical-reference-library.js`), pero solo lo usa el motor viejo de espacios especializados; el menú nuevo no lo toma en cuenta. No hay IMC |
| Preferencias por pieza | Solo existe "no me gusta"; falta preferida / neutral / mejor evitar |
| Registros de dominio | Ver R-22 arriba |
| Sin manifiesto de entradas | El borrador no muestra qué datos leyó, cuántos y cuáles ignoró. El patrón "dato que se pierde en silencio" apareció 6 veces (H-7, H-11, H-18, H-21, H-28, H-52) |

## 3. Código que sobra (confirmar uno por uno antes de quitar)

- Servicios solo usados por pruebas: `pantry-planner-service.js`, `recipe-nutrition-service.js`.
- APIs sin pantalla: adaptation, execution, productivity, activities, memory, relations, sources, spaces/specialized, libraries (viejas), models, benchmark.
- Sistema anterior de bibliotecas (`knowledge_documents`) y su herramienta `nexus_search_knowledge`.
- Aprendizaje del motor viejo (`productivity-learner.js`) y semilla de la demo vieja (`seed-demo.js`, `start:demo`).
- Comparación de modelos (`scripts/benchmark-models.js`, `npm run benchmark`).

## 4. Decisiones abiertas del usuario

1. **Semana real del 13 al 19 de diciembre (O-39):** sellada con el motor viejo. Hoy tu base tiene Demo 40, así que aplica solo si vuelves a tu base real.
2. **Arquitectura de la IA:** ver la propuesta en la conversación del 2026-12-11 (Nexus como centro de contratos; Gemini y Muse como IA principal; Ollama opcional y separado).
3. **Bibliotecas centralizadas** con etiquetas por espacio (propuesta del 2026-12-11).
4. **Probar Gemini Tasks y Meta Muse** con una cuenta de prueba: ¿pueden escribir en Drive o solo leer?

## 5. Peticiones entregadas

- `docs/temporal/peticiones/PETICION_EXPERTOS_ESPACIOS.md`: investigación por espacio para los expertos.
- `docs/temporal/peticiones/PETICION_PRUEBAS_PERFILES.md`: pruebas con 8 perfiles para otro modelo.
- `docs/integraciones/INSTRUCCIONES_AGENTES.md`: memoria de Gemini y Muse y puente versión 2.

## 6. Propuestas a planear

- Auditoría profunda de la agenda determinista (manifiesto de entradas, invariantes, varias personas ficticias).
- Biblioteca central con etiquetas por espacio y preferencias personales por pieza.
- Condicionantes y fórmulas de salud (ritmo de peso, IMC) y perfil de salud ampliado y opcional.
- Proyectos con etapas y tareas con dependencias (base para el ecosistema).
- Investigación de expertos externos: qué debe manejar cada espacio.
- Espacios como vista de avances, con pestañas para editar a mano.
- Contratos del ecosistema (Efecto Luna Music, Animación, Motion, Escuela).
- Limpieza del código sobrante (sección 3).
- Interfaz propia (fuera del navegador) cuando el núcleo esté terminado.
