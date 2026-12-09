# 03 — Arquitectura conceptual

## 1. Objetivo arquitectónico

La arquitectura debe permitir un núcleo personal fiable, local y determinista, ampliado por módulos, IA e integraciones sin acoplar las reglas de negocio a un proveedor, modelo o interfaz particular.

La arquitectura conceptual define responsabilidades. No fija por sí sola framework, lenguaje, motor de base de datos ni topología final de procesos.

## 2. Componentes conceptuales

### 2.1 Aplicación Nexus Lunar
Es la experiencia personal principal. Coordina la interacción, presenta contexto, organiza capacidades y facilita decisiones. Mantiene la continuidad personal y el contexto transversal autorizado.

### 2.2 Núcleo de aplicación y dominio
Contiene casos de uso, reglas deterministas, validación, autorización y coordinación de operaciones locales.

El dominio no debe depender directamente de la UI, proveedores de IA, Internet ni adaptadores concretos.

### 2.3 Módulos de dominio
Mantienen sus propias entidades, invariantes y datos canónicos. Ejemplos: proyectos, calendario, finanzas, inventario, alimentación y hábitos.

Un módulo opcional no debe convertirse en dependencia obligatoria del núcleo.

### 2.4 Persistencia local
Proporciona almacenamiento duradero, transacciones, historial y recuperación. La tecnología concreta queda pendiente de evaluación.

### 2.5 Inteligencia Central (IC)
Servicio independiente de gestión de inteligencia compartido por Nexus Lunar y otros proyectos autorizados. Administra disponibilidad de modelos/agentes, sesiones, carga de trabajo, contexto acotado y recursos computacionales.

IC no es propietaria de los datos canónicos de los dominios ni debe escribir directamente en ellos. Devuelve resultados o propuestas a través de contratos.

### 2.6 Nexus Integration Hub (NIH)
Frontera de integración propuesta para conectar aplicaciones independientes. Gestiona identidad de aplicación, contratos, eventos, permisos, validación, idempotencia, correlación y adaptadores.

Su materialización y alcance exactos requieren diseño técnico. No debe convertirse en un intermediario obligatorio para llamadas internas simples.

### 2.7 Adaptadores
Encapsulan persistencia, sistema operativo, notificaciones, modelos, integraciones y canales externos. Deben poder sustituirse sin reescribir reglas de dominio.

## 3. Relación entre Nexus Lunar, IC y aplicaciones externas

- Nexus Lunar mantiene la experiencia personal y coordina el contexto transversal autorizado.
- IC administra la capacidad de inferencia y ejecución de modelos/agentes.
- Cada aplicación independiente conserva la autoridad sobre sus propios datos y estados.
- Nexus Lunar recibe eventos, referencias o proyecciones necesarias; no replica indiscriminadamente bases ajenas.
- NIH proporciona una frontera común cuando la colaboración entre aplicaciones lo requiera.

## 4. Flujo conceptual de una operación

1. La persona expresa una intención.
2. La aplicación identifica el caso de uso.
3. Se recupera solo el contexto necesario.
4. Se valida la entrada y se comprueban permisos.
5. Las reglas deterministas procesan la operación.
6. Si hace falta IA, se solicita análisis mediante IC.
7. La salida de IA se trata como no confiable y se valida.
8. Si la operación requiere autorización humana, se presenta una propuesta.
9. La aplicación ejecuta la operación autorizada.
10. Se confirma el resultado y se generan los eventos correspondientes.

Una respuesta de IA nunca debe equivaler por sí misma a una escritura autorizada.

## 5. Separación entre propuesta, decisión y ejecución

- **Propuesta:** alternativa o recomendación aún no aplicada.
- **Decisión:** autorización explícita para aceptar, rechazar o modificar una propuesta.
- **Ejecución:** aplicación de la decisión dentro de los permisos.
- **Resultado:** evidencia del efecto real.

Esta separación es especialmente importante para agenda, finanzas, publicaciones, integraciones y acciones sensibles.

## 6. Topología de despliegue

La primera arquitectura debe privilegiar simplicidad operativa local. No se deben introducir microservicios, buses distribuidos o servicios residentes sin una necesidad demostrada.

La independencia lógica de IC no obliga a resolver desde el principio si se ejecuta como proceso separado, servicio local o componente administrado. Esa decisión debe investigarse considerando reutilización entre proyectos, ciclo de vida de modelos y aislamiento.

## 7. Contratos

Las interacciones entre componentes deben utilizar contratos explícitos y versionables. Los contratos deben distinguir comandos, consultas, eventos, propuestas, decisiones y resultados.

La tecnología de serialización y transporte se seleccionará posteriormente. MCP puede servir como adaptador de integración, pero no sustituye la lógica de dominio ni el orquestador.
