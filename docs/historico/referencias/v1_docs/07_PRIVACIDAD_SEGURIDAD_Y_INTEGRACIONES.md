# 07 — Privacidad, seguridad e integraciones

## 1. Modelo local-first

Nexus Lunar debe funcionar localmente y mantener bajo control de la persona los datos personales y las operaciones esenciales.

La conectividad no debe ser requisito para capturar, consultar, organizar y planificar información local.

Cualquier salida remota de datos debe estar identificada, autorizada y limitada al propósito necesario.

## 2. Datos y permisos

Los permisos deben aplicarse por operación y alcance, no solamente por aplicación.

Distinguir:
- lectura;
- escritura;
- propuesta;
- aprobación;
- ejecución;
- exportación;
- eliminación.

Una integración no debe obtener acceso general a todos los datos por necesitar una capacidad limitada.

## 3. Acciones sensibles

Requieren confirmación específica:
- pagos y transferencias;
- publicaciones externas;
- envío de información personal;
- eliminación definitiva;
- cambios irreversibles;
- otorgamiento de nuevos permisos;
- sincronización o exportación a destinos no autorizados.

## 4. Seguridad local

La implementación deberá investigar y decidir:
- protección del sistema operativo y permisos de archivos;
- cifrado de datos en reposo;
- administración de claves;
- autenticación local cuando sea necesaria;
- protección de interfaces locales frente a solicitudes no autorizadas;
- registro de errores sin secretos;
- actualizaciones y dependencias;
- respaldo y recuperación.

No se declara un mecanismo criptográfico definitivo en esta especificación.

## 5. Integración entre aplicaciones

Cada aplicación independiente mantiene sus datos canónicos. Nexus Lunar consume operaciones, eventos o proyecciones mediante contratos explícitos.

Nexus Integration Hub (NIH) es una propuesta de frontera común para:
- identidad de aplicación;
- autorización;
- validación de contratos;
- versionado;
- idempotencia;
- correlación;
- eventos;
- adaptadores API/MCP.

Su alcance se implementará solo cuando exista una necesidad real de integración.

## 6. MCP

MCP puede facilitar la exposición de herramientas y recursos a modelos o clientes compatibles. Es un adaptador de integración, no el dueño de la lógica de negocio, ni el sistema de permisos completo, ni el orquestador general.

## 7. Android

Android es un cliente complementario futuro. No debe compartir directamente el archivo de base de datos del escritorio.

La sincronización, cuando se habilite, deberá operar mediante comandos y consultas autenticados, con control de conflictos, idempotencia y revocación.

El transporte, protocolo y política de sincronización requieren investigación y decisión posterior.

## 8. Telegram y otros canales

Canales como Telegram pueden considerarse interfaces conversacionales opcionales. No sustituyen la sincronización de datos ni se convierten en autoridad del estado personal.

Su habilitación requiere evaluar privacidad, autenticación, disponibilidad y límites de datos.

## 9. Respaldos y recuperación

Debe existir una estrategia de respaldo verificable antes de almacenar información personal importante en producción.

La frecuencia, destino, retención, cifrado y recuperación deben definirse explícitamente. No se debe asumir que sincronización equivale a respaldo.
