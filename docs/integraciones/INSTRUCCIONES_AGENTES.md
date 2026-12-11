# Instrucciones para Gemini Tasks, Gemini Neon y Meta Muse

Cómo deben trabajar los agentes externos con Nexus Lunar a través de Google Drive.
**Nexus valida y guarda la información; los agentes solo traducen** lo que el usuario dice, fotografía o pide a archivos que Nexus entiende.

> **Estado:** este documento define el **puente versión 2**. Se activa al terminar el paso R2 del plan corto. Hasta entonces, Nexus solo lee el puente versión 1 (`docs/integraciones/GUIA_INTEGRACIONES.md`). Los archivos que dejen antes en las carpetas nuevas esperan ahí; Nexus los lee cuando se active la versión 2.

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
```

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
| `gasto` | **fecha**, **total**, comercio, categoria, cuenta, conceptos: [{**descripcion**, cantidad, unidad, precio}], notas | Movimiento en Finanzas; los precios alimentan la lista de compras |
| `peso` | **fecha**, **kg** | Registro de peso del día |
| `actividad` | **fecha**, pasos, minutos_activos, kcal | Actividad del día |
| `medicion` | **fecha**, **tipo** (`presion`, `glucosa`, `trigliceridos`, `colesterol`…), **valor**, **unidad** | *Se activa con la fase de salud ampliada; aún no lo envíes* |
| `avance_proyecto` | **proyecto**, **etapa**, **estado**, notas | *Se activa con los contratos del ecosistema; aún no lo envíes* |

**Cuarentena** (Nexus pregunta antes de aplicar): fechas futuras, realidades de hace más de 14 días, montos fuera de lo común y fechas límite que ya pasaron.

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
  "notas": "Día pesado"
}
```

| Campo | Valores |
|---|---|
| `bloques[].estado` | `hecho`, `parcial`, `no_hecho`, `movido`, `cancelado`. **`motivo` es obligatorio** con `parcial`, `no_hecho` y `movido` |
| `comidas[].comida` | `desayuno`, `colacion_manana`, `comida`, `colacion_tarde`, `cena` |
| `comidas[].estado` | `comi_todo`, `parcial`, `otra_cosa` (con `que_comi`), `no_comi` |
| `animo`, `energia`, `intensidad` | 1 a 5 |
| `causa_externa` | Algo ajeno a ti (emergencia, clima, tráfico): esas ausencias no cuentan como falla al aprender |

Con este archivo, Nexus:
1. registra la realidad;
2. la compara con el plan;
3. escribe `NexusLunar/diferencias/AAAA-MM-DD.md` (qué se planeó, qué pasó, las justificaciones y lo que cambia mañana);
4. lo guarda en el historial para aprender.

## 5. Lo que Nexus publica en `NexusLunar/planes/`

Cada plan va en dos archivos: `.json` (`nexus-plan/1`, para el agente) y `.md` (para leerlo tú).

| Plan | Cuándo se publica | Qué trae |
|---|---|---|
| **Diario** | Cada mañana y cuando cambia el plan del día | Bloques con `bloque_id`, hora y título; ajustes y su motivo; menú del día; avisos (sueño corto, clima, molestias) |
| **Semanal** | Al crear o cambiar el borrador y al aprobarlo | Agenda por día, menú, lista de compras, rutina, fechas importantes; dice si es borrador (y su versión) o semana aprobada |
| **Quincenal** | Al empezar cada quincena (según tus días de pago) | Semanas que toca, fechas importantes, avance de metas; montos solo si los permites |
| **Mensual** | El primer día del mes y al cerrarlo | Semanas del mes y su estado, fechas importantes, cumplimiento, descanso y avance de metas |

**Lo que nunca sale**, aunque lo pidas al agente: salud clínica, ánimo, molestias, notas privadas y, salvo que lo permitas en Ajustes → "Qué sale de tu computadora", montos y cuentas. Los bloques de esas áreas salen solo como "privado" con su horario.

## 6. Sincronizar la carpeta en Kubuntu

Google no tiene app oficial de Drive para Linux. La opción recomendada es **rclone**, gratis y confiable, con sincronización en dos sentidos (`bisync`) cada pocos minutos. Los pasos exactos se preparan en el paso R1 del plan corto y quedarán en `docs/integraciones/GUIA_INTEGRACIONES.md`.

| Opción | Ventaja | Desventaja |
|---|---|---|
| **rclone bisync + temporizador** (recomendada) | Gratis; carpeta local real que Nexus puede leer aunque no haya Internet | Configuración inicial de una vez |
| Cuentas en línea de KDE (KIO GDrive) | Viene con Kubuntu | No es una carpeta local real: Nexus no la puede vigilar bien |
| Insync | Muy fácil, parecido a Drive de Windows | De pago |
