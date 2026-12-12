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

## B. Decisiones pendientes

| # | Decisión | Mi recomendación |
|---|---|---|
| 1 | ¿Cambiar «qué sale» es permiso o solo a mano? | Solo a mano |
| 2 | ¿El respaldo semanal a Drive sigue encendido y sin cifrar? | Cifrado con una frase tuya; la frase se pone una vez |
| 3 | ¿La semana se aprueba por MCP diciendo tu frase? Hoy ya existe así | Dejarlo |
| 4 | «Borrar solo a mano»: ¿incluye archivar y la papelera, o solo el borrado definitivo? | Solo el definitivo; archivar se puede deshacer |
| 5 | ¿MCP solo para la IA local, nunca un modelo de la nube? | Solo local |
| 6 | ¿Drive debe poder aprobar la semana? Hoy no puede | Que siga sin poder |
| 7 | De lo que hoy no llega por Drive o MCP, ¿qué se abre primero? | Lo diario: hábitos, metas, eventos, ingresos y elementos de espacios |
| 8 | ¿Sigue vigente la investigación de expertos (`expertos/SINTESIS.md`) para lo que muestra cada espacio? | Sí, como guía |
| 9 | Imágenes: ¿las creas tú con las medidas de `bocetos/imagenes/LEEME.md`? | Empezar con una para probar |
| 10 | Vehículo de trabajo (app): ¿horas, ganancia y kilómetros bastan? | Sí, y gasolina como gasto |

## C. Por revisar en los bocetos

- Los formularios «Tus datos de este espacio» (al final de cada espacio): qué campos sobran o faltan.
- Bibliotecas y Ajustes todavía no tienen boceto.

## D. Fallos vistos al analizar (sin tocar)

- La herramienta MCP para guardar en un espacio pide la prioridad como palabra y el motor la exige como número: si la IA la manda, falla.
- **La IA local ya puede archivar:** cambiar una tarea a archivada, o un elemento de un espacio a archivado o retirado. En los espacios, además, no se filtra la marca de «borrado» si la manda (se puede recuperar). Ninguna herramienta borra definitivamente, restaura ni purga. Importa para la decisión 4.
- **Sale aunque apagues la carpeta de planes:** si Gemini o Muse mandan el registro de un día, Nexus escribe `diferencias/` con las horas del plan, si se hizo cada bloque, el origen y la causa externa. Los títulos salen como «Privado».

## E. Para el final

- Instrucciones de memoria de Gemini y Muse, y pruebas de formato.
- Crear Werewolf_IA y mover la IA que aún está en Nexus.
- Limpieza, documentos y subir a GitHub.
