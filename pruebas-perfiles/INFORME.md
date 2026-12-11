# Informe de prueba de perfiles ficticios

## Resumen

Se generaron seis semanas por perfil: cuatro semanas de historia (1–28 de marzo de 2026) y dos ciclos completos de borrador, edición, aprobación, mañana y cierre nocturno (29 de marzo–11 de abril). Cada borrador completo se guarda en `semanas/<AAAA-MM-DD>.json`.

**Resultado consolidado:** 8 perfiles · 48 borradores · 473 reglas aprobadas · 151 fallidas · 151 hallazgos reproducibles.

## Perfiles

| Perfil | Semanas | Reglas aprobadas | Reglas fallidas | Hallazgos |
|---|---:|---:|---:|---:|
| 1-estudiante | 6 | 39 | 39 | 39 |
| 2-familia | 6 | 65 | 13 | 13 |
| 3-enfermero-turnos | 6 | 60 | 18 | 18 |
| 4-musico-freelance | 6 | 54 | 24 | 24 |
| 5-adulto-mayor | 6 | 61 | 17 | 17 |
| 6-corredor-maraton | 6 | 62 | 16 | 16 |
| 7-instalacion-vacia | 6 | 78 | 0 | 0 |
| 8-sobrecargado | 6 | 54 | 24 | 24 |

## Hallazgos más graves

- **P-001 · grave · 1-estudiante · I-1:** La agenda contiene bloques superpuestos. Descanso nocturno / Descanso nocturno (2026-03-01T00:00:00); Descanso nocturno / Descanso nocturno (2026-03-02T00:00:00); Descanso nocturno / Descanso nocturno (2026-03-03T00:00:00); Descanso nocturno / Descanso nocturno (2026-03-04T00:00:00); Descanso nocturno / Descanso nocturno (2026-03-05T00:00:00); Descanso nocturno / Descanso nocturno (2026-03-06T00:00:00); Descanso nocturno / Descanso nocturno (2026-03-07T00:00:00) Evidencia: `1-estudiante/semanas/2026-03-01.json, reglas de 2026-03-01`.
- **P-007 · grave · 1-estudiante · I-2:** Un horario fijo, turno o cita no queda respetado. 7 choques con sueño/trabajo/compromisos (Descanso nocturno / Descanso nocturno; Descanso nocturno / Descanso nocturno; Descanso nocturno / Descanso nocturno); 0 ventanas de trabajo ausentes; 2 eventos fijos ausentes (Clase de laboratorio 2026-03-03 09:00; Seminario variable 2026-03-05 13:00); 14 bloques de sueño. Evidencia: `1-estudiante/semanas/2026-03-01.json, reglas de 2026-03-01`.
- **P-013 · grave · 1-estudiante · I-3:** Hay un pendiente activo que no aparece en la agenda ni en sin_espacio. Pendientes que no aparecen ni en sin_espacio: Proyecto final de historia ficticio Evidencia: `1-estudiante/semanas/2026-03-01.json, reglas de 2026-03-01`.
- **P-019 · grave · 1-estudiante · I-4:** Hay datos activos que no llegan a la agenda ni a los faltantes. Se revisaron trabajo, tareas, espacios, menú y faltantes (2). Evidencia: `1-estudiante/semanas/2026-03-01.json, reglas de 2026-03-01`.
- **P-025 · grave · 2-familia · I-2:** Un horario fijo, turno o cita no queda respetado. 0 choques con sueño/trabajo/compromisos; 0 ventanas de trabajo ausentes; 1 eventos fijos ausentes (Día sin clases ficticio 2026-04-01 00:00); 14 bloques de sueño. Evidencia: `2-familia/semanas/2026-03-29.json, reglas de 2026-03-29`.
- **P-026 · grave · 2-familia · I-3:** Hay un pendiente activo que no aparece en la agenda ni en sin_espacio. Pendientes que no aparecen ni en sin_espacio: Organizar actividades de los hijos Evidencia: `2-familia/semanas/2026-03-01.json, reglas de 2026-03-01`.
- **P-032 · grave · 2-familia · I-4:** Hay datos activos que no llegan a la agenda ni a los faltantes. Se revisaron trabajo, tareas, espacios, menú y faltantes (1). Evidencia: `2-familia/semanas/2026-03-01.json, reglas de 2026-03-01`.
- **P-038 · grave · 3-enfermero-turnos · I-2:** Un horario fijo, turno o cita no queda respetado. 0 choques con sueño/trabajo/compromisos; 0 ventanas de trabajo ausentes; 2 eventos fijos ausentes (Guardia: Enfermero con turnos rotativos 2026-03-02 22:00; Guardia: Enfermero con turnos rotativos 2026-03-03 00:00); 14 bloques de sueño. Evidencia: `3-enfermero-turnos/semanas/2026-03-01.json, reglas de 2026-03-01`.
- **P-044 · grave · 3-enfermero-turnos · I-3:** Hay un pendiente activo que no aparece en la agenda ni en sin_espacio. Pendientes que no aparecen ni en sin_espacio: Completar capacitación de enfermería Evidencia: `3-enfermero-turnos/semanas/2026-03-01.json, reglas de 2026-03-01`.
- **P-050 · grave · 3-enfermero-turnos · I-4:** Hay datos activos que no llegan a la agenda ni a los faltantes. Se revisaron trabajo, tareas, espacios, menú y faltantes (2). Evidencia: `3-enfermero-turnos/semanas/2026-03-01.json, reglas de 2026-03-01`.

## Patrones repetidos

- **I-3:** 42 observaciones en 7 perfiles (1-estudiante, 2-familia, 3-enfermero-turnos, 4-musico-freelance, 5-adulto-mayor, 6-corredor-maraton, 8-sobrecargado).
- **I-4:** 42 observaciones en 7 perfiles (1-estudiante, 2-familia, 3-enfermero-turnos, 4-musico-freelance, 5-adulto-mayor, 6-corredor-maraton, 8-sobrecargado).
- **I-2:** 25 observaciones en 5 perfiles (1-estudiante, 2-familia, 3-enfermero-turnos, 4-musico-freelance, 8-sobrecargado).
- **I-6:** 14 observaciones en 3 perfiles (1-estudiante, 5-adulto-mayor, 6-corredor-maraton).
- **I-1:** 12 observaciones en 2 perfiles (1-estudiante, 4-musico-freelance).
- **I-12:** 5 observaciones en 1 perfil (1-estudiante).
- **I-5:** 6 observaciones en 1 perfil (8-sobrecargado).
- **I-7:** 5 observaciones en 1 perfil (1-estudiante).

## Qué no se pudo probar y por qué

- La línea base del repositorio (`npm test`, antes de crear esta carpeta) terminó con **42 de 73 archivos aprobados y 31 fallidos**; la repetición final dio el mismo resultado. La documentación declara 282 pruebas. El resumen de Node mostró `test failed` para esos archivos, incluso al aislar uno, sin exponer el error interno. No se atribuyen esas fallas a la auditoría porque no se modificó código del producto.
- Las cifras de bibliotecas, perfiles, sueño, estado de ánimo, presión, glucosa, alergias e ingresos son inventadas. Esta entrega prueba el tratamiento de datos y la agenda; no valida valores clínicos ni recomendaciones.
- Los casos de receta con ingrediente inexistente están en `casos-invalidos/` y se validan aparte. Su rechazo es esperado; no se carga a ninguna base.

## Sugerencias de mejora

- Revisar las 31 fallas de la línea base y hacer que el ejecutor informe la primera aserción fallida en vez de resumirla como `test failed`.
- Atender las fallas de agenda o nutrición registradas en `hallazgos.json`, empezando por las severidades graves.
- Añadir casos de regresión pequeños para cada patrón que aparezca en más de un perfil.

## Métricas

Cada `metricas.json` por perfil guarda el porcentaje de tiempo despierto ocupado, el número de pendientes sin espacio y la diferencia conocida entre la compra y el presupuesto de comida. Una diferencia nula indica que el plan no tuvo datos suficientes para calcular ese valor.

