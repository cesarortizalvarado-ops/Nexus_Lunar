# Nexus Lunar: qué es y qué hace hoy

Este documento describe lo que Nexus **es hoy**. Se actualiza cada vez que algo cambia.
Hacia dónde va está en `VISION.md`. Cómo está hecho por dentro está en `docs/ARQUITECTURA.md`.

Actualizado: 2026-12-13 (base de datos v41, 393 pruebas).

---

## 1. En una frase

Asistente personal para Kubuntu que recuerda por ti y cada semana te entrega un **borrador de agenda** de domingo a sábado. Lo revisas, lo apruebas y queda sellado. Cada mañana te da el plan del día y cada noche registra lo que realmente pasó.

La agenda la arma **código con reglas** (la "inteligencia determinista"), nunca la IA. La IA conversa, registra lo que le dices y traduce los cálculos a lenguaje humano.

## 2. El ciclo de la semana

| Momento | Qué pasa | Dónde |
|---|---|---|
| **Sábado 21:00** | Nexus arma solo el borrador de la semana siguiente, si no existe | Automático (se revisa cada 15 min y al abrir la app) |
| **Sábado noche** | Revisas el borrador: mover, alargar, quitar, agregar, "nada después de las 20:00". Cada cambio crea una versión nueva | Agenda → Semana (arrastrando y estirando bloques), o conversando con el asistente |
| **Al aprobar** | La semana queda sellada con una huella SHA-256. Nada la puede cambiar, ni escribiendo directo en la base. En ese momento Nexus publica tus planes en la carpeta compartida; si no hay carpeta, te pide elegir una | Botón "Aprobar y sellar" (arriba del borrador) o pidiéndoselo a la IA local, sin frase exacta. Gemini y Muse no pueden |
| **Sábado 23:00** | Si no aprobaste, la semana se sella sola (queda como automática y te lo avisa por la mañana). Se publica una sola vez la semana (resumen y un archivo por área) y sus 7 días | Automático; las horas se cambian en Ajustes → General → Horario de tus planes. Si estaba apagada, al encender |
| **Día 15 y último día, 23:00** | Se publica la quincena que sigue; el último día, también el mes siguiente | Automático |
| **Cada mañana** | "Tu día": el plan ya ajustado, pagos, fechas, molestias, sueño corto, clima y lo pendiente de anoche | Inicio |
| **Cada noche** | "Cerrar el día": qué se hizo, qué no y por qué, hábitos, comidas, sueño, ánimo, molestias, checks y cuestionarios. Nexus calcula los ajustes para mañana | Inicio → Cerrar el día, o conversando |

**Tres capas de agenda:** plan aprobado (no cambia), plan del día (aprobado + ajustes) y lo que pasó (lo registrado en la noche).

## 3. Lo que trae el borrador

- **Lo fijo:** trabajo, sueño, eventos del calendario, compromisos con hora, citas de los espacios y tu **ocio protegido** (las franjas que guardaste en tu perfil para descansar; nada se agenda encima).
- **La charla de actualización:** cada día a las 22:00 por 15 minutos (configurable en Ajustes), para dejar claro qué pasó de verdad.
- **Lo flexible:** hábitos (respetando sus días; los de un momento, como tomar agua o una vitamina, no apartan hueco y solo se marcan en la noche; ninguno da avisos), metas, proyectos y tareas, lo que piden los espacios de vida (horas de curso, mantenimiento del hogar, contactos, trámites), descanso.
- **Entregables:**
  - menú de 5 comidas por día, calculado con tu meta corporal, tu peso real y tus gustos;
  - lista de compras con precios (los de tus tickets cuando existen) y ajuste si la semana pasada gastaste de más;
  - rutina de ejercicio con series por grupo muscular, que cambia si tienes una molestia;
  - pagos y ahorro como **avisos puntuales** a las 10:00 de su día (no ocupan tiempo ni cuentan en la carga) y fechas importantes con avisos previos;
  - **lo de tu despensa:** lo que compraste con ticket se descuenta según las comidas que marcas como comidas (una "parcial" descuenta la mitad) y el menú y la lista de compras usan lo que queda; lo que vence en 2 días entra al menú y lo ya vencido solo se avisa.
- **Ajustes automáticos:**
  - **semana de alivio** si dormiste mal, tu ánimo bajó o tu cumplimiento cayó (carga al 70 %), con sus razones;
  - **aprendizaje:** cuánto tardas de verdad, qué franjas te funcionan, sugerencias ("¿lectura solo en fin de semana?");
  - las ausencias por algo externo no cuentan como falla;
- **Avisos:** lo que no cupo ("sin espacio", en tarjetas: en el borrador eliges día, hora y minutos), sugerencias de hábitos con botón para aplicarlas, los datos que faltan y con qué peso se calculó la comida. Una revisión de inventario al final del armado garantiza que ningún pendiente activo desaparezca sin motivo.
- **Eventos reales:** una cita, clase, reunión o guardia gana sobre tu sueño o trabajo habitual; ese día se recorta y se avisa en "Ajustes a tu horario de siempre". Un evento de todo el día sale como nota y no ocupa horas.
- **Menú y energía:** si ni con las porciones al máximo un día llega a tu meta de energía, Nexus cambia una receta por otra con más energía sin perder la proteína, y lo explica en los ajustes.
- **Proyectos:** con "Horas por semana" entran a la agenda; si sus tareas no caben en esas horas, salen en "sin espacio" con el motivo. Las tareas pueden depender de otra (no se agendan antes) y los proyectos tener etapas.
- **Reglas de los expertos por espacio:** repasos de lo aprendido a 1/3/7/14/30 días; aviso con más de 3 proyectos creativos y "destrabar" lo que lleva 14 días sin avance; trámites y obligaciones fiscales avisados con 90/60/30/7 días; cumpleaños, viajes y citas con aviso previo; revisión del domingo, plan de la quincena el día de pago y compras y cocina por lotes cuando hay menú.
- **Bienestar:** ánimo bajo 3 días seguidos (con la Línea de la Vida), más de 3 hábitos nuevos, semana laboral arriba de 48 h, la meta de 150 min de actividad de la OMS. Un hábito fallado 2 días seguidos pasa a su versión mínima de 2 minutos.
- **Checks y cuestionarios:** PHQ-9, GAD-7 y WHO-5 con su texto oficial en español, cada 2 semanas el domingo en la noche, y checks propios a diario. No cuentan en las preguntas de la noche y no dan diagnóstico. Si la pregunta 9 del PHQ-9 sale positiva, Nexus muestra la Línea de la Vida. Hoy se contestan conversando (MCP) o por Gemini; las pantallas llegan con la interfaz nueva.
- **Salud:** ritmo de peso seguro, IMC como referencia (no diagnóstico) y aviso si tu última medición (presión, glucosa, colesterol, triglicéridos) está fuera del rango de referencia.
- **"Qué leyó Nexus":** cada borrador muestra qué datos usó para armarse.

## 4. Pantallas

Nexus se abre en su propia ventana (Electron) desde el acceso "Nexus Lunar" del menú. Al cerrarla, se apaga. En la Semana, el sueño se ve como una línea corta al inicio y al final de cada día ("Despertar 06:00", "Dormir 23:00").

El menú tiene seis entradas. Hábitos, proyectos y metas cuelgan de **Transversales**; los espacios de vida, de **Espacios**.

| Pantalla | Qué tiene hoy |
|---|---|
| **Inicio** | Lo de hoy y lo que toca ahora, hábitos de hoy con casillas, «extras del día» (pagos, ahorro y fechas, sin hora), la charla de actualización, avisos, próximos 7 días, **Anotar rápido** (un gasto en dos toques con deshacer y el peso del día), bandeja de entrada y **Cerrar el día** |
| **Agenda** | Día, Semana (cuadrícula; en el borrador se arrastra y se estira), Quincena (solo dinero) y Mes (fechas importantes y semanas aprobadas). Los extras del día van arriba de cada día. Aprobar está arriba |
| **Espacios → Finanzas** (con Fiscal) | Cuentas, movimientos, presupuestos, pagos (el monto se puede cambiar al marcar «Pagado»; los estimados llevan «≈»), tickets con su foto, importar estado de cuenta (CSV), trámites fiscales. Panel «Cómo está tu dinero» (ahorro del mes, colchón, inversiones). En Fiscal, panel «Para tu contador»: posibles deducibles, qué guardar según tu régimen y descarga del año (orientación general, no asesoría) |
| **Espacios → Salud física** | Tablero: peso, entrenos de la semana y del mes con casillas y ejercicios, sueño. En otras pestañas: registros e importar pasos (Google Fit / Health Connect / ActivityWatch) |
| **Espacios → Nutrición** | Tablero: las comidas de la semana para marcar con un clic y la energía por día; panel de gasto y desperdicio de la despensa. En otras pestañas: despensa, menú y registro |
| **Espacios → Salud mental** | Tablero: ánimo, sueño, estrés y energía con un clic, calendario de ánimo y noches; panel «Lo que te ayuda». Debajo, el detalle |
| **Espacios → Trabajo** (con Creador de contenido) | Empleos y horarios, jornada de app, tipo de trabajo predeterminado |
| **Espacios → Familia** | Calendario de 4 semanas, fechas importantes, personas y mascotas; panel de gasto de cuidado y contactos de emergencia |
| **Espacios → Aprendizaje, Hogar, Vida y ocio** | Elementos del espacio que alimentan la agenda |
| **Transversales** | Proyectos (por etapas, con sus tareas), Metas, Hábitos (la semana para marcar; «de un momento» no aparta hueco) |
| **Bibliotecas** | Una tarjeta por área de vida: importar, crear, exportar, borrar y cambiar el área |
| **Ajustes** | General (con tu horario de sueño: entre semana y, si quieres, otro para sábado y domingo), Inteligencia, Privacidad y salida, Datos (respaldos, bitácora, purga) y Conexiones |

Las bibliotecas solo están en su sección del menú (las áreas sin biblioteca no se muestran; hay plantillas para descargar). Todo, venga de la pantalla, del asistente o del puente, se guarda en un solo sistema. Las imágenes de fondo y de las tarjetas las pones tú en `data/imagenes/`.

## 5. Asistente de IA

- **Hoy usa Ollama local con Gemma 4 12B** (`gemma4:12b`, configurable en Ajustes). Si Ollama está apagado, todo lo esencial sigue funcionando como formulario.
- Lo que le pides se registra directo, con bitácora y deshacer. Lo que infiere queda **marcado como inferido**.
- Las fechas y la agenda las calcula Nexus: si preguntas "¿qué tengo el martes en la tarde?" o "¿qué pagos tengo esta semana?", la respuesta sale de tu plan (o del borrador, avisando que falta aprobarlo) y la IA solo la redacta; si quita una hora o fecha, ves el texto de Nexus tal cual. "Me duele la rodilla un poco" se anota al instante, sin IA, y se puede deshacer.
- Nexus aprende qué inferencias conservas: si deshaces casi siempre un tipo, pasa a "solo mencionar". No hay ajuste manual: **tu etiqueta en la biblioteca manda**, y lo que marcaste (favorita, evitar, nunca) nunca se infiere.
- Nunca aprueba la semana por su cuenta y nunca toca la purga.
- Permisos: todas las áreas en automático con deshacer, salvo **Finanzas, que pide tu confirmación**: la acción no se ejecuta y queda un aviso visible (arriba de cualquier pantalla) hasta que la confirmes o la canceles; vence a los 7 días. Lo mismo para las dudas que la IA deja pendientes.
- Por MCP puede hacer casi todo lo de las pantallas, con bitácora y deshacer. No puede cambiar permisos ni seguridad, la hora de aprobación semanal, importar archivos, borrar definitivo, restaurar ni purgar. La lista está en `docs/integraciones/HERRAMIENTAS_MCP.md`.
- **Decidido (2026-12-13):** el chat y la IA pasarán a Werewolf Atrium sin cambiar su forma de funcionar.
- Si redacta el resumen de la mañana, Nexus revisa que no cambie ni invente horas o cifras; si lo hace, usa la plantilla.

## 6. Bibliotecas de conocimiento

Datos que la agenda usa para calcular: alimentos, recetas, ejercicios, rutinas, tablas de reglas y fórmulas, cada uno con su fuente.

- **Una biblioteca, un área de vida**, elegida de una lista cerrada (General, Agenda, Metas, Finanzas, Salud física, Nutrición, Salud mental, Aprendizaje, Creativo, Hogar, Trabajo, Vida y relaciones).
- Se administran en el menú **📚 Bibliotecas**: crear, editar, importar (`.nexuslib` o `.json`), exportar, borrar, cambiar el área y descargar plantillas.
- **Tus preferencias por pieza:** junto a cada alimento, receta, ejercicio y rutina eliges Favorita, Neutral, Mejor evitar o Nunca. Son tuyas, no de la biblioteca, y quedan en la bitácora con deshacer.
  - **Favorita:** gana siempre que haya que cambiar una comida. No hay tope de repeticiones: tu semana tipo se respeta aunque repita la misma comida los 7 días; una comida solo cambia por una preferencia o por una meta (proteína, presupuesto).
  - **Mejor evitar:** solo se usa si no hay otra opción o si hace falta para llegar a la proteína; Nexus lo avisa.
  - **Nunca:** no se usa jamás, sin pedir motivo. Si un alimento es "nunca", tampoco salen las recetas que lo llevan. Un ejercicio "nunca" se cambia por otro del mismo músculo.
- Cada biblioteca lleva una **etiqueta**: Ficticia, En construcción, Datos propios o Verificada. Avisa, nunca bloquea.
- Un archivo dañado o con formato incompatible se rechaza completo, diciendo qué falla.
- No se puede borrar ni reemplazar algo que otra biblioteca usa.
- Formato: `docs/bibliotecas/PROTOCOLO_BIBLIOTECAS.md`.

## 6.1 Mes y quincena

- **Mes:** vista lejana de lo que viene: pagos y suscripciones, ahorro, cumpleaños y fechas importantes, cada uno en su día.
- **Quincena:** presupuesto entre un día de pago y el siguiente: cuánto entra, cuánto apartar y para qué ("el 15 aparta $450 porque el 20 se paga Internet"), los pagos anuales prorrateados, el ahorro, la comida y lo que queda libre. Si no hay ingreso en tu perfil, dice "sin dato".
- La semana usa los mismos pagos y fechas, así que mes, quincena y semana nunca se contradicen.
- El resumen de cómo va cada periodo se sigue calculando y archivando, pero ya no se muestra en estas vistas.

## 7. Datos, respaldos y purga

- Todo vive en tu computadora: `data/db/nexus-lunar.sqlite`.
- **Nexus nunca guarda respaldos en tu computadora.** Ajustes → Datos → "Respaldar ahora" te pregunta dónde guardar el archivo `.tar.gz`. Restaurar desde archivo pregunta antes si quieres respaldar lo actual.
- **Respaldo semanal a Drive (encendido de fábrica):** al aprobar cada semana, Nexus sube el respaldo completo a `AsistentePersonal/NexusLunar/Respaldos`, una carpeta que solo está en Drive, y borra la copia local en cuanto Drive confirma. Sin internet espera uno solo. Se apaga en Ajustes → Datos.
- **Planes vencidos:** dos días después de terminar pasan solos a `AsistentePersonal/NexusLunar/PlanesVencidos` (solo en Drive), igual que las diferencias, acuses y archivos procesados viejos. Pasos en `docs/integraciones/DRIVE_KUBUNTU.md`.
- Antes de borrar o reemplazar datos, Nexus pregunta si quieres respaldar y dónde.
- **La purga total** solo la puedes hacer tú desde Ajustes → Datos. Ni la IA ni otros programas tienen acceso.

## 8. Conexiones con el exterior (todas opcionales)

| Conexión | Qué hace | Qué nunca hace |
|---|---|---|
| **Puente por carpetas** (Gemini Tasks/Neon, Meta Muse) | Carpeta `AsistentePersonal/` sincronizada con Drive: lee capturas (gastos, tareas, peso, mediciones de salud, avance de proyectos, y marcas de «tarea hecha», «pago hecho» y «algo pasó en un espacio», que se pueden deshacer…) y lo real del día desde `AGemini/` y `AMuse/`; deja en `NexusLunar/planes/` el plan diario, semanal, quincenal y mensual, y en `NexusLunar/diferencias/` lo planeado contra lo real | Aprobar o cambiar la semana sellada; reescribir un plan ya publicado |
| **Estado de cuenta (CSV)** | Importa movimientos sin duplicar | Conectarse al banco |
| **Pasos y actividad** | Importa archivos de Google Fit, Health Connect o ActivityWatch | Conectarse a la nube |
| **Clima (Open-Meteo)** | Avisos en el día, con ubicación aproximada (encendido: detecta tu ciudad por internet con ipapi.co; si se equivoca, escribes solo el nombre) | Cambiar tu plan |

En los planes sale toda la información: no hay apagadores por dato, solo se enciende o apaga cada destino en Ajustes → Privacidad y salida. El clima solo recibe la ubicación de tu ciudad; para detectarla, ipapi.co ve tu dirección IP. También se puede recibir el pronóstico de Muse por Drive, y ese prevalece. Por Drive llegan además hábitos, metas, eventos, ingresos, elementos de los espacios y jornadas de conductor de app. La IA no agrega fichas a las bibliotecas. Guía: `docs/integraciones/GUIA_INTEGRACIONES.md`.

**Tickets:** cada ticket con sus renglones (de Gemini, Muse o subido en Finanzas) registra el gasto una vez, entra al historial de compras, actualiza el precio de los alimentos que reconoce y los anota en la despensa con su caducidad. Deshacerlo en la bitácora quita el gasto y la compra en un solo paso. Si la imagen llega después del texto (mismo importe y día), no se cuenta dos veces: la imagen queda enlazada a ese gasto. Si un comprobante se guardó sin gasto, al registrarlo después entran también sus renglones.

**Plazos:** lo que la IA solo mencionó se cierra a las 48 h; sus propuestas y los resultados de la noche, a los 7 días, sin aplicar nada.

## 9. Probar sin datos reales

- Persona ficticia **Demo 40** con 17 semanas de historia: `docs/pruebas/DEMO40.md`.
- `npm run seed:demo40` crea su base en `data-demo40/`; `npm run start:demo40` la abre.
- `npm run seed:completo -- --dir=RUTA` le agrega datos para todas las pantallas (hábitos, rutinas, despensa, ánimo, proyectos por etapas, checks, cuestionarios y los 8 espacios). Así está hoy `data/`.
- `npm run simular:semana -- 1,2` corre dos semanas completas con reloj ficticio.
- `npm run prueba:f114` recorre la semana de prueba completa y revisa R-01 a R-19.
- Los informes quedan en `docs/pruebas/informes/`.
