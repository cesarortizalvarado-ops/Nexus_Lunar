# Síntesis de la investigación de expertos (2026-12-11)

Qué aporta cada documento, qué se toma para Nexus y qué no. Es la base para **crear los espacios** en el plan largo.
Los documentos completos están en esta carpeta, en texto: A, B, C y D.

---

## 1. Valoración

| Doc | Archivo | Valor | Por qué |
|---|---|---|---|
| **D** | `D_investigacion_por_espacios.txt` (81 págs.) | **Muy alto; base principal** | Reglas concretas con números para cada espacio, en lenguaje de Nexus. Separa fuente oficial, criterio de diseño, práctica común y "por verificar". Respeta las reglas del dueño (Nexus no respalda solo, no diagnostica, alergias con filtro duro). Fórmulas con casos de prueba |
| **B** | `B_catalogo_funcional.txt` | **Alto; arquitectura** | 40 fuentes oficiales con fecha. Reglas de diseño para todo Nexus: estado y procedencia de cada dato, vigencia de las reglas, un registro por entidad, "sin datos" nunca es cero |
| **A** | `A_especificacion_integral.md` | **Alto; finanzas y técnica** | Conoce el código. Fórmulas financieras (prorrateo quincenal, capacidad de endeudamiento, interés compuesto) y etapas de proyectos con evidencia |
| **C** | `C_documento_maestro.txt` | Bajo | Basado en una auditoría vieja: su mejora número 1 ya está hecha. Útil solo para cruzar listas (espiritualidad, sustentabilidad) |

**Advertencia de los propios expertos:** casi todas las cifras se tomaron de extractos de búsqueda. **Antes de cargar una cifra de salud, dinero o leyes a una biblioteca real, hay que abrir su fuente.** La lista de "por verificar" está en D, sección "Límites de esta investigación".

## 2. Reglas para todo Nexus (se adoptan)

1. **Las reglas vencen.** Toda tabla o fórmula de biblioteca guarda `vigente_desde`, `vigente_hasta`, jurisdicción y fecha de consulta. Ejemplos de D: la jornada laboral máxima baja de 48 a 46 horas el 2027-01-01 (y a 40 en 2030), y la UMA cambia cada febrero. *(D, B)*
2. **Fuente primaria.** Las páginas secundarias se contradicen (UMA 2026). La biblioteca guarda la fuente oficial y calcula desde ella. *(D)*
3. **Cada dato con estado y procedencia:** confirmado, estimado, inferido, pendiente o sin datos, más su origen (voz, foto, CSV, agente, manual). **"Sin datos" nunca es cero:** el cumplimiento con 0 bloques planeados es "sin dato", no 0 %. *(B, D)*
4. **Un registro por entidad.** Una compra afecta a Finanzas, Nutrición y Despensa sin crear tres compras. *(B)*
5. **Cada biblioteca tiene un espacio dueño.** Los demás espacios usan sus piezas por identificador, sin copias. *(B)* Coincide con la decisión del dueño: **etiqueta general de área por biblioteca, de una lista fija.**
6. **Seguridad antes que optimizar.** "Nunca", crisis de salud mental y medicamentos se manejan con filtros duros y texto fijo, nunca con puntaje ni con la IA. Si ninguna opción cumple los filtros, el borrador lo dice en vez de relajar el filtro. *(D)*
7. **Nexus informa, no diagnostica.** Rangos clínicos con su fuente; fuera de rango, remite a un profesional. Nexus no calcula dosis. *(D, B)*
8. **Datos de terceros** (contactos, menores, familia) y de salud con su propia clase de sensibilidad. *(D, B)*
9. **Proyectos por etapas con peso y evidencia.** El avance es la suma de las etapas cerradas con evidencia (archivo con huella, enlace, calificación). Las horas no cierran etapas, y ni una IA ni una app cierran una etapa sin confirmación del usuario. *(D)*

## 3. Agenda (reglas que el motor debería adoptar; de D)

| Regla | Valor | Tipo |
|---|---|---|
| Sueño protegido | ≥ 7 h; nada se programa dentro | Fuente (AASM 2015) |
| Carga máxima planeada | 75 % de las horas disponibles; el resto es holgura | Criterio de diseño |
| Semana con carga > 90 % | El borrador avisa y propone qué quitar; no quita nada solo | Criterio de diseño |
| Margen entre lugares distintos | 15 min + traslado declarado | Criterio de diseño |
| Meta semanal de un espacio | Bloques de 20 a 60 min en los días con más holgura | Criterio de diseño |
| Fórmula de horas disponibles | 168 − 7 × sueño − horas fijas | Aritmética |

**Métricas de la agenda:** cumplimiento, carga, precisión de estimación (minutos reales ÷ estimados), motivos de lo movido, y una vista "qué cambió respecto al plan sellado".

## 4. Planes por alcance (coinciden con el dueño)

**Regla:** cada dato vive en un solo plan; los demás lo citan por identificador.

| Plan | Decide | Contiene |
|---|---|---|
| **Mensual** | Hacia dónde va el mes | Hasta 5 objetivos, fechas duras (cumpleaños, vencimientos, citas, viajes, aguinaldo), presupuesto macro, carga por semana |
| **Quincenal** (de pago a pago) | Cómo se reparte el dinero | Ingreso y fecha, pagos fijos por fecha, **apartados prorrateados**, presupuesto variable, despensa estimada, ahorro |
| **Semanal** (sellado) | Qué se hace cada día | Bloques de todos los espacios, menú, holgura y revisiones |
| **Diario** | Qué se hace hoy | Bloques de hoy, 3 prioridades, menú, recordatorios de citas y medicinas, preguntas de la noche |

## 5. La noche (de D y A)

- Máximo 8 preguntas y 2 minutos. Todas se pueden omitir; si el dato ya llega de un dispositivo, no se pregunta.
- **Por excepción:** lo planeado viene marcado como hecho y solo se cambia lo distinto. *(A)*
- Causas en lista corta: cansancio, imprevisto, faltó tiempo, no quise, enfermedad, otro.
- Domingo: revisión semanal de 5 minutos.

## 6. Lo esencial de cada espacio (de D, con apoyo de A y B)

| Espacio | 3 métricas clave | Lo que pone en la agenda |
|---|---|---|
| **Metas y hábitos** | Progreso de la meta; cumplimiento del hábito; ritmo requerido contra ritmo real | Máximo 3 hábitos nuevos a la vez; con 2 días fallados aparece la **versión mínima** (2 min); si el ritmo real es menor al 70 % del requerido por 2 semanas, pregunta si se ajusta fecha o esfuerzo; revisión de metas de 20 min el domingo |
| **Finanzas** | Dinero disponible por día de la quincena; tasa de ahorro; meses de fondo de emergencia | Plan de la quincena el día de pago (15 min); avisos de pago 7 y 1 días antes; suscripción próxima 3 días antes; revisión semanal de 20 min; **prorrateo de gastos anuales en la quincena** *(A)* |
| **Salud física** | Minutos de actividad por semana (moderada + 2 × vigorosa; meta 150, OMS 2020); días de fuerza (2 por semana, OMS); tendencia de peso de 4 semanas | Peso el mismo día y hora; presión solo si se activa; citas 14 y 2 días antes con traslado; dolor de 7/10 o más, o persistente, muestra un aviso de ver a un profesional; IMC con clasificación OMS |
| **Nutrición** | Plato semanal contra la guía mexicana (NOM-043); proteína contra meta (g/kg); gasto de despensa y desperdicio | Compras 1 por semana (60 min); preparación por lote 1 o 2 por semana; lo que caduca en 3 días entra primero al menú; "nunca" es filtro duro |
| **Salud mental** | Ánimo de 7 días; sueño y déficit; días seguidos con ánimo ≤ 2 | Ánimo ≤ 2 por 3 días: sugiere bajar la carga flexible 20 % y un bloque para contactar a alguien (el usuario decide); pausa de 10 min tras 6 h seguidas; cuestionarios (PHQ-9, GAD-7, WHO-5) solo si se activan; **crisis: mensaje fijo con línea de ayuda**, sin IA |
| **Aprendizaje** | Avance por evidencia (no por horas); repasos vencidos; aciertos por tema | Bloques de 25 a 50 min con al menos 10 de práctica; repasos a 1, 3, 7, 14 y 30 días; exámenes divididos hacia atrás (la última semana sin temas nuevos); máximo 20 tarjetas nuevas al día |
| **Creativo** | Avance ponderado por etapas; horas por semana y fecha estimada; ritmo de publicación | Bloques de 60 a 120 min en la franja de más energía; máximo 3 proyectos activos; etapa atorada más de 14 días: bloque de 25 min para destrabar; las ideas van a un banco y no a la agenda |
| **Hogar, vehículos y documentos** | Días al próximo vencimiento; km o días al próximo servicio; tareas vencidas | Avisos a 90, 30 y 7 días (con cuánto tarda el trámite); llantas y detectores cada mes; servicio a 1,000 km o 30 días; tareas vencidas en el día con más holgura |
| **Trabajo** | Horas contra la jornada legal **vigente**; horas extra; vacaciones restantes | Trabajo y traslado se colocan primero; cierre de 10 min al salir; aviso si pasa de la jornada; vacaciones 60 días antes del aniversario; aguinaldo antes del 20 de diciembre |
| **Vida y ocio** | Contactos vencidos; horas de ocio contra su meta; sensación de conexión | Contacto vencido: bloque de 15 min; cumpleaños 7 días antes y el mismo día; **ocio protegido** (una franja que el motor no llena); viaje: preparación 14, 7 y 2 días antes |

## 7. Espacios nuevos propuestos

Los expertos recomiendan que sean **opcionales y activables**, para no agregar ruido.

| Espacio | Lo proponen | Lo esencial |
|---|---|---|
| **Vida digital y seguridad** | D, B, A | Regla 3-2-1; edad del respaldo; prueba de restauración cada 180 días; disco con menos del 15 % libre; cuentas sin verificación en dos pasos. **"Nexus no ejecuta el respaldo: solo lo recuerda"** (D) |
| **Familia, cuidados y mascotas** | D, B | Citas y vacunas de cada persona o mascota; escuela; gasto de cuidado; medicamento a la hora de la receta, sin calcular dosis |
| **Fiscal y trámites** | D (B lo deja dentro de Hogar) | Declaración anual (avisos 60, 30 y 7 días antes del 30 de abril); vencimiento de la e.firma; deducciones contra el tope; constancia anual |
| Movilidad y transporte | B | Trayectos, tiempo y costo; el vehículo se referencia desde Hogar |
| Espiritualidad, sustentabilidad | C | Baja prioridad |

## 8. Lo que no se toma

| Propuesta | Motivo |
|---|---|
| Tasker para captura pasiva (A) | Es de Android; el dueño decidió no tener app de Android. Gemini y Muse cubren el celular |
| Respaldos verificados automáticamente (A) | Va contra la regla del dueño. Sí se toma el **recordatorio** (D). Pendiente de decisión: respaldo mensual automático **directo a Drive**, sin copia en la computadora |
| Escalas de 5 a 7 niveles de preferencia (A, B, C, D) | El dueño decidió 4 niveles (favorita, neutral, mejor evitar, nunca). Pendiente R4. De D se toman el tope de 2 usos por semana para una favorita, la variedad por días desde el último uso y que "nunca" nunca se relaja |
| Integrar ActivityWatch por `localhost:5600` (A) | Ya existe la importación por archivo; la conexión directa queda como idea |

## 9. Cómo usar esta síntesis en el plan largo

1. Cada espacio nuevo o rediseñado toma su tabla de datos, métricas y reglas de **D**, y completa con **A y B**.
2. Toda cifra entra a una biblioteca **solo después de abrir su fuente**, con vigencia y jurisdicción.
3. Las reglas de "criterio de diseño" van en tablas configurables, no fijas en el código.
