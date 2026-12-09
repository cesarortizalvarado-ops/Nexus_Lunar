# 09 — Especificación técnica e investigaciones pendientes

## 1. Propósito

Este documento separa requisitos técnicos ya definidos de elecciones tecnológicas todavía abiertas. No se debe confundir una tecnología existente en un prototipo con una decisión definitiva del producto.

## 2. Requisitos técnicos definidos

- Operación local-first.
- Funciones esenciales sin IA ni Internet.
- Separación entre dominio, aplicación, presentación y adaptadores.
- Persistencia durable y migrable.
- Contratos explícitos y versionables.
- Validación de salidas IA.
- Permisos por operación.
- Interoperabilidad controlada.
- Cliente de escritorio Linux como primer entorno.
- Android como cliente complementario futuro.
- Capacidad de gestionar modelos locales y recursos de hardware.

## 3. Tecnologías que requieren evaluación

### 3.1 Escritorio y presentación
Candidatos: Tauri, Qt y Electron. Evaluar consumo, integración Linux, empaquetado, seguridad, accesibilidad, madurez, complejidad y posibilidad de compartir lógica con Android.

### 3.2 UI
Candidatos: React, Vue, QML y tecnologías nativas. Evaluar mantenibilidad, rendimiento, ecosistema, accesibilidad, integración con shell y experiencia visual.

### 3.3 Android
Candidatos: Kotlin/Jetpack Compose y Flutter. Evaluar integración nativa, reutilización, mantenimiento, sincronización y coste de desarrollo.

### 3.4 Persistencia
SQLite es candidato fuerte para almacenamiento local de escritorio. Comparar alternativas solo si existe una razón técnica concreta. Evaluar transacciones, concurrencia, respaldo, migraciones, integridad, portabilidad y binding.

### 3.5 Inteligencia local
Evaluar Ollama, llama.cpp y runtimes pertinentes. Comparar:
- compatibilidad de modelos;
- consumo VRAM/RAM;
- latencia;
- carga y descarga;
- concurrencia;
- APIs;
- estabilidad;
- integración con agentes.

### 3.6 Optimización de planificación
OR-Tools es candidato. Evaluar modelado de restricciones, complejidad, bindings, licencia, rendimiento y facilidad de explicar resultados.

### 3.7 Búsqueda y recuperación
Evaluar búsqueda SQL/FTS, índices semánticos y estrategia híbrida. Evitar incorporar una base vectorial independiente sin demostrar necesidad.

### 3.8 Integraciones
Evaluar API local, eventos, MCP y adaptadores. Elegir el mecanismo más sencillo que satisfaga identidad, permisos, validación, idempotencia y trazabilidad.

## 4. Criterios de selección

Cada evaluación debe considerar:
1. Adecuación a requisitos.
2. Madurez y mantenimiento.
3. Licencia.
4. Rendimiento en hardware objetivo.
5. Seguridad y superficie de ataque.
6. Facilidad de desarrollo.
7. Coste de operación.
8. Portabilidad y posibilidad de sustitución.
9. Integración Linux y Android.
10. Riesgo de dependencia o bloqueo tecnológico.

No se requiere investigar todas las alternativas con la misma profundidad. Investigar solo cuando el resultado pueda cambiar una decisión.

## 5. Entorno objetivo conocido

- Sistema principal: Kubuntu.
- GPU: NVIDIA RTX 3060, 12 GB VRAM.
- RAM reportada en conversaciones anteriores: 24 GB instalados; la disponibilidad efectiva debe medirse antes de dimensionar modelos.
- CPU y almacenamiento deberán verificarse en el entorno de implementación.
- El usuario utiliza Ollama y ha experimentado con modelos locales y herramientas de IA.

Estos datos son referencias de planificación, no requisitos rígidos. Deben verificarse antes de cerrar decisiones de rendimiento.

## 6. Decisiones abiertas que no bloquean la definición de producto

- Framework de escritorio.
- Framework UI.
- Framework Android.
- Motor y binding de persistencia definitivo.
- Runtime/modelos IA.
- Estrategia de búsqueda semántica.
- Optimizador de planificación.
- Protocolo de integración.
- Cifrado y gestión de claves.
- Estrategia de backup.
- Transporte y resolución de conflictos Android.

## 7. Resultado requerido de la investigación

Para cada decisión relevante:
- problema y requisitos;
- opciones comparadas;
- evidencia de fuentes oficiales y pruebas cuando proceda;
- ventajas y desventajas;
- impacto en hardware y mantenimiento;
- recomendación;
- riesgos;
- decisión final explícita.

La investigación debe cerrar una decisión, no generar una enciclopedia de alternativas.
