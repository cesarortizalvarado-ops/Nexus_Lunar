# VISION.md — Nexus Lunar

**Documento base de dirección del producto.**
Escrito desde cero a partir de lo que hoy quiero que sea Nexus Lunar. Sustituye a la documentación inicial, que ya se retiró del repositorio (queda en el historial de Git).

Actualizado el 2026-12-11. Lo que Nexus hace hoy está en `docs/NEXUS.md` y cómo está hecho en `docs/ARQUITECTURA.md`. Lo pendiente está en `docs/temporal/PENDIENTES.md`.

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
   - **Salud general:** peso, estatura y edad, y espacios opcionales para seguimientos que requieren medición (presión arterial, glucosa, triglicéridos, exámenes). Si no los registro, Nexus funciona igual.
   - **Salud mental:** sueño, emociones y ánimo, desde mi propio criterio.
   - **Condicionantes:** reglas y fórmulas que protegen el plan. Ejemplo: si pido bajar de 90 a 85 kg, no bajar más de lo recomendado por semana; calcular el IMC.
8. **Bienestar y energía:** sueño, estado de ánimo y cansancio, para ajustar la carga de la semana siguiente.
9. **Bibliotecas de conocimiento:** información en doble formato: estructurada para que la inteligencia determinista pueda sumar, restar y comparar, y legible como guía para mí (texto, imágenes, videos, audios).
   - Cada pieza puede llevar **mi preferencia**: preferida, neutral o mejor evitar. Nexus prioriza lo preferido, pero no descarta lo demás: si hace falta (por ejemplo, para recuperar energía), puede recomendar algo marcado como "mejor evitar" y explicar por qué.
   - Cada biblioteca lleva una etiqueta (ficticia, en construcción, datos propios, verificada) que avisa, pero nunca bloquea.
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

**Apps de contenido y aprendizaje planeadas:** Nexus Lunar Music (crear música), Nexus Lunar Animación, Nexus Lunar Motion (movimiento y personajes 3D) y una Escuela con temarios de nivel universitario hasta doctorado (contaduría, finanzas, derecho, energía sustentable, música y producción, programación, carpintería, electricidad, entre otras).

**Cómo se comunican:** cada app tiene un **contrato de intercambio** con Nexus.
- La app avisa a Nexus cuando empieza un proyecto o un estudio y cada vez que avanza una etapa (por ejemplo, una canción: letra → musicalidad → bocetos → borrador → ediciones → producción → final). Así mis metas y proyectos avanzan solos.
- Nexus también puede pedirle trabajo a una app. Ejemplo: le digo a mi asistente "se me ocurrió una canción sobre el amor propio"; el asistente deja la idea en la carpeta de la app; Nexus crea el proyecto "Amor propio" y le pide a Music un borrador; cuando está listo, Nexus marca el avance y me lo informa en la sesión nocturna; yo decido si sigo con ese borrador o creo uno propio.
- Las apps serán agénticas (MCP), manejadas por IA.

**Nexus custodia la información.** Las IAs externas (Gemini Tasks, Meta Muse u otras) son el extremo conectado a Internet: capturan (fotos de tickets, notas, ideas), traen información externa (clima, salud, mapas) y me avisan. Todo entra a Nexus por contratos que Nexus valida, y Nexus decide qué sale.

**Las apps del ecosistema no se construyen todavía, pero Nexus debe quedar listo para recibirlas** (contratos de entrada, MCP, API y puente por carpetas). Cuando Nexus esté terminado, se construye cada una.

## 6. Principios

**Confirmados por mí:**

- **Yo decido sobre el plan.** La agenda semanal se sella con mi aprobación (en pantalla, o la IA local cuando se lo pido, sin frase). Ahí veo todo junto, incluido lo que Nexus infirió, y lo acepto o lo cambio. Si el sábado a las 23:00 no la he aprobado, Nexus la sella sola y queda marcada como automática.
- **Lo que le pido, se hace.** Si le digo al asistente que registre o agregue algo, lo hace directo, sin pedirme aprobación otra vez. No tiene sentido confirmar mis propias peticiones.
- **Lo que Nexus infiere, también se aplica, pero marcado.** Si Nexus deduce algo que no le dije, lo registra como **inferido** en la bitácora. En la revisión nocturna puedo filtrar lo inferido y dejarlo, cambiarlo o deshacerlo. Nexus aprende qué inferencias suelo conservar y cuáles corrijo.
- **Cero fricción y todo reversible.** No hay confirmaciones en el uso diario. Todo queda en la bitácora con opción de deshacer; lo que se borra va a una papelera. Nexus nunca ejecuta pagos, inversiones ni publicaciones: solo me los recuerda en la agenda.
- **La purga es solo mía.** Borrar todos los datos es un acceso exclusivo del usuario, desconectado del modelo de IA y de la inteligencia determinista.
- **Baja fricción.** Registrar y consultar debe ser rápido. Si mantener Nexus cuesta más esfuerzo del que ahorra, falló.
- **Borrador, no imposición.** El plan se adapta a mis condiciones, no al revés.
- **Local-first:** mis datos personales viven en mi equipo.
- **Lo esencial funciona sin IA y sin Internet:** agenda, registros, memoria, borrador, resumen matutino y sesión nocturna (como formulario).
- **Respaldos solo cuando yo quiera y donde yo diga.** Nexus nunca guarda respaldos en mi computadora ni copias internas que ocupen espacio sin que yo lo sepa. La única excepción automática es el respaldo semanal directo a Drive, que viene encendido y puedo apagar.
- **Lo externo entra por contratos.** Lo que llega de otra app o de una IA externa se valida antes de entrar; si no cumple el contrato, se rechaza o queda en cuarentena, y nunca toca el plan aprobado.
- **Distinguir lo que pasó de lo que se planeó, se supuso o se infirió.**
- **El plan aprobado de la semana se conserva tal cual;** los cambios se registran aparte.
- **No registrar algo no significa que no ocurrió.**

## 7. Experiencia y estilo

- Debe sentirse como un **asistente**, no como un panel administrativo ni una base de datos.
- La revisión del borrador y la sesión nocturna son preferentemente **conversaciones** con el asistente, con opción de hacerlo directo en pantalla.
- **Los espacios son para ver, no para capturar.** Como casi todo llegará por la IA, al entrar a un espacio veo avances, tablas y gráficas. Editar, registrar el día o corregir a mano va en pestañas aparte, por si algún día lo necesito.
- Estilo premium, sobrio, moderno y futurista. Nocturno y oscuro, con acentos violeta y morado, sin rosa ni magenta dominante.
- Escritorio en Kubuntu como experiencia principal. Hoy es una interfaz web; **cuando la inteligencia determinista funcione bien y el código esté ordenado, se construye la interfaz propia** (fuera del navegador). En el celular, las IAs externas (Gemini Tasks, Meta Muse) hacen de puente; una app de Android probablemente no hará falta.

## 8. Fuera de alcance por ahora

- Construir las apps del ecosistema (Nexus solo queda listo para recibirlas).
- Conexiones directas con bancos, wearables o redes sociales. Sí se aceptan sus archivos (estado de cuenta, pasos) y lo que traigan las IAs externas por el puente.
- La app de Android (las IAs externas cubren el celular).
- **Usar mis datos personales reales.** Hasta que Nexus esté completo, todo se prueba con una persona ficticia con al menos 4 semanas de historial. Después cargaré toda la información posible: entre menos dependa de mi memoria o de mis decisiones, mejor.

## 9. Glosario

- **Inteligencia determinista:** el código con reglas que calcula y arma la agenda, el resumen matutino y los ajustes. Con los mismos datos da siempre el mismo resultado y funciona sin IA.
- **Modelo de IA:** el modelo de lenguaje. Hoy es Ollama local; Gemini Tasks y Meta Muse se conectan por el puente. Conversa, interpreta lo que digo, lo registra, infiere lo que no dije y traduce a lenguaje humano lo que calcula la inteligencia determinista. Nunca arma el plan por su cuenta. Qué IA es la principal está en decisión (ver `docs/temporal/PENDIENTES.md`).
- **Contrato:** el formato acordado con el que otra app o una IA externa le pasa información a Nexus, o Nexus a ella.
- **Plan aprobado / plan del día / agenda real:** las tres capas de la sección 3.
- **Inferido:** algo que Nexus registró o ajustó sin que yo lo pidiera explícitamente. Siempre queda marcado.
- **Bitácora:** el registro de todo lo que cambió, quién lo originó (yo directo, mi petición, inferido o la inteligencia determinista) y cómo deshacerlo.

## 10. Decisiones tomadas y orden de construcción

**Decisiones (auditoría del 2026-12-09):**

- **Flujo mínimo:** sábado por la noche borrador → revisión conversacional → aprobación; cada mañana resumen; cada noche sesión de lo real.
- **Datos:** mientras se construye, persona ficticia. Mi base real se respalda y se guarda aparte, sin borrarla.
- **Lo construido:** se conserva el flujo del Sábado como experiencia y la base técnica (seguridad, respaldos, auditoría). El núcleo de planificación se reescribe tomando lo mejor de los dos planificadores actuales. Los espacios se personalizan. El ecosistema y el router de modelos se mantienen.
- **Respaldos:** a mano, cuando yo lo pido, en el archivo y la carpeta que yo elija (decisión del 2026-12-10). Restaurar se hace desde un archivo y antes pregunta si quiero respaldar lo actual.
- **Respaldo semanal directo a Drive (decisión del 2026-12-11; encendido de fábrica desde el 2026-12-12):** cada vez que se aprueba una semana, Nexus arma el respaldo completo (con todos los planes, el historial y la bitácora) y lo sube con rclone a una carpeta de Drive fuera de AsistentePersonal. La copia de mi computadora se borra en cuanto Drive confirma la subida. **Por qué:** los respaldos automáticos en el disco se acumulan, ocupan espacio y quedan en carpetas que no conozco; en Drive tengo espacio de sobra y sé dónde están. Sin internet, espera un solo archivo y el siguiente lo reemplaza; nunca se acumulan.

**Decisiones del 2026-12-11:**

- Gemini Tasks y Meta Muse se integran como el extremo conectado a Internet; Nexus sigue siendo el centro y custodio de los datos.
- Los espacios se personalizan con ayuda de una investigación de expertos externos; los espacios pasan a ser vistas de avances.
- Primero se termina lo que está a medias y la inteligencia determinista se revisa a fondo; después, la interfaz propia.

**Decisiones del 2026-12-12:**

- **Todo viene encendido (2026-12-12).** La IA local, el clima, el respaldo semanal a Drive y la entrega de planes funcionan de fábrica; apago lo que me estorbe. Si a algo le falta un dato (por ejemplo, mi ciudad para el clima), Nexus lo dice. En los planes compartidos sale toda la información, incluidos montos, peso, IMC, metas de calorías, salud, ánimo y molestias: confío en mi entorno de dispositivos y así Gemini puede ayudarme. Desde el 2026-12-13 no hay apagadores por dato; el código permite volver a marcar áreas como privadas.
- **Mi etiqueta manda.** Lo que marco en una pieza de la biblioteca (favorita, mejor evitar, nunca) siempre gana; Nexus solo deduce gustos de lo que no he etiquetado, lo aplica marcado como inferido y lo puedo deshacer. No hay un ajuste aparte para decidir qué hacer con lo inferido.
- **Todo sale en los planes (2026-12-13, reemplaza H-74).** Nombres y montos, también de Salud, Fiscal y Familia. No hay apagadores por dato.
- **Modelo principal: Gemma 4 12B** (`gemma4:12b`) para el chat y el día a día; es también el modelo por defecto del código.
- **Orden: un bloque corto de motor, luego la interfaz final y la limpieza del código al final.** La interfaz se piensa ya como la definitiva (aunque algunos espacios sigan genéricos) y debe detectar qué falta en el motor; la limpieza va al final para no limpiar dos veces.
- **Nexus funciona sin IA y no lleva IA dentro (regla principal).** Todo se puede hacer a mano; la IA (Gemini, Muse o el futuro centro Werewolf_IA) solo entra desde fuera, por MCP o por las carpetas. Los tickets los leen Gemini o Muse; Nexus guarda la imagen como respaldo contable. Manda sobre lo que este documento dice del chat y del modelo dentro de Nexus; el código de IA se mudará a Werewolf_IA tal como está.
- **Motor antes de la interfaz (bloque D).** El clima detecta la ciudad por internet. Los hábitos no avisan y los de un momento no apartan hueco. PHQ-9, GAD-7 y WHO-5 cada 2 semanas (domingo en la noche) y checks propios a diario, sin contar en las preguntas de la noche. La despensa se descuenta según las comidas marcadas. Las pantallas de todo esto van con la interfaz nueva.
- **Varios modelos, elegidos solo por mí (2026-12-17, reemplaza «un solo modelo» y «solo local»).** Puede haber un modelo local y, además, modelos en la nube por API, que Atrium (el centro de control de la IA del ecosistema) activa solo con mi autorización, para que convivan: mientras el local trabaja en algo, uno de la nube puede ocuparse de otros procesos. Nadie más cambia de modelo. Gemini y Muse ya entran por Drive. Qué datos puede ver un modelo de nube sigue sin definir; mientras tanto, Atrium lo trata como datos que salen del equipo.
- **Permisos de la IA (2026-12-17).** Todas las áreas en automático con deshacer y bitácora, salvo Finanzas: ahí cada acción de la IA espera mi confirmación (en pantalla o diciéndole «sí» a la IA) y deja un aviso visible que solo se quita al confirmar, cancelar o vencer (7 días). Lo que la IA no tiene claro lo deja pendiente con un aviso igual, sin adivinar.
- **No existe un «modo datos reales» (2026-12-17).** Solo existe la purga, con una sola frase y solo mía. Los datos reales se cargan al final, cuando Nexus esté completo; hasta entonces los datos ficticios son la fuente.
- **Los planes son una guía y se publican una sola vez.** El plan semanal sale como resumen general más un archivo por área, junto con los 7 diarios. A las 23:00 (hora cambiable en Ajustes): el sábado la semana y sus días; el día 15 la quincena que empieza el 16; el último día del mes el mes siguiente y la quincena que empieza el 1. No se reescriben ni cambian: lo que de verdad pasa se guarda aparte y se compara, para aprender. Si la computadora estaba apagada, se hace al encender (solo la semana y el periodo que corren). Las recetas, ejercicios y guías salen de mis bibliotecas; no se inventan.
- **Lo que espera mi aprobación no detiene el flujo.** Lo que la IA solo mencionó se cierra a las 48 h; sus propuestas y los resultados de la noche, a los 7 días. Vencer no es un "no": no cambia nada ni Nexus aprende de ello. La cuarentena del puente y la Bandeja siguen esperando. La purga y restaurar un respaldo nunca son automáticos.

**Orden de construcción:**

0. Preparación. **Terminada.**
1. Agenda semanal completa, revisión conversacional, resumen matutino y sesión nocturna, con datos ficticios. **Terminada** (semana de prueba F1.14 con R-01 a R-19 cumplidos).
2. Personalizar los espacios de vida para que alimenten la agenda; búsqueda en bibliotecas. **Empezada:** los espacios ya ponen tiempo en la agenda; falta personalizarlos a fondo.
3. Terminar lo que está a medias y revisar a fondo la inteligencia determinista. **Terminada:** motor B1–B8, chat y bloque C (2026-12-12).
4. Interfaz propia, ya pensada como la final. **Construida (2026-12-13), en revisión.**
4.1. Ordenar y limpiar el código, al terminar la interfaz.
5. Cargar mis datos reales.
6. Apps del ecosistema, una por una.
