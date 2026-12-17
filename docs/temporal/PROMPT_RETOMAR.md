# Prompt para retomar Nexus Lunar tras un «clear»

Copiar el bloque de abajo y reemplazar lo que está entre corchetes. Es temporal: se borra con `docs/temporal/`.

```
Retomamos Nexus Lunar (/home/dante/PROYECTOS/Apps/Nexus_Lunar). Responde en español y con lenguaje simple.

Antes de hacer nada lee, en este orden:
1. CLAUDE.md (reglas de trabajo y estado técnico) y VISION.md (hacia dónde va el producto).
2. docs/temporal/CONTEXTO_SIGUIENTE_SESION.md (§0: dónde quedó todo y qué sigue).
3. docs/temporal/PENDIENTES.md (lo parcial, lo decidido y lo que espera decisión).
4. Solo si hace falta: docs/NEXUS.md (qué hace hoy), docs/INTERFAZ.md (rutas), docs/ARQUITECTURA.md (código),
   docs/integraciones/ (Drive, puente, herramientas MCP) y docs/temporal/atrium/PEDIDO_AL_EQUIPO_ATRIUM.md.

Estado: bloques 1 a 4 hechos y guardados en main, 406 pruebas, nada subido a GitHub. Falta el bloque 5
(pruebas de punta a punta) y mi revisión de las pantallas nuevas. No dependas de lo que "recuerdes": manda el
código y los documentos. Si algo choca con VISION.md, repórtalo, no lo corrijas.

Lo que te traigo ahora:
- Revisión de pantallas nuevas (Inicio «Anotar rápido», paneles, aviso de cambios en Mes y quincena):
  [escribe lo que te estorbó o no entendiste, o «todo bien»]
- ¿Subo main a GitHub?: [sí / no, todavía no]
- Atrium: [lo que respondió el equipo de Atrium, o «aún no les pido nada»]
- Decisiones de seguridad por MCP (permisos de la IA por área, carpeta compartida, modo datos reales, resolver
  lo que está en duda, modelo de IA): [cuáles decido ahora y qué decido, o «después»]
- Qué más debe llegar por Drive además de lo ya hecho: [nada más / lista]
- client_id propio de rclone: [ya lo hice / lo hago después]
- Qué quiero que hagas primero: [bloque 5 pruebas de punta a punta / ajustar lo que dije arriba / otra cosa]

Muéstrame un solo plan antes de empezar, lo ajustamos una vez y lo ejecutas completo. Trabaja solo en main, solo
con datos ficticios, commit al terminar cada cambio, y no toques mis datos reales ni la carpeta de Atrium.
```
