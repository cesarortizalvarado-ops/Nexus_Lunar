# Guía de integraciones de Nexus Lunar

Fecha: 2026-12-10. Para el usuario y para el equipo técnico.

Nexus sigue siendo el centro: guarda tus datos en tu computadora y arma la agenda con reglas. Las integraciones son una **capa opcional** alrededor. Ninguna es necesaria para usar Nexus, y todas se pueden apagar.

## 1. Regla general: qué sale de tu computadora

Se controla en **Ajustes → Permisos y Bitácora → "Qué sale de tu computadora"**. Desde el 2026-12-13 solo se enciende o apaga cada destino; no hay casillas por dato y en los planes sale todo.

- Todo empieza **encendido** (decisión del usuario, 2026-12-12): horarios, títulos, menú, ejercicio, pendientes, salud, molestias, ánimo, peso, montos, cuentas y notas. Desmarca lo que no quieras.
- Se elige **por destino** (carpeta de tus planes, clima) y **por dato**. El clima solo puede recibir la ubicación de tu ciudad.
- Ten presente que la carpeta se sincroniza con Google Drive: Gemini y Muse pueden leer lo que sale, incluidos datos de familiares.
- Para que un área salga solo como "privado" (sin título), se agrega a `PRIVATE_AREAS` en `src/domain/integration/bridge-contract.js`.

Lo que llega de fuera queda en la bitácora como **"Llegó de un agente"** y, cuando se puede, se deshace desde ahí.

## 2. Puente por carpetas (Gemini Tasks, Meta Muse u otro agente)

### Cómo funciona

1. Eliges una carpeta en **Ajustes → "Puente con agentes"**. Nexus crea dentro:
   - `entrada/`: lo que dejan los agentes;
   - `salida/`: lo que Nexus entrega (plan de los próximos días y acuses);
   - `cuarentena/`: archivos dañados o con formato incompatible, cada uno con un `.motivo.txt`;
   - `procesados/`: archivos ya leídos.
2. Cada 15 minutos (y con el botón "Revisar entrada ahora") Nexus lee `entrada/`.
3. Si activaste la bandeja de salida, Nexus escribe `salida/nexus-plan-AAAA-MM-DD.json` con los próximos 3 días, solo con los datos permitidos.

**Nexus no se conecta a internet para esto.** Quien sincroniza la carpeta con la nube es otro programa (ver 2.3).

### 2.1 Formato de entrada (`nexus-puente/1`)

- Esquema completo: [nexus-puente-1.schema.json](nexus-puente-1.schema.json).
- Ejemplo: [ejemplos/entrada-ejemplo.json](ejemplos/entrada-ejemplo.json).

| Tipo | Para qué | Datos |
|---|---|---|
| `captura` | Una nota a tu Bandeja de Entrada | `texto` (obligatorio), `area` |
| `tarea` | Una tarea nueva | `titulo` (obligatorio), `fecha_limite` (AAAA-MM-DD), `notas` |
| `realidad` | Algo que pasó en un día | `fecha`, `titulo`, `estado` (obligatorios), `minutos`, `notas` |

Reglas:
- Campos que el formato no conoce → el archivo o el evento se **rechaza** con su motivo. Un archivo "parecido" no pasa.
- Cada evento debe traer `event_id`. Si el mismo evento llega dos veces, **no se aplica dos veces**.
- Lo **dudoso** queda en espera de tu decisión (Ajustes → "En duda"): una realidad con fecha futura o de hace más de 14 días, o una tarea con fecha límite vencida.
- Máximo 1 MB y 200 eventos por archivo.
- Para cada archivo leído, Nexus deja en `salida/` un **acuse** (`acuse-<nombre>.json`) con el estado de cada evento. El acuse no lleva datos personales.

### 2.2 Formato de salida (`nexus-puente-salida/1`)

Ejemplo: [ejemplos/salida-ejemplo.json](ejemplos/salida-ejemplo.json).

- Cada bloque trae `inicio`, `fin` y `tipo`.
- El `titulo` aparece solo si diste permiso para ese dato: comidas, ejercicio, pendientes o títulos de agenda.
- Las áreas marcadas como privadas en el código (hoy ninguna) salen como `tipo: "privado"` y sin título.

### 2.3 Cómo sincronizar la carpeta en Kubuntu

Paso a paso con rclone, con horarios ligados a los planes: `docs/integraciones/DRIVE_KUBUNTU.md`.
La carpeta del puente es `~/AsistentePersonal`; su estructura y los formatos de la versión 2 están en `docs/integraciones/INSTRUCCIONES_AGENTES.md`.

### 2.4 Probar con Gemini Tasks y Meta Muse

**Hazlo primero con una cuenta de Google de prueba**, sin datos reales.

1. Activa la bandeja de salida solo con "Horas de inicio y fin" y "Nombre de la receta". Pulsa "Generar plan en salida/".
2. Sincroniza con rclone y comprueba que el archivo aparece en Drive.
3. Pide al agente, por ejemplo:
   > Lee el archivo NexusPuente/salida/nexus-plan-AAAA-MM-DD.json de mi Drive. Recuérdame cada comida 10 minutos antes.
4. Para que el agente escriba de vuelta:
   > Cuando te diga lo que hice, crea en NexusPuente/entrada/ un archivo JSON con este formato exacto: (pega el ejemplo de entrada). Usa "origen": "gemini_tasks" y un event_id distinto por evento.
5. Revisa en Nexus: Ajustes → Bitácora → filtro "Llegó de un agente".

**Hay que comprobar con la cuenta de prueba** (no lo pude verificar desde aquí):
- si Gemini Tasks y Meta Muse pueden **escribir** archivos en Drive o solo leerlos;
- cada cuánto los leen;
- qué permisos piden.

Si un agente solo puede leer, el puente sigue sirviendo en un sentido: Nexus → agente.

## 3. Estado de cuenta del banco (CSV)

En **Finanzas → Actualizar → "Importar estado de cuenta"**:
1. Descarga el CSV desde la página de tu banco.
2. Elige el archivo y la cuenta, y pulsa **"Ver qué entendió"**.
3. Revisa la lista: filas que no entendió, movimientos ya importados y la categoría sugerida.
4. Pulsa **"Importar"**. Si vuelves a subir el mismo archivo, los repetidos se omiten.

Acepta coma, punto y coma o tabulador; fechas AAAA-MM-DD o DD/MM/AAAA; y monto con signo o columnas separadas de cargo y abono. Las compras en súper y tiendas (Walmart, Soriana, OXXO…) se marcan como **comida**, y así la agenda sabe cuánto gastaste en comida.

## 4. Pasos y tiempo en la computadora

En **Salud Física → Actualizar → "Pasos y tiempo en la computadora"**:
- **Google Fit:** en Google Takeout, exporta "Fit"; sube el CSV de métricas de actividad diarias. También sirve un CSV simple `fecha,pasos` de Health Connect o de otra app.
- **ActivityWatch** (programa libre que mide el uso de la computadora): exporta los datos en JSON desde su interfaz y súbelos.

Se guarda un registro por día. Reimportar el mismo día lo actualiza, no lo duplica.

## 5. Clima

En **Ajustes → "Clima para tus actividades al aire libre"**:
1. No hace falta escribir nada: Nexus detecta tu ciudad por internet (ipapi.co ve tu dirección IP).
2. Si se equivoca, escribe solo el nombre de la ciudad. Dejarlo vacío vuelve a detectarla.
3. Viene encendido. Se apaga en "Qué sale de tu computadora".

Cómo funciona:
- Usa Open-Meteo, que no pide cuenta.
- Al pronóstico solo le envía las coordenadas redondeadas (unos 10 km). Si escribes la ciudad, su nombre sale una vez para buscar sus coordenadas.
- Se actualiza cada 3 horas.
- Si hay lluvia, mucho calor o frío el día de una actividad al aire libre (caminata, correr, bici, parque), aparece un aviso en **Semana**.
- **Tu plan aprobado nunca cambia por el clima.**
- Sin internet o si el servicio falla, Nexus sigue igual y usa el último pronóstico guardado.

## 6. Ideas para más adelante (no construidas)

Anotadas para decidirlas después; ninguna está hecha:
- **Mapa de lugares visitados:** importando el historial de ubicaciones de Google Takeout.
- **Lectura del clima por los agentes:** un agente que lea el clima y lo deje en `entrada/` como captura, en lugar de que Nexus consulte Open-Meteo.
- **Más tipos de evento en el puente:** pasos, peso o sueño enviados por un agente. Cada uno necesita decidir antes si es dato clínico.
