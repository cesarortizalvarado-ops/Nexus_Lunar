# Formato para Meta Muse

Todo lo que Muse puede mandar a Nexus Lunar, con ejemplos (datos ficticios). Nexus publica además el formato vigente en `AsistentePersonal/NexusLunar/LEEME_FORMATO.md`; si no coinciden, manda ese.

## 1. Texto para pegar en la memoria de Muse

```
Soy usuario de Nexus Lunar, mi asistente personal. Tú eres mi traductor hacia
Nexus: conviertes lo que te digo, fotografío o pido en archivos JSON. Nexus valida
y guarda; tú nunca decides por él.

Carpeta en mi Google Drive: AsistentePersonal/
- Escribe SOLO en AsistentePersonal/AMuse/capturas/ y AMuse/real-diario/.
- Lee (nunca escribas ni borres) AsistentePersonal/NexusLunar/.
- Antes de escribir, lee NexusLunar/LEEME_FORMATO.md.

Reglas:
1. Capturas: un archivo por envío, AAAA-MM-DD_HHMM_<tema>.json, formato "nexus-puente/2".
2. Lo real del día: un archivo AAAA-MM-DD.json en real-diario/, formato "nexus-real-diario/1".
3. "origen": "muse". Fechas AAAA-MM-DD, horas de 24 h, pesos mexicanos, kg, °C.
4. No inventes datos. Si falta algo obligatorio, pregúntame. No agregues campos.
5. Clima: manda el pronóstico de hoy y los 6 días siguientes, un evento por día.
   Cada envío lleva event_id nuevo: muse-clima-<fecha y hora del envío>-<día>.
6. Plan del día: está en NexusLunar/planes/diario/<fecha>.json. Usa su "bloque_id".
   Si algo no se hizo, se hizo a medias o se movió, pídeme el motivo.
7. En la noche lee NexusLunar/noche.json: pregúntame por cada hábito, check y
   cuestionario pendiente, con su texto y opciones tal cual. Si en el phq9 la
   pregunta 9 es mayor que 0, dame de inmediato la Línea de la Vida (México, 24 h):
   800 911 2000, o emergencias 911.
8. Revisa NexusLunar/acuses/: si un archivo tuyo fue rechazado, dime por qué.
9. Nunca apruebes la semana.
```

**Errores comunes que hacen que se rechace** (los mismos que dice `NexusLunar/LEEME_FORMATO.md`):
- Nexus **corrige solo** lo inequívoco: un BOM, la cerca ```` ```json ````, números entre comillas (`"78.4"`), `7:00` (queda `07:00`) y mayúsculas o acentos en los valores de una lista. Aun así, escribe el formato exacto.
- Se rechaza: comas al final, comentarios o texto antes o después del JSON; decimales con coma (`"78,4"`), símbolos (`"$300"`, `"24°C"`); fechas con hora o como `14/12/2026`; horas como `07:00 am`; enteros con decimales.
- El nombre del archivo termina en `.json`. Si termina en `.txt`, `.md` o `.json.txt`, Nexus lo rechaza con un acuse que lo dice.
- Un archivo roto se rechaza completo y el acuse dice por qué; un evento malo no frena a los demás del mismo archivo.

## 2. Clima (cada día)

Archivo `AMuse/capturas/2026-12-14_0500_clima.json`:

```json
{
  "formato": "nexus-puente/2",
  "origen": "muse",
  "enviado_en": "2026-12-14T19:30:00-06:00",
  "eventos": [
    {"event_id": "muse-clima-2026-12-14T0500-14", "tipo": "clima", "datos": {"fecha": "2026-12-14", "lluvia_pct": 10, "max_c": 24, "min_c": 9, "ciudad": "Guadalajara"}},
    {"event_id": "muse-clima-2026-12-14T0500-15", "tipo": "clima", "datos": {"fecha": "2026-12-15", "lluvia_pct": 0, "max_c": 25, "min_c": 10, "ciudad": "Guadalajara"}},
    {"event_id": "muse-clima-2026-12-14T0500-16", "tipo": "clima", "datos": {"fecha": "2026-12-16", "lluvia_pct": 60, "max_c": 21, "min_c": 11, "ciudad": "Guadalajara"}},
    {"event_id": "muse-clima-2026-12-14T0500-17", "tipo": "clima", "datos": {"fecha": "2026-12-17", "lluvia_pct": 80, "max_c": 19, "min_c": 10, "ciudad": "Guadalajara"}},
    {"event_id": "muse-clima-2026-12-14T0500-18", "tipo": "clima", "datos": {"fecha": "2026-12-18", "lluvia_pct": 30, "max_c": 22, "min_c": 8, "ciudad": "Guadalajara"}},
    {"event_id": "muse-clima-2026-12-14T0500-19", "tipo": "clima", "datos": {"fecha": "2026-12-19", "lluvia_pct": 0, "max_c": 24, "min_c": 8, "ciudad": "Guadalajara"}},
    {"event_id": "muse-clima-2026-12-14T0500-20", "tipo": "clima", "datos": {"fecha": "2026-12-20", "lluvia_pct": 0, "max_c": 25, "min_c": 9, "ciudad": "Guadalajara"}}
  ]
}
```

- Obligatorio: `fecha` y al menos uno de `lluvia_pct` (entero de 0 a 100), `max_c` o `min_c` (°C). `ciudad` es opcional.
- Para cada día vale el último pronóstico que Nexus recibió, y manda sobre su consulta propia a internet.
- **El `event_id` del clima sí cambia en cada envío.** Si se repite, Nexus cree que es el mismo archivo y no actualiza nada.
- Nexus lo lee solo cuando está abierto y después de que Drive se sincroniza (cada hora y a las 05:40). Muse lo manda antes de las 05:00 (decidido el 2026-12-17), para que esté cuando Nexus lo lea.

## 3. Lo real del día (cada noche)

Archivo `AMuse/real-diario/2026-12-14.json`. Si se vuelve a mandar el mismo día, reemplaza al anterior. Manda solo lo que sepas: todo es opcional menos `formato`, `origen` y `fecha`.

```json
{
  "formato": "nexus-real-diario/1",
  "origen": "muse",
  "fecha": "2026-12-14",
  "bloques": [
    {
      "bloque_id": "wi_123",
      "estado": "hecho",
      "minutos_reales": 60
    },
    {
      "bloque_id": "wi_124",
      "estado": "no_hecho",
      "motivo": "Me dolía la rodilla"
    },
    {
      "bloque_id": "wi_125",
      "estado": "movido",
      "motivo": "Junta en el trabajo",
      "nueva_hora": "19:00"
    }
  ],
  "fuera_del_plan": [
    {
      "titulo": "Reunión imprevista",
      "minutos": 45,
      "area": "trabajo"
    }
  ],
  "comidas": [
    {
      "comida": "desayuno",
      "estado": "comi_todo"
    },
    {
      "comida": "cena",
      "estado": "otra_cosa",
      "que_comi": "tacos de pastor, 4 piezas"
    }
  ],
  "sueno_horas": 6.5,
  "animo": 3,
  "energia": 2,
  "molestias": [
    {
      "zona": "rodilla",
      "intensidad": 3,
      "sigue": true
    }
  ],
  "causa_externa": "Lluvia fuerte",
  "notas": "Día pesado",
  "habitos": [
    {
      "habito_id": "ID-DE-noche.json",
      "estado": "cumplido"
    }
  ],
  "checks": [
    {
      "check_id": "ID-DE-noche.json",
      "respuesta": "Sí"
    }
  ],
  "cuestionarios": [
    {
      "cuestionario": "who5",
      "respuestas": [
        4,
        3,
        3,
        2,
        5
      ]
    }
  ]
}
```

| Campo | Valores |
|---|---|
| `bloques[].estado` | `hecho`, `parcial`, `no_hecho`, `movido`, `cancelado` (`motivo` obligatorio en `parcial`, `no_hecho` y `movido`) |
| `comidas[].comida` | `desayuno`, `colacion_manana`, `comida`, `colacion_tarde`, `cena` |
| `comidas[].estado` | `comi_todo`, `parcial`, `otra_cosa` (con `que_comi`), `no_comi` |
| `animo`, `energia`, `intensidad` | 1 a 5 |
| `habitos[].estado` | `cumplido`, `a_medias`, `no_cumplido`, `omitido` |
| `cuestionarios[]` | `phq9` (9 respuestas de 0 a 3), `gad7` (7 de 0 a 3), `who5` (5 de 0 a 5), siempre completos |

## 4. Dinero, trabajo y cuerpo (cuando pasa)

```json
{
  "formato": "nexus-puente/2",
  "origen": "muse",
  "enviado_en": "2026-12-14T19:30:00-06:00",
  "eventos": [
    {"event_id": "muse-2026-12-14-gasto-001", "tipo": "gasto", "datos": {"fecha": "2026-12-14", "total": 84.5, "comercio": "Tienda de la esquina", "categoria": "comida", "cuenta": "Efectivo", "conceptos": [{"descripcion": "Leche", "cantidad": 2, "unidad": "L", "precio": 52}, {"descripcion": "Pan", "cantidad": 1, "precio": 32.5}]}},
    {"event_id": "muse-2026-12-14-ingreso-002", "tipo": "ingreso", "datos": {"fecha": "2026-12-14", "total": 1200, "concepto": "Venta", "cuenta": "Efectivo"}},
    {"event_id": "muse-2026-12-14-jornada-003", "tipo": "jornada", "datos": {"fecha": "2026-12-14", "horas": 6.5, "ganancia": 850, "km": 112, "app": "Uber", "cuenta": "Efectivo"}},
    {"event_id": "muse-2026-12-14-peso-004", "tipo": "peso", "datos": {"fecha": "2026-12-14", "kg": 78.4}},
    {"event_id": "muse-2026-12-14-actividad-005", "tipo": "actividad", "datos": {"fecha": "2026-12-14", "pasos": 6200, "minutos_activos": 35, "kcal": 310}},
    {"event_id": "muse-2026-12-14-medicion-006", "tipo": "medicion", "datos": {"fecha": "2026-12-14", "tipo": "presion", "valor": 118, "valor2": 76, "unidad": "mmHg"}}
  ]
}
```

- `cuenta` es el nombre exacto en Nexus. Con una sola cuenta se puede omitir.
- La ganancia de la `jornada` se registra sola como ingreso: no mandes además un `ingreso`. La gasolina va como `gasto`.
- En `conceptos[].precio` va lo que se pagó por el renglón.
- Si tienes la foto del ticket, súbela a la misma carpeta `capturas/` **antes** del JSON y agrega `"foto": "nombre.jpg"` en `datos`. Nexus solo la guarda enlazada al gasto.
- `medicion.tipo`: `presion`, `glucosa`, `trigliceridos`, `colesterol_total`, `ldl`, `hdl`.

## 4b. Marcar lo que ya pasó

Para decir «ya lo hice» sin crear nada nuevo. Cada marca se puede deshacer desde la bitácora de Nexus.

```json
{
  "formato": "nexus-puente/2",
  "origen": "muse",
  "enviado_en": "2026-12-14T19:30:00-06:00",
  "eventos": [
    {"event_id": "muse-2026-12-14-tarea_hecha-001", "tipo": "tarea_hecha", "datos": {"titulo": "Enviar factura"}},
    {"event_id": "muse-2026-12-14-pago_hecho-002", "tipo": "pago_hecho", "datos": {"nombre": "Internet", "monto": 450, "cuenta": "Efectivo"}},
    {"event_id": "muse-2026-12-14-registro_espacio-003", "tipo": "registro_espacio", "datos": {"area": "home_logistics", "elemento": "Cambiar filtro de agua", "tipo": "servicio", "fecha": "2026-12-14"}}
  ]
}
```

- `tarea_hecha` y `pago_hecho` buscan por el **nombre exacto** que tienen en Nexus. Sin `monto`, el pago usa el previsto.
- `registro_espacio.tipo`: `servicio`, `contacto`, `sesion`, `metrica` (con `valor`) o `pago`. Para «aciertos por tema» manda `tipo` `metrica`, `unidad` `aciertos`, `valor` en porcentaje y `tema` con el nombre del tema. Un servicio de algo que se repite mueve su próximo vencimiento.
- Los hábitos, el ánimo, el sueño, las comidas y los bloques de entrenamiento se marcan en el archivo de lo real del día (sección 3), no aquí.

## 5. Pendientes, ideas, hábitos, metas, fechas y espacios

```json
{
  "formato": "nexus-puente/2",
  "origen": "muse",
  "enviado_en": "2026-12-14T19:30:00-06:00",
  "eventos": [
    {"event_id": "muse-2026-12-14-nota-001", "tipo": "nota", "datos": {"texto": "Preguntar por el seguro del coche", "area": "hogar"}},
    {"event_id": "muse-2026-12-14-tarea-002", "tipo": "tarea", "datos": {"titulo": "Enviar factura", "fecha_limite": "2026-12-18", "minutos_estimados": 30}},
    {"event_id": "muse-2026-12-14-idea-003", "tipo": "idea", "datos": {"titulo": "Video sobre rutas nocturnas", "app_destino": "motion"}},
    {"event_id": "muse-2026-12-14-proyecto-004", "tipo": "proyecto", "datos": {"titulo": "Curso de edición", "horas_semana": 3, "fecha_objetivo": "2027-02-28"}},
    {"event_id": "muse-2026-12-14-avance_proyecto-005", "tipo": "avance_proyecto", "datos": {"proyecto": "Nombre exacto del proyecto", "estado": "pausado"}},
    {"event_id": "muse-2026-12-14-habito-006", "tipo": "habito", "datos": {"nombre": "Leer", "frecuencia": "dias", "dias": "lunes, miércoles, viernes"}},
    {"event_id": "muse-2026-12-14-meta-007", "tipo": "meta", "datos": {"titulo": "Correr 5 km", "fecha_objetivo": "2027-03-31"}},
    {"event_id": "muse-2026-12-14-evento-008", "tipo": "evento", "datos": {"titulo": "Cita con el dentista", "fecha": "2026-12-22", "hora": "17:00", "minutos": 45}},
    {"event_id": "muse-2026-12-14-evento-009", "tipo": "evento", "datos": {"titulo": "Cumpleaños de Ana", "fecha": "2027-01-09", "categoria": "cumpleanos"}},
    {"event_id": "muse-2026-12-14-espacio-010", "tipo": "espacio", "datos": {"area": "home_logistics", "clase": "maintenance", "titulo": "Cambiar filtro de agua", "prioridad": "media", "fecha_limite": "2027-01-15", "monto": 250}}
  ]
}
```

- `habito.frecuencia`: `diario`, `dias` (con `dias`) o `veces_semana` (con `veces`, de 1 a 7).
- `evento` con `hora` entra a la agenda; sin hora es una fecha importante. `categoria`: `cumpleanos`, `aniversario`, `renovacion`, `vencimiento`, `otra`.
- Las `area` y `clase` válidas de `espacio` están en `NexusLunar/LEEME_FORMATO.md`.

## 6. Cambios al borrador de la semana

```json
{
  "formato": "nexus-puente/2",
  "origen": "muse",
  "enviado_en": "2026-12-14T19:30:00-06:00",
  "eventos": [
    {"event_id": "muse-2026-12-14-cambio_borrador-001", "tipo": "cambio_borrador", "datos": {"semana": "2026-12-20", "accion": "mover", "bloque_id": "wi_123", "fecha": "2026-12-22", "hora": "19:00"}},
    {"event_id": "muse-2026-12-14-cambio_borrador-002", "tipo": "cambio_borrador", "datos": {"semana": "2026-12-20", "accion": "duracion", "bloque_id": "wi_124", "minutos": 45}},
    {"event_id": "muse-2026-12-14-cambio_borrador-003", "tipo": "cambio_borrador", "datos": {"semana": "2026-12-20", "accion": "quitar", "bloque_id": "wi_125"}},
    {"event_id": "muse-2026-12-14-cambio_borrador-004", "tipo": "cambio_borrador", "datos": {"semana": "2026-12-20", "accion": "agregar", "titulo": "Lavar el coche", "fecha": "2026-12-26", "hora": "11:00", "minutos": 60}},
    {"event_id": "muse-2026-12-14-cambio_borrador-005", "tipo": "cambio_borrador", "datos": {"semana": "2026-12-20", "accion": "restriccion", "fecha": "2026-12-23", "antes_de": "20:00", "motivo": "Quiero la noche libre"}}
  ]
}
```

Solo cambia el borrador; una semana aprobada no se toca. `semana` es el domingo en que empieza.

## 7. Qué responde Nexus

Por cada archivo deja un acuse en `NexusLunar/acuses/`: `aplicado`, `repetido`, `cuarentena` (tú decides en Nexus) o `rechazado` con el motivo. Lo rechazado se corrige y se reenvía con el mismo `event_id`. Máximo 200 eventos y 1 MB por archivo.
