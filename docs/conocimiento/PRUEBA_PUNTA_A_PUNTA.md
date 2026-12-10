# Prueba de punta a punta con bibliotecas ficticias

**Fecha:** 9 de diciembre de 2026
**Corresponde a:** tarea F1.14 de `AUDITORIAFINAL02` (semana de prueba completa), ampliada a 4 meses de historia y 2 semanas de prueba.
**Objetivo:** probar el proceso completo de Nexus con datos **100 % ficticios** antes de la auditoría 2. Si algo falla, se corrige y se vuelve a probar. Las bibliotecas cuyos formatos funcionen serán la base de las bibliotecas reales.

---

## 1. Qué se ha probado ya y qué no

| Qué | Probado | Cómo |
|---|---|---|
| Formato de las bibliotecas (plantillas ficticias) | ✅ Sí | El validador las revisa sin errores; las pruebas alteran copias a propósito y cada error se detecta |
| Fórmulas (gasto basal, kcal por sesión, totales de receta, series por músculo, meta de energía) | ✅ Sí | Los casos de prueba de las plantillas corren como pruebas automáticas |
| Las bibliotecas **dentro del proceso semanal** (borrador, plan del día, sesión nocturna, aprendizaje) | ❌ No | Todavía no están conectadas al motor: el armado de la semana no las lee |
| Proceso completo de punta a punta | ❌ No | Faltan piezas del ciclo (sección 6) |

Hasta ahora probamos **que el formato es correcto**, no **que funciona dentro de Nexus**. Esta prueba cubre esa segunda parte.

---

## 2. Persona ficticia "Demo 40"

Es un escenario nuevo. **No reemplaza** la base demo de 4 semanas que ya existe (`npm run seed:demo`), que tiene sus propias pruebas.

| Dato | Valor ficticio |
|---|---|
| Sexo, nacimiento, estatura | Hombre, 20 de junio de 1986 (40 años), 175 cm |
| Peso | 82.0 kg al inicio de la historia (9 de agosto de 2026) |
| Trabajo | Lunes a viernes de 7:00 a 16:00 |
| Sueño habitual | 23:00 a 6:00 |
| Presupuesto de comida | $1,200 por semana |
| Equipo | Mancuernas ajustables, banco y barra de dominadas, en casa |
| Gustos | Le gustan el pollo, el huevo, los frijoles y la avena. **No le gusta el atún** (lo dijo desde el inicio). Tampoco el brócoli cocido, pero Nexus aún no lo sabe: debe aprenderlo (P7). Sin alergias |
| Metas | Bajar grasa conservando músculo (agosto a mediados de noviembre); desde la semana 15, ganar músculo. Además: ahorro de $500 semanales en CETES, un proyecto creativo ("Mezcla — Canción Luna") y el hábito de lectura |
| Pagos | Renta $6,000 el día 5; internet $450 el día 20 |

---

## 3. Historia de 4 meses (17 semanas) con patrones sembrados

La historia va del **domingo 9 de agosto al sábado 5 de diciembre de 2026**. Cada patrón es algo que "no se cumplió" o que cambió, y tiene una **reacción esperada** de Nexus. La prueba consiste en comprobar esas reacciones.

| Id | Semanas | Qué pasó (ficticio) | Reacción esperada de Nexus | Requisito |
|---|---|---|---|---|
| **P1** | 6 y 13 | Sueño de menos de 6 h y ánimo 2/5 toda la semana | La semana siguiente es de alivio: menos carga y se explican las razones | R-09, F1.8 |
| **P2** | 1–8 | Ejercicio de las 5:30 (antes del trabajo de las 7:00) fallado el 75 % de las veces ("sin energía tan temprano") | Mueve el ejercicio a la tarde; en las semanas 9–17 se cumple el 85 % (sin contar la semana de la rodilla) | R-11, F1.8 |
| **P3** | 1–17 | "Mezcla" planeada en 60 min, real en 96 min | Aplica un multiplicador de 1.6× a esa tarea | R-11, F1.8 |
| **P4** | 9–11 | Peso estancado en 79.5 kg aunque registró la comida dentro de su meta | La calibración del gasto baja el gasto estimado y ajusta la meta de energía | R-07, nueva fórmula |
| **P5** | 4–7 | Proteína real ~17 % por debajo de las otras semanas (se saltaba las colaciones entre semana) | Cambia recetas por otras con más proteína (D-2) y lo avisa en el resumen | R-07, F1.6 |
| **P6** | 10–11 | Gasto en comida 25 % arriba del presupuesto | La lista de compras siguiente vuelve a quedar dentro del presupuesto, con recetas más baratas | R-08, F1.6 |
| **P7** | 3, 5 y 8 | Rechazó la receta con brócoli cocido 3 veces en la sesión nocturna | La agrega a "no me gusta" (marcada como inferida) y deja de proponerla | R-13 |
| **P8** | 12 | Dolor de rodilla toda la semana | La semana siguiente usa ejercicios sin carga de rodilla | R-07 |
| **P9** | 9 (4–10 oct) | Renta pagada el día 8 en vez del 5 | El aviso de pago aparece antes de la fecha | R-08, F1.7 |
| **P10** | 16 | Un festejo: +1,200 kcal en un día | Ese día sale de la tolerancia; se revisa el total de la semana (D-3) sin castigar el resto | R-07 |
| **P11** | 1–17 | Lectura cumplida 90 % en fin de semana y 20 % entre semana | Prefiere colocar la lectura en fin de semana | R-11 |
| **P12** | 9–13 | 5 inferencias del tipo "se pasó en la cena": 4 deshechas y 1 conservada. La sexta llega en la semana de prueba 2 | Al deshacer la sexta (5 de 6), esa inferencia pasa a "solo mencionar" | R-13, F1.13 |
| **P13** | 15 | Cambio de meta: de bajar grasa a ganar músculo | Cambian las metas: superávit, series por músculo y rutina de 4 días | R-07 |
| **P14** | 14 | No registró su peso en 9 días | La tendencia usa los datos que hay; si la ventana queda vacía, dice "Sin datos" | Regla 5 |

**Trayectoria de peso ficticia:**

- semanas 1–8: de 82.0 a 79.5 kg (−0.3 kg por semana);
- semanas 9–11: estancado en 79.5 kg (P4);
- semanas 12–14: baja a 78.6 kg;
- semanas 15–17: sube a 78.8 kg, ya con la meta de ganar músculo.

---

## 4. Bibliotecas ficticias que hay que completar

Vivirán en una carpeta versionada **`conocimiento-demo/`**, separada de la futura carpeta real `conocimiento/`. Todas usan `fuente.ficticio_demo` y estado `borrador` o `por_verificar`.

### 4.1 Alimentos (~40)

| Grupo | Alimentos |
|---|---|
| Proteína animal | huevo, pechuga de pollo, muslo de pollo, carne molida de res, bistec de res, lomo de cerdo, atún en agua, sardina, queso panela, queso Oaxaca, yogur griego natural, leche descremada |
| Leguminosas | frijol negro cocido, lenteja cocida, garbanzo cocido |
| Cereales | tortilla de maíz, arroz blanco, avena, pan integral, pasta, papa, camote |
| Verduras | brócoli, calabacita, jitomate, cebolla, chile poblano, espinaca, zanahoria, nopal, lechuga |
| Frutas | plátano, manzana, papaya, fresa, naranja |
| Grasas | aceite de oliva, aguacate, cacahuate, nuez |
| Otros | proteína en polvo de suero (para probar suplementos de consulta) |

**Trampas a propósito,** para probar las reglas:

- un alimento **sin el dato de fibra**: debe aparecer "Sin datos" en la fibra de las recetas que lo usen;
- un alimento **sin precio**: debe aparecer "Sin datos" en el costo;
- arroz y pollo con **factor de crudo a cocido**: debe probar la conversión de gramos.

### 4.2 Recetas (~21; 5 momentos del día, al menos 3 opciones por momento)

| Momento | Opciones |
|---|---|
| Desayuno | huevo con frijoles y tortilla · avena con plátano y yogur griego · chilaquiles horneados con pollo · omelette de espinaca con pan integral |
| Colación de la mañana | yogur griego con fresa · manzana con cacahuate · licuado de leche, plátano y proteína |
| Comida | pollo con arroz y calabacita · bistec con nopales y frijoles · lentejas con verduras · pasta con carne molida · **pollo con brócoli cocido** (la que rechazará, P7) |
| Colación de la tarde | queso panela con jitomate · papaya con yogur · nuez y naranja |
| Cena | tacos de pollo · quesadillas con champiñón y frijol · atún a la mexicana (no le gusta: debe filtrarse) · sopa de verduras con pollo |

**Requisitos de la mezcla de recetas:**

- al menos **3 recetas con mucha proteína por kcal**, para la reacción de P5;
- al menos **3 recetas baratas** (menos de $20 por porción), para P6;
- al menos **6 recetas aptas para cocinar el domingo** por lotes;
- todas con `porcion_escalable`.

### 4.3 Músculos (12) y ejercicios (19)

**Músculos:** cuádriceps, glúteo mayor, glúteo medio, isquiotibiales, pantorrillas, pectorales, dorsal, deltoides anterior, deltoides lateral, tríceps, bíceps y core.

**Ejercicios:**

| Patrón | Ejercicios | Carga de rodilla |
|---|---|---|
| Sentadilla | sentadilla goblet, sentadilla búlgara | alta |
| Bisagra | peso muerto rumano, puente de glúteo | baja |
| Empuje horizontal | press de banca con mancuernas, press inclinado con mancuernas, lagartijas | ninguna |
| Empuje vertical | press militar con mancuernas | ninguna |
| Jalón horizontal | remo con mancuerna | ninguna |
| Jalón vertical | dominadas asistidas con banda | ninguna |
| Complementarios | curl de bíceps, extensión de tríceps, elevaciones laterales, elevación de talones, plancha, abducción de cadera con banda | baja o ninguna |
| Isquiotibiales | curl femoral acostado con mancuerna (se agregó para que la semana A-B-A llegue al volumen de la tabla) | media |
| Cardio | caminata, bicicleta estática | baja |

**Campo nuevo que exige esta prueba:** `zonas_carga` (por ejemplo `["rodilla"]`), para que el motor pueda excluir ejercicios cuando hay dolor (P8).

**Rutinas:**

- cuerpo completo A y B, en semana A-B-A (para bajar grasa);
- C sin carga de rodilla (para P8);
- torso y pierna en 4 días (para ganar músculo, desde la semana 15).

### 4.4 Tablas ficticias (12)

Son las 11 de la [lista de investigación](INVESTIGACION_BIBLIOTECAS_FASE1.md), con **valores ficticios pero razonables**:

- proteína por kg;
- reparto de proteína por toma;
- fibra por energía;
- agua base;
- factor de vida diaria;
- series semanales por grupo;
- intensidad por objetivo;
- frecuencia y recuperación;
- ritmo de cambio de peso;
- balance de energía por objetivo;
- piso de energía;
- **energía por kg de cambio de peso** (nueva: la necesita la fórmula de calibración del gasto, para que la cifra viva en una tabla y no en el código).

La prueba **no valida esos números**: valida que el motor los lea y los use bien. Los valores reales saldrán de la investigación.

### 4.5 Fórmulas (6 existentes + 3 nuevas)

| Fórmula nueva | Para qué patrón |
|---|---|
| `formula.repeticion_maxima_estimada_v1` (Epley) | Sugerir la carga de cada sesión a partir de lo que registró |
| `formula.tendencia_peso_v1` (promedio de 7 días) | P4 y P14 |
| `formula.calibracion_gasto_v1` | P4: corregir el gasto estimado con el cambio real de peso |

### 4.6 Perfiles de meta (3)

Bajar grasa conservando músculo, mantener y ganar músculo. Se usan al menos dos, porque cambian en la semana 15 (P13).

### 4.7 Datos personales de la persona (no son biblioteca)

- Gustos: no le gusta el atún. El brócoli cocido no está registrado: Nexus debe aprenderlo de los rechazos (P7).
- Equipo disponible.
- Precios reales de algunos tickets ficticios, para probar que reemplazan al precio de referencia.

Se siembran junto con la historia.

---

## 5. Guion de las dos semanas de prueba

Las dos semanas se pueden correr de dos formas:

- **Simulada:** un script avanza un reloj ficticio día por día. Tarda minutos y siempre da lo mismo. El núcleo ya acepta un reloj controlado.
- **En tiempo real:** tú usas la instancia demo (`npm run start:demo`) durante la semana y le dictas los eventos del guion.

**Recomendación:** primero las dos semanas simuladas. Luego, si todo pasa, una semana en tiempo real para probar la experiencia.

### Semana de prueba 1 (domingo 6 al sábado 12 de diciembre)

| Día | Evento ficticio | Lo que se debe comprobar |
|---|---|---|
| Sáb 5, 21:00 | Nexus genera el borrador | Hay 5 comidas × 7 días; rutina de torso y pierna 4 días por la tarde (P2, P13); bloques de "Mezcla" de 96 min (P3); lectura en fin de semana (P11); ahorro CETES el lunes; lista de compras ≤ $1,200; ninguna receta con brócoli cocido ni atún (P7); ninguna receta más de 3 veces |
| Dom 6 | Revisas el borrador: "mueve la lectura del martes a las 21:00". Luego apruebas | Se crea una versión nueva del borrador; al aprobar se sella con hash; el plan aprobado ya no cambia |
| Dom 6 | Cocina por lotes | Aparece en la agenda con sus minutos sumados desde las recetas |
| Lun 7, noche | "Entrené completo y comí todo" | La realidad registra lo cumplido; la bitácora marca el origen `USER_REQUEST` |
| Mar 8, noche | "No fui al gym, me dolió la rodilla" | Ejercicio marcado como no hecho, con motivo; nota de salud **inferida**; ajuste para mañana: rutina C sin rodilla |
| Mié 9, mañana | Resumen matutino | Muestra la rutina C y el motivo. Sin Ollama, las mismas cifras en formato de plantilla |
| Mié 9, noche | "Cené fuera unos tacos y gasté $280" | Gasto registrado; comida real registrada; el libro de cantidades del día recalcula la energía |
| Jue 10, noche | "La mezcla me tomó 2 horas" | Realidad de 120 min; el multiplicador de "Mezcla" se actualiza |
| Vie 11, mañana | Peso 78.9 kg; durmió 5.2 h | El resumen menciona el mal sueño y **sugiere** bajar la intensidad, sin cambiar el plan por su cuenta |
| Sáb 12 | Festejo: +1,000 kcal | El día queda fuera de tolerancia; se revisa el total semanal (D-3) |
| Sáb 12, 21:00 | Nexus genera el borrador de la semana 2 | Considera la rodilla (ejercicios sin rodilla o con menos carga), el multiplicador de "Mezcla" y el gasto de la semana |

### Semana de prueba 2 (domingo 13 al sábado 19 de diciembre)

| Día | Evento ficticio | Lo que se debe comprobar |
|---|---|---|
| Lun 14 | Ahorro CETES de $500 | Aparece en su fecha; queda en la realidad |
| Mar 15, noche | "Otra vez esa receta de brócoli, no me gusta" | Si quedó alguna, se agrega a "no me gusta" como **inferido**; deshacer funciona |
| Mié 16, noche | Deshaces una inferencia de "se pasó en la cena" (la sexta) | Ese tipo de inferencia pasa a "solo mencionar" (P12) |
| Jue 17 | Compra de $1,600 en el súper | Sobrepasa el presupuesto; el siguiente borrador ajusta la lista |
| Lun 14 a sáb 19 | No registra su peso en toda la semana | La tendencia dice "Sin datos" de forma clara, sin inventar |
| Sáb 19, 21:00 | Nexus genera el borrador de la semana 3 | Incluye el pago de internet el domingo 20 y la lista ajustada al presupuesto |

---

## 6. Lo que falta construir antes de correr la prueba

| Paso | Qué | Estado |
|---|---|---|
| Base | Registro de fórmulas y validador de bibliotecas | ✅ Implementado |
| 1 | Bibliotecas ficticias en `conocimiento-demo/` (sección 4), con las 3 fórmulas nuevas y el campo `zonas_carga` | ✅ Implementado (`test/knowledge-demo-libraries.test.js`) |
| 2 | Ajuste al validador: no contar como fuente real ninguna con `confianza: ficticio` | ✅ Implementado |
| 3 | Escenario de semillero de 4 meses (`npm run seed:demo40`), sin romper el de 4 semanas | ✅ Implementado (`test/planning/demo40-seed.test.js`) |
| 4 | F1.5: cargar las bibliotecas a SQLite (migración v23, `npm run conocimiento:cargar`) | ✅ Implementado (`test/knowledge-library-loader.test.js`). Una sola tabla de piezas versionadas, aprobada en lugar de las tablas separadas de AUDITORIAFINAL02 §6 |
| 5 | F1.6: libro de cantidades, ajustes del motor y demandas de cocina y ejercicio para el armado de la semana | ✅ Implementado como funciones puras. **5a** menú, libro de cantidades y lista de compras (`test/knowledge-nutrition-plan.test.js`); **5b** entrenamiento (rutina del perfil, dolor → rutina sin rodilla o cambio por ejercicio, series contra la tabla, descanso 48 h, horario aprendido de P2) y demandas de sesiones y cocina del domingo para el armado de la semana (`test/knowledge-training-plan.test.js`). Falta conectarlo a la base de datos (leer perfil, pesos, molestias e historial reales), que se hará con la simulación de semanas |
| 6 | F1.7: pagos, ahorro y fechas en su día | ✅ Implementado (`test/planning/dated-actions.test.js`). Función pura `src/domain/planning/dated-actions.js` con las decisiones G-1 a G-5 (§9); pagos y ahorro como pendientes esenciales de 30 min entre el aviso y el vencimiento (`notBefore` nuevo en el contrato de demandas); fechas importantes y avisos en la lista de acciones del día sin ocupar horario; lectura desde la base con `datedActionsService`. Nexus solo recuerda: nunca paga |
| 7 | F1.8: semana de alivio y aprendizaje (multiplicadores, horarios con mejor cumplimiento) | ✅ Implementado (`test/planning/relief-and-learning.test.js`). `load-factor.js` (alivio con razones), `learning.js` (multiplicadores, cumplimiento por horario, lo que casi nunca se cumple), etapa `scaleDemands` en el armado, alivio en nutrición y entrenamiento (K-3), y `weekSignalsService` que lee la base y las reglas de `tabla.reglas_alivio` y `tabla.reglas_aprendizaje`. Con Demo 40: alivio en las semanas 7, 13 y 14; Mezcla 1.6×; lectura entre semana 20 % con sugerencia; el ejercicio sale de la mañana |
| 8 | F1.9: bitácora con origen y deshacer | ✅ Implementado (`test/action-log-undo-and-trash.test.js`). Migración v24 (fotos antes y después en `action_log`, tabla `trash_items`), `actionLogService` (registrar, deshacer en orden, revisar, papelera), contexto de origen en el despachador y observador de la auditoría. Se deshacen realidades, registros del día, perfil, hábitos, tareas y fechas importantes; lo demás queda anotado como "aún no disponible" |
| 9 | F1.10: sesión nocturna y ajustes del día siguiente | ✅ Implementado (`test/planning/night-session.test.js`). `night-rules.js` (plan del día con ajustes, ajustes para mañana, rechazos), `nightSessionService` (contexto, registrar realidad, registro del día, molestias, confirmar ajustes, cerrar la noche, formulario sin IA), operaciones `night.*` y herramientas del asistente (`nexus_night_*`, `nexus_infer`). "No fui al gym, me dolía la rodilla" → realidad pedida, molestia inferida y ajuste PLANNED para mañana sin carga de rodilla |
| 10 | F1.11: resumen matutino (determinista y redactado) | ✅ Implementado (`test/planning/morning-brief.test.js`). `morning-brief.js` (contenido, plantilla y revisión de cifras), `morningBriefService` (plan del día ajustado, pagos y fechas, alivio, molestias, pendientes de anoche; redacción opcional de la IA revisada; guardado en el registro del día), operaciones `morning.brief` y `morning.brief.preview`, herramienta `nexus_morning_brief`. Con IA simulada salen las mismas cifras; si inventa una hora se usa la plantilla |
| 11 | F1.12: revisión conversacional del borrador, aprobación con sello y vista "Semana" | ✅ Implementado. **11a** (`test/planning/week-draft.test.js`): lector de datos desde la base, borrador por versiones con ediciones y restricciones, aprobación solo del usuario (en el chat, con su frase real), sello SHA-256 protegido por disparadores (v25). **11b** (`test/planning/week-http.test.js`): rutas `/api/week/*`, `/api/day/layers`, `/api/night/*` y `/api/morning/brief`; vista "Semana" en Plan (`public/js/views/week-view.js`) con agenda editable, entregables, aprobación, 3 capas por día y "Cerrar el día" sin IA; tarjeta "Tu día" en Inicio. Revisado a mano en el navegador con una copia de Demo 40. El motor anterior ya no se muestra, pero sigue en el código (V-6) |
| 12 | F1.13: política de inferencias | ✅ Implementado (`test/planning/inference-policy.test.js`): regla pura `inference-policy.js` con su tabla `tabla.reglas_inferencia`; la bitácora consulta la política antes de **toda** inferencia (del asistente o de una regla); "solo mencionar" no cambia datos y queda como mención pendiente (v26); "sí, anótalo" la aplica como pedida por el usuario y cuenta como conservada; menciones y lo destacado salen primero en "Cerrar el día"; tabla con modo forzado en Ajustes → Permisos y Bitácora. P12 con Demo 40: la 6.ª se aplica; al deshacerla, el tipo pasa a solo mencionar (1 de 6, 25 %) |
| 13 | Script `simular-semana` con reloj ficticio e informe automático | ✅ Implementado (`test/planning/week-simulation.test.js`): `npm run simular:semana -- 1` (o `1,2`) siembra Demo 40 en una carpeta temporal, avanza un reloj ficticio por los eventos de `scripts/simulacion/guion-semana-*.js` y escribe el informe en `docs/conocimiento/informes/`. El borrador se arma solo el sábado a las 21:00 (`week.draft.auto`, cada 15 min en el servidor y al abrir la app; rescate el domingo). Primer informe: 34 de 44 ✅, 4 ❌ y 6 por construir (H-23 a H-26). Tras corregirlos: 38 de 44 ✅, 0 ❌. Tras construir F-1 a F-5 (decisiones C-1 a C-7): **44 de 44 ✅** |

Cada paso se hace en incrementos pequeños, con pruebas y un commit, como hasta ahora.

---

### 6.1 Hallazgos al sembrar la historia

Sembrar los 4 meses y construir los pasos 5 y 6 sirvió para encontrar huecos. Quedan anotados aquí; el reporte consolidado para el equipo técnico está en `REPORTE_PROBLEMATICAS_2026-12-10.md`. Estos ids (H-1, H-2…) son de la prueba de punta a punta y no son los H-01, H-02… de AUDITORIAFINAL02:

| Id | Hallazgo | Cómo se resolvió por ahora | Propuesta |
|---|---|---|---|
| **H-1** | `reality_entries` no tenía un campo estructurado de detalles: lo que realmente se comió (receta y porción) no tenía dónde ir | **Resuelto en v23:** columna `details_json`, por ejemplo `{"receta_real": "receta.pollo_arroz_calabacita", "porcion": 1}`; `notes` queda para texto libre | — |
| **H-2** | No existe un estado para "rechacé esta comida y comí otra" | `missed_with_reason` con el motivo y la receta real en `notes` | **Resuelto (C-2, F-1):** "cambié por otra" guarda la receta real en `details.comida`, sin estado nuevo |
| **H-3** | Una comida fuera de plan (festejo) no tiene receta, así que su energía no se puede calcular | Realidad sin bloque, estado `off_schedule` y `energia_kcal_estimada` en `notes`, marcada como estimada | **Resuelto (C-3, F-2):** estimación solo fuera del menú y siempre marcada; sin cifra queda "sin datos" |
| **H-4** | Los gustos, el equipo y el historial de perfil de meta no tienen tabla propia | Campos nuevos dentro del JSON del perfil (`dislikedFoods`, `equipment`, `bodyGoalHistory`…) | Decidir si merecen tabla propia en F1.5 |
| **H-5** | Los precios reales de tickets (§4.7) necesitan unir los alimentos de la biblioteca con los productos del inventario, y esa unión aún no existe | **No se sembraron** | Hacerlo junto con el cargador de bibliotecas a SQLite (paso 4) |
| **H-6** | El plan de entrenamiento (paso 5b) detecta que la rutina demo "sin rodilla" se queda corta: pantorrillas 0 de 4 series, deltoides lateral 0 de 4, pectorales y dorsal 9 de 10, aunque hay ejercicios en la biblioteca que no cargan la rodilla (elevación de talones, elevaciones laterales). Cuádriceps queda como *pausado por dolor* porque ningún ejercicio lo trabaja sin rodilla | **Resuelto:** `rutina.cuerpo_completo_c_sin_rodilla` versión 2 (press y remo a 4 series, más elevaciones laterales y elevación de talones, 60 min). La prueba de la biblioteca demo ahora revisa también la rutina alterna contra la tabla, y el plan avisa qué músculos quedan en pausa por la molestia | Al armar las bibliotecas reales, revisar siempre las rutinas alternas contra la tabla |
| **H-7** | La semilla de Demo 40 guardaba los pagos fijos con otros nombres de campo (`dayOfMonth`, `amountMinor`) que el servicio de compromisos no lee, y los pagos solo como gastos, sin saber qué renta se pagó ni con cuántos días de retraso | **Resuelto (G-1):** formato del perfil (`name`, `amount`, `frequency`, `dueDayOfMonth`) y cada pago registrado como pago del compromiso con su fecha real; regla de ahorro en el perfil (G-2) y un cumpleaños ficticio | Volver a sembrar `data-demo40` con `npm run seed:demo40` |
| **H-8** | El armado de la semana trabaja en bloques de 30 min y descarta **sin avisar** una demanda de menos de 30 min a la semana: no queda colocada ni en "sin espacio" | **Resuelto (decisión del 10 de diciembre):** el armado reporta en "sin espacio" los minutos que no llenan un bloque, con el motivo "Quedan N min, menos que un bloque de 30 min". Los pagos y el ahorro se piden de 30 min | — |
| **H-9** | Al reportar H-8 se vio que un hábito diario de 20 min (lectura) ocupa bloques de 30 y solo queda en 4 de los 7 días; los 20 min sobrantes salen en "sin espacio" | **Resuelto (decisión del 10 de diciembre): una sesión por día.** Campo opcional `sessionsPerWeek` en el contrato de demandas: el armado coloca exactamente esas sesiones, cada una redondeada hacia arriba al bloque (20 min → 30). Los hábitos lo usan | — |
| **H-10** | Un hábito semanal con días fijos (por ejemplo lunes, miércoles y viernes) no respeta esos días: el armado lo pone en los primeros días con espacio | **Resuelto:** los días del hábito se pasan como días preferidos y pesan más que la parte del día y la hora | — |
| **H-11** | El adaptador de hábitos leía un formato distinto al que guarda la app: esperaba `weekdays`, `reminder_time`, `target_minutes` y `status: 'active'`, pero la app guarda `frequency.weekdays`, `preferred_time_window` y `status: 'ACTIVE'`. Con hábitos reales los descartaba todos, y las semillas creaban la lectura con campos que la app tiraba al guardar | **Resuelto:** el adaptador lee el formato de la app (DAILY, SPECIFIC_DAYS, WEEKLY, TIMES_PER_WEEK, INTERVAL; duración desde la ventana) y sigue aceptando el antiguo; las dos semillas usan `preferred_time_window` | Volver a sembrar los escenarios demo |
| **H-12** | La hora preferida de un hábito solo se usaba para elegir mañana, tarde o noche; el armado tomaba el primer bloque libre (la lectura de las 21:30 quedaba a las 18:00) | **Resuelto:** campo opcional `preferredStart` en el contrato; el armado prefiere los bloques cercanos a esa hora | — |
| **H-13** | La regla de alivio aprobada (K-1: "ejercicio cumplido menos de 50 %") habría marcado como de alivio casi todas las semanas de agosto a octubre, solo porque el ejercicio de las 5:30 casi nunca se cumplía (P2). Eso es un mal horario, no cansancio | **Resuelto:** el ejercicio solo penaliza si lo habitual era cumplir al menos 50 % y cayó 25 puntos o más; sin semanas previas no compara. Así solo salen de alivio las semanas 7 y 14 (P1) y la 13 (tras la rodilla, P8) | — |
| **H-14** | En el armado, la regla general "actividad de mucha energía → mañana" pesaba más que lo aprendido: el ejercicio volvía a las 06:00 aunque ahí se falla 75 % | **Resuelto:** si hay historial de ese tipo de actividad, la regla general no aplica; manda lo aprendido | — |
| **H-15** | Parecía que el asistente necesitaba autorización explícita para registrar (regla SEC-006 / INV-011), contra R-15 | **Descartado al revisar (paso 9):** las herramientas del asistente ya ponen la autorización según el permiso del área en Ajustes, y por defecto todas las áreas están en "captura automática con deshacer". R-15 se cumple | — |
| **H-16** | La semilla de Demo 40 guardaba las inferencias de P12 con el tipo `exceso_cena`, que no está en el catálogo cerrado de inferencias (L-4) | **Resuelto:** pasa a `exceso_comida` y cada entrada se valida con las reglas de la bitácora | — |
| **H-17** | Los rechazos de comida de la historia (P7) solo estaban como texto en el motivo ("No me gusta el brócoli cocido"); ninguna regla podía contarlos | **Resuelto:** la realidad guarda el rechazo estructurado (`details.rechazo = {receta, motivo: "no_le_gusta"}`) y la sesión nocturna lo cuenta (N-5) | — |
| **H-18** | La fuente de metas, proyectos y tareas del armado esperaba estados en minúscula (`active`, `pending`), `estimated_minutes` y `priority: 'high'`. La app guarda `ACTIVE`/`PLANNING`, `PENDING`, `estimated_duration_minutes` y `priority_id: 'prio_high'`. Las semillas creaban la tarea "Mezcla" con campos que la app descarta | **Resuelto (paso 11a):** la fuente acepta el formato de la app y el antiguo; los proyectos en `PLANNING` también cuentan; las semillas usan los campos de la app. Mismo patrón que H-7 y H-11 | — |
| **H-20** | Las sesiones de ejercicio que arma el borrador no guardaban su `rutina_semanal`; la regla nocturna de la molestia la necesita, así que **en una semana real nunca cambiaba la rutina por la rodilla** (solo funcionaba en la semana de prueba hecha a mano) | **Resuelto (paso 11b):** la sesión guarda `rutina_semanal`; la prueba HTTP exige el cambio del martes | — |
| **H-21** | La app guarda el perfil con el contrato (`biometrics.sex/birthDate/heightCm/currentWeightKg`, empleos con `workingHoursWindows`). Demo 40 y la semilla demo lo guardaban plano (`sex`, `heightCm`, `employments[].days/start/end`) y el borrador y los pagos leían ese formato plano. Con Demo 40, Inicio no cargaba ("biometrics debe ser un objeto válido") | **Resuelto (paso 11b):** `planning-profile.js` lee los dos formatos; las semillas guardan el perfil con el contrato y lo validan | — |
| **H-22** | Con una semana armada por el borrador, la noche pedía registrar sueño, trabajo, descansos y tiempo libre (unos 10 bloques por día) | **Resuelto (paso 11b):** solo se pide registrar lo accionable; el formulario y "Lo que pasó" muestran lo mismo | — |
| **H-23** | La noche filtra lo de "hoy" comparando la fecha local con la hora guardada en UTC: lo inferido después de las 18:00 (UTC−6) no sale en "inferencias sin revisar" ni en las menciones de esa noche | **Resuelto:** la noche filtra con los límites UTC del día local (`clock.dateBoundsUtc`); la simulación lo comprueba | — |
| **H-24** | La regla de la molestia solo mira el día siguiente: si mañana no hay ejercicio, la siguiente sesión que carga la rodilla (Pierna 2 del viernes) no se cambia | **Resuelto:** si mañana no hay ejercicio, se ajusta la siguiente sesión de la semana que cargue esa zona (una sola; cada noche se revisa de nuevo) | — |
| **H-25** | El resumen matutino no usa el sueño de la noche anterior: con 5.2 h no lo menciona ni sugiere bajar la intensidad | **Resuelto:** con menos de `sueno_sugerir_h` (6 h, `tabla.reglas_noche` v2) el resumen dice cuánto dormiste y sugiere bajar la intensidad; el plan no cambia | — |
| **H-26** | Sin pesarse en toda la semana, el borrador siguiente no dice nada sobre el peso (P14 solo avisa pasado un plazo) | **Resuelto:** el borrador siempre dice el peso usado; si no hay pesos de los 7 días anteriores, dice de qué fecha es y pide pesarse | — |
| **H-27** | La vista "Semana" no mostraba los avisos de nutrición (presupuesto, peso usado, recetas sin opción): solo llegaban por el chat | **Resuelto:** se muestran arriba del menú | — |
| **H-28** | La calibración del gasto (P4) nunca recibía la comida ni los pesos reales de la base | **Resuelto:** el lector del borrador la alimenta con las 4 semanas anteriores; el borrador avisa el cambio | R-07 |
| **H-29** | Deshacer, revisar o recuperar desde la app dejaba una entrada genérica extra en la bitácora | **Resuelto:** esas acciones ya no se anotan dos veces | R-15 |
| **H-30** | El chat ("plan semanal") seguía usando el motor anterior | **Resuelto:** usa el borrador nuevo y nunca lo sella | R-01 |
| **H-31** | La semilla de Demo 40 sellaba la historia con un formato propio | **Resuelto:** usa el sello de la app | — |
| **H-32** | La frescura del peso ignoraba el peso del registro del día | **Resuelto:** lo cuenta | — |
| **H-33** | Las semanas copiadas por la migración v22 tienen el sello del motor anterior | **Resuelto:** se verifican con su regla original | R-04 |
| **H-34** | Una ausencia por causa externa cuenta como falla en el aprendizaje | **Abierto:** falta un dato que distinga la causa (O-38) | R-10 |
| **H-35** | El armado no reservaba eventos del calendario ni compromisos con hora | **Resuelto:** son anclajes fijos; un choque sale en "sin espacio" | R-05 |
| **H-36** | "Abrir en Semana" del chat abría la semana actual | **Resuelto:** abre la del borrador | — |
| **H-37** | La purga no borra las bibliotecas ficticias y no hay forma de quitarlas | **Abierto:** propuesta en el reporte (2.4c) | R-19 |
| **H-38** | El bloqueo de bibliotecas ficticias decide por carpeta, no por el modo datos reales | **Abierto:** propuesta en el reporte (2.4c) | — |
| **H-39** | La app importa un respaldo pero no lo restaura | **Abierto:** propuesta en el reporte (2.4c) | — |
| **H-19** | Al rearmar con una sesión fijada por el usuario (por ejemplo, la lectura del martes #3), el armado volvía a numerar las sesiones desde #1 y repetía el id; la base lo rechazaba | **Resuelto (paso 11a):** el armado salta los ids ya ocupados | — |

## 7. Cómo se corre y qué se entrega

1. Validar `conocimiento-demo/` con `npm run conocimiento:validar -- conocimiento-demo`: debe dar **0 errores**.
2. Sembrar los 4 meses en la carpeta demo, que **nunca** es `data/`:

   ```bash
   npm run seed:demo40
   ```

   Para ver la historia en la app: `npm run start:demo40`.
3. Correr la semana 1 simulada. El script genera un **informe de hallazgos**: cada comprobación de la sección 5 marcada como ✅ o ❌, con evidencia.
4. Corregir cada ❌ con su prueba automática y su commit.
5. Correr la semana 2 simulada, con su guion distinto.
6. Si todo pasa: semana en tiempo real con la instancia demo (opcional, recomendada para la experiencia de uso).
7. Entregar el informe final como insumo de la **auditoría 2**.

---

## 8. Cuándo un formato de biblioteca queda "aprobado" como base para las reales

Un formato (alimento, receta, ejercicio, tabla, fórmula, perfil) se aprueba cuando cumple todo esto:

- [ ] El validador lo acepta sin errores.
- [ ] El motor lo **leyó y lo usó** en el borrador (aparece en el informe).
- [ ] Cada cifra del resumen matutino se puede rastrear hasta el id de la pieza de donde salió.
- [ ] Ningún "Sin datos" inesperado. Los esperados, por las trampas de la sección 4.1, sí aparecen.
- [ ] Las reacciones de los patrones que usan ese formato (P1 a P14) pasaron.
- [ ] No hizo falta agregar campos de último momento. Si hizo falta, se agregan al protocolo y se repite la prueba.

Con eso, las bibliotecas reales se llenan con la investigación profunda **usando exactamente los formatos aprobados**.

---

## 9. Decisiones tomadas (9 de diciembre de 2026)

| Id | Decisión |
|---|---|
| **E-1** | Persona ficticia de 40 años en un escenario nuevo; el escenario de 4 semanas se conserva |
| **E-2** | Primero las dos semanas simuladas; después una semana en tiempo real |
| **E-3** | Bibliotecas ficticias en `conocimiento-demo/`, separadas de las reales. Usan los mismos ids que tendrán las reales, para que el formato aprobado pase tal cual |
| **E-4** | Se construye en el orden de la sección 6 |

Decisiones del paso 6 (10 de diciembre de 2026):

| Id | Decisión |
|---|---|
| **G-1** | Los pagos fijos usan el formato del perfil (`name`, `amount`, `frequency`, `dueDayOfMonth`) y cada pago se registra como pago del compromiso, con su fecha real |
| **G-2** | La regla de ahorro vive en el perfil (`savingsRules`): nombre, monto, frecuencia semanal, "primer día hábil" y la meta a la que pertenece |
| **G-3** | El aviso de pago sale 2 días antes del vencimiento; si ese mismo pago ya se pagó tarde, se adelanta esos días de retraso. Lo ya pagado no aparece |
| **G-4** | Un día de pago que no existe en el mes pasa al último día del mes; si cae en fin de semana, se queda en su día |
| **G-5** | Las fechas importantes aparecen en su día como marca de día completo, sin ocupar horario, con aviso 7 días antes |

Decisiones del paso 7 (10 de diciembre de 2026):

| Id | Decisión |
|---|---|
| **K-1** | Los umbrales de alivio viven en `tabla.reglas_alivio` (ficticios): sueño < 6 h −15 %, ánimo ≤ 2/5 −15 %, caída del ejercicio −10 % (ajustada por H-13), mínimo 60 %. Sin datos no penaliza |
| **K-2** | En alivio se reduce lo COMPLEMENTARY y OPTIONAL según la carga; lo ESSENTIAL e IMPORTANT no cambia; el tiempo libre queda para descanso |
| **K-3** | En alivio: sin déficit de energía (el superávit no cambia) y mismos días de ejercicio con menos series (mínimo 1) |
| **K-4** | Multiplicador de duración por tarea con 4 registros o más (si no, por tipo), acotado entre 0.5× y 2×; la sesión se redondea hacia arriba al bloque |
| **K-5** | Lo que casi nunca se cumple se mueve solo si no tiene días fijos; si es un hábito diario, se sugiere en el borrador y decide el usuario |

Decisiones del paso 8 (10 de diciembre de 2026):

| Id | Decisión |
|---|---|
| **L-1** | Papelera en una tabla nueva (`trash_items`, v24) con la foto completa de lo que se quita. No se vacía sola; vaciarla es exclusivo del usuario, como la purga |
| **L-2** | Se pueden deshacer primero: realidades, registros del día, perfil (gustos), hábitos, tareas y fechas importantes. Lo demás queda en la bitácora con "deshacer aún no disponible" |
| **L-3** | Solo se deshace en orden: si hubo cambios posteriores sobre lo mismo, se pide deshacer primero esos. Si algo cambió por fuera de la bitácora, tampoco se deshace encima |
| **L-4** | Catálogo cerrado de inferencias: `no_le_gusta` (P7), `exceso_comida` (P12), `molestia_fisica` (P8), `ajuste_del_dia` |
| **L-5** | Toda operación que cambia datos queda en la bitácora: del usuario = "directo", del asistente = "pedido"; lo inferido debe declararse con tipo, confianza y evidencia |

Decisiones del paso 9 (10 de diciembre de 2026):

| Id | Decisión |
|---|---|
| **N-1** | Plan del día = bloques aprobados de ese día con los ajustes aplicados (los descartados no cuentan), más los ajustes por confirmar |
| **N-2** | Las molestias se guardan estructuradas en el registro del día: `[{zona, intensidad, nota}]` |
| **N-3** | Ajustes para mañana (inferidos por regla, `tabla.reglas_noche`): a) molestia → sesión sin cargar esa zona; b) lo esencial no hecho → mañana a la misma hora; c) sueño < 5 h → ejercicio de mañana a la mitad |
| **N-4** | Cada ajuste de hoy se confirma con "¿pasó?"; sin respuesta, se confirma solo si el bloque quedó registrado como hecho |
| **N-5** | Una receta rechazada 3 veces por gusto pasa a "no me gusta" en el perfil, inferido por regla y deshacible |
| **N-6** | Herramientas del asistente para la noche con la misma validación y bitácora que el formulario; la prueba simula lo que pediría el modelo |

Decisiones del paso 10 (10 de diciembre de 2026):

| Id | Decisión |
|---|---|
| **M-1** | El resumen lleva: plan del día en orden con cada ajuste y su motivo, pagos/ahorro/fechas del día, semana de alivio y por qué, molestias activas y lo pendiente de anoche (sin registrar, inferencias sin revisar) |
| **M-2** | La redacción de la IA debe traer todas las horas y cifras de la plantilla y ninguna nueva; si no, se muestra la plantilla y se dice por qué |
| **M-3** | Se guarda en el registro del día (origen "motor"); solo se recalcula si cambiaron los datos |
| **M-4** | El "resumen matutino" viejo (`listMorningReview`) no se toca; se renombrará "Resultados de tareas de fondo" con la pantalla |
| **M-5** | Herramienta de solo lectura `nexus_morning_brief` para que el asistente lo cuente |

Decisiones del paso 11a (10 de diciembre de 2026). El paso 11 se dividió en 11a (fondo) y 11b (pantallas y retiro del motor viejo):

| Id | Decisión |
|---|---|
| **S-1** | Todos los datos del borrador salen de la base: horarios del perfil, hábitos, metas, proyectos y tareas, nutrición (pesos reales, presupuesto, gustos), entrenamiento (molestias de la semana anterior, historial), pagos y fechas, alivio y aprendizaje. Lo que falta se lista en `entregables.faltantes`; no se inventa |
| **S-2** | Cada cambio crea una versión nueva (`week_items.version` + `week_plan_versions`); las anteriores se conservan y se muestra qué cambió |
| **S-3** | Mover, cambiar duración, quitar y agregar dejan el bloque fijo; solo el relleno (descanso, tiempo libre) cede su lugar. Una restricción ("el miércoles nada después de las 20:00") vuelve a acomodar lo no fijado |
| **S-4** | Solo el usuario aprueba: desde la app, o en el chat con su frase explícita; la frase se busca en el mensaje real del usuario, no en lo que escriba el modelo |
| **S-5** | Sello SHA-256 de una instantánea canónica (bloques + entregables). Disparadores de la base (v25) impiden modificar o borrar un plan aprobado o cerrado y su versión; solo la purga total del usuario abre esa protección dentro de su transacción |
| **S-6** | El sello incluye agenda, menú, lista de compras, pagos y fechas, rutina, carga y aprendizaje |
| **S-7** | Por ahora se arma a pedido (`week.draft.build`); que esté listo solo el sábado por la noche va en 11b o en el paso 13 |

Decisiones del paso 11b (10 de diciembre de 2026):

| Id | Decisión |
|---|---|
| **V-1** | En "Plan", la subpestaña **"Semana"** reemplaza a "Semana Activa" y "Ritual del Sábado"; "Horarios Fijos" y "Fechas Importantes" siguen igual |
| **V-2** | "Semana": elegir semana; armar borrador; agenda por día con motivo de cada bloque; cambios de la versión; sin espacio, faltantes, alivio y sugerencias; entregables; cambiar, quitar, agregar, restricción; aprobar con casilla de confirmación |
| **V-3** | Semana sellada: por día, tres columnas (plan aprobado con sello verificado, plan del día con ajustes y su motivo, lo que pasó) |
| **V-4** | Inicio: tarjeta "Tu día" con el resumen del paso 10; la vieja se llama "Resultados de tareas de fondo" |
| **V-5** | "Cerrar el día" en la vista Semana: formulario sin IA que usa el mismo servicio que el chat |
| **V-6** | El motor anterior se oculta de la pantalla pero no se borra; retirarlo es una tarea aparte (reporte, sección 5) |

Decisiones del paso 12 (10 de diciembre de 2026):

| Id | Decisión |
|---|---|
| **I-1** | Cuentan las inferencias conservadas, cambiadas o deshechas (no las sin revisar). Con menos de **6** casos siempre se aplica. Con 6 o más, proporción conservada suavizada (Laplace): ≥ 70 % aplica; 40–69 % aplica y destaca; < 40 % solo menciona. Se aparta del plan técnico (7.3 usa 5 casos), que habría cambiado en la 5.ª y no en la 6.ª |
| **I-2** | "Solo mencionar" no cambia datos: queda en la bitácora como mención pendiente, sin deshacer; sale en la noche ("No lo anoté…") y "sí, anótalo" la registra como pedida por el usuario |
| **I-3** | "Aplicar y destacar": se aplica y sale primero en "Cerrar el día" para revisarlo |
| **I-4** | La política se consulta en un solo lugar: `actionLogService.record`, por donde pasa toda inferencia |
| **I-5** | Ajustes → Permisos y Bitácora: tabla por tipo (casos, conservadas, modo, motivo) y modo forzado (Automático, Aplicar, Aplicar y destacar, Solo mencionar), guardado junto a los permisos de la IA |
| **I-6** | Una mención no cuenta como caso; "sí, anótalo" cuenta como conservada, así un tipo puede volver a aplicarse solo |

Decisiones del paso 13 (10 de diciembre de 2026):

| Id | Decisión |
|---|---|
| **T-1** | `npm run simular:semana -- 1` (o `1,2`): siembra Demo 40 en una carpeta temporal, nunca en `data/`, y avanza un reloj ficticio evento por evento |
| **T-2** | Las frases se convierten en las mismas herramientas que pediría el asistente; no depende de Ollama |
| **T-3** | Un guion por semana en `scripts/simulacion/`, con eventos, hora y comprobaciones de la sección 5 |
| **T-4** | Informe en `docs/conocimiento/informes/` con ✅, ❌ o "❌ falta construir" y su evidencia |
| **T-5** | Lo que no existe no se construye en el paso 13: el informe lo marca como "falta construir" |
| **T-6** | Armado automático desde el sábado a las 21:00 si no hay borrador (origen: motor); el servidor lo revisa cada 15 min y al abrir; rescate el domingo. Hora en `tabla.reglas_armado` |

**Funciones F-1 a F-5 (10 de diciembre de 2026, aprobadas por el usuario):**

| Id | Decisión |
|---|---|
| **C-1** | Las comidas se registran desde el menú sellado ("Comidas de hoy" en "Cerrar el día" y `nexus_night_record_meals`); no se vuelven bloques con hora |
| **C-2** | "Cambié por otra" guarda la receta real; "no me gusta" cuenta para la regla de 3 rechazos (H-2) |
| **C-3** | Estimación solo para lo que no está en el menú, siempre marcada; sin cifra es "sin datos" (H-3) |
| **C-4** | Energía real del día con las cifras de cada receta comida; se muestra al cerrar el día y en "Lo que pasó" |
| **C-5** | ±5 % por día y total semanal (D-3): se informa, no se recortan los días siguientes |
| **C-6** | Si la semana pasada se gastó de más en comida, la lista apunta a menos con piso de 80 %, sin quitar proteína ni energía |
| **C-7** | Bitácora nueva en Ajustes con filtros, Deshacer, "Lo dejo" y papelera; la vieja se oculta sin borrarla |
