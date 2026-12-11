# Especificación Integral de Espacios de Vida, Reglas y Fórmulas — Nexus Lunar

Este documento define el modelo de datos, métricas, reglas deterministas, fórmulas verificables con casos de prueba, bibliotecas `.nexuslib`, interconexiones y límites de privacidad para cada espacio de vida de **Nexus Lunar** (Kubuntu, núcleo local determinista + captura vía IA).

> **Convención sobre fuentes:** Todas las cifras normativas o clínicas incluyen su fuente oficial o académica con enlace y año. Cuando un parámetro proviene de ingeniería de software, productividad o experiencia práctica sin estándar oficial único, se marca explícitamente como *(Práctica común / criterio de ingeniería, sin fuente oficial)*.

---

## 1. Agenda semanal

### 1. Datos
| Dato | Unidad | Nivel | Frecuencia | Origen |
| :--- | :--- | :--- | :--- | :--- |
| Ventana de disponibilidad diaria (inicio/fin) | `HH:MM` | Esencial | Semanal / al cambiar rutina | Usuario (voz/chat) |
| Bloques fijos inamovibles (trabajo, clases, citas) | `HH:MM` + duración (`min`) | Esencial | Semanal / por evento | Google Calendar / Usuario |
| Bloques propuestos por otros espacios (demandas) | `min`, prioridad ($1\text{--}5$), flexibilidad | Esencial | Semanal (domingo) | Motor determinista interno |
| Hash de sellado semanal | SHA-256 (`string`) | Esencial | Semanal (al aprobar) | Motor determinista interno |
| Ajustes del día (`day_adjustments`) | `min`, motivo, `origin` | Esencial | Diaria | IA (Gemini/Ollama) / Usuario |
| Registro real ejecutado (`reality_entries`) | `min`, estado (`done`/`partial`/`skipped`) | Esencial | Diaria (noche) | ActivityWatch / IA / Usuario |
| Tiempo de traslado entre ubicaciones | `min` | Recomendado | Por evento con ubicación | Google Maps / Usuario |
| Colchón de imprevistos (buffer) | `%` del tiempo libre o `min/día` | Recomendado | Semanal | Regla del motor |
| Nivel de carga semanal (`load_factor`) | Ratio ($0.5\text{--}1.2$) | Opcional | Semanal | Motor (aprendizaje + salud) |

### 2. Métricas y vistas
* **[Top 1] Tasa de adherencia semanal ($\text{Plan Sellado vs. Realidad}$):** porcentaje de minutos ejecutados respecto a los sellados, desglosado por espacio.
* **[Top 2] Factor de calibración de duración:** relación entre tiempo estimado y tiempo real por tipo de actividad (detecta subestimación crónica).
* **[Top 3] Índice de fragmentación diaria:** número de cambios de contexto (bloques distintos) y bloques de foco profundo ($\ge 60\text{ min}$) por día.
* **Mapa de calor de cumplimiento por franja horaria:** muestra en qué horas del día se cumplen o cancelan más bloques.
* **Saldo de colchón semanal:** minutos de buffer consumidos vs. disponibles.

### 3. Qué genera en la agenda
* **Sesión de revisión y sellado semanal:** bloque fijo de $30\text{ min}$ cada domingo (entre 18:00 y 21:00) para aprobar el borrador de la semana entrante *(Práctica común, sin fuente oficial)*.
* **Briefing matutino:** entrega automática de $5\text{ min}$ al iniciar el día con el plan ajustado.
* **Cierre nocturno:** recordatorio de $5\text{--}10\text{ min}$ $60\text{ min}$ antes de la hora objetivo de dormir.
* **Colchón automático:** reserva el $15\%$ del tiempo discrecional diario (mínimo $30\text{ min/día}$) sin asignar para absorber retrasos *(Práctica común, sin fuente oficial)*.

### 4. Reglas y condicionantes
| Regla | Valor | Fuente |
| :--- | :--- | :--- |
| Límite de bloques consecutivos sin pausa cognitiva | Máximo $90\text{ min}$ continuos, seguidos de $10\text{--}15\text{ min}$ de pausa | Basado en ciclos ultradianos de atención; [Kleitman / revisión en NIH PMC, 2013](https://pmc.ncbi.nlm.nih.gov/articles/PMC3768102/) |
| Costo de cambio de contexto (context switching) | Penalización estimada de $15\text{--}23\text{ min}$ al interrumpir foco profundo | Mark, Gudith & Klocke, UC Irvine; [CHI 2008](https://ics.uci.edu/~gmark/chi08-mark.pdf) |
| Saturación máxima planificable del tiempo libre | $\le 85\%$ del tiempo disponible (dejar $\ge 15\%$ de holgura) | *(Práctica común de gestión de capacidad, sin fuente oficial)* |
| Inmutabilidad del plan sellado | $0$ modificaciones directas a `week_plans` tras sellado; todo cambio va a `day_adjustments` | *(Regla de arquitectura determinista Nexus Lunar)* |

### 5. Fórmulas
| Nombre | Expresión | Entradas (unidad) | Fuente | Casos de prueba |
| :--- | :--- | :--- | :--- | :--- |
| **Tasa de Adherencia ($A$)** | $$A = \frac{M_{\text{real}}}{M_{\text{plan}}} \times 100$$ | $M_{\text{real}}$ (`min`), $M_{\text{plan}}$ (`min`) | *(Métrica estándar de control de proyectos)* | 1) $M_{\text{real}}=240$, $M_{\text{plan}}=300 \Rightarrow A=80\%$. 2) $M_{\text{real}}=315$, $M_{\text{plan}}=300 \Rightarrow A=105\%$. |
| **Multiplicador de Calibración ($K_t$)** | $$K_t = \alpha \left(\frac{M_{\text{real}}}{M_{\text{est}}}\right) + (1 - \alpha) K_{t-1}$$ | $\alpha = 0.25$ (suavizado), $M_{\text{real}}$ (`min`), $M_{\text{est}}$ (`min`), $K_{t-1}$ (ratio) | Suavizado exponencial simple (EMA), [NIST Engineering Statistics Handbook, 2012](https://www.itl.nist.gov/div898/handbook/pmc/section4/pmc431.htm) | 1) $K_{t-1}=1.0$, $M_{\text{real}}=90$, $M_{\text{est}}=60 \Rightarrow K_t = 0.25(1.5)+0.75(1.0)=1.125$. 2) $K_{t-1}=1.125$, $M_{\text{real}}=60$, $M_{\text{est}}=60 \Rightarrow K_t = 1.094$. |

### 6. Bibliotecas propuestas
* `reglas_agenda.nexuslib`: plantillas de distribución semanal (semana normal, semana de descarga, semana de viaje), reglas de agrupación de tareas similares (batching) y costos de transición. Fuentes: literatura de gestión del tiempo y cronobiología.

### 7. Relaciones con otros espacios
* **Recibe demandas de:** todos los demás espacios (Finanzas, Salud, Nutrición, Aprendizaje, Creativo, Hogar, Trabajo, Vida).
* **Envía a:** Salud mental (nivel de sobrecarga), Metas y hábitos (cumplimiento real), Aprendizaje (horas efectivas).

### 8. Errores comunes
* **Sobreplanificar al 100%:** un solo retraso de $15\text{ min}$ rompe todo el día y genera abandono. *Solución:* forzar colchón del $15\%$.
* **Sobrescribir el plan original:** impide aprender qué falló. *Solución:* mantener estrictas las 3 capas (Plan / Ajustes / Realidad).

### 9. Datos sensibles
* Ubicaciones exactas de citas médicas o legales, nombres reales de terceros en eventos confidenciales y patrones exactos de ausencia del domicilio (seguridad física).

### 10. Ideas extra
* **Modo "Día de Emergencia":** un botón o comando de voz que comprime la agenda del día a solo bloques de prioridad 1 (esenciales) y reprograma automáticamente prioridades 2 y 3.

---

## 2. Metas y hábitos

### 1. Datos
| Dato | Unidad | Nivel | Frecuencia | Origen |
| :--- | :--- | :--- | :--- | :--- |
| Meta (objetivo, métrica objetivo, fecha límite) | Valor numérico + `YYYY-MM-DD` | Esencial | Mensual / trimestral | Usuario (voz/chat) |
| Hábito (acción, frecuencia semanal, duración) | `días/semana`, `min` | Esencial | Semanal | Usuario |
| Registro de cumplimiento de hábito | Booleano / cantidad | Esencial | Diaria | IA / UI / ActivityWatch |
| Proyecto (etapas, dependencias, avance) | `%` o etapa actual | Esencial | Semanal | Apps futuras / Usuario |
| Franja horaria de mayor cumplimiento por hábito | `HH:MM` | Recomendado | Mensual (calculado) | Motor de aprendizaje |
| Dificultad percibida / fricción del hábito | Escala $1\text{--}5$ | Opcional | Semanal | Cierre nocturno |

### 2. Métricas y vistas
* **[Top 1] Consistencia móvil de 28 días ($\%$):** porcentaje de ejecuciones logradas sobre las programadas en las últimas 4 semanas (mejor que rachas frágiles).
* **[Top 2] Velocidad hacia la meta (Burn-up chart):** avance acumulado real vs. línea base necesaria para cumplir la fecha límite.
* **[Top 3] Mapa de horarios productivos:** tasa de éxito de tareas exigentes por bloque horario (mañana/tarde/noche).
* **Índice de abandono temprano:** hábitos con $< 40\%$ de cumplimiento en 2 semanas seguidas (candidatos a rediseño).

### 3. Qué genera en la agenda
* **Hábitos recurrentes:** coloca bloques automáticos en los días configurados, priorizando la franja histórica con mayor tasa de éxito.
* **Bloques de proyecto:** divide el trabajo restante de una meta activa entre las semanas disponibles hasta la fecha límite, generando sesiones de $45\text{--}90\text{ min}$ *(Práctica común, sin fuente oficial)*.
* **Revisión de metas:** bloque de $20\text{ min}$ el último domingo de cada mes.

### 4. Reglas y condicionantes
| Regla | Valor | Fuente |
| :--- | :--- | :--- |
| Tiempo promedio para automatizar un hábito | Mediana de $66\text{ días}$ (rango $18\text{--}254\text{ días}$) | Lally et al., University College London; [Eur. J. Soc. Psychol., 2010](https://onlinelibrary.wiley.com/doi/10.1002/ejsp.674) |
| Límite de metas activas simultáneas de alto esfuerzo | Máximo $2\text{--}3$ metas principales por trimestre | *(Práctica común de enfoque/OKR, sin fuente oficial)* |
| Regla de "no fallar dos veces seguidas" | Si un hábito falla 1 día, su prioridad sube $+1$ al día siguiente; si falla 3 veces seguidas, sugerir reducir duración al $50\%$ | *(Práctica común de diseño conductual, sin fuente oficial)* |

### 5. Fórmulas
| Nombre | Expresión | Entradas (unidad) | Fuente | Casos de prueba |
| :--- | :--- | :--- | :--- | :--- |
| **Consistencia Móvil ($C_{28}$)** | $$C_{28} = \frac{E_{\text{logradas}}}{E_{\text{programadas}}} \times 100$$ | $E_{\text{logradas}}$ (conteo), $E_{\text{programadas}}$ (conteo en 28 días) | *(Métrica estándar de seguimiento conductual)* | 1) $18/20 \Rightarrow 90\%$. 2) $8/28 \Rightarrow 28.57\%$. |
| **Ritmo Requerido ($R_{\text{req}}$)** | $$R_{\text{req}} = \frac{V_{\text{meta}} - V_{\text{actual}}}{S_{\text{restantes}}}$$ | $V$ (unidades de meta), $S_{\text{restantes}}$ (`semanas`) | *(Cálculo lineal de tasa de avance)* | 1) Meta $100\text{ h}$, actual $40\text{ h}$, restan $6\text{ sem} \Rightarrow 10\text{ h/sem}$. 2) Meta $12\text{ piezas}$, actual $9$, restan $3\text{ sem} \Rightarrow 1\text{ pieza/sem}$. |

### 6. Bibliotecas propuestas
* `plantillas_habitos.nexuslib`: micro-hábitos validados con versión completa y versión mínima de emergencia (ej. leer $30\text{ min}$ vs. leer $5\text{ min}$). Fuentes: literatura de psicología conductual (Fogg Behavior Model).

### 7. Relaciones con otros espacios
* **Con Salud mental:** si el estrés es alto o el sueño es bajo, activa automáticamente la "versión mínima" de los hábitos.
* **Con Agenda semanal:** aporta la franja horaria más productiva para tareas de Trabajo, Aprendizaje y Creativo.

### 8. Errores comunes
* **Castigar con rachas que vuelven a cero:** perder una racha de 40 días desmotiva y provoca abandono total. *Solución:* usar consistencia móvil de 28 días.
* **Crear 10 hábitos nuevos a la vez:** *Solución:* bloquear la creación de nuevos hábitos si los activos tienen $< 75\%$ de consistencia.

### 9. Datos sensibles
* Metas vinculadas a salud mental, adicciones, conflictos personales o finanzas privadas.

### 10. Ideas extra
* **Versión Mínima Viable (VMV) obligatoria:** cada hábito debe registrar su versión de 2 a 5 minutos para días de baja energía.

---

## 3. Finanzas

### 1. Datos
| Dato | Unidad | Nivel | Frecuencia | Origen |
| :--- | :--- | :--- | :--- | :--- |
| Transacción (monto en centavos, fecha, cuenta, categoría) | `MXN` (entero en centavos) | Esencial | Diaria / por evento | Tasker / Ticket OCR / CSV |
| Cuentas y saldos (débito, crédito, efectivo, ahorro) | `MXN` (centavos) | Esencial | Diaria / semanal | Conciliación local / CSV |
| Ingresos esperados (nómina, proyectos) | `MXN`, fecha | Esencial | Quincenal / mensual | Usuario / CFDI nómina |
| Pagos fijos y suscripciones (fecha corte y límite) | `MXN`, día del mes | Esencial | Mensual | Usuario / Correo (Gemini) |
| Presupuesto por categoría (techo quincenal/mensual) | `MXN` | Esencial | Quincenal / mensual | Motor determinista |
| Comprobante fiscal (CFDI XML/PDF) y ticket | Archivo + SHA-256 | Recomendado | Por compra | Bóveda local / OCR |
| Tasa de interés (CAT, rendimiento CETES/SOFIPO) | `%` anual | Recomendado | Mensual | Usuario / Banxico |
| Patrimonio neto (activos menos pasivos) | `MXN` | Opcional | Mensual | Calculado |

### 2. Métricas y vistas
* **[Top 1] Flujo de caja quincenal disponible (Libre para gastar):** ingresos quincenales menos pagos fijos apartados y ahorro, dividido entre días restantes de la quincena.
* **[Top 2] Presupuesto vs. Real por categoría:** barra de progreso con alerta al cruzar el $80\%$ y $100\%$.
* **[Top 3] Meses de Fondo de Emergencia:** saldo líquido reservado dividido entre el gasto mensual esencial.
* **Calendario de vencimientos:** fechas de corte y pago de tarjetas y servicios.
* **Tasa de ahorro mensual ($\%$):** porcentaje del ingreso neto que se conserva o invierte.

### 3. Qué genera en la agenda
* **Cierre y presupuesto quincenal:** bloque de $20\text{ min}$ el día de cobro (ej. días 15 y 30/31) para asignar apartados y definir el techo semanal de despensa.
* **Recordatorios de pago:** alerta $3\text{ días}$ antes y el mismo día de cada fecha límite de tarjeta o servicio.
* **Conciliación de tickets pendientes:** bloque de $10\text{ min}$ los sábados si existen transacciones en estado `pendiente_detalle`.

### 4. Reglas y condicionantes
| Regla | Valor | Fuente |
| :--- | :--- | :--- |
| Fondo de emergencia recomendado | $3\text{ a }6\text{ meses}$ de gastos fijos esenciales | CONDUSEF México; [Educación Financiera CONDUSEF, 2023](https://www.condusef.gob.mx/) |
| Límite saludable de endeudamiento mensual | Pago de deudas $\le 30\%$ del ingreso neto mensual | CONDUSEF México; [Guía de Capacidad de Endeudamiento, 2023](https://www.condusef.gob.mx/) |
| Regla referencial de distribución de presupuesto | $50\%$ necesidades, $30\%$ deseos, $20\%$ ahorro/deuda (ajustable) | Warren & Tyagi (2005); referenciada por [CONDUSEF, 2023](https://www.condusef.gob.mx/) |
| Representación interna de dinero | Enteros en unidades menores (centavos), nunca flotantes | *(Estándar de ingeniería financiera, IEEE 754 evita errores de redondeo)* |

### 5. Fórmulas
| Nombre | Expresión | Entradas (unidad) | Fuente | Casos de prueba |
| :--- | :--- | :--- | :--- | :--- |
| **Interés Compuesto ($VF$)** | $$VF = VP \left(1 + \frac{r}{n}\right)^{n \cdot t}$$ | $VP$ (`MXN`), $r$ (tasa anual decimal), $n$ (capitalizaciones/año), $t$ (`años`) | Matemática financiera estándar; [Banxico Educa, 2024](https://educa.banxico.org.mx/) | 1) $VP=10000$, $r=0.10$, $n=12$, $t=1 \Rightarrow VF=11047.13\text{ MXN}$. 2) $VP=5000$, $r=0.08$, $n=1$, $t=3 \Rightarrow VF=6298.56\text{ MXN}$. |
| **Capacidad de Endeudamiento ($CE$)** | $$CE = (I_{\text{neto}} - G_{\text{fijos}}) \times 0.30$$ | $I_{\text{neto}}$ (`MXN/mes`), $G_{\text{fijos}}$ (`MXN/mes`) | [CONDUSEF México, 2023](https://www.condusef.gob.mx/) | 1) $I=20000$, $G=12000 \Rightarrow CE=2400\text{ MXN/mes}$. 2) $I=15000$, $G=15000 \Rightarrow CE=0\text{ MXN/mes}$. |

### 6. Bibliotecas propuestas
* `reglas_fiscales_mx.nexuslib`: categorías de deducciones personales autorizadas por el SAT, tasas de referencia y conceptos de CFDI. Fuentes: SAT México, Banxico, CONDUSEF.

### 7. Relaciones con otros espacios
* **Con Nutrición:** el gasto real en despensa actualiza precios en el catálogo de alimentos y descuenta del presupuesto de comida.
* **Con Hogar y vehículos:** proyecta mantenimientos y pólizas anuales como apartados quincenales.
* **Con Trabajo:** registra ingresos esperados y facturación de clientes.

### 8. Errores comunes
* **Capturar todo a mano:** genera abandono en menos de 2 semanas. *Solución:* flujo en 2 tiempos (Tasker captura el monto pasivamente; Gemini OCR detalla el ticket).
* **Olvidar gastos anuales (tenencia, seguro):** rompen el presupuesto del mes en que caen. *Solución:* prorrateo quincenal automático en apartados.

### 9. Datos sensibles
* Números de cuenta, CLABE, saldos exactos, estados de cuenta CSV, RFC, archivos CFDI XML/PDF y contraseñas bancarias (estas últimas nunca deben almacenarse).

### 10. Ideas extra
* **Detector de "gasto hormiga" y suscripciones fantasma:** alerta si una suscripción se cobra sin que exista uso registrado o si compras pequeñas ($< 100\text{ MXN}$) superan el $10\%$ del presupuesto semanal.

---

## 4. Salud física

### 1. Datos
| Dato | Unidad | Nivel | Frecuencia | Origen |
| :--- | :--- | :--- | :--- | :--- |
| Peso corporal, estatura, fecha de nacimiento, sexo biológico | `kg`, `cm`, `YYYY-MM-DD`, `M/F` | Esencial | Peso semanal; resto fijo | Báscula / Usuario |
| Sesiones de entrenamiento (ejercicios, series, reps, carga, duración) | `kg`, `reps`, `min`, RPE ($1\text{--}10$) | Esencial | Por sesión | Usuario (voz) / App |
| Molestias físicas o lesiones (zona, intensidad) | Zona + escala $1\text{--}10$ | Esencial | Cuando ocurra | Cierre nocturno / IA |
| Citas médicas y medicación (dosis, horario) | `mg`/`unidades`, `HH:MM` | Esencial | Por prescripción | Usuario / Receta (OCR) |
| Pasos diarios | `pasos/día` | Recomendado | Diaria | Teléfono / Reloj |
| Panel clínico básico (glucosa, colesterol, triglicéridos, PA) | `mg/dL`, `mmHg` | Recomendado | Semestral / anual | Laboratorio (PDF local) |
| Frecuencia cardíaca en reposo (FCR) y circunferencia de cintura | `lpm`, `cm` | Opcional | Semanal / mensual | Reloj / Cinta métrica |

### 2. Métricas y vistas
* **[Top 1] Minutos semanales de actividad moderada/vigorosa y sesiones de fuerza:** progreso contra las metas mínimas de la OMS.
* **[Top 2] Tendencia de peso (media móvil de 7 días) y volumen semanal por grupo muscular:** evita alarmarse por fluctuaciones diarias de agua.
* **[Top 3] Semáforo de biomarcadores clínicos:** último valor registrado frente a rangos de referencia con fecha de caducidad del estudio.
* **Carga aguda vs. crónica (ACWR):** alerta si el volumen de entrenamiento sube demasiado rápido.

### 3. Qué genera en la agenda
* **Sesiones de entrenamiento:** $3\text{ a }5$ bloques semanales de $45\text{--}75\text{ min}$ con mínimo $48\text{ h}$ de separación para el mismo grupo muscular grande *(ACSM, 2009)*.
* **Recordatorios de medicación y citas:** alertas puntuales con margen de traslado.
* **Pesaje semanal:** recordatorio breve ($2\text{ min}$) un día fijo en ayunas.
* **Chequeo médico preventivo:** acción anual para estudios de laboratorio.

### 4. Reglas y condicionantes
| Regla | Valor | Fuente |
| :--- | :--- | :--- |
| Actividad física aeróbica mínima (adultos 18–64 años) | $150\text{--}300\text{ min/sem}$ moderada o $75\text{--}150\text{ min/sem}$ vigorosa + fuerza $\ge 2\text{ días/sem}$ | OMS; [Directrices sobre actividad física, 2020](https://www.who.int/es/publications/i/item/9789240015128) |
| Ritmo seguro de pérdida de peso | $0.5\text{ a }1.0\text{ kg/semana}$ ($\approx 0.5\text{--}1\%$ peso corporal) | CDC; [Healthy Weight Loss, 2023](https://www.cdc.gov/healthy-weight-growth/losing-weight/index.html) |
| Presión arterial normal vs. alerta (derivar a médico) | Normal: $< 120/80\text{ mmHg}$; Alerta urgente: $\ge 180/120\text{ mmHg}$ | AHA / ACC; [Hypertension Guidelines, 2017/2023](https://www.heart.org/en/health-topics/high-blood-pressure/understanding-blood-pressure-readings) |
| Glucosa en ayuno (referencia clínica) | Normal: $70\text{--}99\text{ mg/dL}$; Prediabetes: $100\text{--}125\text{ mg/dL}$; Alerta: $\ge 126\text{ mg/dL}$ | ADA; [Standards of Care, 2024](https://diabetesjournals.org/care) / NOM-015-SSA2-2010 |
| Dolor agudo o lesión ($\ge 7/10$) | Suspender carga en zona afectada y recomendar evaluación médica | *(Regla de seguridad clínica preventiva)* |

### 5. Fórmulas
| Nombre | Expresión | Entradas (unidad) | Fuente | Casos de prueba |
| :--- | :--- | :--- | :--- | :--- |
| **Índice de Masa Corporal (IMC)** | $$\text{IMC} = \frac{P}{E^2}$$ | $P$ (`kg`), $E$ (`m`) | OMS; [Clasificación IMC, 2024](https://www.who.int/es/news-room/fact-sheets/detail/obesity-and-overweight) | 1) $P=70$, $E=1.75 \Rightarrow \text{IMC}=22.86\text{ kg/m}^2$. 2) $P=90$, $E=1.70 \Rightarrow \text{IMC}=31.14\text{ kg/m}^2$. |
| **Gasto Calórico por Ejercicio ($GC$)** | $$GC = \text{MET} \times P \times \frac{t}{60}$$ | $\text{MET}$ (adimensional), $P$ (`kg`), $t$ (`min`) | Compendium of Physical Activities; [Ainsworth et al., 2011/2024](https://pacompendium.com/) | 1) $\text{MET}=6.0$, $P=75\text{ kg}$, $t=45\text{ min} \Rightarrow GC=337.5\text{ kcal}$. 2) $\text{MET}=3.5$, $P=60\text{ kg}$, $t=60\text{ min} \Rightarrow GC=210\text{ kcal}$. |

### 6. Bibliotecas propuestas
* `ejercicios_met.nexuslib`: ejercicios con músculos primarios/secundarios, equipo necesario, valor MET, sustituciones por lesión y nivel de dificultad. Fuentes: Compendium of Physical Activities (2024), ACSM.
* `rangos_clinicos.nexuslib`: valores de referencia de biometría hemática y química sanguínea con alertas de derivación. Fuentes: NOMs de la SSA México, OMS, AHA, ADA.

### 7. Relaciones con otros espacios
* **Con Salud mental:** si el sueño es $< 6\text{ h}$ dos noches seguidas o el estrés es $\ge 4/5$, el motor reduce el `load_factor` de entrenamiento al $70\text{--}80\%$.
* **Con Nutrición:** el gasto por ejercicio y la meta de peso ajustan el objetivo calórico y proteico diario.

### 8. Errores comunes
* **Evaluar peso día a día:** el peso varía $\pm 1\text{ kg}$ por hidratación y glucógeno. *Solución:* mostrar siempre media móvil de 7 días.
* **Diagnosticar enfermedades:** *Solución:* Nexus solo compara contra rangos de referencia y sugiere consultar a un médico.

### 9. Datos sensibles
* **Altamente sensibles (nunca salen de local):** historial clínico, resultados de laboratorio, diagnósticos, medicación, peso exacto y fotografías corporales.

### 10. Ideas extra
* **Semanas de descarga automáticas:** cada $4\text{ a }6\text{ semanas}$ de entrenamiento intenso, proponer automáticamente una semana al $60\%$ de volumen.

---

## 5. Nutrición

### 1. Datos
| Dato | Unidad | Nivel | Frecuencia | Origen |
| :--- | :--- | :--- | :--- | :--- |
| Meta calórica y de macronutrientes diarios | `kcal`, `g` (P/C/G) | Esencial | Mensual / al cambiar peso | Motor determinista |
| Registro de alimentos consumidos | `g` o porciones + `food_id` | Esencial | Diaria | IA (voz/foto) / Menú |
| Preferencias, alergias e intolerancias | Nivel ($1\text{--}5$) por `food_id` | Esencial | Al actualizar | Usuario / Inferencia |
| Lista de compras y precios reales por alimento | `g`/`unidad`, `MXN` | Esencial | Semanal | Motor + Tickets OCR |
| Hidratación diaria | `mL` o `L` | Recomendado | Diaria | Usuario (voz) |
| Inventario aproximado de despensa | `g` o unidades | Opcional | Semanal | Tickets + consumo |

### 2. Métricas y vistas
* **[Top 1] Cumplimiento diario y semanal de Calorías y Proteína ($\text{Real vs. Meta}$):** vista de barras con tolerancia de $\pm 10\%$.
* **[Top 2] Costo semanal de alimentación vs. Presupuesto:** costo real por día y por comida.
* **[Top 3] Variedad y balance del plato:** proporción de verduras/frutas, cereales integrales y proteínas (basado en el Plato del Bien Comer).
* **Consumo de fibra y agua:** seguimiento contra mínimos diarios.

### 3. Qué genera en la agenda
* **Bloques de comida:** 3 a 5 ventanas diarias según configuración del usuario ($20\text{--}45\text{ min}$).
* **Compra semanal de despensa:** bloque de $45\text{--}60\text{ min}$ (ej. sábado o domingo) con la lista generada y costo estimado.
* **Preparación anticipada (Meal Prep):** bloque opcional de $60\text{--}90\text{ min}$ el domingo para adelantar proteínas y verduras.

### 4. Reglas y condicionantes
| Regla | Valor | Fuente |
| :--- | :--- | :--- |
| Ingesta de proteína (adulto sano vs. activo/fuerza) | Mínimo $0.8\text{ g/kg/día}$ (sedentario); $1.2\text{--}2.0\text{ g/kg/día}$ (entrenamiento regular) | OMS/FAO (2007); ISSN Position Stand, [JISSN, 2017](https://jissn.biomedcentral.com/articles/10.1186/s12970-017-0177-8) |
| Proporción del Plato del Bien Comer (México) | $\approx 50\%$ frutas y verduras, $22\%$ granos/cereales, $15\%$ leguminosas, $8\%$ origen animal, $5\%$ aceites saludables | SSA México / INSP; [Guías Alimentarias Saludables y Sostenibles, 2023](https://www.gob.mx/salud/documentos/guias-alimentarias-saludables-y-sostenibles-para-la-poblacion-mexicana-2023) |
| Consumo mínimo de fibra y límite de azúcares libres | Fibra $\ge 25\text{ g/día}$; azúcares libres $< 10\%$ de calorías totales | OMS; [Directriz ingesta de azúcares, 2015](https://www.who.int/es/publications/i/item/9789241549028) y [Carbohidratos, 2023](https://www.who.int/publications/i/item/9789240073593) |
| Déficit calórico máximo seguro sin supervisión médica | $\le 500\text{--}750\text{ kcal/día}$ (no bajar de $1200\text{ kcal}$ mujeres / $1500\text{ kcal}$ hombres) | Harvard Health / NIH; [Dietary Guidelines, 2020](https://www.dietaryguidelines.gov/) |

### 5. Fórmulas
| Nombre | Expresión | Entradas (unidad) | Fuente | Casos de prueba |
| :--- | :--- | :--- | :--- | :--- |
| **Tasa Metabólica Basal (Mifflin-St Jeor)** | $$\text{TMB}_H = 10P + 6.25E - 5A + 5$$ $$\text{TMB}_M = 10P + 6.25E - 5A - 161$$ | $P$ (`kg`), $E$ (`cm`), $A$ (`años`) | Mifflin et al.; [Am. J. Clin. Nutr., 1990](https://pubmed.ncbi.nlm.nih.gov/2305711/) | 1) Hombre, $75\text{ kg}$, $175\text{ cm}$, $30\text{ años} \Rightarrow 1698.75\text{ kcal}$. 2) Mujer, $60\text{ kg}$, $165\text{ cm}$, $28\text{ años} \Rightarrow 1330.25\text{ kcal}$. |
| **Requerimiento Diario de Proteína ($Prot$)** | $$Prot = P \times f_{\text{act}}$$ | $P$ (`kg`), $f_{\text{act}}$ (`g/kg`, ej. $1.6$) | ISSN; [JISSN, 2017](https://jissn.biomedcentral.com/articles/10.1186/s12970-017-0177-8) | 1) $P=75\text{ kg}$, $f=1.6 \Rightarrow 120\text{ g/día}$. 2) $P=60\text{ kg}$, $f=0.8 \Rightarrow 48\text{ g/día}$. |

### 6. Bibliotecas propuestas
* `alimentos_mx.nexuslib`: alimentos base y locales de México con macros, fibra, sodio, porción estándar y precio de referencia. Fuentes: SMAE (Sistema Mexicano de Alimentos Equivalentes), USDA FoodData Central, PROFECO ("Quién es Quién en los Precios").
* `recetas_base.nexuslib`: recetas parametrizadas por porciones con ingredientes vinculados a `food_id` y tiempo de preparación.

### 7. Relaciones con otros espacios
* **Con Finanzas:** la lista de compras calcula el presupuesto semanal y los tickets actualizan el precio real de cada `food_id`.
* **Con Salud física:** recibe peso y actividad para recalcular calorías y proteína.

### 8. Errores comunes
* **Exigir pesar cada gramo:** genera estrés y abandono. *Solución:* permitir registrar "comí lo del menú" con un solo clic/frase y solo registrar desviaciones.
* **Proponer ingredientes caros o difíciles de hallar:** *Solución:* priorizar alimentos de temporada y disponibles en el catálogo local con precio real.

### 9. Datos sensibles
* Trastornos de conducta alimentaria (si existieran), alergias graves e intolerancias clínicas.

### 10. Ideas extra
* **Exportación ligera `catalogo_alimentos_min.json`:** permite que Gemini OCR asocie tickets del súper directamente a los `food_id` exactos de Nexus.

---

## 6. Salud mental

### 1. Datos
| Dato | Unidad | Nivel | Frecuencia | Origen |
| :--- | :--- | :--- | :--- | :--- |
| Duración y calidad de sueño | `horas`, escala $1\text{--}5$ | Esencial | Diaria | Cierre/mañana / Reloj |
| Estado de ánimo, estrés y energía | Escala $1\text{--}5$ cada uno | Esencial | Diaria (noche) | IA / UI |
| Detonantes de estrés (etiqueta breve) | Categoría (`trabajo`, `finanzas`, etc.) | Recomendado | Cuando ocurra | IA (voz/chat) |
| Prácticas de regulación (respiración, caminata, pausa) | `min`, tipo | Recomendado | Diaria / semanal | Usuario |
| Notas reflexivas / diario | Texto libre | Opcional | Libre | Usuario (solo local) |

### 2. Métricas y vistas
* **[Top 1] Promedio móvil de sueño (7 días) y deuda de sueño:** horas dormidas frente al objetivo ($7\text{--}9\text{ h}$).
* **[Top 2] Correlación Sueño–Energía–Estrés:** gráfica de líneas superpuestas de los últimos 14 o 30 días.
* **[Top 3] Mapa de detonantes de estrés:** frecuencia de factores que disparan estrés $\ge 4/5$.

### 3. Qué genera en la agenda
* **Ventana de higiene del sueño:** recordatorio $45\text{ min}$ antes de acostarse para apagar pantallas y cerrar pendientes.
* **Pausas activas de descompresión:** bloques de $10\text{ min}$ tras jornadas de alta carga cognitiva ($\ge 4\text{ h}$ de trabajo profundo).
* **Modo Alivio automático:** si el estrés es $\ge 4/5$ durante 3 días consecutivos, sugiere reducir bloques no esenciales al $70\%$.

### 4. Reglas y condicionantes
| Regla | Valor | Fuente |
| :--- | :--- | :--- |
| Duración recomendada de sueño en adultos | $7\text{ a }9\text{ horas/noche}$ (mínimo $\ge 7\text{ h}$) | AASM & Sleep Research Society; [SLEEP, 2015](https://pubmed.ncbi.nlm.nih.gov/26039963/) |
| Señal de alerta para recomendar apoyo profesional | Ánimo $\le 2/5$ o estrés $\ge 4/5$ sostenido por $\ge 14\text{ días}$ continuos | Criterio temporal de cribado (PHQ-2/PHQ-9); [OMS / NIMH, 2023](https://www.nimh.nih.gov/health/topics/depression) |
| Protocolo de crisis (`crisis-guard.js`) | Detección de palabras clave de autolesión $\Rightarrow$ respuesta inmediata con líneas de ayuda (Línea de la Vida México: 800 911 2000) | SSA México; [Línea de la Vida, 2024](https://www.gob.mx/salud/conadic) |

### 5. Fórmulas
| Nombre | Expresión | Entradas (unidad) | Fuente | Casos de prueba |
| :--- | :--- | :--- | :--- | :--- |
| **Deuda de Sueño Semanal ($DS$)** | $$DS = \sum_{i=1}^{7} \max(0,\; H_{\text{obj}} - H_i)$$ | $H_{\text{obj}}$ (`h`, ej. $7.5$), $H_i$ (`h` dormidas día $i$) | *(Cálculo estándar de déficit acumulado de sueño)* | 1) $H_{\text{obj}}=8$, 7 días con $7\text{ h} \Rightarrow DS=7\text{ h}$. 2) $H_{\text{obj}}=7.5$, 5 días $7.5\text{ h}$ y 2 días $6\text{ h} \Rightarrow DS=3\text{ h}$. |
| **Índice de Carga Emocional ($ICE$)** | $$ICE = \frac{\text{Estrés} + (6 - \text{Ánimo}) + (6 - \text{Energía})}{3}$$ | Escalas $1\text{--}5$ (resultado $1\text{--}5$, mayor = más carga) | *(Índice compuesto interno Nexus Lunar, sin fuente oficial)* | 1) Estrés $5$, Ánimo $1$, Energía $1 \Rightarrow ICE=5.0$. 2) Estrés $2$, Ánimo $4$, Energía $4 \Rightarrow ICE=2.0$. |

### 6. Bibliotecas propuestas
* `regulacion_estres.nexuslib`: técnicas breves basadas en evidencia (respiración 4-7-8, pausa fisiológica, higiene del sueño) con duración y cuándo aplicarlas. Fuentes: APA, OMS, AASM.

### 7. Relaciones con otros espacios
* **Con Salud física:** deuda de sueño $> 5\text{ h/sem}$ reduce automáticamente la intensidad sugerida de entrenamiento.
* **Con Agenda semanal y Trabajo:** `ICE >= 4.0` por 2 días activa protección de agenda y bloquea horas extra.

### 8. Errores comunes
* **Convertir el registro emocional en un cuestionario largo:** *Solución:* máximo 3 números ($1\text{--}5$) + horas de sueño en el cierre nocturno.
* **Usar la IA como psicoterapeuta:** *Solución:* Nexus registra, detecta patrones y sugiere pausas o especialistas, nunca reemplaza terapia clínica.

### 9. Datos sensibles
* **Máxima confidencialidad (estrictamente local):** diarios emocionales, detonantes de ansiedad/depresión, eventos de `crisis-guard.js` y notas de terapia.

### 10. Ideas extra
* **Detector de "resaca de agenda":** identifica qué combinaciones de actividades (ej. dormir $< 6\text{ h}$ + 2 juntas largas) predicen caídas de ánimo al día siguiente.

---

## 7. Aprendizaje

### 1. Datos
| Dato | Unidad | Nivel | Frecuencia | Origen |
| :--- | :--- | :--- | :--- | :--- |
| Curso / materia (temario, unidades, horas totales estimadas) | `unidades`, `horas` | Esencial | Al inscribirse | App Escuela / Usuario |
| Horas objetivo por semana | `h/semana` | Esencial | Semanal | Usuario |
| Avance por unidad y evidencia de cierre | `%`, estado (`pendiente`/`aprobada`) | Esencial | Por sesión | App Escuela / Usuario |
| Tiempo real invertido | `min` | Esencial | Diaria | ActivityWatch / IA |
| Resultados de evaluaciones o prácticas | Puntaje ($0\text{--}100$) | Recomendado | Por unidad | App Escuela / Usuario |
| Fechas de repaso espaciado | `YYYY-MM-DD` | Opcional | Calculado | Motor determinista |

### 2. Métricas y vistas
* **[Top 1] Progreso por curso y fecha estimada de finalización (ETA):** calculada con el ritmo real de las últimas 4 semanas.
* **[Top 2] Horas efectivas estudiadas vs. Meta semanal:** desglosadas por materia.
* **[Top 3] Tasa de retención / aprobaciones:** promedio de evaluaciones y unidades completadas sin retraso.

### 3. Qué genera en la agenda
* **Sesiones de estudio:** reparte las horas semanales en bloques de $60\text{ a }90\text{ min}$ (máximo 2 bloques del mismo tema al día) para favorecer consolidación *(Práctica común basada en práctica distribuida)*.
* **Bloques de repaso espaciado:** agenda recordatorios breves de $15\text{--}20\text{ min}$ a los $1, 3, 7, 14\text{ y }30\text{ días}$ tras cerrar una unidad clave.

### 4. Reglas y condicionantes
| Regla | Valor | Fuente |
| :--- | :--- | :--- |
| Práctica distribuida (Spacing Effect) | Estudiar en sesiones espaciadas supera al estudio intensivo en un solo día (cramming) | Cepeda et al., [Psychological Bulletin, 2006](https://pubmed.ncbi.nlm.nih.gov/16719566/) |
| Evocación activa (Retrieval Practice) | Evaluarse activamente al cierre de cada unidad mejora retención a largo plazo frente a releer | Roediger & Karpicke, [Psychological Science, 2006](https://pubmed.ncbi.nlm.nih.gov/16507066/) |
| Límite de materias activas simultáneas (autodidacta/trabajando) | Máximo $2\text{ a }3$ cursos activos a la vez | *(Práctica común de diseño curricular, sin fuente oficial)* |

### 5. Fórmulas
| Nombre | Expresión | Entradas (unidad) | Fuente | Casos de prueba |
| :--- | :--- | :--- | :--- | :--- |
| **Semanas Estimadas para Terminar ($S_{\text{ETA}}$)** | $$S_{\text{ETA}} = \frac{H_{\text{totales}} - H_{\text{completadas}}}{H_{\text{ritmo\_real}}}$$ | $H$ (`horas`), $H_{\text{ritmo\_real}}$ (`h/sem`) | *(Cálculo lineal de proyección)* | 1) Total $60\text{ h}$, hechas $20\text{ h}$, ritmo $5\text{ h/sem} \Rightarrow 8\text{ sem}$. 2) Total $40\text{ h}$, hechas $10\text{ h}$, ritmo $6\text{ h/sem} \Rightarrow 5\text{ sem}$. |
| **Intervalo de Repaso Espaciado ($I_n$)** | $$I_n = I_{n-1} \times EF \quad (I_1=1,\; I_2=6)$$ | $EF$ (Factor de facilidad, $1.3\text{--}2.5$) | Algoritmo SM-2, Wozniak; [SuperMemo, 1990](https://www.supermemo.com/en/blog/application-of-a-computer-to-improve-the-results-obtained-in-working-with-the-supermemo-method) | 1) $I_2=6\text{ d}$, $EF=2.5 \Rightarrow I_3=15\text{ d}$. 2) $I_3=15\text{ d}$, $EF=2.0 \Rightarrow I_4=30\text{ d}$. |

### 6. Bibliotecas propuestas
* `curriculos_universitarios.nexuslib`: temarios estructurados por créditos, prerrequisitos, horas estimadas y bibliografía abierta (MIT OCW, UNAM, Coursera/edX).

### 7. Relaciones con otros espacios
* **Con Metas y hábitos:** los cursos alimentan metas de mediano plazo y usan las franjas de mayor concentración.
* **Con Creativo y Trabajo:** habilidades recién aprobadas desbloquean proyectos o entregables.

### 8. Errores comunes
* **Acumular recursos sin terminarlos (síndrome del coleccionista):** *Solución:* limitar a 3 cursos activos y mover el resto a una "lista de espera".

### 9. Datos sensibles
* Calificaciones privadas, certificaciones con datos personales o licencias de software educativo.

### 10. Ideas extra
* **Integración directa con la futura App Escuela:** recibir webhooks/archivos JSON locales cada vez que se aprueba una unidad o examen.

---

## 8. Creativo y contenido

### 1. Datos
| Dato | Unidad | Nivel | Frecuencia | Origen |
| :--- | :--- | :--- | :--- | :--- |
| Obra / proyecto (tipo: música, animación, 3D, video) | Categoría + ID | Esencial | Por proyecto | Apps futuras / Usuario |
| Etapa actual y lista de etapas del pipeline | Etapa (`1..N`) | Esencial | Por avance | Apps futuras / Usuario |
| Evidencia de cierre de etapa | Ruta de archivo / versión | Esencial | Al cerrar etapa | Apps futuras / Usuario |
| Horas invertidas por etapa | `min` | Recomendado | Diaria | ActivityWatch |
| Banco de ideas (etiqueta, potencial, estado) | Texto + prioridad | Recomendado | Libre | IA (voz/chat) |
| Calendario de publicación y métricas externas | Fecha, vistas/alcance | Opcional | Semanal | Usuario / Meta Muse |

### 2. Métricas y vistas
* **[Top 1] Embudo de producción (Kanban por etapas):** cuántas obras están en idea, producción, revisión y publicadas.
* **[Top 2] Tiempo de ciclo (Lead Time) por tipo de obra:** horas promedio que toma terminar una canción, animación o personaje 3D.
* **[Top 3] Tasa de finalización:** obras terminadas frente a obras iniciadas en el trimestre.

### 3. Qué genera en la agenda
* **Bloques de producción profunda:** sesiones continuas de $90\text{ a }120\text{ min}$ (evitar fragmentos de $< 45\text{ min}$ en tareas de audio/3D) *(Práctica común creativa, sin fuente oficial)*.
* **Sesión de revisión / control de calidad:** bloque de $30\text{ min}$ al cambiar de etapa para validar entregables.

### 4. Reglas y condicionantes
| Regla | Valor | Fuente |
| :--- | :--- | :--- |
| Límite de trabajo en progreso (WIP Limit) | Máximo $2$ obras principales en producción simultánea | Principio Kanban (Ley de Little); [Anderson, 2010](https://kanban.university/) |
| Separación de fases (crear vs. editar) | No mezclar generación de ideas con corrección técnica en el mismo bloque | *(Práctica común de flujo creativo, sin fuente oficial)* |

### 5. Fórmulas
| Nombre | Expresión | Entradas (unidad) | Fuente | Casos de prueba |
| :--- | :--- | :--- | :--- | :--- |
| **Tasa de Finalización ($TF$)** | $$TF = \frac{O_{\text{terminadas}}}{O_{\text{iniciadas}}} \times 100$$ | Conteo de obras en el periodo | *(Métrica estándar de producción)* | 1) $3/4 \Rightarrow 75\%$. 2) $1/5 \Rightarrow 20\%$. |
| **Avance Ponderado de Obra ($AP$)** | $$AP = \sum_{i=1}^{k} w_i \cdot e_i$$ | $w_i$ (peso de etapa, $\sum w_i = 100\%$), $e_i \in \{0, 1\}$ | *(Cálculo de valor ganado simplificado)* | 1) Etapas con pesos $20\%, 40\%, 40\%$; terminadas 1 y 2 $\Rightarrow 60\%$. 2) Solo etapa 1 $\Rightarrow 20\%$. |

### 6. Bibliotecas propuestas
* `pipelines_creativos.nexuslib`: definiciones estándar de etapas, pesos porcentuales y criterios de aceptación para música, animación 2D/3D, modelado y video. Fuentes: prácticas estándar de estudios de producción (Blender Studio, AES).

### 7. Relaciones con otros espacios
* **Con Agenda semanal:** exige bloques largos sin interrupciones.
* **Con Finanzas:** costos de software, assets o distribución; ingresos por regalías o comisiones.

### 8. Errores comunes
* **Perfeccionismo infinito:** nunca dar por terminada una pieza. *Solución:* definir una evidencia objetiva de cierre por etapa y un presupuesto máximo de horas por obra.

### 9. Datos sensibles
* Obras inéditas, propiedad intelectual no registrada, archivos fuente originales y contratos de licencia.

### 10. Ideas extra
* **Telemetría automática desde tus futuras apps (música, 3D, animación):** al exportar un render o master, la app escribe un evento JSON en el buzón local de Nexus para cerrar la etapa automáticamente.

---

## 9. Hogar, vehículos y documentos

### 1. Datos
| Dato | Unidad | Nivel | Frecuencia | Origen |
| :--- | :--- | :--- | :--- | :--- |
| Inventario de bienes clave (vehículo, electrodomésticos) | ID, modelo, fecha compra | Esencial | Al adquirir | Usuario |
| Mantenimientos preventivos (frecuencia en días o km) | `días` o `km` | Esencial | Recurrente | Biblioteca / Manual |
| Documentos, pólizas y trámites (fecha de vencimiento) | `YYYY-MM-DD` | Esencial | Anual / plurianual | Usuario / OCR |
| Odómetro actual del vehículo | `km` | Recomendado | Mensual | Usuario (voz/foto) |
| Costo histórico de mantenimiento por bien | `MXN` | Recomendado | Por servicio | Finanzas |
| Garantías y manuales (archivo local) | PDF + SHA-256 | Opcional | Al adquirir | Bóveda local |

### 2. Métricas y vistas
* **[Top 1] Semáforo de vencimientos próximos (30 / 60 / 90 días):** licencias, verificación, seguro, pasaporte, INE.
* **[Top 2] Salud de mantenimiento:** porcentaje de mantenimientos al día vs. vencidos.
* **[Top 3] Costo anual de propiedad (TCO) por vehículo/hogar:** suma de servicios, seguros, refacciones y combustible.

### 3. Qué genera en la agenda
* **Revisión rápida de vehículo:** bloque de $15\text{ min}$ cada $30\text{ días}$ (presión de llantas, niveles de aceite/anticongelante, luces) *(Práctica recomendada por fabricantes automotrices)*.
* **Alertas escalonadas de trámites:** recordatorios automáticos a los $60, 30\text{ y }7\text{ días}$ antes del vencimiento de pólizas o documentos oficiales.
* **Mantenimiento del hogar:** tareas estacionales (ej. limpieza de filtros de aire acondicionado cada $90\text{ días}$).

### 4. Reglas y condicionantes
| Regla | Valor | Fuente |
| :--- | :--- | :--- |
| Revisión de presión de neumáticos | Al menos 1 vez al mes (en frío) | NHTSA; [Tire Safety Guidelines, 2023](https://www.nhtsa.gov/vehicle-safety/tires) |
| Cambio de aceite y servicio preventivo automotriz | Cada $5,000\text{--}10,000\text{ km}$ o $6\text{--}12\text{ meses}$ (lo que ocurra primero, según manual) | *(Estándar general de fabricantes automotrices; verificar manual específico)* |
| Vigencia de documentos oficiales en México (ej. INE, Pasaporte) | INE: $10\text{ años}$; Pasaporte: $3, 6\text{ o }10\text{ años}$ | [INE México](https://www.ine.mx/) / [SRE México, 2024](https://www.gob.mx/sre) |

### 5. Fórmulas
| Nombre | Expresión | Entradas (unidad) | Fuente | Casos de prueba |
| :--- | :--- | :--- | :--- | :--- |
| **Proyección de Próximo Servicio ($D_{\text{prox}}$)** | $$D_{\text{prox}} = \min\left(D_{\text{calendario}},\; \frac{\text{km}_{\text{meta}} - \text{km}_{\text{actual}}}{\text{km}_{\text{dia}}}\right)$$ | `días`, `km`, `km/día` | *(Cálculo determinista por criterio "lo que ocurra primero")* | 1) Faltan $90\text{ d}$ por fecha, $1000\text{ km}$ a $20\text{ km/d}$ ($50\text{ d}$) $\Rightarrow 50\text{ d}$. 2) Faltan $30\text{ d}$ por fecha, $2000\text{ km}$ a $20\text{ km/d}$ ($100\text{ d}$) $\Rightarrow 30\text{ d}$. |
| **Costo por Kilómetro ($C_{\text{km}}$)** | $$C_{\text{km}} = \frac{G_{\text{comb}} + G_{\text{mant}} + G_{\text{seguro}}}{\text{km}_{\text{periodo}}}$$ | `MXN`, `km` | *(Indicador estándar de costo operativo vehicular)* | 1) Gastos $24,000\text{ MXN}$ en $12,000\text{ km} \Rightarrow 2.00\text{ MXN/km}$. 2) Gastos $30,000\text{ MXN}$ en $10,000\text{ km} \Rightarrow 3.00\text{ MXN/km}$. |

### 6. Bibliotecas propuestas
* `mantenimientos_estandar.nexuslib`: frecuencias recomendadas para vehículos, hogar (plomería, clima, electricidad) y trámites oficiales en México. Fuentes: NHTSA, PROFECO, portales gubernamentales MX.

### 7. Relaciones con otros espacios
* **Con Finanzas:** proyecta pagos anuales (seguro, tenencia, verificación) como apartados quincenales.
* **Con Agenda semanal:** inserta citas de taller o trámites en horario hábil.

### 8. Errores comunes
* **Avisar el mismo día que vence un documento:** *Solución:* alertas escalonadas desde 60 días antes.

### 9. Datos sensibles
* Copias digitales de INE, pasaporte, CURP, escrituras, pólizas con domicilio exacto y placas/VIN del vehículo.

### 10. Ideas extra
* **Ficha de emergencia local:** resumen imprimible con números de póliza y teléfonos de aseguradora disponible sin internet.

---

## 10. Trabajo

### 1. Datos
| Dato | Unidad | Nivel | Frecuencia | Origen |
| :--- | :--- | :--- | :--- | :--- |
| Entregable / tarea (cliente/proyecto, fecha límite, horas estimadas) | `YYYY-MM-DD`, `h`, prioridad | Esencial | Diaria / semanal | Usuario / Correo (Gemini) |
| Horario laboral fijo | `HH:MM` | Esencial | Semanal | Usuario |
| Horas reales trabajadas | `min` | Esencial | Diaria | ActivityWatch / IA |
| Pipeline de oportunidades / clientes (estado, monto estimado) | Estado, `MXN` | Recomendado | Semanal | Usuario |
| Tarifa efectiva por hora | `MXN/h` | Opcional | Mensual | Calculado con Finanzas |

### 2. Métricas y vistas
* **[Top 1] Cumplimiento de entregables a tiempo ($\%$ On-Time Delivery):** porcentaje de entregas antes de la fecha límite.
* **[Top 2] Horas trabajadas vs. Límite saludable:** alerta si se superan las $48\text{ h/semana}$.
* **[Top 3] Tarifa efectiva real ($\text{Ingreso / Horas reales}$):** detecta proyectos o clientes poco rentables.

### 3. Qué genera en la agenda
* **Bloques de trabajo profundo:** $2\text{ a }3$ bloques diarios de $60\text{--}90\text{ min}$ para entregables prioritarios antes de abrir correo/mensajes.
* **Bloque administrativo / seguimiento:** $30\text{ min}$ semanales para revisar oportunidades, facturas y correos pendientes.

### 4. Reglas y condicionantes
| Regla | Valor | Fuente |
| :--- | :--- | :--- |
| Jornada laboral máxima legal (México) | Diurna $8\text{ h/día}$ ($48\text{ h/sem}$); nocturna $7\text{ h/día}$; mixta $7.5\text{ h/día}$ | Ley Federal del Trabajo (Art. 61 y 69); [Cámara de Diputados MX, 2024](https://www.diputados.gob.mx/LeyesBiblio/pdf/LFT.pdf) |
| Riesgo de agotamiento y enfermedad cardiovascular por exceso laboral | Trabajar $\ge 55\text{ h/semana}$ incrementa significativamente el riesgo de ACV y cardiopatía | OMS / OIT; [Environment International, 2021](https://www.who.int/es/news/item/17-05-2021-long-working-hours-increasing-deaths-from-heart-disease-and-stroke-who-ilo) |

### 5. Fórmulas
| Nombre | Expresión | Entradas (unidad) | Fuente | Casos de prueba |
| :--- | :--- | :--- | :--- | :--- |
| **Tarifa Efectiva Real ($TER$)** | $$TER = \frac{I_{\text{proyecto}}}{H_{\text{reales}}}$$ | $I$ (`MXN`), $H_{\text{reales}}$ (`h`) | *(Métrica estándar de rentabilidad profesional)* | 1) $I=15,000\text{ MXN}$, $H=30\text{ h} \Rightarrow 500\text{ MXN/h}$. 2) $I=15,000\text{ MXN}$, $H=60\text{ h} \Rightarrow 250\text{ MXN/h}$. |
| **Tasa de Entrega a Tiempo ($OTD$)** | $$OTD = \frac{E_{\text{a\_tiempo}}}{E_{\text{totales}}} \times 100$$ | Conteo de entregables | *(KPI estándar de gestión de proyectos)* | 1) $9/10 \Rightarrow 90\%$. 2) $6/8 \Rightarrow 75\%$. |

### 6. Bibliotecas propuestas
* `plantillas_entregables.nexuslib`: listas de verificación (checklists) estándar para cotizaciones, cierres de proyecto y entregas a clientes. Fuentes: prácticas estándar de gestión de proyectos (PMI).

### 7. Relaciones con otros espacios
* **Con Finanzas:** proyecta ingresos por cobro de entregables.
* **Con Salud mental:** el exceso de horas ($\ge 50\text{ h/sem}$) dispara alertas preventivas de desgaste.

### 8. Errores comunes
* **Subestimar tareas repetitivas:** *Solución:* usar el multiplicador $K_t$ de ActivityWatch para corregir estimaciones automáticamente.

### 9. Datos sensibles
* Contratos de confidencialidad (NDA), datos privados de clientes, salarios y cotizaciones comerciales.

### 10. Ideas extra
* **Protector de fin de jornada:** bloquea la asignación automática de tareas laborales fuera del horario definido salvo aprobación explícita.

---

## 11. Vida, relaciones y ocio

### 1. Datos
| Dato | Unidad | Nivel | Frecuencia | Origen |
| :--- | :--- | :--- | :--- | :--- |
| Personas clave (círculo, frecuencia deseada de contacto) | `días` entre contactos | Esencial | Al registrar | Usuario |
| Fecha del último contacto | `YYYY-MM-DD` | Esencial | Por interacción | IA (voz) / Calendario |
| Fechas importantes (cumpleaños, aniversarios) | `MM-DD` | Esencial | Anual | Usuario / Contactos |
| Tiempo semanal de ocio genuino (sin culpa) | `min/semana` | Recomendado | Semanal | Agenda / Realidad |
| Ideas de salidas, viajes o regalos | Texto + costo estimado | Opcional | Libre | IA (voz) |

### 2. Métricas y vistas
* **[Top 1] Semáforo de vínculos:** personas cuyo tiempo sin contacto supera su frecuencia deseada.
* **[Top 2] Horas de ocio y descanso real:** tiempo semanal dedicado a disfrute sin pantallas productivas.
* **[Top 3] Próximas fechas importantes (30 días):** cumpleaños y aniversarios con presupuesto de regalo si aplica.

### 3. Qué genera en la agenda
* **Recordatorios de contacto:** sugiere $1\text{ a }2$ acciones breves ($15\text{ min}$, llamada o mensaje) por semana para personas en semáforo amarillo/rojo.
* **Bloque protegido de ocio:** reserva mínimo $3\text{ a }5\text{ h/semana}$ de tiempo libre no productivo *(Práctica común de bienestar, sin fuente oficial)*.
* **Alertas de fechas importantes:** aviso $14\text{ días}$ antes (para planear/comprar) y el mismo día.

### 4. Reglas y condicionantes
| Regla | Valor | Fuente |
| :--- | :--- | :--- |
| Impacto del aislamiento social en la salud | La desconexión social sostenida es un factor de riesgo comparable a otros determinantes mayores de salud | OMS; [Commission on Social Connection, 2023](https://www.who.int/groups/commission-on-social-connection) |
| Tiempo óptimo de ocio discrecional diario | Rango de mayor bienestar subjetivo estimado entre $2\text{ y }5\text{ horas/día}$ (incluyendo fines de semana) | Sharif, Mogilner & Hershfield; [JPSP, 2021](https://pubmed.ncbi.nlm.nih.gov/34498892/) |

### 5. Fórmulas
| Nombre | Expresión | Entradas (unidad) | Fuente | Casos de prueba |
| :--- | :--- | :--- | :--- | :--- |
| **Índice de Frescura de Contacto ($IFC$)** | $$IFC = \frac{D_{\text{transcurridos}}}{F_{\text{deseada}}}$$ | `días` (si $IFC > 1.0$, requiere contacto) | *(Regla determinista de CRM personal)* | 1) $20\text{ d}$ sin hablar, meta $14\text{ d} \Rightarrow IFC=1.43$ (alerta). 2) $5\text{ d}$ sin hablar, meta $30\text{ d} \Rightarrow IFC=0.17$ (ok). |
| **Proporción de Ocio Semanal ($PO$)** | $$PO = \frac{H_{\text{ocio}}}{H_{\text{despierto}}} \times 100$$ | `horas` (en 7 días) | *(Indicador de balance vida-trabajo)* | 1) $14\text{ h}$ ocio de $112\text{ h}$ despierto $\Rightarrow 12.5\%$. 2) $2\text{ h}$ de $112\text{ h} \Rightarrow 1.79\%$ (alerta). |

### 6. Bibliotecas propuestas
* `ideas_ocio_local.nexuslib`: actividades de bajo costo, salidas locales, juegos o pasatiempos clasificados por duración y nivel de energía.

### 7. Relaciones con otros espacios
* **Con Finanzas:** presupuesta salidas, regalos y viajes.
* **Con Salud mental:** el contacto social positivo y el ocio reducen el estrés sostenido.

### 8. Errores comunes
* **Tratar amistades como tareas frías:** *Solución:* Nexus solo recuerda "hace 3 semanas que no hablas con X", nunca automatiza mensajes falsos.

### 9. Datos sensibles
* Nombres completos, teléfonos, domicilios de terceros y notas personales sobre relaciones.

### 10. Ideas extra
* **Modo "Viaje":** pausa hábitos domésticos y rutinas de gimnasio estándar, activando rutinas ligeras y presupuesto de viaje.

---

## 12. Espacio Adicional Propuesto: Seguridad, Contingencias y Patrimonio Digital

> **Por qué hace falta:** Al ser un sistema local-first en Kubuntu que concentra finanzas, salud, CFDI y proyectos creativos propios, la pérdida de disco, el robo del equipo o un fallo de sincronización representan un riesgo crítico que ningún otro espacio cubre.

### 1. Datos
| Dato | Unidad | Nivel | Frecuencia | Origen |
| :--- | :--- | :--- | :--- | :--- |
| Fecha y hash del último respaldo cifrado (regla 3-2-1) | `YYYY-MM-DD`, SHA-256 | Esencial | Semanal / mensual | Script local / Usuario |
| Estado de salud del almacenamiento (SMART / espacio libre) | `%` libre, estado SMART | Esencial | Semanal | Sistema (Kubuntu) |
| Inventario de cuentas críticas y estado de 2FA | Booleano (`2FA activo`) | Recomendado | Semestral | Usuario |
| Protocolo de emergencia (contactos, llaves de recuperación) | Ubicación física | Recomendado | Anual | Usuario (solo local) |
| Integridad de la base de datos SQLite (`PRAGMA integrity_check`) | `ok` / `error` | Esencial | Semanal | Motor Nexus |

### 2. Métricas y vistas
* **[Top 1] Días desde el último respaldo offline verificado:** alerta roja si supera $14\text{ días}$.
* **[Top 2] Estado de salud del sistema (SQLite + Disco + rclone):** semáforo único en el dashboard.
* **[Top 3] Cobertura de seguridad de cuentas críticas ($\%$ con 2FA y gestor de contraseñas).**

### 3. Qué genera en la agenda
* **Respaldo frío en disco externo:** recordatorio de $15\text{ min}$ cada $14\text{ o }30\text{ días}$ para conectar el disco externo y verificar el respaldo cifrado.
* **Auditoría semestral de seguridad:** bloque de $30\text{ min}$ cada 6 meses (rotación de tokens, prueba de restauración de backup).

### 4. Reglas y condicionantes
| Regla | Valor | Fuente |
| :--- | :--- | :--- |
| Estrategia de respaldo 3-2-1 | $3$ copias de datos, en $2$ medios distintos, $1$ copia fuera de sitio (cifrada) | CISA (US-CERT); [Data Backup Options, 2023](https://www.cisa.gov/) |
| Cifrado de respaldos antes de salir de local | AES-256-GCM o equivalente autenticado | NIST; [SP 800-38D](https://csrc.nist.gov/pubs/sp/800/38/d/final) |

### 5. Fórmulas
| Nombre | Expresión | Entradas (unidad) | Fuente | Casos de prueba |
| :--- | :--- | :--- | :--- | :--- |
| **Índice de Riesgo de Pérdida ($IRP$)** | $$IRP = \frac{D_{\text{sin\_backup}}}{D_{\text{max\_permitido}}}$$ | `días` ($IRP \ge 1.0 \Rightarrow$ alerta) | *(Métrica operativa de RPO)* | 1) $21\text{ d}$ sin backup, límite $14\text{ d} \Rightarrow 1.5$ (alerta). 2) $5\text{ d}$ sin backup, límite $14\text{ d} \Rightarrow 0.36$ (ok). |
| **Disponibilidad de Espacio ($DE$)** | $$DE = \frac{GB_{\text{libres}}}{GB_{\text{totales}}} \times 100$$ | `GB` (alerta si $< 15\%$) | *(Buena práctica de sistemas Linux/SSD)* | 1) $100\text{ GB} / 500\text{ GB} \Rightarrow 20\%$ (ok). 2) $40\text{ GB} / 500\text{ GB} \Rightarrow 8\%$ (alerta). |

### 6. Bibliotecas propuestas
* `checklists_seguridad_linux.nexuslib`: guías de verificación de backups, restauración de SQLite y buenas prácticas en Kubuntu. Fuentes: CISA, NIST, documentación de SQLite.

### 7. Relaciones con otros espacios
* **Con todos los espacios:** protege la base de datos SQLite, la bóveda de tickets/CFDI y los archivos fuente de Creativo.

### 8. Errores comunes
* **Hacer backups y nunca probar restaurarlos:** *Solución:* agendar prueba semestral de restauración en carpeta temporal.

### 9. Datos sensibles
* Llaves de cifrado, tokens de `rclone`, códigos de recuperación 2FA y rutas de bóvedas.

### 10. Ideas extra
* **Verificación automática al cerrar:** ejecutar `PRAGMA quick_check` antes de sellar el respaldo semanal.

---

# Ejes Transversales de Nexus Lunar

## A. Preferencias personales (Escala y uso determinista sin rigidez)
Se recomienda una **escala de 5 niveles con peso numérico** aplicable a alimentos, ejercicios, horarios y actividades:

| Nivel | Etiqueta | Peso en el motor | Comportamiento determinista |
| :---: | :--- | :---: | :--- |
| **+2** | **Favorita** | $\times 1.5$ | Priorizada en selección, con tope de repetición (ej. máximo 2–3 veces/semana) para evitar hartazgo. |
| **0** | **Neutral** | $\times 1.0$ | Selección estándar según costo, nutrición o eficiencia. |
| **-1** | **Mejor evitar** | $\times 0.3$ | Solo se elige si no hay alternativa mejor en costo/tiempo o para variedad ocasional (máx. 1 vez cada 2 semanas). |
| **-2** | **Me desagrada mucho** | $\times 0.0$ (suave) | Excluida de borradores automáticos; solo aparece si el usuario la pide explícitamente. |
| **-99** | **Nunca (Alergia / Intolerancia / Lesión)** | **Bloqueo duro** | Prohibición absoluta en motor, recetas y sustituciones. Requiere confirmación explícita del usuario para removerse. |

* **Cómo evitar rigidez:** las preferencias de nivel `-1` y `-2` detectadas por inferencia pasan por `inference-policy.js` (pueden expirar o re-evaluarse cada 6 meses), mientras que `-99` es una restricción dura de seguridad.

## B. Planes de distinto alcance (sin repetir información)
1. **Plan Mensual (Estrategia y Calendario):**
   * *Contiene:* 2–3 objetivos del mes, fechas inamovibles (citas, trámites, cumpleaños), presupuesto marco y metas de carga (semanas normales vs. descarga).
   * *No contiene:* horarios diarios ni listas de tareas pequeñas.
2. **Plan Quincenal (Flujo Financiero y Operativo, atado a días de pago):**
   * *Contiene:* ingresos de la quincena, apartados de pagos fijos/anuales, techo presupuestal de despensa y ocio, y revisión de compromisos de los próximos 15 días.
   * *No contiene:* menús día por día.
3. **Plan Semanal (Asignación Determinista Sellada, domingo a sábado):**
   * *Contiene:* bloques concretos de tiempo por espacio, menú de comidas, lista de compras con costo estimado y sesiones de entrenamiento/estudio. Se sella con SHA-256.
4. **Plan Diario (Ejecución Táctica):**
   * *Contiene:* únicamente los bloques de hoy (Plan Sellado + `day_adjustments`), recordatorios puntuales y la versión mínima viable si el usuario amaneció con baja energía.

## C. Lo real contra lo planeado (Cierre nocturno sin fricción)
Para evitar que registrar se vuelva pesado, el cierre nocturno debe durar **menos de 2 minutos** y operar por **excepción** (se asume que lo planeado ocurrió, salvo lo que el usuario marque diferente):
1. *"¿Qué bloques de hoy se hicieron distinto o no se hicieron?"* (la IA captura solo las desviaciones y las mapea a `reality_entries`).
2. *"¿Por qué ocurrió la diferencia?"* (catálogo corto de causas: `duró más`, `imprevisto externo`, `baja energía`, `decisión propia`).
3. *"¿Cómo cierras hoy en 3 números (1–5): ánimo, estrés, energía?"* (y si hubo algún gasto o comida fuera del plan).

## D. Seguimiento de proyectos por etapas (Ecosistema de apps futuras)
| Tipo de proyecto | Etapas típicas | Evidencia objetiva de cierre de etapa |
| :--- | :--- | :--- |
| **Canción** | 1. Idea/Demo $\rightarrow$ 2. Composición/Arreglo $\rightarrow$ 3. Grabación $\rightarrow$ 4. Mezcla $\rightarrow$ 5. Masterización $\rightarrow$ 6. Publicación | Archivo exportado por etapa (`demo.wav`, stems completos, `mix_vFinal.wav`, `master_LUFS.wav`, enlace publicado). |
| **Animación** | 1. Guion $\rightarrow$ 2. Storyboard/Animatic $\rightarrow$ 3. Layout/Blocking $\rightarrow$ 4. Animación/Splining $\rightarrow$ 5. Iluminación/Render $\rightarrow$ 6. Composición/Audio | Guion aprobado (`.md`/`.pdf`), video `animatic.mp4`, secuencia renderizada sin errores, video final exportado. |
| **Personaje 3D** | 1. Concepto/Referencias $\rightarrow$ 2. Esculpido/Bloqueo $\rightarrow$ 3. Retopología/UVs $\rightarrow$ 4. Texturizado $\rightarrow$ 5. Rigging/Pesos $\rightarrow$ 6. Pruebas de pose/Motor | Malla limpia (conteo de polígonos objetivo), mapas PBR exportados, rig validado con poses extremas sin deformación rota. |
| **Curso** | 1. Planificación $\rightarrow$ 2. Unidades en curso ($1..N$) $\rightarrow$ 3. Proyecto/Examen final $\rightarrow$ 4. Cierre/Repaso | Cada unidad aprobada con nota $\ge 80\%$ o práctica entregada; certificado o proyecto final en repositorio. |
| **Carrera universitaria** | 1. Mapa curricular $\rightarrow$ 2. Semestres/Cuatrimestres $\rightarrow$ 3. Créditos optativos/Prácticas $\rightarrow$ 4. Titulación | Historial académico actualizado (créditos aprobados / totales) y liberación de requisitos de titulación. |

---

# Top 10 Mejoras Priorizadas de Mayor Valor en Todo Nexus Lunar

1. **Unificar persistencia de Sueño y Comidas (eliminar doble fuente de verdad):** migrar las vistas web hacia `daily_checkins` y `reality_entries` para que la UI y el buzón de IA escriban en las mismas tablas.
2. **Implementar el Puente Asíncrono (Google Drive + ETL + Allowlist):** conectar `00_Planes_Vigentes/` (con `catalogo_alimentos_min.json`) y los buzones de entrada con validación JSON Schema y cuarentena.
3. **Flujo Financiero en 2 Tiempos (Tasker + OCR + CFDI local):** captura pasiva de gastos bancarios conciliados automáticamente por monto exacto ($\pm 24\text{ h}$) contra tickets y facturas locales.
4. **Cascada Temporal Completa (Mensual $\rightarrow$ Quincenal $\rightarrow$ Semanal):** integrar el marco quincenal de nómina directamente con `week-builder.js` para calcular techos semanales de compras.
5. **Integración pasiva con ActivityWatch (`localhost:5600`):** calibrar automáticamente el multiplicador de duración $K_t$ y llenar `reality_entries` sin captura manual.
6. **Motor de Preferencias de 5 Niveles con Bloqueo Duro (`-99`):** proteger alergias/lesiones y dar flexibilidad controlada a los gustos en Nutrición y Salud física.
7. **Cierre Nocturno por Excepción (< 2 minutos):** reducir drásticamente la fricción diaria registrando solo desviaciones y 3 indicadores numéricos.
8. **Regulación Automática de Carga por Salud Mental y Sueño:** conectar deuda de sueño e `ICE` con `load_factor` para bajar intensidad de entrenamiento y proteger la agenda antes del agotamiento.
9. **Espacio de Seguridad, Contingencias y Respaldo 3-2-1:** monitoreo de `PRAGMA integrity_check`, espacio en disco y recordatorios de respaldo cifrado en frío.
10. **Contrato de Eventos por Etapas para Apps Futuras:** definir desde ahora el esquema JSON estándar para que las futuras apps de música, animación, 3D y escuela reporten avances de etapa directamente a Nexus.