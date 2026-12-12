# Contexto para la siguiente sesión (escrito el 2026-12-12)

Documento de traspaso entre conversaciones. Dice **dónde quedó Nexus Lunar, qué se decidió y qué sigue**,
en orden. Es temporal: se borra con `docs/temporal/` al terminar Nexus. Lo vigente sigue en `VISION.md`
(hacia dónde va), `docs/NEXUS.md` (qué hace hoy), `docs/ARQUITECTURA.md` (cómo está hecho) y
`docs/INTERFAZ.md` (cómo habla la pantalla con el motor). El detalle de lo pendiente vive en
`docs/temporal/PENDIENTES.md`.

---

## 0. Lo primero al retomar

1. **Werewolf_IA (centro de IA):** decisiones y 7 preguntas abiertas en
   `/home/dante/PROYECTOS/Werewolf_IA/PLAN.md`. El usuario pidió **no inferir, preguntar**.
   **No mover código** hasta aprobar un plan. (La carpeta `PROYECTOS/Werewolf`, con Remotion, es otra cosa.)
2. **Pendientes fuera de interfaz y limpieza** que esperan su decisión (preguntados antes del clear):
   - A. Clima: escribir solo la ciudad (sale su nombre) o detectarla por internet (sale la IP).
   - B. Cuestionarios PHQ-9, GAD-7 y WHO-5: construirlos o no.
   - C. Despensa de tickets: cómo se da por consumida (hoy el plan no la descuenta).
   - D. Hábitos de un momento (agua, vitamina): aviso puntual en vez de 30 min.
   - E. Detalles de tickets: deshacer en un paso, guardar renglones de un comprobante sin gasto, enlazar la imagen a un gasto que llegó en texto.
   - F. Subir a GitHub los commits locales y unir a `main`.
   - Además: servicios reales sin probar (Gemini/Muse escribiendo en Drive, CSV de banco, Google Fit, ActivityWatch, Open-Meteo) y `client_id` propio de rclone antes de abril de 2027.

## 1. Estado actual (2026-12-12)

- **Rama:** `pruebas/perfiles`. **Hay commits locales sin subir** (desde `995d016`): peticiones anotadas,
  corrección del ticket duplicado y borrador del Centro de IA. Subir solo si el usuario lo pide.
  **No está unida a `main`** (el bloque C va por delante).
- **Base de datos:** esquema v39. **Pruebas:** 351 (`npm test`), `npm run check` limpio, F1.14 49/49, simulación 44/44, 8 perfiles con 624 reglas sin fallas.
- **Datos:** `data/` es la persona ficticia **Demo 40 completa**. Semanas del 6 y del 13 de diciembre aprobadas y publicadas. `data/real/` no se toca ni se copia (al armar una copia de `data/`, copiar solo `db`, `knowledge` y `files`).
- **Cómo abrir:** `./iniciar_nexus_lunar.sh` (ventana propia). En modo navegador, cerrar la pestaña no apaga el motor. Si está abierto, hay que cerrarlo y abrirlo para que use código nuevo.
- **Carpeta compartida:** publicada con el código nuevo; respaldo semanal a Drive activo. Los dos planes viejos se borraron.
- **Pruebas con copia:** quitar antes la carpeta compartida real y apagar el respaldo a Drive en la copia.

## 2. Orden de trabajo decidido por el usuario

1. **Bloque C del motor** ✅ (sección 3).
2. **Interfaz final** (sección 4): primero la idea, luego bocetos, luego estilo, luego pantalla por pantalla, conectando lo que falte en el motor. El usuario vio varias fallas de la interfaz actual y quiere corregirlas ahí.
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
detectar qué falta en el motor. Contrato con el motor: `docs/INTERFAZ.md` (185 rutas aprox.; 30 sin pantalla).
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
- **Agenda:** hábitos de un momento (tomar agua, vitamina) ocupan 30 min; podrían ser avisos puntuales como los pagos.
- **Huecos del motor** (`PENDIENTES.md` §3): datos clínicos con rangos fijos, preferencias por pieza desde el asistente y el puente.
- **Siguientes etapas de `VISION.md` §10:** personalizar a fondo los espacios, cargar los datos reales del usuario, apps del ecosistema.
- **`npm audit`:** quedan 5 avisos moderados de `glob` dentro de `exceljs` (solo al escribir Excel).
