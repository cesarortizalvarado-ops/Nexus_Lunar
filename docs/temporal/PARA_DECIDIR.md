# Lo que espera tu decisión (2026-12-12)

Documento de trabajo. La tabla de las tres vías está en `TRES_VIAS.md`.

## A. Qué sale de tu computadora hoy

Para cada punto: **permiso** (la IA local puede cambiarlo cuando se lo pidas) o **solo a mano**.

### 1. Carpeta de planes (`AsistentePersonal/NexusLunar`, la leen Gemini y Muse)

Encendido de fábrica. Cada dato se puede apagar:

1. Horas y tipo de cada bloque
2. Título de cada bloque (puede llevar nombres de personas o medicamentos)
3. Menú, ingredientes y lista de compras
4. Rutina de ejercicio
5. Títulos de tareas
6. Estudios y datos clínicos
7. Molestias
8. Ánimo, energía, estrés y sueño
9. Cuestionarios de salud mental y checks
10. Peso, IMC y calorías
11. Montos, pagos, ahorro y gastos
12. Cuentas y movimientos
13. Notas de la noche y del día

Se escriben ahí: `planes/`, `noche.json` (qué falta marcar hoy), `diferencias/` (plan contra lo real), `acuses/` (respuesta a cada archivo de Gemini o Muse), `procesados/` y el instructivo de formato.

### 2. Respaldo semanal a Google Drive

- Encendido de fábrica: al aprobar una semana sube **toda la base de datos** a `gdrive:NexusLunar-Respaldos`.
- **Va sin cifrar** y los 13 apagadores de arriba no lo afectan.

### 3. Clima

- Tu ciudad y coordenadas aproximadas → Open-Meteo.
- Tu dirección de internet (IP) → ipapi.co, para saber tu ciudad.

### 4. IA

- Ollama: solo en tu computadora; una dirección externa está bloqueada.
- MCP: quien se conecte puede leer tus datos. Si es un modelo de la nube, lo leído sale a su nube.

## B. Decisiones

### Contestadas el 2026-12-12 (las interpretaciones marcadas están por confirmar)

| Tema | Lo que dijiste | Cómo lo entendí |
|---|---|---|
| Apagadores | «deben desaparecer» | **Por confirmar:** todo sale siempre a la carpeta compartida, incluidos datos clínicos y cuentas |
| MCP | «solo era en local […] mediante el centro» | Solo modelos locales, por Werewolf Atrium |
| Qué puede MCP | todo menos borrado definitivo, restaurar, purga, importar archivos y bibliotecas | **Por confirmar:** archivar sí; «bibliotecas» ¿incluye agregar una ficha? Respaldos y permisos siguen solo a mano (ronda 2) |
| Clima | «el clima está bien así» o que lo dé Muse si es mejor | Recomendado: Muse. **Por confirmar** |
| Imágenes | una por tarjeta, en JPG si se puede | JPG aceptado |

### Abiertas

1. **Respaldo a Drive:** ¿cifrado con una frase tuya? (Si la olvidas, ese respaldo no sirve.) Recomendado: sí.
2. **Quién lee la carpeta de Drive:** hoy el motor, sin IA. ¿Se queda así o la debe meter la IA por MCP? Recomendado: el motor.
3. **Aprobar la semana diciéndole tu frase a la IA local:** ¿se conserva? Recomendado: sí.
4. **¿Gemini o Muse pueden aprobar la semana con un archivo en Drive?** Hoy no. Recomendado: no.
5. **Qué más debe poder llegar por Drive** (desde el teléfono). Recomendado: hábitos, metas, eventos, ingresos y espacios.
6. **Investigación de expertos** (`expertos/SINTESIS.md`): ¿sirve de guía para lo que muestra cada espacio? Recomendado: sí.
7. **Conductor de app:** ¿horas, ganancia y kilómetros bastan, con gasolina como gasto? Recomendado: sí.
8. **Werewolf Atrium:** ¿es Werewolf_IA renombrado y en qué carpeta va?

## C. Por revisar en los bocetos

- Los formularios «Tus datos de este espacio» (al final de cada espacio): qué campos sobran o faltan.
- Bibliotecas y Ajustes todavía no tienen boceto.

## D. Fallos vistos al analizar (sin tocar)

- La herramienta MCP para guardar en un espacio pide la prioridad como palabra y el motor la exige como número: si la IA la manda, falla.
- **La IA local ya puede archivar:** cambiar una tarea a archivada, o un elemento de un espacio a archivado o retirado. En los espacios, además, no se filtra la marca de «borrado» si la manda (se puede recuperar). Ninguna herramienta borra definitivamente, restaura ni purga. 
- **Sale aunque apagues la carpeta de planes:** si Gemini o Muse mandan el registro de un día, Nexus escribe `diferencias/` con las horas del plan, si se hizo cada bloque, el origen y la causa externa. Los títulos salen como «Privado».

## E. Para el final

- Instrucciones de memoria de Gemini y Muse, y pruebas de formato.
- Werewolf Atrium: documento de arranque en `atrium/PARA_WEREWOLF_ATRIUM.md` (incluye los cambios N1–N7 que faltan en Nexus).
- Limpieza, documentos y subir a GitHub.
