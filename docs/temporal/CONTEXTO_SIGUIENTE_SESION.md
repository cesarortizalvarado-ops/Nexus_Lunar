# Contexto para la siguiente sesión (escrito el 2026-12-12)

Documento de traspaso entre conversaciones. Dice **dónde quedó Nexus Lunar, qué se decidió y qué sigue**,
en orden. Es temporal: se borra con `docs/temporal/` al terminar Nexus. Lo vigente sigue en `VISION.md`
(hacia dónde va), `docs/NEXUS.md` (qué hace hoy), `docs/ARQUITECTURA.md` (cómo está hecho) y
`docs/INTERFAZ.md` (cómo habla la pantalla con el motor). El detalle de lo pendiente vive en
`docs/temporal/PENDIENTES.md`.

---

## 1. Estado actual

- **Rama:** `pruebas/perfiles`, igual a `main` en GitHub (todo subido).
- **Base de datos:** esquema v38. **Pruebas:** 340 de 340 (`npm test`), `npm run check` limpio, semana de prueba F1.14 49/49, simulación 44/44, 8 perfiles con 0 hallazgos.
- **Datos:** `data/` es la persona ficticia **Demo 40 completa** (cargada con `npm run seed:completo`). La semana del 13 al 19 de diciembre de 2026 **ya la aprobó el usuario** (10:12Z del 12 de diciembre). `data/real/` no se toca nunca.
- **Ajustes de `data/`:** carpeta compartida `/home/dante/AsistentePersonal` (se sincroniza con Drive cada hora con el temporizador `nexus-drive-sync`), IA con Ollama y modelo `gemma4:12b`.
- **Cómo abrir:** `./iniciar_nexus_lunar.sh` (ventana propia) o `NEXUS_LUNAR_VENTANA=navegador ./iniciar_nexus_lunar.sh` (navegador, en `http://127.0.0.1:4318`). Los avisos rojos de Wayland/Vulkan al abrir la ventana propia no son errores de Nexus.

### Hecho el 2026-12-12 (plan del motor B1 a B8 y correcciones del chat)

| Qué | Commit |
|---|---|
| Entrega de planes encendida y al momento de aprobar; si no hay carpeta, la pide (selector nativo en la ventana propia) (H-68) | 978f3e5 |
| Tu etiqueta de la biblioteca manda; se retiró el ajuste manual de inferencias (H-69) | 1da9147 |
| Pagos y ahorro como avisos puntuales a las 10:00, sin ocupar tiempo | c6a717c |
| Despensa con caducidad (v38), ocio protegido, pausa de 10 min tras 6 h | 0ed4b50 |
| Bitácora sin ruido del armado automático, `seed-demo-40` seguro, aprobar arriba del borrador, dependencias de `exceljs` (O-53, O-54, H-67, O-51) | 7e72576 |
| `npm run seed:completo` (Demo 40 con datos para todas las pantallas) | f64bc9d |
| Sin montos dentro de los títulos de la quincena y el mes (H-73) | 959aab5 |
| Chat: fechas resueltas por Nexus, agenda del día, pagos con fecha y molestias registradas sin IA (H-70, H-71, H-72) | 0afd698 |
| Gemma 4 12B como modelo principal; en los planes, descanso, ocio y avisos de pago o ahorro con nombre y sin montos (H-74) | 4f0e944 |

---

## 2. Orden de trabajo decidido por el usuario

1. **Bloque C del motor** (sección 3): lo que cambia qué debe mostrar la interfaz.
2. **Interfaz final** (sección 4): se itera primero la idea, luego bocetos, luego estilo, luego se construye pantalla por pantalla, conectando lo que falte en el motor.
3. **Limpieza del código al final** (sección 5): cuando la interfaz esté hecha, para no limpiar dos veces.

Reglas de siempre: un solo plan por bloque, se ajusta una vez y se ejecuta completo; commit y push por parte;
solo datos ficticios; respuestas en español y lenguaje simple; reportar implementado / parcial / pendiente.

---

## 3. Bloque C del motor (propuesto, falta la confirmación final del usuario)

| Paso | Qué hace |
|---|---|
| **C1 · Un solo modelo** | Ajustes deja un solo selector "Modelo de IA" que hace todo (chat, copiloto, lectura de tickets, cola nocturna/sábado). Se retiran las 4 categorías del "enrutador" (`modelRouter` en `src/application/system/ecosystem-hub-service.js`; hoy solo lo usa la bóveda de tickets en `receipt-vault-service.js`). Por defecto `gemma4:12b`. Antes, probar que Gemma 4 12B lea bien un ticket ficticio (hoy la visión usaba `gemma4:e4b`) |
| **C2 · Planes detallados** | **Semanal:** un archivo general resumido + uno detallado por área: Alimentación (menú de 7 días con recetas y porciones, lista de compras, lo que usa de la despensa), Ejercicio (sesiones con ejercicios, series, repeticiones, descansos y lo que cuida por molestias), Proyectos y tareas (avance por etapa), Hábitos y rutinas, Aprendizaje, Creativo, Hogar, Trabajo, Vida y ocio, Pagos y ahorro (fechas y nombres, sin montos). **Diario:** los 7 días se crean juntos, cada uno con bloques, menú, ejercicio y avisos del día. Código actual: `src/application/system/bridge-v2-service.js` (`dailyPlan`, `weeklyPlan`, `publishPlans`) y `src/application/planning/period-view-service.js` (`publishOutlook`) |
| **C3 · Horarios de subida** | Por defecto a las **23:00**, con opción de cambiar horas en Ajustes. **Sábado:** semanal + archivos por área + 7 diarios. **Día 14:** la quincena que empieza el 16. **Último día del mes** (31, 30, 29 o 28): el mes siguiente + la quincena que empieza el día 1. Los planes deben estar listos para Gemini y Muse antes de las 7:00. Hoy se publica cada 15 min si algo cambió y al aprobar (`week.draft.approve` → `bridgeService.deliverPlans()`); las quincenas dependen de `period.paydays` (por defecto 15 y fin de mes) |
| **C4 · Aprobación automática** | Si la semana no está aprobada a las 23:00 del sábado, Nexus la sella sola: en la bitácora queda "aprobada automáticamente" y a la mañana siguiente lo avisa. Si no hay borrador, lo arma y lo sella. Cambia la regla escrita en `CLAUDE.md`, `AGENTS.md` y `VISION.md` ("el plan semanal solo se sella con mi aprobación") por "con mi aprobación o, si no apruebo, sola el sábado a las 23:00". El plan aprobado sigue sin modificarse nunca. Código: `week-auto-build-service.js` (hoy arma el sábado desde las 21:00), `week-draft-service.js` (sello) |
| **C5 · Lo demás que espera aprobación** | Lo que la IA solo "mencionó": se descarta solo a las 48 h (no se anota). Capturas del puente en cuarentena: siguen esperando y Inicio recuerda cuántas hay. Propuestas de la IA: se descartan a los 7 días. Purga y restaurar respaldo: **nunca automáticas**. Revisar al implementar si hay más puntos (ajustes PLANNED de la noche, sugerencias del módulo viejo de adaptación) |
| **C6 · Cierre** | Pruebas, prueba real con Gemma, subida real a la carpeta compartida, documentos (`VISION.md`, `CLAUDE.md`, `AGENTS.md`, `NEXUS.md`, `ARQUITECTURA.md`, `INTERFAZ.md`), commit y push |

**Tres confirmaciones que faltan del usuario antes de ejecutar C:**
1. Cambiar la regla de aprobación como dice C4.
2. Archivos de Salud, Fiscal y Familia: la propuesta es que **no** salgan de la computadora (hoy salen como "Privado").
3. Si una noche se ajusta el día siguiente, volver a subir solo ese día a las 23:00 marcado como "ajustado".

---

## 4. Interfaz final (idea de partida para iterar)

**Objetivo:** pensarla ya como la interfaz final, aunque algunos espacios sigan genéricos. Cada espacio con
huecos listos para lo que recomendaron los expertos (`docs/temporal/expertos/SINTESIS.md`); el rediseño debe
detectar qué falta en el motor. Contrato con el motor: `docs/INTERFAZ.md` (185 rutas; 30 sin pantalla).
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

- **Respaldo semanal a Drive:** sigue apagado en `data/` (los planes sí llegan a Drive). Pasos en `docs/integraciones/DRIVE_KUBUNTU.md`.
- **rclone:** el `client_id` compartido de Google tendrá límites desde el 1 de abril de 2027; conviene crear uno propio.
- **Agenda:** hábitos de un momento (tomar agua, vitamina) ocupan 30 min; podrían ser avisos puntuales como los pagos.
- **Huecos del motor** (`PENDIENTES.md` §3): datos clínicos con rangos fijos, preferencias por pieza desde el asistente y el puente, precios de tickets en la lista de compras (H-5).
- **Siguientes etapas de `VISION.md` §10:** personalizar a fondo los espacios, cargar los datos reales del usuario, apps del ecosistema.
- **`npm audit`:** quedan 5 avisos moderados de `glob` dentro de `exceljs` (solo al escribir Excel).
