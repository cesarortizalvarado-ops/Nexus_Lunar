# Informe de simulación — semanas 1 y 2

Generado el 2026-12-10 por `npm run simular:semana` con la persona **ficticia** Demo 40 en una carpeta temporal y un reloj ficticio. Sin Ollama: las frases se convierten en las mismas herramientas que pediría el asistente.

**Resultado:** 38 de 44 comprobaciones ✅ · 0 ❌ · 6 ❌ falta construir.

## Semana de prueba 1 (domingo 6 al sábado 12 de diciembre)

### Sáb 5, noche: cierras el día (sesión nocturna)

| | Comprobación | Evidencia |
|---|---|---|
| ✅ | La noche aprende que no te gusta el pollo con brócoli cocido (P7, 3 rechazos en la historia) | Aprendido: receta.pollo_brocoli_cocido |

### Sáb 5, 21:00: Nexus genera el borrador solo

| | Comprobación | Evidencia |
|---|---|---|
| ✅ | El borrador se arma solo a las 21:00 del sábado (T-6) | Es 21:00 del día de armado: se prepara la semana siguiente. |
| ✅ | Hay 5 comidas × 7 días | Comidas por día: 5, 5, 5, 5, 5, 5, 5 |
| ✅ | Rutina de torso y pierna 4 días, por la tarde (P2, P13) | Torso 1 12-07T18:30; Pierna 1 12-08T18:00; Torso 2 12-10T18:00; Pierna 2 12-11T18:00 |
| ✅ | Bloques de "Mezcla" de 96 min (P3; K-4 redondea al bloque de 30 min) | Sesiones: 120 min (60 planeados × 1.6 = 96 → bloque de 120) |
| ✅ | Lectura en fin de semana (P11; K-5: Nexus lo sugiere, no lo cambia solo) | El borrador sugiere: "¿Lectura solo en fin de semana?"; la lectura diaria sigue hasta que decidas |
| ✅ | Ahorro CETES el lunes | Ahorro CETES: $500 el 2026-12-07 |
| ✅ | Lista de compras ≤ $1,200 | Total conocido $856 en 33 alimentos; sin precio (se avisa como "Sin datos"): Proteína de suero en polvo |
| ✅ | Ninguna receta con brócoli cocido ni atún (P7) | Ninguna en el menú |
| ✅ | Ninguna receta más de 3 veces en la semana | Máximo 3 veces |

### Dom 6: "mueve la lectura del martes a las 21:00", luego apruebas

| | Comprobación | Evidencia |
|---|---|---|
| ✅ | Se crea una versión nueva del borrador | Versión 2: Lectura: 2026-12-08 21:30 → 2026-12-08 21:00 |
| ✅ | Al aprobar se sella con hash | Estado APPROVED, sello 90c506994c05…, verificación: {"sellado":true,"ok":true,"sello":"90c506994c05d9a99b807b487e865a261c0bc4b730124 |
| ✅ | El plan aprobado ya no cambia | Editar después del sello: rechazado (Esa semana ya está aprobada y sellada: los cambios van al plan del día (R-04).) |

### Dom 6: cocina por lotes

| | Comprobación | Evidencia |
|---|---|---|
| ✅ | Aparece en la agenda con sus minutos sumados desde las recetas | Cocina del domingo 06:00: 55 min activos (suma de 4 recetas) en un bloque de 60 min |

### Lun 7, noche: "Entrené completo y comí todo"

| | Comprobación | Evidencia |
|---|---|---|
| ✅ | La realidad registra lo cumplido y la bitácora marca el origen USER_REQUEST | Torso 1: completed; bitácora: USER_REQUEST |
| ❌ falta construir | "Comí todo" queda registrado contra el menú del día | Las comidas del menú son un entregable, no bloques del plan del día: no hay dónde marcar "comí todo". Solo queda en el resumen de la noche |

### Mar 8, noche: "No fui al gym, me dolió la rodilla"

| | Comprobación | Evidencia |
|---|---|---|
| ✅ | Ejercicio marcado como no hecho, con motivo | Pierna 1: missed_with_reason (Me dolió la rodilla) |
| ✅ | Nota de salud inferida | Molestia en rodilla — INFERRED_LLM, molestia_fisica |
| ✅ | La siguiente sesión que carga la rodilla cambia a una rutina sin rodilla | Próximas sesiones: Torso 2 12-10, Pierna 2 12-11. Ajustes REPLACE: Te molesta la rodilla: el jueves Cuerpo completo C sin carga de rodilla en lugar de Torso 2. Por molestia en rodilla se usa Cuerpo completo 3 días sin carga de rodilla. |

### Mié 9, mañana: resumen matutino

| | Comprobación | Evidencia |
|---|---|---|
| ✅ | Muestra la rutina sin rodilla y el motivo | El resumen menciona la rodilla |
| ✅ | Sin Ollama: las mismas cifras en formato de plantilla | Modo: plantilla (IA no solicitada.) |

### Mié 9, noche: "Cené fuera unos tacos y gasté $280"

| | Comprobación | Evidencia |
|---|---|---|
| ✅ | Gasto registrado | EXPENSE comida: Cena fuera: tacos (2026-12-10T03:30) |
| ✅ | Comida real registrada | Fuera de plan: f2ba9aec-f85a-428c-b80a-7687233b5269 |
| ❌ falta construir | El libro de cantidades del día recalcula la energía | No existe el registro de lo comido de verdad con sus cantidades: la energía del día no se recalcula |

### Jue 10, noche: "La mezcla me tomó 2 horas"

| | Comprobación | Evidencia |
|---|---|---|
| ✅ | Realidad de 120 min | Mezcla — Canción Luna: 120 min |

### Vie 11, mañana: peso 78.9 kg; durmió 5.2 h

| | Comprobación | Evidencia |
|---|---|---|
| ✅ | El resumen menciona el mal sueño y sugiere bajar la intensidad | Menciona el sueño y sugiere |
| ✅ | No cambia el plan por su cuenta | Ajustes antes y después del resumen: 1 → 1 |

### Sáb 12: festejo, +1,000 kcal

| | Comprobación | Evidencia |
|---|---|---|
| ❌ falta construir | El día queda fuera de tolerancia y se revisa el total semanal (D-3) | No hay cuenta de energía real por día ni tolerancia semanal (D-3); el festejo solo queda como nota |

### Sáb 12, 21:00: Nexus genera el borrador de la semana 2

| | Comprobación | Evidencia |
|---|---|---|
| ✅ | El borrador de la semana 2 se arma solo | Es 21:00 del día de armado: se prepara la semana siguiente. |
| ✅ | Considera la rodilla (ejercicios sin rodilla o con menos carga) | Rutina: rutina.semana_sin_rodilla; En pausa mientras dure la molestia en rodilla: musculo.cuadriceps. |
| ✅ | Considera el multiplicador de "Mezcla" | Sesiones de Mezcla: 120 min |
| ❌ falta construir | Considera el gasto de la semana | El borrador no lee los gastos reales de la semana (finanzas); el presupuesto de comida es fijo del perfil |

## Semana de prueba 2 (domingo 13 al sábado 19 de diciembre)

### Dom 13: revisas y apruebas el borrador de la semana 2

| | Comprobación | Evidencia |
|---|---|---|
| ✅ | La semana 2 queda sellada | Estado APPROVED, versión 1 |

### Lun 14: ahorro CETES de $500

| | Comprobación | Evidencia |
|---|---|---|
| ✅ | Aparece en su fecha | Resumen del lunes 14: - 18:00 a 18:30: Ahorro CETES: $500 |
| ✅ | Queda en la realidad | Ahorro CETES: $500: completed |

### Mar 15, noche: "Otra vez esa receta de brócoli, no me gusta"

| | Comprobación | Evidencia |
|---|---|---|
| ✅ | Si quedó alguna receta con brócoli, se agrega a "no me gusta" como inferido | No quedó ninguna: el "no me gusta" aprendido el sábado 5 sigue aplicándose al menú |

### Mié 16, noche: deshaces una inferencia de "se pasó en la cena" (la sexta)

| | Comprobación | Evidencia |
|---|---|---|
| ✅ | Ese tipo de inferencia pasa a "solo mencionar" (P12) | Antes de deshacer: APPLY (5 casos). Después: MENTION_ONLY — Deshiciste 5 de 6: ya no se anota solo, se te menciona. |
| ✅ | La siguiente ya no se anota: se menciona en la noche | Menciones pendientes: Cena con exceso (2): completed |
| ❌ falta construir | Deshacer desde la app | La bitácora nueva no tiene pantalla ni ruta para deshacer (O-13); el simulador llamó al servicio directo |

### Jue 17: compra de $1,600 en el súper

| | Comprobación | Evidencia |
|---|---|---|
| ✅ | La compra queda registrada | comida 2026-12-18T01:00 |

### Sáb 19, 21:00: Nexus genera el borrador de la semana 3 (sin pesarte en toda la semana)

| | Comprobación | Evidencia |
|---|---|---|
| ✅ | El borrador de la semana 3 se arma solo | Es 21:00 del día de armado: se prepara la semana siguiente. |
| ✅ | Incluye el pago de internet el domingo 20 | Pagar Internet 2026-12-20 |
| ❌ falta construir | La lista se ajusta al presupuesto después de la compra de $1,600 | El borrador no lee lo gastado: la lista de la semana 3 cuesta $856 con el mismo presupuesto del perfil |
| ✅ | Sin pesarte en la semana: el peso dice "Sin datos" o usa el último real y lo marca, sin inventar (P14) | Peso usado: 78.9 kg, el último que registraste (2026-12-11). No hay pesos de los 7 días anteriores: pésate para afinar el plan. |

