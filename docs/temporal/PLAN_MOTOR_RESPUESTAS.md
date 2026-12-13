# Plan del motor con las respuestas del 2026-12-12

**Estado (2026-12-13):** pasos 1 a 7 hechos en la rama `bloque-e/respuestas` (sin unir ni subir). Paso 8 en espera (respaldo dentro de AsistentePersonal). Aparte se hizo el archivo de planes vencidos a `NexusLunar-Historial`.

| Paso | Qué cambia |
|---|---|
| 1. Aprobación | La IA local aprueba cuando se lo pides, sin frase. Se quedan el botón y la aprobación automática del sábado 23:00. Gemini y Muse siguen sin poder. Actualizar CLAUDE.md, AGENTS.md, VISION.md y docs/NEXUS.md |
| 2. Apagadores | Quitar los 13 por dato: en los planes sale todo. Actualizar la nota H-74 de VISION.md (dice «sin montos») |
| 3. Bibliotecas | La IA ya no agrega fichas ni crea bibliotecas |
| 4. Puente | Por Drive llegan hábitos, metas, eventos, ingresos y elementos de espacios |
| 5. Clima | Recibir el clima de Muse por Drive. El clima actual sigue hasta probar Muse |
| 6. Conductor de app | Guardar horas, ganancia y kilómetros por jornada |
| 7. Fallo | La prioridad al guardar en un espacio por MCP |
| 8. Respaldos | El respaldo semanal va a `AsistentePersonal/Respaldos` en Drive. En este orden: excluir esa carpeta de `rclone bisync` (y reiniciar la sincronización una vez), mover ahí `NexusLunar-Respaldos`, y permitir ese destino en Nexus (hoy lo rechaza) |

Cada paso: pruebas antes y después, y su commit. Las pruebas corren sin acceso a tu Drive (`RCLONE_CONFIG=/dev/null`) y solo con datos ficticios.

## Fuera de este plan
- La puerta para Werewolf Atrium (N1–N5) y el resto de acciones por MCP (N6).
- La interfaz nueva.
- Instrucciones de Gemini y Muse y sus pruebas (al final, como pediste). Hasta entonces no usarán lo nuevo.

## Dos supuestos que puedes corregir
- Al quitar la frase, Nexus confía en que la IA solo aprueba cuando se lo pides. Una semana aprobada no se puede cambiar.
- Los interruptores de la carpeta compartida y del respaldo a Drive se quedan.

El paso 8 toca tu Drive y la sincronización reales: se hace solo con tu visto bueno, sin borrar ningún respaldo.
El respaldo que Muse dejó en `AMuse/` se ignora; lo borras tú cuando quieras.
