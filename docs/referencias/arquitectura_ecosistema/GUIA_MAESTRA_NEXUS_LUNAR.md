# Guía maestra de producto y construcción — Nexus Lunar

**Versión:** 1.0.0
**Estado:** Referencia activa inicial
**Base de código de partida:** 0.1.0
**Entorno validado por el usuario:** Kubuntu, Node.js 24.22.3, npm 11.19.1
**Último punto de recuperación conocido:** commit `51787dc` en rama `main`

---

## 1. Qué es Nexus Lunar

Nexus Lunar (NL) es un asistente personal integral que reduce la carga mental de recordar, organizar, relacionar, planificar y dar seguimiento a la vida cotidiana. No es solamente un calendario, un gestor de tareas, una base de datos personal ni una ventana de chat.

Su propósito es mantener una representación útil y longitudinal de la situación personal, los compromisos, objetivos, proyectos, recursos, hábitos, conocimientos y acontecimientos; ayudar a interpretar cómo se relacionan; y convertir esa comprensión en decisiones y acciones preparadas.

Nexus debe ayudar a responder tres preguntas:

1. **Dónde estoy:** situación actual, compromisos, recursos, pendientes y evolución.
2. **Hacia dónde quiero ir:** metas, objetivos, proyectos, aprendizaje y prioridades.
3. **Cómo estoy avanzando:** qué se planeó, qué cambió, qué ocurrió y qué conviene aprender.

La aplicación debe ser útil incluso cuando la Inteligencia Central o cualquier modelo de IA esté descargado o no disponible.

## 2. Misión y principios

**Misión:** convertir información cotidiana dispersa en contexto fiable, continuidad y decisiones accionables, preservando privacidad y control del usuario.

Principios:

- **Local-first:** los datos personales y las operaciones esenciales permanecen bajo control local. Cualquier salida remota de datos debe ser explícita, delimitada y autorizada.
- **Memoria estructurada:** la continuidad no depende de recordar transcripciones de chat.
- **Determinismo donde importa:** persistencia, cálculos, calendarios, permisos, estados y operaciones críticas no dependen de texto generado por IA.
- **Separación epistemológica:** hecho registrado, declaración, preferencia, decisión, plan, estimación, inferencia e hipótesis no son equivalentes.
- **Control humano:** recomendar, preparar y ejecutar son permisos distintos.
- **Trazabilidad:** se conserva procedencia, tiempo, versiones, decisiones y resultados relevantes.
- **Modularidad:** los módulos pueden evolucionar sin convertir el producto en una colección de aplicaciones inconexas.
- **Baja fricción:** el sistema reduce carga cognitiva; no obliga a mantener plantillas ni a registrar cada detalle de la vida.
- **Degradación controlada:** agenda, registros, memoria y operaciones básicas siguen disponibles sin IA ni Internet.

## 3. Alcance funcional

Nexus Lunar contempla progresivamente:

- Captura rápida de información y conversación en lenguaje natural.
- Memoria personal estructurada, historial y relaciones.
- Metas, objetivos, proyectos, procesos, actividades, tareas y hábitos.
- Calendario, compromisos y planificación semanal/diaria.
- Seguimiento de ejecución, resultados, obstáculos y aprendizajes.
- Finanzas personales, pagos, presupuestos, ahorros y compromisos.
- Compras, inventario, consumo, disponibilidad de alimentos y preparación de comidas.
- Bibliotecas de conocimiento importables y versionadas: nutrición, alimentos, recetas, ejercicio, aprendizaje, finanzas y metodologías.
- Bibliotecas operativas para comprender procesos y ciclos de vida de proyectos externos.
- Asesoría contextual, detección de patrones y recomendaciones.
- Integración con aplicaciones independientes del ecosistema.
- Escritorio como experiencia principal y Android como cliente complementario de agenda, notificaciones y captura.
- Telegram como canal conversacional opcional, no como base de datos ni como mecanismo principal de sincronización.

Los módulos se incorporan de forma progresiva. No se exige implementar todos para que el núcleo funcione.

## 4. Experiencia y ciclo semanal

### 4.1 Sábado por la noche: cierre y planificación

El sábado por la noche Nexus mantiene una conversación de cierre semanal. Debe:

1. Presentar lo planeado y la información registrada durante la semana.
2. Identificar datos incompletos o ambiguos y preguntar solo cuando sea relevante.
3. Comparar la línea base aprobada, los cambios registrados y la ejecución real.
4. Revisar avances, dificultades, objetivos, hábitos, compromisos y recursos.
5. Distinguir observaciones respaldadas de hipótesis o explicaciones inciertas.
6. Proponer ajustes y generar un preplan para la semana siguiente.
7. Permitir que el usuario modifique o apruebe el preplan.

La conversación debe sentirse natural, no como un formulario extenso ni una auditoría punitiva.

### 4.2 Línea base semanal inmutable

Cuando el usuario aprueba el plan, se crea una **línea base semanal** que representa lo que se decidió planear. Esa línea base no se modifica durante la semana.

Si cambian los planes, Nexus registra acontecimientos y ajustes vinculados a la línea base. Puede construir una vista operativa actualizada, pero nunca reescribir el plan original.

La separación obligatoria es:

- **Plan original (baseline):** qué se aprobó, cuándo y con qué versión.
- **Cambios y revisiones:** qué se propuso o modificó, cuándo, por quién y por qué; incluye aceptación o rechazo.
- **Ejecución real:** qué ocurrió, cuándo, duración, resultado y evidencia disponible.

Mover una actividad no significa que se haya realizado. No realizarla tampoco prueba por sí solo un fracaso.

### 4.3 Estados de ejecución

El modelo deberá poder representar, según el caso:

- completada según lo previsto;
- completada en otro momento;
- completada parcialmente;
- pospuesta;
- interrumpida;
- bloqueada;
- cancelada porque dejó de ser pertinente;
- no realizada con motivo conocido;
- no confirmada o sin información suficiente.

La ausencia de registro no se interpreta como cero, incumplimiento ni inexistencia.

### 4.4 Domingo: preparación

El domingo se utiliza para preparar las condiciones de la semana aprobada. Nexus debe convertir el plan en una lista de preparación contextual, por ejemplo:

- compras e ingredientes;
- preparación de comidas;
- materiales, herramientas o documentos;
- pagos próximos y transferencias que el usuario deba realizar;
- confirmación de citas o compromisos;
- preparación de equipos o espacios;
- tareas previas necesarias para que una actividad pueda ejecutarse.

Preparar no equivale a ejecutar una transferencia, pagar, comprar o publicar. Las acciones externas sensibles requieren autorización específica.

### 4.5 Aprendizaje entre semanas

Nexus puede analizar tendencias: horarios con mayor tasa de aplazamiento, estimaciones de duración, distribución de carga, proyectos estancados, hábitos, gastos o desperdicio de alimentos.

Debe separar:

- observación basada en datos;
- hipótesis explicativa;
- recomendación;
- decisión del usuario.

No debe atribuir causas psicológicas, médicas o personales sin evidencia. Las tendencias deben usar ventanas de datos suficientes y mostrar incertidumbre cuando corresponda.

## 5. Inteligencia Central y agentes

La **Inteligencia Central (IC)** será un servicio independiente y compartido por las aplicaciones del ecosistema. Su responsabilidad es gestionar capacidades de razonamiento y ejecución asistida, no ser propietaria de los datos de cada aplicación.

La IC contempla:

- acceso a uno o varios proveedores/modelos mediante adaptadores;
- agentes especializados por aplicación o dominio;
- contexto acotado y autorizado por tarea;
- herramientas con contratos tipados;
- cola y prioridades de trabajo;
- administración de RAM, VRAM, CPU y disponibilidad;
- control de concurrencia para evitar que LLM, audio, imagen o video saturen el equipo;
- carga de modelos bajo demanda y descarga por inactividad;
- posibilidad de utilizar un proveedor remoto solo cuando esté permitido para la tarea y la política de datos.

### 5.1 Ciclo de carga bajo demanda

La aplicación y los servicios deterministas permanecen disponibles. El modelo no necesita permanecer cargado.

Comportamiento objetivo inicial:

1. Una tarea que requiere IA entra en la cola.
2. El administrador evalúa prioridad y recursos.
3. Si es viable, carga el modelo apropiado.
4. Ejecuta la tarea y valida la salida.
5. Si no hay tareas activas o pendientes durante 60 segundos, puede descargar el modelo.

Los 60 segundos son un valor inicial configurable, no una regla inmutable. No se descarga un modelo mientras haya trabajo activo. La respuesta puede tardar; el sistema debe informar estado y no prometer inmediatez.

Las operaciones deterministas —guardar un registro, marcar una tarea, consultar agenda, calcular un saldo— no deben despertar un modelo innecesariamente.

### 5.2 Agentes

Los agentes son perfiles de trabajo con instrucciones, contexto, herramientas y permisos específicos. No implican necesariamente procesos o modelos separados. Varios agentes pueden compartir el mismo motor/modelo cuando sea viable.

## 6. Ecosistema e integraciones

Las aplicaciones futuras —por ejemplo, Efecto Luna Music, Efecto Luna Animation y Werewolf Academy— mantienen su propia base de datos y son responsables de sus operaciones internas.

Nexus no debe duplicar indiscriminadamente sus bases. Recibe eventos y datos pertinentes, conserva referencias y proyecciones necesarias para la visión personal global y consulta la fuente propietaria cuando corresponda.

Ejemplo: una aplicación musical comunica que una canción terminó; una aplicación audiovisual comunica que su video terminó; Nexus relaciona ambos hitos, identifica que existe una posible publicación y propone una fecha. El usuario decide si se programa. Después Nexus incorpora el compromiso y sus preparativos.

### 6.1 Integration Hub

Se propone un **Nexus Integration Hub** como frontera de integración: identidad de aplicación, contratos de eventos, API, permisos, validación, correlación y adaptadores.

Cada evento debe identificar al menos origen, tipo, versión de contrato, entidad externa, tiempo del acontecimiento, tiempo de recepción, correlación y carga permitida. Los eventos recibidos no se consideran automáticamente hechos validados ni autorizaciones.

### 6.2 MCP

MCP se contempla como un adaptador/interfaz para exponer herramientas y contexto a modelos compatibles. No es el núcleo de la arquitectura, no reemplaza los servicios internos ni debe ser requisito para que las aplicaciones funcionen.

La lógica de negocio debe existir en casos de uso y APIs/contratos independientes de MCP. La interfaz gráfica puede ser una vía complementaria o de respaldo cuando una aplicación no ofrezca API.

## 7. Canales y dispositivos

- **Escritorio:** centro principal de gestión, consulta, planificación y configuración.
- **Android:** agenda diaria, notificaciones, recordatorios, captura rápida y operación offline limitada.
- **Sincronización:** objetivo de sincronización automática cuando exista conectividad de confianza (por ejemplo, Wi-Fi doméstico) y opción manual. No compartir directamente el archivo SQLite entre dispositivos; sincronizar operaciones/contratos mediante un servicio autenticado.
- **Telegram:** canal conversacional opcional para consultar, registrar e instruir a Nexus. No sustituye al cliente Android ni a la sincronización.

La sincronización, autenticación de dispositivos y resolución de conflictos deben diseñarse y probarse antes de habilitar acceso remoto.

## 8. Autonomía y permisos

La IA puede actuar de forma autónoma dentro de límites expresos. Se distinguen:

- **Automático autorizado:** registrar eventos internos validados, actualizar proyecciones y ejecutar operaciones rutinarias reversibles dentro de permisos concedidos.
- **Supervisado:** proponer planificación, cambios, fechas, compras o acciones y esperar decisión cuando corresponda.
- **Restringido:** publicar externamente, transferir/pagar dinero, borrar definitivamente o ejecutar acciones sensibles requiere autorización específica y confirmación reforzada.

Una propuesta de IA nunca se convierte silenciosamente en hecho, decisión, baseline o acción aplicada.

## 9. Privacidad y seguridad

- Local-first y sin salida remota de datos personales por defecto.
- Servidor inicial limitado a loopback; no exponer a LAN/Internet sin diseño de autenticación y seguridad.
- Ningún modelo o agente escribe directamente en la base de datos.
- Toda mutación pasa por casos de uso deterministas, validación y permisos.
- No registrar contenido personal ni secretos en logs.
- No usar telemetría remota por defecto.
- Diseñar respaldos y restauración verificables antes de confiar datos importantes al producto.
- La base debe seguir siendo utilizable sin proveedor IA.

## 10. Reglas de construcción

1. Mantener el software ejecutable en cada incremento.
2. Construir capacidades verticales completas, no pantallas simuladas.
3. Probar invariantes y comportamiento, no solo sintaxis.
4. No introducir complejidad distribuida sin necesidad demostrada.
5. No seleccionar tecnología final por moda; validar con pruebas en el hardware y entorno reales.
6. Reutilizar código solo cuando su calidad, límites y pruebas lo justifiquen. No existe obligación de conservar código por antigüedad.
7. Actualizar documentación cuando cambie el comportamiento, arquitectura, contrato o decisión; no crear burocracia por cada cambio menor.
8. Distinguir claramente implementado, parcial, propuesto y pendiente.
9. No realizar cambios destructivos de datos sin respaldo y autorización aplicable.
10. El éxito se mide por capacidades reales que el usuario puede utilizar.

## 11. Criterio de éxito de la primera etapa de producto

Nexus empieza a ser útil cuando el usuario puede registrar su vida cotidiana, organizar compromisos y objetivos, aprobar una semana, conservar la línea base, registrar cambios y ejecución real, preparar el domingo y comparar resultados en el cierre siguiente, todo ello sin depender de IA.
