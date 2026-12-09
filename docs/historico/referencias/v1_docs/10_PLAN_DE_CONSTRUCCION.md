# 10 — Plan de construcción

## 1. Principio

El desarrollo se organiza para entregar capacidades funcionales pequeñas y verificables. La documentación no debe convertirse en una fase permanente previa al código.

La especificación fundacional sirve como contrato de producto. La implementación puede proponer ajustes técnicos, pero no cambiar silenciosamente el comportamiento esperado.

## 2. Etapa de preparación técnica

Antes de construir:
- confirmar requisitos del entorno;
- investigar decisiones tecnológicas que afecten la arquitectura;
- seleccionar un conjunto pequeño y coherente de tecnologías;
- definir estructura de proyecto y pruebas;
- establecer instalación, ejecución y diagnóstico.

Esta etapa debe tener una salida acotada y no reabrirse sin nueva evidencia.

## 3. Secuencia funcional sugerida

### Incremento 1 — Núcleo local
- aplicación ejecutable;
- persistencia;
- migraciones;
- configuración;
- captura y consulta básica;
- pruebas y manejo de errores.

### Incremento 2 — Registros y memoria básica
- tipos de información;
- procedencia y temporalidad;
- corrección;
- relaciones;
- consultas y vistas.

### Incremento 3 — Tareas y proyectos
- proyectos;
- objetivos;
- actividades;
- tareas;
- estados;
- dependencias básicas.

### Incremento 4 — Calendario
- eventos;
- compromisos;
- disponibilidad;
- conflictos;
- consulta y edición.

### Incremento 5 — Planificación semanal determinista
- borrador;
- validación;
- aprobación;
- baseline inmutable;
- revisiones;
- ejecución real;
- cierre y comparación.

### Incremento 6 — Experiencia de asistente
- interfaz conversacional;
- recuperación contextual;
- asistencia sin escritura directa;
- propuestas y aprobaciones.

### Incremento 7 — Inteligencia Central e IA
- puerto de inteligencia;
- runtime local;
- gestión de recursos;
- agentes acotados;
- validación de resultados;
- degradación sin IA.

### Incrementos posteriores
- finanzas;
- compras e inventario;
- alimentación;
- bibliotecas;
- hábitos;
- Android;
- integraciones con proyectos externos.

La secuencia podrá ajustarse cuando una dependencia técnica o una necesidad de producto lo justifique.

## 4. Definición de terminado

Una capacidad no está terminada porque exista una pantalla o una función aislada.

Debe:
- cumplir el comportamiento esperado;
- validar entradas;
- manejar errores;
- conservar datos cuando corresponda;
- tener pruebas adecuadas;
- funcionar en el entorno objetivo;
- integrarse sin romper capacidades existentes;
- contar con instrucciones de uso cuando sean necesarias.

## 5. Ciclo de trabajo

1. Elegir una capacidad pequeña.
2. Definir comportamiento y criterios de aceptación.
3. Implementar.
4. Probar.
5. Corregir.
6. Integrar en Git.
7. Actualizar documentación solo si cambió una decisión, contrato, arquitectura o instrucción de uso.

## 6. Control de alcance

No se debe ampliar el incremento actual por entusiasmo o por la posibilidad de añadir funciones relacionadas. Mantener una lista de siguientes capacidades y completar una antes de abrir demasiadas líneas paralelas.

## 7. Entregas

Cada entrega debe permitir identificar:
- qué capacidad funciona;
- cómo ejecutarla;
- cómo probarla;
- qué limitaciones permanecen;
- qué se construirá después.

El objetivo es que Nexus Lunar sea útil progresivamente, no esperar a una entrega monolítica final.
