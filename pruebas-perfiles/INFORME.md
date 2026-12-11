# Informe de prueba de perfiles ficticios

## Resumen

Se generaron seis semanas por perfil: cuatro semanas de historia (1–28 de marzo de 2026) y dos ciclos completos de borrador, edición, aprobación, mañana y cierre nocturno (29 de marzo–11 de abril). Cada borrador completo se guarda en `semanas/<AAAA-MM-DD>.json`.

**Resultado consolidado:** 8 perfiles · 48 borradores · 620 reglas aprobadas · 4 fallidas · 4 hallazgos reproducibles.

## Perfiles

| Perfil | Semanas | Reglas aprobadas | Reglas fallidas | Hallazgos |
|---|---:|---:|---:|---:|
| 1-estudiante | 6 | 78 | 0 | 0 |
| 2-familia | 6 | 78 | 0 | 0 |
| 3-enfermero-turnos | 6 | 78 | 0 | 0 |
| 4-musico-freelance | 6 | 78 | 0 | 0 |
| 5-adulto-mayor | 6 | 78 | 0 | 0 |
| 6-corredor-maraton | 6 | 74 | 4 | 4 |
| 7-instalacion-vacia | 6 | 78 | 0 | 0 |
| 8-sobrecargado | 6 | 78 | 0 | 0 |

## Hallazgos más graves

- **P-001 · media · 6-corredor-maraton · I-6:** El menú incumple restricciones o se aleja de la meta de energía. 0 restricciones incumplidas; 2 días fuera de ±5 % de energía (2026-03-16: 2531 kcal frente a 2740 kcal; 2026-03-19: 2531 kcal frente a 2740 kcal); 5 comidas por día. Evidencia: `6-corredor-maraton/semanas/2026-03-15.json, reglas de 2026-03-15`.

## Patrones repetidos

- **I-6:** 4 observaciones en 1 perfil (6-corredor-maraton).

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

