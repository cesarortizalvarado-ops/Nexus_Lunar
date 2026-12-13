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
| Apagadores | «deben desaparecer»; «que todo sale siempre» | Se quitan los 13 por dato. **Por confirmar:** los de destino (carpeta, clima, respaldo) se quedan. Falta programarlo |
| Carpeta de Drive | «como está; Nexus debe funcionar totalmente sin IA» | La lee el motor. Sin cambios |
| Cifrar respaldo | «no cifrar» | Sin cambios |
| Aprobar la semana | «sí, pero debe existir la forma de checar el borrador y la aprobación automática […] por frase solo añade un proceso innecesario» | Se quita la frase. Ver y aprobar el borrador, y la aprobación del sábado 23:00, ya existen. La IA local **sí** puede aprobar cuando se lo pidas, sin frase, y sigue la aprobación automática |
| MCP | «solo era en local […] mediante el centro» | Solo modelos locales, por Werewolf Atrium |
| Qué puede MCP | todo menos borrado definitivo, restaurar, purga, importar archivos y bibliotecas | **Por confirmar:** archivar sí. Fichas de biblioteca: no (respuesta 9). Respaldos y permisos siguen solo a mano (ronda 2) |
| Clima | «lo dejamos a Muse» | Lo da Muse por Drive; Nexus deja de consultarlo. Falta programarlo |
| Imágenes | una por tarjeta, en JPG si se puede | JPG aceptado |

### Abiertas

- Werewolf Atrium: contestado en su conversación (es Werewolf_IA renombrado, en `/home/dante/PROYECTOS/Apps/Werewolf_Atrium/`; ver su `PLAN.md`).
- (Decidido el 2026-12-13) Los planes se quedan en ambos lados mientras están vigentes; al vencer se mueven a una carpeta solo de Drive (mensual el día 2; quincenal el 2 y el 17; semanal el lunes).
- (2026-12-13, después) Los planes diarios y lo que de verdad pasó **se quedan**. Los de mes, quincena, semana y por área están **por analizar**: el archivo automático quedó apagado.
- ¿«Los respaldos siguen en `NexusLunar/planes/`» incluye la copia semanal de la base (hoy en `NexusLunar-Respaldos`, solo en Drive)?
- (Decidido) La ganancia de una jornada cuenta como ingreso. Los tipos de trabajo son opcionales, pueden convivir y habrá uno predeterminado (va con la interfaz).
- **Por confirmar:** la carpeta se llama `NexusLunar-Historial` y está fuera de `AsistentePersonal`.
- **Sin contestar:** ¿qué pasa con `NexusLunar/diferencias`, `acuses`, `procesados`, `noche.json` y `LEEME_FORMATO.md`?
- ¿La ganancia de una jornada de app entra también a Finanzas como ingreso? Hoy no.

### Contestadas después (2026-12-12)

| # | Respuesta | Falta programar |
|---|---|---|
| 5 | Gemini y Muse **no** pueden aprobar la semana | Nada: hoy no pueden |
| 6 | **Sí** a todo: hábitos, metas, eventos, ingresos y espacios por Drive | Tipos nuevos en el puente e instrucciones de Gemini y Muse |
| 7 | **Sí**: vale `expertos/SINTESIS.md`, con lo que ahí se decidió integrar y lo que no | Se aplica al construir cada espacio |
| 8 | **Sí**: horas, ganancia y kilómetros; gasolina como gasto | Jornada de app |
| 9 | La IA **no** agrega fichas a bibliotecas | Quitar `nexus_add_knowledge_entry` y la creación de bibliotecas y fichas desde las propuestas del chat |

## C. Por revisar en los bocetos

- Los formularios «Tus datos de este espacio» (al final de cada espacio): qué campos sobran o faltan.
- Bibliotecas y Ajustes todavía no tienen boceto.

## D. Fallos vistos al analizar (sin tocar)

- (Corregido el 2026-12-13) La herramienta MCP para guardar en un espacio pedía la prioridad como palabra y el motor la exige como número.
- **La IA local ya puede archivar:** cambiar una tarea a archivada, o un elemento de un espacio a archivado o retirado. En los espacios, además, no se filtra la marca de «borrado» si la manda (se puede recuperar). Ninguna herramienta borra definitivamente, restaura ni purga. 
- **Sale aunque apagues la carpeta de planes:** si Gemini o Muse mandan el registro de un día, Nexus escribe `diferencias/` con las horas del plan, si se hizo cada bloque, el origen y la causa externa. Los títulos salen como «Privado».

## E. Para el final

- Instrucciones de memoria de Gemini y Muse, y pruebas de formato.
- Werewolf Atrium: documento de arranque en `atrium/PARA_WEREWOLF_ATRIUM.md` (incluye los cambios N1–N7 que faltan en Nexus).
- Limpieza, documentos y subir a GitHub.
