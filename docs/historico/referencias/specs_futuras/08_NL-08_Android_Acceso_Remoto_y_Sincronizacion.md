# NL-08 — Android, acceso remoto y sincronización
**Versión 1.0**

## 1. Objetivo
Proporcionar un cliente Android funcional y una conexión segura con el núcleo de escritorio, manteniendo captura local y continuidad sin conexión.

## 2. Roles
- **PC/escritorio:** autoridad inicial de datos maestros, configuración global, confianza de dispositivos, respaldos y recuperación.
- **Android:** cliente completo para operaciones cotidianas, caché local, captura offline y ejecución de acciones permitidas.
- **Tailscale:** vía preferida para acceso remoto seguro; no requiere modificar la configuración del módem como premisa.
- **Telegram:** transporte complementario para mensajes inmediatos estructurados, no base de datos ni sustituto de la app Android.

## 3. Capacidades Android
- Conversación unificada.
- Consulta de agenda diaria/semanal, compromisos, tareas, proyectos, metas y objetivos.
- Registro de progreso: completado, parcial, no realizado, bloqueado.
- Captura rápida de gastos, compras, comidas, ejercicio, eventos, disponibilidad y notas.
- Notificaciones locales/remotas y estado de sincronización.
- Operación offline con cola de cambios.
- Interfaz de seguimiento diario sencilla.

## 4. Sincronización
- En casa: conexión local por Wi-Fi cuando sea viable.
- Fuera de casa: acceso remoto mediante Tailscale.
- Sin red: almacenar operaciones en cola local.
- Al reconectar: autenticar, validar identidad, enviar operaciones idempotentes, recibir confirmación y reconciliar.
- No asumir “última escritura gana”.
- Los datos maestros y confianza de dispositivos se administran inicialmente desde PC.

## 5. Ciclo de operación
Local pendiente → enviado → recibido → validado → aplicado → confirmado. Los fallos conservan el estado y permiten reintento. La app muestra qué está pendiente y qué fue confirmado.

## 6. Conflictos
Resolver por semántica:
- Eventos y capturas independientes: combinar si tienen identificadores distintos.
- Edición concurrente de un mismo registro: comparar versiones y presentar conflicto si no existe regla segura.
- Preferencias y configuración: preservar historial y solicitar decisión cuando proceda.
- Eliminaciones: respetar tombstones y política de dos etapas.
- Nunca descartar silenciosamente una captura offline.

## 7. Telegram
Uso opcional como canal de entrada/salida. La solicitud debe tener identificador, autenticación, formato estructurado, idempotencia y confirmación de procesamiento. Las conversaciones de bots no son cifrado de extremo a extremo; cualquier dato sensible requiere protección de aplicación antes de transmitirse y gestión segura de claves. No diseñar criptografía propia; seleccionar protocolos y bibliotecas mantenidos tras revisión técnica.

## 8. Notificaciones
Recordatorios de compromisos, avisos contextuales y alertas críticas son categorías distintas. Horarios de silencio y anticipación configurables. Las notificaciones deben actualizarse o cancelarse cuando cambie el compromiso.

## 9. Criterios de aceptación
Capturar sin red, reiniciar la app, conservar la cola, reconectar, sincronizar sin duplicados, confirmar resultado y manejar un conflicto de edición sin pérdida silenciosa.

## Autoridad documental
NL-MC-001 v1.1 gobierna el significado conceptual de las entidades, relaciones y principios transversales. Este documento gobierna los requisitos y comportamientos propios de su área. Si aparece una contradicción real entre ambos niveles, debe registrarse y resolverse mediante NL-12; no se debe elegir una interpretación silenciosamente.
