# 05 — Planificación y ciclo semanal

## 1. Propósito

La planificación semanal es una capacidad central de Nexus Lunar. Debe transformar objetivos, compromisos, proyectos, hábitos y recursos en una propuesta realista, revisable y aprobable.

La planificación no debe confundirse con una lista de tareas ni con un calendario que simplemente distribuye bloques.

## 2. Fuentes de planificación

El planificador puede considerar, cuando existan y estén autorizados:
- objetivos vigentes;
- proyectos y tareas;
- calendario y compromisos externos;
- hábitos y rutinas;
- preferencias de horario;
- disponibilidad de tiempo;
- energía y descanso declarados;
- recursos materiales;
- presupuesto y gastos;
- compras, inventario y alimentación;
- cambios y resultados de semanas anteriores.

Debe identificar datos ausentes o inciertos. No debe inventar disponibilidad, causas ni compromisos.

## 3. Ciclo semanal previsto

### Sábado por la noche — revisión y propuesta

Nexus Lunar conversa con la persona para revisar:
- qué estaba previsto;
- qué cambió;
- qué se completó;
- qué quedó parcial o pendiente;
- qué dificultades aparecieron;
- qué objetivos siguen vigentes;
- qué compromisos vienen;
- qué recursos y restricciones existen.

Debe distinguir observaciones sustentadas de hipótesis. La conversación no debe convertirse en un interrogatorio extenso si ya existe información suficiente.

A partir de la revisión, prepara una propuesta para la semana siguiente.

### Aprobación — baseline

La persona revisa y aprueba la propuesta.

Al aprobarse, se crea una **baseline semanal inmutable** que representa exactamente el plan autorizado en ese momento.

No se debe modificar silenciosamente esa baseline cuando cambien las circunstancias.

### Durante la semana — revisiones

Los cambios posteriores se registran como revisiones o eventos vinculados a la baseline original.

Debe ser posible conocer:
- qué se planeó originalmente;
- qué cambió;
- cuándo cambió;
- por qué, si se conoce;
- quién o qué autorizó el cambio;
- cuál fue el resultado.

### Domingo — preparación

El domingo se prepara la ejecución de la semana aprobada:
- compras;
- comidas y recetas;
- materiales;
- pagos que requieren preparación;
- citas;
- recursos;
- pendientes logísticos.

La preparación dominical no es una nueva planificación ni debe alterar la baseline.

### Cierre de semana

Se compara el plan original, sus revisiones y la ejecución real. El resultado alimenta la conversación del siguiente sábado.

## 4. Estados de ejecución

La ejecución de una actividad debe distinguir al menos:

- completada;
- parcial;
- pospuesta;
- interrumpida;
- bloqueada;
- cancelada;
- no realizada con motivo conocido;
- fuera de horario;
- no confirmada o desconocida.

La ausencia de registro no significa automáticamente incumplimiento. El sistema debe conservar la incertidumbre.

## 5. Motor de planificación

La IA puede interpretar objetivos, contexto, preferencias y producir escenarios. Un optimizador determinista puede evaluar restricciones y distribuir actividades.

### Restricciones duras
- no solapar compromisos;
- respetar eventos externos;
- respetar ventanas temporales obligatorias;
- respetar duraciones mínimas o máximas cuando estén definidas;
- no asignar recursos incompatibles;
- conservar límites de descanso definidos.

### Preferencias blandas
- horario preferido;
- distribución equilibrada;
- carga diaria;
- energía;
- prioridad;
- continuidad de tareas;
- agrupación por contexto;
- margen para imprevistos.

La IA no debe aprobar la agenda. El optimizador tampoco debe decidir prioridades personales sin criterios autorizados. La propuesta final requiere aprobación humana.

OR-Tools es un candidato para evaluar, no una decisión tecnológica ya tomada.

## 6. Principios de integridad

- La baseline aprobada es inmutable.
- Las revisiones son trazables.
- La ejecución real se registra por separado.
- Una propuesta no es un hecho.
- Una tarea no realizada no implica automáticamente fracaso personal.
- Las causas no se infieren sin evidencia.
- Los cambios de agenda no deben borrar el compromiso original.
- El planificador debe explicar conflictos y limitaciones.

## 7. Primera versión determinista

Antes de incorporar IA, el sistema debe permitir:
1. registrar compromisos y tareas;
2. crear un borrador de plan semanal;
3. revisar y aprobar el plan;
4. conservar baseline;
5. registrar revisiones;
6. registrar ejecución;
7. consultar diferencias entre plan y realidad;
8. preparar elementos logísticos para la semana.

Esta secuencia constituye una primera capacidad funcional verificable.
