# VISION.md — Nexus Lunar

**Documento base de dirección del producto.**
Escrito desde cero a partir de lo que hoy quiero que sea Nexus Lunar. Sustituye a la documentación inicial como guía de orientación. Esa documentación queda solo como archivo histórico.

Actualizado el 2026-12-09 con las decisiones de la primera auditoría. El plan técnico detallado está en `docs/auditoria/AUDITORIAFINAL02_2026-12-09_reorientacion.md`.

---

## 1. En una frase

Nexus Lunar es mi asistente personal: recuerda por mí, piensa por mí lo que hoy me cuesta investigar y calcular, y cada semana me entrega un borrador de agenda que yo acepto o ajusto.

## 2. Por qué existe

- **Olvido casi todo.** Compromisos, datos, decisiones, lo que ya intenté y lo que funcionó.
- **Gasto mucha energía mental decidiendo y organizando.** Cada semana tengo que investigar qué comer, qué ejercicio hacer para bajar de peso, cuánto tiempo darle a cada proyecto o al aprendizaje, cuánto me falta para terminar una canción o una carrera.
- **Quiero delegar ese trabajo.** No quiero administrar un sistema. Quiero que el sistema me administre a mí, con mi permiso.
- **Quiero que vea lo que yo no veo.** Por estar pensando en otras cosas, se me pasan áreas de mi vida. Un verdadero asistente las detecta sin que yo se lo pida.

Nexus nació como la migración de mi "segundo cerebro" de Notion a una app propia. Hoy la meta es más grande: un asistente que organiza mi vida a partir de mis metas y mis condiciones reales.

## 3. El producto central: la agenda semanal

### El ciclo (semana de domingo a sábado)

- **Sábado por la noche:** Nexus prepara el borrador de la semana siguiente. Lo reviso conversando con el asistente (forma preferida) o directamente en pantalla, lo ajusto y lo apruebo. Queda listo antes de dormir.
- **Domingo:** mi último día de descanso y mi día de preparación: compras, cocinar y organizar la semana.
- **Cada mañana:** resumen matutino con el plan del día, ya ajustado si hubo cambios.
- **Cada noche, antes de dormir:** sesión nocturna. Le cuento a Nexus qué se logró, qué no y por qué. Con eso se construye la agenda real.

### Qué hace el borrador

1. **Parte de lo fijo:** trabajo (por ejemplo, lunes a viernes de 7:00 a 16:00), sueño (23:00 a 6:00, tratado también como hábito a cumplir), compromisos y fechas importantes.
2. **Llena todo el tiempo restante con intención:** metas, objetivos, proyectos, tareas, aprendizaje, lectura, ejercicio y alimentación, y también descanso, desconexión y relajación como bloques reales. Toma cada cosa de su apartado.
3. **Entrelaza las áreas:** el ejercicio y la comida se complementan según mis metas. Ejemplo: mantenerme en 75 kg y ganar masa muscular → cada día una rutina para un grupo muscular distinto y una alimentación acorde, sin que choquen. Para eso usa bibliotecas de conocimiento.
4. **Incluye acciones de otras áreas en su día:** pagos ("el martes vence X"), ahorro ("según tu meta de ahorro, deposita $X en CETES el lunes 15") y fechas importantes.
5. **Se adapta a mi estado:** si detecta cansancio, mal sueño la semana anterior, rutinas no cumplidas, mala alimentación, ánimo bajo o una semana pesada de trabajo o de fechas, propone una **semana de alivio** y explica por qué.
6. **Aprende** de la diferencia entre lo planeado y lo ocurrido: cuánto tardo de verdad, qué horarios no me funcionan, qué suelo no cumplir.

### Lo que entrega, por separado

- La agenda semanal por día y hora.
- El menú de la semana: desayuno, colación, comida, colación y cena.
- La lista de compras para el domingo.
- Las fechas importantes, los pagos y los movimientos de ahorro de la semana.
- La rutina de ejercicio de la semana.

### Tres capas de agenda

- **Plan aprobado:** el que aprobé el sábado. No cambia nunca.
- **Plan del día:** el aprobado más los ajustes de la semana (pedidos por mí o inferidos por Nexus).
- **Agenda real:** lo que realmente pasó, construida con las sesiones nocturnas.

**Ajustes a mitad de semana.** Ejemplo: Nexus infiere que mañana conviene cambiar pierna por brazos porque me duele la rodilla.
1. Lo menciona en la sesión nocturna del día anterior.
2. El resumen matutino lo muestra ya aplicado al plan del día.
3. Esa noche confirmo si ocurrió.
4. Queda en la agenda real, nunca en el plan aprobado.

**Prueba de éxito:** una semana completa en la que no tuve que investigar ni calcular nada para armar mi agenda, solo revisar y aprobar.

## 4. Lo que Nexus debe saber hacer (capacidades)

Ordenadas por importancia para llegar a la agenda semanal:

1. **Recordar:** guardar y recuperar información personal, decisiones e historial sin que yo tenga que buscarla.
2. **Metas → proyectos → tareas:** saber hacia dónde voy y qué pasos faltan.
3. **Agenda y compromisos:** lo fijo, lo flexible y los conflictos.
4. **Estimar:** cuánto tiempo requiere algo y cuánto falta para terminarlo, usando datos reales cuando existan.
5. **Generar el borrador semanal** respetando mis restricciones y prioridades, y llenando todo el tiempo con intención.
6. **Registrar la realidad:** en la sesión nocturna (conversando o directo): qué se hizo, qué se movió, qué no se hizo y por qué.
7. **Áreas de vida:** alimentación, ejercicio, salud, finanzas, aprendizaje y proyectos creativos, para que el borrador incluya lo que hoy investigo a mano.
8. **Bienestar y energía:** sueño, estado de ánimo y cansancio, para ajustar la carga de la semana siguiente.
9. **Bibliotecas de conocimiento:** información en doble formato: estructurada para que la inteligencia determinista pueda sumar, restar y comparar, y legible como guía para mí.
10. **Asistencia con IA:** conversar, interpretar lo que le digo, registrarlo, inferir lo que no le dije y traducir a lenguaje humano lo que calcula la inteligencia determinista. Siempre como apoyo, no como requisito.

## 5. Visión de ecosistema (largo plazo)

Cada área de vida tendrá su propio módulo o aplicación especializada que alimente a Nexus automáticamente:

| Área | Ejemplos de fuentes |
|---|---|
| Salud física | wearables, báscula, presión arterial, ejercicio |
| Salud mental y descanso | sueño, hábitos, estado de ánimo |
| Finanzas | tarjetas de crédito, gastos, pagos, presupuesto |
| Alimentación | recetas, nutrientes, inventario, compras |
| Aprendizaje | cursos y carreras ligados a metas |
| Proyectos y contenido | música, animación, redes sociales (Efecto Luna Music, Efecto Luna Animation, Werewolf Academy) |

Nexus es el **centro que relaciona todo** y lo convierte en propuestas para mi agenda. Cada app maneja sus propios datos.

**Las apps del ecosistema no se construyen todavía, pero Nexus debe quedar listo para recibirlas** (contratos de entrada, MCP, API y sincronización). Cuando Nexus esté terminado, se construye cada una.

## 6. Principios

**Confirmados por mí:**

- **Yo decido sobre el plan.** La agenda semanal solo se sella con mi aprobación. Ahí veo todo junto, incluido lo que Nexus infirió, y lo acepto o lo cambio.
- **Lo que le pido, se hace.** Si le digo al asistente que registre o agregue algo, lo hace directo, sin pedirme aprobación otra vez. No tiene sentido confirmar mis propias peticiones.
- **Lo que Nexus infiere, también se aplica, pero marcado.** Si Nexus deduce algo que no le dije, lo registra como **inferido** en la bitácora. En la revisión nocturna puedo filtrar lo inferido y dejarlo, cambiarlo o deshacerlo. Nexus aprende qué inferencias suelo conservar y cuáles corrijo.
- **Cero fricción y todo reversible.** No hay confirmaciones en el uso diario. Todo queda en la bitácora con opción de deshacer; lo que se borra va a una papelera. Nexus nunca ejecuta pagos, inversiones ni publicaciones: solo me los recuerda en la agenda.
- **La purga es solo mía.** Borrar todos los datos es un acceso exclusivo del usuario, desconectado del modelo de IA y de la inteligencia determinista.
- **Baja fricción.** Registrar y consultar debe ser rápido. Si mantener Nexus cuesta más esfuerzo del que ahorra, falló.
- **Borrador, no imposición.** El plan se adapta a mis condiciones, no al revés.
- **Local-first:** mis datos personales viven en mi equipo.
- **Lo esencial funciona sin IA y sin Internet:** agenda, registros, memoria, borrador, resumen matutino y sesión nocturna (como formulario).
- **Distinguir lo que pasó de lo que se planeó, se supuso o se infirió.**
- **El plan aprobado de la semana se conserva tal cual;** los cambios se registran aparte.
- **No registrar algo no significa que no ocurrió.**

## 7. Experiencia y estilo

- Debe sentirse como un **asistente**, no como un panel administrativo ni una base de datos.
- La revisión del borrador y la sesión nocturna son preferentemente **conversaciones** con el asistente, con opción de hacerlo directo en pantalla.
- Estilo premium, sobrio, moderno y futurista. Nocturno y oscuro, con acentos violeta y morado, sin rosa ni magenta dominante.
- Escritorio en Kubuntu como experiencia principal. Hoy es una interfaz web; más adelante tendrá interfaz propia. Celular (Android) como complemento futuro para consultar la agenda, capturar rápido y recibir recordatorios.

## 8. Fuera de alcance por ahora

- Construir las apps del ecosistema (Nexus solo queda listo para recibirlas).
- Integraciones reales con wearables, bancos o redes sociales.
- La app de Android (la API de sincronización sí se mantiene preparada).
- **Usar mis datos personales reales.** Hasta que Nexus esté completo, todo se prueba con una persona ficticia con al menos 4 semanas de historial. Después cargaré toda la información posible: entre menos dependa de mi memoria o de mis decisiones, mejor.

## 9. Glosario

- **Inteligencia determinista:** el código con reglas que calcula y arma la agenda, el resumen matutino y los ajustes. Con los mismos datos da siempre el mismo resultado y funciona sin IA.
- **Modelo de IA:** el modelo de lenguaje (Ollama). Conversa, interpreta lo que digo, lo registra, infiere lo que no dije y traduce a lenguaje humano lo que calcula la inteligencia determinista. Nunca arma el plan por su cuenta.
- **Plan aprobado / plan del día / agenda real:** las tres capas de la sección 3.
- **Inferido:** algo que Nexus registró o ajustó sin que yo lo pidiera explícitamente. Siempre queda marcado.
- **Bitácora:** el registro de todo lo que cambió, quién lo originó (yo directo, mi petición, inferido o la inteligencia determinista) y cómo deshacerlo.

## 10. Decisiones tomadas y orden de construcción

**Decisiones (auditoría del 2026-12-09):**

- **Flujo mínimo:** sábado por la noche borrador → revisión conversacional → aprobación; cada mañana resumen; cada noche sesión de lo real.
- **Datos:** mientras se construye, persona ficticia. Mi base real se respalda y se guarda aparte, sin borrarla.
- **Lo construido:** se conserva el flujo del Sábado como experiencia y la base técnica (seguridad, respaldos, auditoría). El núcleo de planificación se reescribe tomando lo mejor de los dos planificadores actuales. Los espacios se personalizan. El ecosistema y el router de modelos se mantienen.
- **Respaldos:** automático diario y recordatorio para copiarlos a un USB u otro disco.

**Orden de construcción:**

0. Preparación: respaldo y aislamiento de mi base real, respaldo diario, purga aislada, orden de `docs/`.
1. Agenda semanal completa (todas las áreas, comidas, compras, pagos, ahorro, alivio, aprendizaje), revisión conversacional, resumen matutino y sesión nocturna, con datos ficticios.
2. Personalizar los espacios de vida para que alimenten la agenda; RAG de las bibliotecas.
3. Cargar mis datos reales.
4. Apps del ecosistema, una por una.
