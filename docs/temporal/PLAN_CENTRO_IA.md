# Plan del Centro de IA (BORRADOR, esperando respuestas del usuario)

Abierto el 2026-12-12. Nada se ha movido todavía.

## Lo pedido por el usuario

- Separar la IA de Nexus sin perder el acceso a ella.
- Dejar en una carpeta aparte lo que hoy sirve para arrancar la IA y su espacio actual, con las opciones
  de cambiar de modelo y de IA, lista para moverse a su propia aplicación o módulo del ecosistema.
- Esa carpeta se toma ya como la conexión entre Nexus y las demás aplicaciones, con espacio para más.
- Un solo modelo cargado para todas; nunca dos cargas ni dos procesos del mismo modelo.
- "No infieras nada": preguntar antes.

## Lo que hay hoy

| Pieza | Dónde | De quién parece |
|---|---|---|
| Conexión con Ollama, modelo elegido, respuestas, sacar de memoria | `src/integration/ai/ollama-runtime-service.js` | Centro |
| Encender y apagar Ollama desde Nexus (interruptor de arriba) | `src/integration/ai/ollama-process-manager.js`, `public/app.js` | Centro |
| Tarjetas "Inteligencia (Ollama local)" y cola de tiempos muertos | `public/js/views/system-view.js`, `ecosystem-hub-service.js` | Centro (la cola: por decidir) |
| Asistente de Nexus: chat, propuestas, permisos por área, bitácora | `copilot-chat-service.js`, `ai-services.js`, `copilot-proposal-bridge.js`, `chat-panel.js` | Nexus (por confirmar) |
| Herramientas que la IA puede usar sobre tus datos | `src/integration/mcp/`, `src/interfaces/mcp/` | Nexus |
| Voz local | `src/integration/voice/`, `voice-bridge.js` | Por decidir |
| Lectura de tickets por imagen | `receipt-vault-service.js` | Nexus pide, el centro responde |

En el equipo: Ollama corre como servicio del sistema (arranca con la computadora), con 22 modelos (94 GB)
en `/home/dante/PROYECTOS/ollama/models` y contexto fijo de 16 384. Esa carpeta no se toca.

## Preguntas abiertas

1. ¿Qué se muda? (a) solo el motor: conexión, encender/apagar, modelos; el asistente de Nexus se queda ·
   (b) también el asistente y el chat, para que sea uno solo para todas las aplicaciones.
2. ¿Qué pasa por el centro? (a) solo las peticiones al modelo · (b) además datos y avisos entre
   aplicaciones (por ejemplo, que Music avise a Nexus que avanzó una canción).
3. ¿Cómo queda Nexus mientras tanto? (a) la carpeta ya funciona como centro y Nexus le habla a él ·
   (b) la carpeta es una copia preparada y Nexus sigue como hoy hasta crear la aplicación.
4. ¿Dónde va la carpeta? (a) `Nexus_Lunar/centro-ia/` por ahora · (b) `/home/dante/PROYECTOS/Centro_IA/`.
5. ¿"Cambiar de IA" incluye servicios de internet (con clave) o solo modelos locales?
6. ¿Ollama se queda siempre encendido como servicio, o el centro lo enciende y apaga?
7. ¿Qué otras aplicaciones se conectarán primero y ya usan Ollama?
