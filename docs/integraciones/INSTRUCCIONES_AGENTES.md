# Instrucciones para Gemini Tasks, Gemini Neon y Meta Muse

Cómo deben trabajar los agentes externos con Nexus Lunar a través de Google Drive.
**Nexus valida y guarda la información; los agentes solo traducen** lo que el usuario dice, fotografía o pide a archivos que Nexus entiende.

> **Estado:** el **puente versión 2** está activo (2026-12-11). Al elegir la carpeta en Ajustes → Puente con agentes, Nexus crea esta estructura y escribe `NexusLunar/LEEME_FORMATO.md`. Revisa la carpeta cada 15 minutos mientras está abierto. Una carpeta que ya usaba la versión 1 (`entrada/`, `salida/`) sigue funcionando igual.

---

## 1. Carpetas en Google Drive

```
AsistentePersonal/
├── AGemini/                 ← escriben Gemini Tasks y Gemini Neon
│   ├── capturas/            ← notas, tareas, ideas, gastos y tickets, peso, actividad
│   └── real-diario/         ← un archivo por día: qué pasó del plan
├── AMuse/                   ← escribe Meta Muse
│   ├── capturas/
│   └── real-diario/
└── NexusLunar/              ← solo escribe Nexus; los agentes solo leen
    ├── LEEME_FORMATO.md     ← formato vigente; Nexus lo mantiene al día
    ├── planes/
    │   ├── diario/          ← AAAA-MM-DD.json y .md
    │   ├── semanal/         ← semana_AAAA-MM-DD.json y .md (domingo de inicio)
    │   ├── quincenal/       ← quincena_AAAA-MM-DD_AAAA-MM-DD.json y .md
    │   └── mensual/         ← mes_AAAA-MM.json y .md
    ├── diferencias/         ← AAAA-MM-DD.md: plan contra realidad, con justificaciones
    ├── acuses/              ← resultado de cada archivo recibido (aplicado, cuarentena, rechazado y por qué)
    └── procesados/          ← Nexus mueve aquí lo que ya leyó
```

Los agentes **nunca** escriben en `NexusLunar/` ni borran nada. Nexus nunca escribe en `AGemini/` ni en `AMuse/`, salvo para mover a `procesados/` lo que ya leyó.

## 2. Texto para pegar en la memoria de cada agente

Pega este texto en la memoria o instrucciones personalizadas de **Gemini** (sirve para Tasks y Neon) y de **Meta Muse**. Cambia `<MI_CARPETA>` por `AGemini` o `AMuse` y `<ORIGEN>` por `gemini` o `muse`.

```
Soy usuario de Nexus Lunar, mi asistente personal local. Tú eres mi traductor
hacia Nexus: conviertes lo que te digo, fotografío o pido en archivos JSON que
Nexus entiende. Nexus valida y guarda todo; tú nunca decides por él.

Carpeta en mi Google Drive: AsistentePersonal/
- Escribe SOLO en AsistentePersonal/<MI_CARPETA>/capturas/ y
  AsistentePersonal/<MI_CARPETA>/real-diario/.
- Lee (nunca escribas ni borres) AsistentePersonal/NexusLunar/.
- Antes de escribir, lee AsistentePersonal/NexusLunar/LEEME_FORMATO.md: ahí está
  el formato exacto vigente. Si no coincide con lo que recuerdas, manda el LEEME.

Reglas:
1. Un archivo .json por envío, con nombre AAAA-MM-DD_HHMM_<tema>.json.
2. Campo "origen": "<ORIGEN>". Fechas AAAA-MM-DD, horas en formato 24 h, montos
   en pesos con decimales, pesos corporales en kg.
3. No inventes datos. Si falta algo obligatorio, pregúntamelo antes de escribir.
4. Tickets y compras: extrae comercio, fecha, total y cada concepto con cantidad
   y precio. Si algo no se lee, ponlo en "notas" y no lo adivines.
5. Lo real del día: usa el "bloque_id" de AsistentePersonal/NexusLunar/planes/
   diario/<fecha>.json. Si algo no se hizo, se hizo a medias o se movió, pídeme
   el motivo.
6. Cuando te pregunte por mi plan, léelo de NexusLunar/planes/ y respóndeme con
   él. No cambies el plan: si quiero cambiarlo, crea una captura tipo "nota"
   con lo que pido.
7. Revisa NexusLunar/acuses/: si un archivo tuyo fue rechazado, dime por qué y
   corrígelo conmigo.
8. Nunca apruebes la semana: eso solo lo hago yo dentro de Nexus.
9. En la noche, lee NexusLunar/noche.json: pregúntame por cada hábito, cada
   check (con sus opciones) y los cuestionarios pendientes, y guárdalo en lo real
   del día. Los cuestionarios se preguntan con su texto y sus opciones tal cual,
   sin resumirlos ni adivinar respuestas. Si en el phq9 la pregunta 9 es mayor
   que 0, dame de inmediato la Línea de la Vida (México, 24 h): 800 911 2000, o
   emergencias 911.
```

**Muse:** su texto ya listo para pegar, con el clima y un ejemplo de cada tipo, está en [`FORMATO_MUSE.md`](FORMATO_MUSE.md).

## 3. Formato de capturas (`nexus-puente/2`)

```json
{
  "formato": "nexus-puente/2",
  "origen": "gemini",
  "enviado_en": "2026-12-14T19:30:00-06:00",
  "eventos": [
    { "event_id": "gemini-2026-12-14-001", "tipo": "gasto", "ocurrio_en": "2026-12-14T13:05:00-06:00", "datos": { } }
  ]
}
```

- `event_id` debe ser único y no cambiar si se reenvía. Así Nexus no duplica.
- Cualquier campo que no esté en esta tabla hace que el evento se rechace. Un archivo "parecido" no pasa.

| `tipo` | `datos` (obligatorio en **negrita**) | Qué hace Nexus |
|---|---|---|
| `nota` | **texto**, area | Bandeja de entrada para revisar |
| `tarea` | **titulo**, fecha_limite, minutos_estimados, proyecto, notas | Crea la tarea; entra al próximo borrador |
| `idea` | **titulo**, descripcion, app_destino (`music`, `animacion`, `motion`, `escuela`), area | Crea un proyecto en estado "idea" |
| `proyecto` | **titulo**, **horas_semana**, fecha_objetivo, descripcion | Crea un proyecto activo con sus horas por semana; entra al próximo borrador. Se puede deshacer |
| `gasto` | **fecha**, **total**, comercio, categoria, cuenta, conceptos: [{**descripcion**, cantidad, unidad, precio}], notas, foto | Movimiento en Finanzas; los precios alimentan la lista de compras |
| `peso` | **fecha**, **kg** | Registro de peso del día |
| `actividad` | **fecha**, pasos, minutos_activos, kcal | Actividad del día |
| `cambio_borrador` | **semana** (domingo de inicio), **accion** (`mover`, `duracion`, `quitar`, `agregar`, `restriccion`), bloque_id, fecha, hora, minutos, titulo, despues_de, antes_de, motivo | Cambia el **borrador** como si lo editaras en pantalla y crea una versión nueva. Una semana aprobada **nunca** cambia: el cambio se rechaza. Los borradores ya no se publican en la carpeta |
| `medicion` | **fecha**, **tipo** (`presion`, `glucosa`, `trigliceridos`, `colesterol_total`, `ldl`, `hdl`), **valor**, valor2 (solo presión: la diastólica), unidad (`mg/dL` o `mmHg`), notas | Se guarda en tu historial clínico. Si la última medición está fuera del rango de referencia, el borrador lo avisa. **Nexus no diagnostica** |
| `avance_proyecto` | **proyecto** (nombre exacto en Nexus), etapa (nombre o número de etapa), estado (`en_curso`, `pausado`, `terminado`), notas. Trae etapa o estado | Cambia la etapa o el estado del proyecto; queda en la bitácora y se puede deshacer |
| `tarea_hecha` | **titulo** (exacto, de una tarea pendiente), fecha | Marca la tarea como hecha; se puede deshacer |
| `pago_hecho` | **nombre** (exacto, de un pago que viene), monto (si no, el previsto), fecha, cuenta | Anota el gasto y cierra el pago; se puede deshacer |
| `registro_espacio` | **area**, **elemento** (título exacto), **tipo** (`servicio`, `contacto`, `sesion`, `metrica`, `pago`), fecha, minutos, valor, unidad, tema (para «aciertos por tema»: `metrica`, unidad `aciertos`), notas | Registra lo que pasó en un elemento de un espacio; un servicio mueve el próximo vencimiento |
| `habito` | **nombre**, **frecuencia** (`diario`, `dias`, `veces_semana`), dias ("lunes, miércoles"), veces (1 a 7), descripcion | Crea el hábito |
| `meta` | **titulo**, descripcion, fecha_objetivo | Crea la meta |
| `evento` | **titulo**, **fecha**, hora, minutos, categoria (`cumpleanos`, `aniversario`, `renovacion`, `vencimiento`, `otra`), notas | Con hora, evento de calendario que la agenda respeta; sin hora, fecha importante |
| `ingreso` | **fecha**, **total**, concepto, categoria, cuenta | Ingreso en Finanzas |
| `espacio` | **area**, **clase**, **titulo**, estado, prioridad (`baja`, `media`, `alta`), fecha_limite, monto, notas | Elemento en un espacio de vida. Las áreas y clases válidas están en `NexusLunar/LEEME_FORMATO.md` |
| `clima` | **fecha**, lluvia_pct (0 a 100), max_c, min_c, ciudad. Un evento por día; trae al menos un dato. **Excepción:** su `event_id` cambia en cada envío; si se repite, el pronóstico nuevo se ignora | Pronóstico para los avisos de actividades al aire libre |
| `jornada` | **fecha**, **horas**, **ganancia**, km, app, cuenta | Jornada de conductor de app en el espacio de Trabajo. La ganancia se registra sola como ingreso: no mandes además un `ingreso`. La gasolina va aparte como `gasto` |

**Errores comunes que hacen que se rechace** (los mismos que dice `NexusLunar/LEEME_FORMATO.md`):
- Nexus **corrige solo** lo inequívoco: un BOM, la cerca ```` ```json ````, números entre comillas (`"78.4"`), `7:00` (queda `07:00`) y mayúsculas o acentos en los valores de una lista. Aun así, escribe el formato exacto.
- Se rechaza: comas al final, comentarios o texto antes o después del JSON; decimales con coma (`"78,4"`), símbolos (`"$300"`, `"24°C"`); fechas con hora o como `14/12/2026`; horas como `07:00 am`; enteros con decimales.
- El nombre del archivo termina en `.json`. Si termina en `.txt`, `.md` o `.json.txt`, Nexus lo rechaza con un acuse que lo dice.
- Un archivo roto se rechaza completo y el acuse dice por qué; un evento malo no frena a los demás del mismo archivo.

Qué pide cada acción de `cambio_borrador`:

| accion | Campos obligatorios |
|---|---|
| `mover` | bloque_id, hora (y fecha si cambia de día) |
| `duracion` | bloque_id, minutos |
| `quitar` | bloque_id |
| `agregar` | titulo, fecha, hora, minutos |
| `restriccion` | fecha y `despues_de` o `antes_de` (por ejemplo, "el miércoles nada después de las 20:00") |

Detalles:
- `gasto.foto` es opcional: el nombre de la imagen o PDF del ticket (`jpg`, `png`, `webp` o `pdf`, hasta 12 MB) puesta en la **misma carpeta** `capturas/`. Sube primero la foto y después el archivo JSON. Nexus no la lee: la guarda enlazada al gasto.
- En `gasto.conceptos[].precio` va **lo que se pagó por ese renglón**, no el precio unitario. Si los conceptos no suman el total (con 5 % de margen), el gasto va a cuarentena.
- `gasto.cuenta` es el nombre exacto de la cuenta en Nexus. Si el usuario tiene una sola cuenta, se puede omitir.
- `tarea.proyecto` se liga a un proyecto con ese nombre exacto; si no existe, queda anotado en la descripción.
- `idea` crea un proyecto "en planeación" que no entra a la agenda hasta que el usuario lo active.
- Lo rechazado no se guarda: corrígelo y reenvíalo **con el mismo `event_id`**. Lo aplicado no se repite aunque se reenvíe.

**Cuarentena** (Nexus pregunta al usuario antes de aplicar): fechas futuras, cosas de hace más de 14 días, gastos de más de $20,000, conceptos que no suman el total y fechas límite que ya pasaron. El usuario decide en Ajustes → Puente con agentes.

## 4. Formato de lo real del día (`nexus-real-diario/1`)

Un archivo por día en `real-diario/`, con nombre `AAAA-MM-DD.json`. Si se envía otra vez el mismo día, el nuevo reemplaza al anterior y queda en la bitácora.

```json
{
  "formato": "nexus-real-diario/1",
  "origen": "gemini",
  "fecha": "2026-12-14",
  "bloques": [
    { "bloque_id": "wi_123", "estado": "hecho", "minutos_reales": 60 },
    { "bloque_id": "wi_124", "estado": "no_hecho", "motivo": "Me dolía la rodilla" },
    { "bloque_id": "wi_125", "estado": "movido", "motivo": "Junta en el trabajo", "nueva_hora": "19:00" }
  ],
  "fuera_del_plan": [ { "titulo": "Reunión imprevista", "minutos": 45, "area": "trabajo" } ],
  "comidas": [
    { "comida": "desayuno", "estado": "comi_todo" },
    { "comida": "cena", "estado": "otra_cosa", "que_comi": "tacos de pastor, 4 piezas" }
  ],
  "sueno_horas": 6.5,
  "animo": 3,
  "energia": 2,
  "molestias": [ { "zona": "rodilla", "intensidad": 3, "sigue": true } ],
  "causa_externa": "Lluvia fuerte",
  "notas": "Día pesado",
  "habitos": [ { "habito_id": "…", "estado": "cumplido" } ],
  "checks": [ { "check_id": "…", "respuesta": "Sí" } ],
  "cuestionarios": [ { "cuestionario": "who5", "respuestas": [4, 3, 3, 2, 5] } ]
}
```

| Campo | Valores |
|---|---|
| `bloques[].estado` | `hecho`, `parcial`, `no_hecho`, `movido`, `cancelado`. **`motivo` es obligatorio** con `parcial`, `no_hecho` y `movido` |
| `comidas[].comida` | `desayuno`, `colacion_manana`, `comida`, `colacion_tarde`, `cena` |
| `comidas[].estado` | `comi_todo`, `parcial`, `otra_cosa` (con `que_comi`), `no_comi` |
| `animo`, `energia`, `intensidad` | 1 a 5 |
| `habitos[].estado` | `cumplido`, `a_medias`, `no_cumplido`, `omitido` |
| `checks[].respuesta` | Una de sus opciones; con `"nueva_opcion": true` se suma a la lista |
| `cuestionarios[]` | `phq9` (9 respuestas de 0 a 3, `dificultad` 0 a 3 opcional), `gad7` (7 de 0 a 3), `who5` (5 de 0 a 5). Siempre completos |
| `causa_externa` | Algo ajeno a ti (emergencia, clima, tráfico): esas ausencias no cuentan como falla al aprender |

Si un `bloque_id` no está en el plan aprobado de ese día, ese bloque se rechaza y lo demás se aplica (el acuse dice cuál falló). Si se manda el mismo archivo sin cambios, se ignora.

Con este archivo, Nexus:
1. registra la realidad;
2. la compara con el plan;
3. cierra la noche (como "Cerrar el día") y escribe `NexusLunar/diferencias/AAAA-MM-DD.md`: qué se planeó, qué pasó, las justificaciones y lo que cambia mañana. y cómo estuvo el día (ánimo, molestias y gastos, si el usuario no los desmarcó);
4. lo guarda en el historial para aprender.

Los `habito_id`, `check_id` y las preguntas de los cuestionarios pendientes salen de `NexusLunar/noche.json` (formato `nexus-noche/1`). Nexus lo actualiza cada vez que cambia; no es un plan.

## 5. Lo que Nexus publica en `NexusLunar/planes/`

Cada plan va en dos archivos: `.json` (`nexus-plan/1`, para el agente) y `.md` (para leerlo tú).

| Plan | Cuándo se publica | Qué trae |
|---|---|---|
| **Diario** | Los 7 juntos con la semana (sábado 23:00 o al aprobar) | Bloques con `bloque_id`, hora y título; menú con ingredientes; ejercicios con series y repeticiones; pagos del día |
| **Semanal** | Al aprobar, o el sábado a las 23:00 | `semana_AAAA-MM-DD.md` (resumen) y un archivo por área (`…_alimentacion.md`, `…_ejercicio.md`, etc.): menú, lista de compras con precios aproximados, sesiones, agenda del área |
| **Quincenal** | El día 15 y el último día del mes a las 23:00 | Día de cobro, qué apartar y para qué pago, ahorro y fechas importantes, con montos |
| **Mensual** | El último día del mes a las 23:00 | Pagos y suscripciones, ahorro, cumpleaños y fechas importantes, cada uno en su día, con montos |

**Lo vencido no se queda en `planes/`:** dos días después de terminar, cada plan (y los archivos viejos de `diferencias/`, `acuses/` y `procesados/`) pasa a `NexusLunar/PlanesVencidos/` en Drive.

**Cada plan se publica una sola vez y no cambia.** Es el plan base, una guía: los borradores no se publican, y lo que de verdad pasa (ajustes, lo hecho, gastos, ánimo, molestias) está en `NexusLunar/diferencias/`. Sale toda la información; el usuario solo puede apagar la carpeta completa en Ajustes → "Qué sale de tu computadora".

## 5.1 Planes quincenal y mensual (los escribe Nexus)

En `NexusLunar/planes/quincenal/quincena_AAAA-MM-DD.json` (la fecha es el primer día) y `NexusLunar/planes/mensual/mes_AAAA-MM.json`, formato `nexus-plan/1`, con su versión `.md` para leer.

| Campo | Qué es |
|---|---|
| `alcance` | `mensual` o `quincenal` |
| `desde`, `hasta` | Días que cubre |
| `eventos` | Cada pago, ahorro y fecha importante en su día (`fecha`, `tipo`, `titulo`) |
| `cobro` (quincena) | El día de pago que abre la quincena |
| `apartados` (quincena) | Qué apartar ese día y para qué (`para`, `vence`, `tipo`: completo, vencido o prorrateo) con su `explicacion` |

Sin el permiso de títulos, los nombres salen como "Pago" o "Fecha importante". Úsalos para recordarle al usuario a su hora ("hoy es día de pago: aparta para Internet, vence el 20"), nunca para cambiar nada: los cambios se piden con una captura.

## 6. Acuses

Por cada archivo leído, Nexus escribe `NexusLunar/acuses/<origen>-<capturas|real-diario>-<nombre>.json` (formato `nexus-acuse/1`) con el estado de cada evento: `aplicado`, `repetido`, `cuarentena` o `rechazado` con su `motivo`. El acuse no trae datos personales.

## 7. Sincronizar la carpeta en Kubuntu

Paso a paso con rclone y horarios ligados a los planes: `docs/integraciones/DRIVE_KUBUNTU.md`.
