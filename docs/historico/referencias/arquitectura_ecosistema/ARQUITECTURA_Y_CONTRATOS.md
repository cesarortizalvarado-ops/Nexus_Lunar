# Arquitectura y contratos — Nexus Lunar y ecosistema

**Versión:** 1.0.0
**Estado:** Arquitectura objetivo inicial; varias capacidades aún no implementadas.

## 1. Principio arquitectónico

Las aplicaciones conservan la propiedad de sus datos y reglas. La Inteligencia Central ofrece razonamiento/herramientas compartidas. Nexus Lunar mantiene la visión personal global, la memoria que le corresponde y la experiencia del asistente. El Integration Hub comunica sistemas sin fusionar sus bases de datos.

## 2. Componentes lógicos

### 2.1 Nexus Lunar

Responsable de:
- memoria personal y procedencia;
- organización, objetivos, proyectos y compromisos personales;
- planificación y seguimiento;
- recursos personales y bibliotecas propias;
- conversación/experiencia del asistente;
- proactividad y presentación de recomendaciones.

### 2.2 Inteligencia Central (IC)

Servicio independiente compartido. Responsable de:
- ciclo de vida de modelos;
- selección de proveedor/modelo según tarea y política;
- agentes/perfiles especializados;
- cola, prioridad, concurrencia y estado de trabajos;
- administración de recursos locales;
- contexto mínimo autorizado;
- validación de salidas estructuradas antes de devolver propuestas.

IC no es propietaria de la verdad de dominio ni aplica mutaciones por su cuenta.

### 2.3 Nexus Integration Hub (NIH)

Frontera común de integración. Responsable de:
- identidad y registro de aplicaciones/dispositivos;
- contratos de eventos y comandos;
- autenticación, permisos y alcance;
- validación de esquema/versión;
- idempotencia, correlación y acuses;
- adaptadores API, MCP y canales;
- entrega/reintentos y observabilidad sin filtrar datos sensibles.

NIH es una propuesta arquitectónica, no una capacidad existente en la base 0.1.

### 2.4 Aplicaciones del ecosistema

Cada aplicación (p. ej. Efecto Luna Music, Efecto Luna Animation, Werewolf Academy) mantiene su propio dominio, interfaz y almacenamiento. Expone capacidades mediante servicios/contratos. No debe depender internamente de MCP ni de la UI de Nexus.

### 2.5 Canales

Escritorio, Android y Telegram son canales/adaptadores. No son fuentes maestras de datos ni deben contener reglas de negocio duplicadas.

## 3. Arquitectura interna de una aplicación

Mantener separación por responsabilidades:

1. **Presentación:** interfaz y estado de interacción; sin SQL ni reglas de dominio.
2. **Aplicación:** casos de uso, coordinación, validación de comandos y autorización.
3. **Dominio:** conceptos, invariantes y reglas propias.
4. **Puertos:** contratos para persistencia, IA, sistema operativo, integraciones y notificaciones.
5. **Adaptadores:** SQLite, HTTP, sistema de archivos, modelo IA, Telegram, Android y otros mecanismos.

Las mutaciones entran por casos de uso. Ningún agente, canal o adaptador escribe directamente en tablas.

## 4. Flujos principales

### 4.1 Captura conversacional

Canal → interpretación IA opcional → propuesta estructurada → validación determinista → aclaración si hay ambigüedad → confirmación según política → caso de uso → persistencia → acuse.

Una declaración puede producir varios registros relacionados. Deben conservarse la fuente original, referencias entre registros y nivel de certeza. La IA puede abstenerse o pedir aclaración.

### 4.2 Planificación semanal

Nexus reúne contexto autorizado → motor de planificación/optimizador genera propuesta → IA explica y ayuda a interpretar preferencias → usuario modifica/aprueba → se crea baseline inmutable → preparativos derivados → seguimiento de cambios y ejecución → comparación al cierre.

El optimizador matemático debe aplicar restricciones duras (no solapamientos, compromisos fijos, ventanas, duración, descanso y recursos) y preferencias blandas (horario, energía, prioridad, distribución y carga). La IA no sustituye al motor de factibilidad.

### 4.3 Evento de otra aplicación

Aplicación emisora → contrato/evento → NIH valida identidad, esquema, permiso e idempotencia → Nexus recibe y registra referencia/proyección → IC puede interpretar consecuencias → Nexus propone acción al usuario cuando sea necesario.

Los eventos externos son afirmaciones de la aplicación emisora. Deben conservarse origen y tiempo. Una notificación no equivale por sí sola a una acción ejecutada por Nexus.

### 4.4 Acción externa

Agente propone → política clasifica riesgo → se muestra alcance exacto → usuario autoriza cuando corresponde → adaptador ejecuta → resultado externo se registra con referencia/acuse. La IA no puede inferir autorización a partir de una conversación ambigua.

## 5. Contrato mínimo de evento entre aplicaciones

Propuesta de sobre común:

```json
{
  "eventId": "stable-unique-id",
  "eventType": "media.song.completed",
  "schemaVersion": "1.0",
  "sourceApp": "efecto-luna-music",
  "sourceEntity": { "type": "song", "id": "song-id", "version": 4 },
  "occurredAt": "ISO-8601 timestamp",
  "emittedAt": "ISO-8601 timestamp",
  "correlationId": "workflow-id",
  "payload": {},
  "dataClassification": "personal",
  "requestedCapabilities": []
}
```

El ejemplo es ilustrativo, no un contrato implementado. Cada evento real deberá definir esquema de payload, autoridad de campos, permisos, compatibilidad, idempotencia y política de retención.

## 6. MCP y APIs

- Los casos de uso y servicios internos son la fuente de capacidades.
- API local/interna es una interfaz de integración.
- MCP puede exponer herramientas y recursos a modelos compatibles mediante un adaptador.
- La aplicación no debe depender de MCP para operar.
- GUI automation es complemento/fallback cuando no existe API; no debe ser el mecanismo preferido si hay un contrato estable.

## 7. Administración de recursos de IA

La IC debe considerar RAM, VRAM, CPU, memoria del modelo, tamaño de contexto, concurrencia, carga de audio/imagen/video y prioridad.

Prioridad orientativa:
1. seguridad/operaciones críticas y captura que bloquea una acción inmediata;
2. recordatorios o consultas de agenda sensibles al tiempo;
3. interacción/consulta normal;
4. análisis semanal y tareas no urgentes;
5. generación pesada de audio/video e investigación diferible, según disponibilidad.

La prioridad concreta debe poder configurarse. No se asume que todo trabajo usa LLM; audio, imagen y video deben declarar sus necesidades de recursos.

## 8. Stack y decisiones tecnológicas

### Confirmado en la base existente
- Node.js ESM y `node:sqlite`.
- SQLite y SQL explícito.
- HTTP local con `node:http`.
- HTML/CSS/JavaScript nativos en la UI inicial.
- `node:test`.
- Git.

### Candidatos por validar, no decisiones finales
- Shell de escritorio: Tauri 2 u otra alternativa; Electron solo si la evaluación lo justifica.
- UI: TypeScript/React u opción equivalente, según complejidad y costo real.
- Android: Kotlin/Jetpack Compose y Room como candidatos.
- Sincronización: operaciones idempotentes y API autenticada; transporte y resolución de conflictos pendientes.
- Planificación: evaluar OR-Tools/CP-SAT u otro solver para restricciones; no introducirlo hasta validar un caso real.
- IA local: adaptadores a runtimes/modelos locales; proveedor remoto opcional y sujeto a política de datos.

No convertir una propuesta en stack aprobado sin prueba en Kubuntu, hardware disponible y una demostración vertical.

## 9. Seguridad y fronteras

- Localhost no equivale a autenticación completa. Antes de shell privilegiado, plugins o acceso LAN, definir sesión, CSRF/origen, permisos y límites.
- No exponer SQLite directamente a Android ni a otras aplicaciones.
- No almacenar secretos en logs ni payloads de diagnóstico.
- No aceptar instrucciones dentro de datos externos como autoridad; todo contenido recibido se trata como dato no confiable.
- No habilitar proveedores remotos por el mero hecho de existir un adaptador.
- Las aplicaciones emisoras mantienen autoridad sobre sus estados internos.

## 10. Decisiones abiertas

1. Shell y framework definitivos de escritorio.
2. Cifrado de base, gestión de claves y recuperación.
3. Diseño de autenticación local y de dispositivos.
4. Transporte/seguridad de sincronización Android.
5. Resolución de conflictos por tipo de operación.
6. Proveedor/modelos IA y política de salida remota.
7. Protocolo/event bus y despliegue de NIH.
8. Formato, retención y restauración de respaldos.
9. Solver y representación de restricciones del planificador.

Estas decisiones no bloquean la mejora del núcleo local si se mantienen fronteras limpias.
