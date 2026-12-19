# Contexto para la siguiente sesión (actualizado el 2026-12-19)

Documento de traspaso entre conversaciones. Dice **dónde quedó Nexus Lunar, qué se decidió y qué sigue**,
en orden. Es temporal: se borra con `docs/temporal/` al terminar Nexus. Lo vigente sigue en `VISION.md`
(hacia dónde va), `docs/NEXUS.md` (qué hace hoy), `docs/ARQUITECTURA.md` (cómo está hecho) y
`docs/INTERFAZ.md` (cómo habla la pantalla con el motor). El detalle de lo pendiente vive en
`docs/temporal/PENDIENTES.md`.

---

## 0. Lo primero al retomar

**Estado al 2026-12-19 (cierre):** 107 herramientas MCP (se sumaron dependencias entre tareas y bloques de tiempo),
434 pruebas, esquema v43. Interfaz: iconos y estados vacíos también en Salud, Mente y los tableros de espacios.
**Atrium** (repo aparte, sin remote, solo commits locales; 132 pruebas): perfiles de chat por espacio con historial
propio, preferencia de modelo por chat, cola única con prioridades visible, proveedores de nube intercambiables con
activación visible por aplicación y cola aparte, y confirmar/cancelar con un «sí»/«no» claro si hay un solo aviso.
Verificado contra un Nexus con Demo 40 temporal (ya apagado). Sigue sin conexión real y sin N7.


**Estado al 2026-12-17 (cierre de la sesión):** el usuario decidió la seguridad por MCP y se construyó:
- **Finanzas pide confirmación** (esquema v43): la acción de la IA no se ejecuta; queda un aviso visible en todas
  las pantallas hasta confirmar, cancelar o vencer (7 días). La IA puede dejar dudas pendientes
  (`nexus_leave_pending`) y resolver con el «sí» del usuario (`nexus_resolve_confirmation`). 105 herramientas MCP.
- **Sin «modo datos reales»**: la purga pide una sola frase (`BORRAR TODO`).
- **Formato de Drive más tolerante** (solo lo inequívoco) y con acuse para archivos mal nombrados.
- Interfaz: «Aciertos» con tema en Aprendizaje, «comida estimada», persona sin frecuencia en «Lo que toca»; deshacer
  al quitar movimientos y registros por IA.
- `VISION.md` actualizado (varios modelos, solo el usuario los cambia; nube vía Atrium con su permiso).
- 431 pruebas, esquema v43. Caché `data/app-window-profile` borrada (se regenera).

**Sigue (en orden; el estado del 2026-12-17 de arriba es histórico):**
1. **Herramientas MCP que faltan:** hechas calendario, pausar hábitos, transferencias, reservas y corregir recuerdos
   (105 herramientas). El resto necesita primero su operación inversa; detalle en `PENDIENTES.md`.
2. **Interfaz pendiente:** extender semáforo, estados vacíos e iconos (`public/js/ui-kit.js`, `semaforo.js`) a Salud,
   Metas, Aprendizaje, Mente y demás espacios; el usuario revisa los tableros de los espacios.
3. **N7** (quitar chat e IA de Nexus): inventario listo en `atrium/N7_RETIRO_DEL_CHAT_Y_LA_IA.md`; se ejecuta
   cuando Atrium pase su aceptación (§7) y el usuario lo autorice.
4. **Prueba real con Gemini y Muse:** la hace el usuario con `PROTOCOLO_PRUEBA_GEMINI_MUSE.md`.
5. Cargar los datos reales (solo cuando el usuario diga que Nexus está terminado).
6. El usuario crea su `client_id` propio de rclone (antes de abril de 2027, guía en `DRIVE_KUBUNTU.md`).

**Atrium (2026-12-19):** el equipo de Atrium renunció; esta sesión también trabaja `/home/dante/PROYECTOS/Apps/Werewolf_Atrium` (autorizado, con commits propios). Plan y estado: `PLAN_INTEGRACION_ATRIUM_NEXUS.md`.

**Decisiones abiertas:** qué datos puede ver un modelo de nube; aceptación de Atrium (A1–A12 y fase 5).

**Lo que NO se debe hacer:** tocar `data/real/`, `~/AsistentePersonal`, `/home/dante/PROYECTOS/ollama/models` ni
escribir en `/home/dante/PROYECTOS/Apps/Werewolf_Atrium` (solo lectura); probar sin `RCLONE_CONFIG=/dev/null`.

**Decidido el 2026-12-13:** el chat y la IA pasan a Werewolf Atrium sin cambiar nada (solo dónde está el
chat y quién controla el modelo; mismos permisos), cuando Atrium esté listo. Banco, Google Fit y
ActivityWatch quedan a mediano plazo. Gemini y Muse se prueban al final, con el formato ya cerrado. La hora
de aprobación semanal se cambia solo en pantalla. Lo que falta está en `PENDIENTES.md`.

Lo que sigue abajo es historia de decisiones; donde choque con lo de arriba, manda lo de arriba.

### Decisiones del usuario sobre los pendientes (2026-12-12)

| Tema | Decidido |
|---|---|
| Clima | Detectar la ubicación por internet (sale la IP a un servicio externo); no pedirle la ciudad salvo para corregir |
| Cuestionarios de salud mental | Sí: como checks diarios con respuestas para elegir, con opción de añadir más opciones, o marcados conversando en la conversación de Nexus del centro (MCP) |
| Sesión nocturna | Es la sesión de actualización. Se puede hacer con checks en la app, conversando en el centro, o **hablando con Gemini (preferido)**: Gemini lo guarda en Drive y Nexus lo lee a una hora fija |
| Hábitos | No dan avisos; solo se marcan en la noche como cumplidos o no |
| Tickets | La imagen se guarda en carpeta propia y hay un visor en la app: el ticket y la información que Nexus tiene relacionada |
| GitHub | Subir y mantener `main` al día |
| Banco, Google Fit, ActivityWatch | Siguen pendientes; dejar el camino (los importadores de archivo ya existen, sin probar con datos reales) |
| Gemini y Muse | Ya escriben en Drive |
| Datos reales | No se meten hasta que Nexus esté terminado |

### Para el plan (dudas resueltas el 2026-12-12)

- **Clima:** falta todo (hoy pide ciudad, latitud y longitud). Detectar por internet, con opción de corregir.
- **Cuestionarios:** no existen. PHQ-9, GAD-7 y WHO-5 **sin cambios** en sus respuestas; los checks propios
  van aparte y son editables. Se marcan en la app, en la conversación o por Gemini.
- **Noche por Gemini:** la base ya existe (`AGemini/real-diario/`, `nexus-real-diario/1`). Nexus lo lee **en
  cuanto llega** (Drive se sincroniza cada hora). Falta sumar los checks al formato y a `INSTRUCCIONES_AGENTES.md`.
- **Hábitos:** ninguno avisa. Los de un momento (agua, vitamina) **no ocupan tiempo**; los que toman tiempo
  (leer, meditar) **conservan su hueco**. Todos se marcan en la noche.
- **Despensa de tickets:** descontar según las comidas que marque en la sesión nocturna.
- **Tickets:** visor (interfaz nueva) y, en el motor, enlazar la imagen con el gasto que llegó en texto,
  guardar los renglones de un comprobante sin gasto y deshacer en un paso.
- Sin decidir: `client_id` propio de rclone (antes de abril de 2027); borrar o no la rama `pruebas/perfiles`
  (se deja mientras no lo pida).

### Werewolf_IA (centro de IA)

Plan y decisiones en `/home/dante/PROYECTOS/Apps/Werewolf_IA/PLAN.md`. **No mover código** hasta aprobar su
plan. Nexus se queda sin chat (confirmado): la interfaz nueva se diseña sin él.

## 2. Orden de trabajo decidido por el usuario

1. **Bloque C del motor** ✅ (sección 3).
2. **Bloque D** ✅ (lo que faltaba del motor) y después **interfaz final** (sección 4): primero la idea, luego bocetos, luego estilo, luego pantalla por pantalla, conectando lo que falte en el motor. El usuario vio varias fallas de la interfaz actual y quiere corregirlas ahí.
3. **Limpieza del código al final** (sección 5).

Werewolf_IA es una petición nueva (§0); falta decidir en qué momento entra.

Reglas de siempre: un solo plan por bloque, se ajusta una vez y se ejecuta completo; commit por parte;
solo datos ficticios; respuestas en español y lenguaje simple; reportar implementado / parcial / pendiente.

## 3. Bloque C (hecho el 2026-12-12)

Decisiones del usuario: un solo modelo; planes como guía, publicados una sola vez (lo real se compara aparte);
semana y 7 días el sábado 23:00, quincena el día 15, mes el último día (horas en Ajustes); aprobación
automática el sábado 23:00; si estaba apagada, al encender; en los planes sale todo; todo encendido de
fábrica; los tickets actualizan gasto, compras y precios; lo que espera respuesta vence (48 h / 7 días).
El mismo ticket por texto e imagen no se cuenta dos veces. La imagen del ticket se conserva.

Lo parcial o pendiente está en `PENDIENTES.md` §1.1 y §1.2.

---

## 4. Interfaz final (idea de partida para iterar)

**Objetivo:** pensarla ya como la interfaz final, aunque algunos espacios sigan genéricos. Cada espacio con
huecos listos para lo que recomendaron los expertos (`docs/temporal/expertos/SINTESIS.md`); el rediseño debe
detectar qué falta en el motor. Contrato con el motor: `docs/INTERFAZ.md` (192 rutas; 37 sin pantalla).
Estilo de `CLAUDE.md` §5: asistente, no panel administrativo; oscuro, sobrio, premium, acentos violeta y
morado, sin rosa ni magenta; legible y con teclado.

**Críticas del usuario a la interfaz actual (2026-12-12):** se ve infantil ("crayolas") y poco profesional;
la barra lateral ocupa mucho; la Agenda Semanal mezcla quincena y mes; no hay vista diaria; Familia y Fiscal
se ven idénticos; Ajustes está disperso; quiere un calendario tipo Notion con celdas de hora o media hora y
bloques que se dibujen entre celdas, y una vista de la semana como renglones tipo Excel.

**Propuesta:**
- **Estructura:** barra lateral compacta de iconos (se expande al pasar el ratón): Hoy, Agenda, Espacios, Bibliotecas, Ajustes. Asistente como panel fijo a la derecha (`Alt+C`). Barra de búsqueda y comandos arriba (`Ctrl+K`).
- **Hoy:** línea del día con marca de "ahora", el siguiente bloque en grande, avisos (pagos, molestias, clima), registro de la noche cuando toca y, el sábado, aviso de aprobar con cuenta regresiva a las 23:00.
- **Agenda con selector Día / Semana / Quincena / Mes:** cuadrícula de 30 min, bloques en su hora real; avisos puntuales como marcas delgadas; vista de tabla tipo Excel; barra de aprobar fija arriba; alternar aprobado / plan del día / lo que pasó.
- **Espacios:** misma estructura para todos (resumen de avances, "Lo próximo", elementos en tarjetas o tabla, registro de sesiones, biblioteca del área), contenido propio por tipo; edición en panel lateral, no formularios grandes.
- **Ajustes en 5 grupos:** General (horarios, incluidos los de subida), Inteligencia (un modelo, permisos), Privacidad y salida (qué sale, carpeta compartida, Drive), Datos (respaldos, bitácora y papelera; purga aparte), Conexiones (clima, banco, actividad).
- **Estilo:** fondo grafito, violeta solo para lo importante (foco, aprobar, ahora), un color discreto por área solo como etiqueta, letra limpia, densidad compacta.

**Cómo iterar:** (1) mapa de pantallas y qué muestra cada una, (2) bocetos simples visibles en el navegador,
(3) estilo visual, (4) construir pantalla por pantalla. Pendientes que se resuelven dentro de la interfaz:
aviso en Inicio de "semana sin aprobar" (parte de H-67), probar a mano el selector de carpeta de la ventana
propia, un solo ajuste de modelo, plan más legible.

---

### Respuestas del usuario para la interfaz (2026-12-12) — mandan sobre la propuesta de arriba

- **Color y diseño:** tomarlos de sus dos maquetas (`docs/temporal/referencias/interfaz-1.webp` y `interfaz-2.jpg`). Traen datos y apartados inventados: solo se muestra lo que Nexus sabe.
- **Inicio:** el día de hoy, lo que toca y los avisos. **Calendario:** arrastrar y estirar solo en el borrador.
- **Solo ventana de computadora.** **Barra de menú** como la propuesta; **espacios en tarjetas**, como en las maquetas.
- **Cada espacio con pantalla propia según su información.** Familia: calendario de fechas y cumpleaños con la semana actual y las 3 siguientes. Proyectos: filas o tarjetas con resumen de avance y detalle al hacer clic. Salud mental: calendario que se pinta por cumplimiento, gráfica de ánimo por color y día, y pendientes.
- **Tickets:** sirven también de respaldo contable: la imagen se conserva.
- **Primero bocetos en el navegador.**
- **Nexus sin nada de IA.** Se mudará a Werewolf_IA tal como está y funcionando; todavía no se ha movido nada. Falta confirmar el orden.
- **Regla principal:** Nexus funciona sin IA y todo se puede hacer a mano. Nexus no lee imágenes ni le pide nada a un modelo; lo hacen Gemini o Muse.
- **Cierre de la noche:** en una sola pantalla. **Fiscal se queda**, adaptado a lo suyo (vencimientos, deducibles, tickets para el contador).
- **Imagen de fondo:** la dará el usuario, propia de Nexus (cada app con sus imágenes). La luna y el lobo de las maquetas no son parte de la interfaz.

---

### Regla de las tres vías y bocetos (2026-12-12)

- **Pedido del usuario:** todos los procesos deben poderse hacer a mano, por MCP (IA local) y, automáticamente, con información desde Drive. **Hoy no se cumple** y no basta la interfaz: falta trabajo de motor. Primer paso: una tabla proceso por proceso con lo que hay y lo que falta, para que el usuario la revise.
- **Sin decidir (preguntar):** si purga, aprobar la semana, restaurar o borrar datos, permisos y "qué sale" quedan fuera de MCP y Drive.
- **No suponer nada:** preguntar antes de tomar una interpretación como decisión.
- **Bocetos:** `docs/temporal/bocetos/index.html` (datos ficticios), ronda 2 en pantalla, **sin revisar** por el usuario (la ronda 1 ya se revisó, ver abajo).

---

### Revisión de bocetos, ronda 1 (2026-12-12) — decidido

- Menú que se encoge con clic en «Nexus Lunar». Diseño algo más futurista (ronda 2 trae estilo A y B, por elegir).
- Inicio: además de lo de hoy, avisos de los **7 días siguientes** (móviles) tomados de los planes quincenal y mensual.
- Cierre del día: marca lo del plan semanal (sí, a medias, no, movido); botón para volver a Inicio; una pantalla.
- Agenda: más ancha, cada hora es un rectángulo; sin horas de sueño; el rango sale del horario y se cambia en Ajustes; se queda borrador / plan del día / lo que pasó. La vista Día detalla el día, no copia la semana. Quincena y mes muestran sus planes.
- Proyectos, metas y hábitos son transversales: no son espacios de vida. Etapas definidas al crear el proyecto.
- Espacios: tarjetas altas que llenan la pantalla, con resumen propio. Familia incluye cuidados y mascotas.
- Salud mental: puntajes con historial; calendario de todos los hábitos juntos, más color = más cumplidos, sin color si ninguno.
- Contador: imágenes, tabla y facturas (todo). Deducibles: lista por régimen que llega por biblioteca; Nexus sugiere marcar. Facturas y esa biblioteca son **motor nuevo**.

### Revisión de bocetos, ronda 2 (2026-12-12) — decidido

- **Estilo B**, con el fondo de tarjetas y paneles de A para que se vea la imagen.
- **Grupos:** Salud (física, nutrición, mental), Trabajo y dinero (trabajo, finanzas), Aprendizaje, Casa y personas (familia, hogar, vida y ocio). Contorno de color muy marcado. Fiscal va dentro de Finanzas. Creativo pasa a «creador de contenido» dentro de Trabajo, junto a empresa, independiente y conductor o repartidor de app.
- **Transversales:** entrada propia del menú con Proyectos, Metas y Hábitos como tarjetas independientes.
- **Tarjetas:** cada una distinta, según lo que maneja; visual, moderna, con relieve, 3D y fondos.
- **Regímenes de deducibles:** sueldos y salarios y asimilados; actividades empresariales y profesionales; plataformas tecnológicas; RESICO.
- Cuestionarios se contestan en el cierre del día. Horario de fin de semana puede ser distinto. La cuadrícula se estira si algo cae en horas de sueño. La vista Día detalla todo el día, sin huecos.
- **Solo a mano** (ni MCP ni Drive): borrar todo, restaurar, borrar datos y cambiar permisos.

**Sin decidir (preguntar):** aprobar la semana por MCP con frase; si «qué sale de tu computadora» cuenta como permiso; imagen propia por tarjeta.
**Electron:** se queda (la preguntó el usuario; se le explicó que no limita el diseño).

---

### Ronda 3 revisada y ronda 4 (2026-12-12)

- El usuario aprobó la dirección de diseño de las tarjetas; faltan detalles.
- Pidió: agregar, editar y borrar en cada espacio (hecho en boceto), imagen propia por tarjeta (medidas en `bocetos/imagenes/LEEME.md`), y ver lo que espera su decisión: `PARA_DECIDIR.md` y `TRES_VIAS.md`.

---

### Respuestas tras la ronda 4 (2026-12-12)

- Estado de decisiones contestadas y abiertas: `PARA_DECIDIR.md` §B (no dar por hechas las marcadas «por confirmar»).
- La carpeta `~/AsistentePersonal` ya se sincroniza con `rclone bisync` cada hora; se explicó al usuario.
- El centro de IA se llama **Werewolf Atrium**; documento de arranque en `atrium/PARA_WEREWOLF_ATRIUM.md`. Lo construye otra conversación; en Nexus faltan N1–N7 (motor, sin aprobar).
- Imágenes de tarjetas: valen en JPG.
- Luego contestó: todo sale siempre; Drive como está (Nexus totalmente sin IA); respaldo sin cifrar; sin aprobación por frase. Pendiente de motor: quitar los 13 apagadores y la frase.

### Motor con las respuestas (2026-12-13)

- Todo en `main` (388 pruebas), **sin subir**. Se trabaja solo en `main`; las demás ramas se borraron.
- Hecho: planes y archivos vencidos a `NexusLunar/PlanesVencidos` y copia semanal a `NexusLunar/Respaldos` (solo en Drive, probado en real); sincronización con filtro instalada; puerta local de Atrium (`docs/integraciones/HERRAMIENTAS_MCP.md`); la jornada de app cuenta como ingreso.
- Falta: interfaz nueva (con captura de jornada y tipo de trabajo predeterminado), N6 y N7 de Atrium, clima de Muse, instrucciones de Gemini y Muse.
- El formato para Muse ya está en `docs/integraciones/FORMATO_MUSE.md`. El plan de la interfaz está en `PENDIENTES.md`, **aprobado**; hechos todos los pasos; bocetos de Bibliotecas y Ajustes aprobados («sigue con todo»).

## 5. Limpieza del código (al final)

- **O-52:** retirar módulos anteriores al armado actual sin pantalla: disponibilidad (`availability_*`) y adaptación (`adaptation.*`), revisando antes sus tablas y la purga.
- Rutas sin pantalla que la interfaz final no use (lista en `docs/INTERFAZ.md`).
- El enrutador de modelos si C1 no lo retiró del todo.
- Ruido en la bitácora: cada mensaje del chat deja una línea `copilot.chat.send` sin deshacer.
- Nombres del armado: "Ocio y recarga de domingo" puede caer otro día de la semana.
- Revisar código que la interfaz deje sin uso; `PENDIENTES.md` §4 tiene lo que se queda a propósito y por qué.

---

## 6. Otros pendientes (no bloquean)

- **Respaldo semanal a Drive:** encendido de fábrica desde el bloque C.
- **rclone:** el `client_id` compartido de Google tendrá límites desde el 1 de abril de 2027; conviene crear uno propio.
- **Huecos del motor** (`PENDIENTES.md` §3): datos clínicos con rangos fijos, preferencias por pieza desde el asistente y el puente.
- **Siguientes etapas de `VISION.md` §10:** personalizar a fondo los espacios, cargar los datos reales del usuario, apps del ecosistema.
- **`npm audit`:** quedan 5 avisos moderados de `glob` dentro de `exceljs` (solo al escribir Excel).
