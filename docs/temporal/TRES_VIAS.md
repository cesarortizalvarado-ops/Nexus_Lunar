# Las tres vías: qué se puede hacer a mano, por MCP y por Drive

Sacado del código el 2026-12-12 (236 operaciones de escritura). **No es especificación**: es el análisis para decidir.

- **A mano:** el motor lo permite. «Sí» = tiene puerta propia; «por la puerta general» = solo existe la puerta genérica (`/api/operations`), que ninguna pantalla actual usa. En los dos casos falta revisar que la pantalla nueva lo tenga.
- **MCP:** una herramienta de la IA local lo alcanza hoy.
- **Drive:** un archivo de Gemini o Muse lo alcanza hoy.

## Lo que hoy NO se puede por Drive

- Agenda y semana: Armar el borrador de la semana
- Agenda y semana: Aprobar y sellar la semana
- Agenda y semana: Encender el borrador automático
- Agenda y semana: Definir tu horario y tus días de pago
- Cierre del día: Sueño, ánimo, peso y notas del día (en parte)
- Cierre del día: Marcar hábitos, checks y cuestionarios (en parte)
- Cierre del día: Cerrar el día; confirmar ajustes y menciones (en parte)
- Cierre del día: Crear o cambiar checks
- Proyectos, metas, hábitos: Crear y editar tareas (en parte)
- Proyectos, metas, hábitos: Crear y editar proyectos y sus etapas (en parte)
- Proyectos, metas, hábitos: Crear y editar metas
- Proyectos, metas, hábitos: Crear y editar hábitos
- Proyectos, metas, hábitos: Rutinas (crear, pasos, ejecutar)
- Calendario: Eventos, compromisos y fechas importantes
- Calendario: Disponibilidad, bloques de tiempo, sesiones y cronómetro
- Dinero: Registrar ingresos y ajustes
- Dinero: Cuentas, transferencias, devoluciones, correcciones, presupuestos, apartados y pagos
- Dinero: Guardar tickets y convertirlos en gasto
- Dinero: Importar estados de cuenta (CSV)
- Comida y compras: Productos, despensa, compras y consumo
- Comida y compras: Enlazar ingredientes con productos
- Salud: Peso, medidas y perfil
- Salud: Importar actividad (reloj, ActivityWatch)
- Espacios de vida: Crear y editar elementos, registrar avances y enlazar
- Espacios de vida: Empleos y registros antiguos por área
- Bandeja y memoria: Anotar en la Bandeja y resolverla (en parte)
- Bandeja y memoria: Memoria, prioridades, preferencias y relaciones
- Bibliotecas: Crear, editar e importar bibliotecas
- Clima: Ubicación y actualizar el clima
- Puente con Drive: Carpeta, procesar, publicar y resolver dudas
- Deshacer y revisar: Deshacer y revisar la bitácora
- Sugerencias: Aprendizaje de patrones y sugerencias

Aparte de las operaciones, Drive recibe la actividad del día (pasos, minutos, kcal).

## Lo que hoy NO se puede por MCP

- Agenda y semana: Encender el borrador automático
- Agenda y semana: Definir tu horario y tus días de pago
- Cierre del día: Cerrar el día; confirmar ajustes y menciones (en parte)
- Proyectos, metas, hábitos: Crear y editar tareas (en parte)
- Proyectos, metas, hábitos: Crear y editar proyectos y sus etapas
- Proyectos, metas, hábitos: Crear y editar metas (en parte)
- Proyectos, metas, hábitos: Crear y editar hábitos
- Proyectos, metas, hábitos: Rutinas (crear, pasos, ejecutar)
- Calendario: Eventos, compromisos y fechas importantes (en parte)
- Calendario: Disponibilidad, bloques de tiempo, sesiones y cronómetro
- Dinero: Cuentas, transferencias, devoluciones, correcciones, presupuestos, apartados y pagos
- Dinero: Guardar tickets y convertirlos en gasto
- Dinero: Importar estados de cuenta (CSV)
- Comida y compras: Productos, despensa, compras y consumo
- Comida y compras: Enlazar ingredientes con productos
- Salud: Peso, medidas y perfil (en parte)
- Salud: Estudios y mediciones clínicas
- Salud: Importar actividad (reloj, ActivityWatch)
- Espacios de vida: Empleos y registros antiguos por área (en parte)
- Bandeja y memoria: Memoria, prioridades, preferencias y relaciones
- Bibliotecas: Crear, editar e importar bibliotecas (en parte)
- Clima: Ubicación y actualizar el clima
- Puente con Drive: Carpeta, procesar, publicar y resolver dudas
- Deshacer y revisar: Deshacer y revisar la bitácora
- Sugerencias: Aprendizaje de patrones y sugerencias

## Tabla completa

| Área | Proceso | A mano | MCP | Drive |
|---|---|---|---|---|
| Agenda y semana | Armar el borrador de la semana | Sí | Sí | No |
| Agenda y semana | Mover, estirar, quitar o agregar bloques; poner límites de horario | Sí | Sí | Sí |
| Agenda y semana | Aprobar y sellar la semana | Sí | Sí | No |
| Agenda y semana | Encender el borrador automático | Sí, por la puerta general | No | No |
| Agenda y semana | Definir tu horario y tus días de pago | Sí | No | No |
| Cierre del día | Registrar qué pasó con cada bloque y las comidas | Sí | Sí | Sí |
| Cierre del día | Sueño, ánimo, peso y notas del día | Sí | Sí | En parte |
| Cierre del día | Molestias | Sí, por la puerta general | Sí | Sí |
| Cierre del día | Marcar hábitos, checks y cuestionarios | Sí, por la puerta general | Sí | En parte |
| Cierre del día | Cerrar el día; confirmar ajustes y menciones | Sí, por la puerta general | En parte | En parte |
| Cierre del día | Crear o cambiar checks | Sí | Sí | No |
| Proyectos, metas, hábitos | Crear y editar tareas | Sí, por la puerta general | En parte | En parte |
| Proyectos, metas, hábitos | Crear y editar proyectos y sus etapas | Sí, por la puerta general | No | En parte |
| Proyectos, metas, hábitos | Crear y editar metas | Sí, por la puerta general | En parte | No |
| Proyectos, metas, hábitos | Crear y editar hábitos | Sí, por la puerta general | No | No |
| Proyectos, metas, hábitos | Rutinas (crear, pasos, ejecutar) | Sí, por la puerta general | No | No |
| Calendario | Eventos, compromisos y fechas importantes | Sí, por la puerta general | En parte | No |
| Calendario | Disponibilidad, bloques de tiempo, sesiones y cronómetro | Sí, por la puerta general | No | No |
| Dinero | Registrar gastos | Sí | Sí | Sí |
| Dinero | Registrar ingresos y ajustes | Sí, por la puerta general | Sí | No |
| Dinero | Cuentas, transferencias, devoluciones, correcciones, presupuestos, apartados y pagos | Sí, por la puerta general | No | No |
| Dinero | Guardar tickets y convertirlos en gasto | Sí, por la puerta general | No | No |
| Dinero | Importar estados de cuenta (CSV) | Sí | No | No |
| Comida y compras | Productos, despensa, compras y consumo | Sí, por la puerta general | No | No |
| Comida y compras | Enlazar ingredientes con productos | Sí | No | No |
| Salud | Peso, medidas y perfil | Sí | En parte | No |
| Salud | Estudios y mediciones clínicas | Sí | No | Sí |
| Salud | Importar actividad (reloj, ActivityWatch) | Sí | No | No |
| Espacios de vida | Crear y editar elementos, registrar avances y enlazar | Sí | Sí | No |
| Espacios de vida | Empleos y registros antiguos por área | Sí, por la puerta general | En parte | No |
| Bandeja y memoria | Anotar en la Bandeja y resolverla | Sí | Sí | En parte |
| Bandeja y memoria | Memoria, prioridades, preferencias y relaciones | Sí, por la puerta general | No | No |
| Bibliotecas | Crear, editar e importar bibliotecas | Sí, por la puerta general | En parte | No |
| Clima | Ubicación y actualizar el clima | Sí | No | No |
| Puente con Drive | Carpeta, procesar, publicar y resolver dudas | Sí, por la puerta general | No | No |
| Deshacer y revisar | Deshacer y revisar la bitácora | Sí | No | No |
| Sugerencias | Aprendizaje de patrones y sugerencias | Sí, por la puerta general | No | No |
| SOLO TÚ | Borrar todo (purga) | Sí | No | No |
| SOLO TÚ | Restaurar un respaldo | Sí, por la puerta general | No | No |
| SOLO TÚ | Crear, borrar o subir respaldos | Sí, por la puerta general | No | No |
| SOLO TÚ | Permisos y qué sale de tu computadora | Sí | No | No |
| SOLO TÚ | Encender módulos y modo de uso real | Sí, por la puerta general | No | No |
| SOLO TÚ (por confirmar) | Archivar o quitar (se puede recuperar) | Sí, por la puerta general | No | No |
| SOLO TÚ (por confirmar) | Recuperar de la papelera | Sí | No | No |
| SOLO TÚ (por confirmar) | Borrar contenido de tus bibliotecas | Sí | No | No |
| IA (se va a Werewolf) | Chat, voz, Ollama, propuestas y redacción | Sí, por la puerta general | No | No |
| Interno (no es un proceso tuyo) | Mantenimiento y señales entre apps | Sí, por la puerta general | En parte | No |

## Detalle: lo que no tiene puerta propia (nombres internos)

- **Encender el borrador automático** · solo por la puerta general: week.draft.auto
- **Molestias** · solo por la puerta general: night.addMolestia
- **Marcar hábitos, checks y cuestionarios** · solo por la puerta general: night.setHabitMomentary
- **Cerrar el día; confirmar ajustes y menciones** · solo por la puerta general: night.close, night.confirmAdjustment
- **Crear y editar tareas** · solo por la puerta general: tasks.addDependency, tasks.removeDependency
- **Crear y editar proyectos y sus etapas** · solo por la puerta general: projects.stage, projects.relateTask, projects.relateGoal
- **Crear y editar metas** · solo por la puerta general: goals.relateProject, goals.relateTask, goals.recordOutcome
- **Crear y editar hábitos** · solo por la puerta general: habits.update, habits.updateFrequency, habits.pause, habits.resume, habits.correctOccurrence
- **Rutinas (crear, pasos, ejecutar)** · solo por la puerta general: routines.update, routines.addStep, routines.reorderSteps, routines.startExecution, routines.updateStepExecution, routines.completeExecution, routines.interruptExecution
- **Eventos, compromisos y fechas importantes** · solo por la puerta general: calendar.updateEvent, calendar.rescheduleEvent, calendar.confirmEvent, calendar.cancelEvent, commitments.create, commitments.update, commitments.complete, commitments.cancel
- **Disponibilidad, bloques de tiempo, sesiones y cronómetro** · solo por la puerta general: availability.createWindow, availability.updateWindow, timeBlocks.create, timeBlocks.move, timeBlocks.remove, executions.start, executions.pause, executions.resume, executions.complete, executions.interrupt, executions.cancel, sessions.start, sessions.pause, sessions.resume, sessions.end, outcomes.record, outcomes.update, observations.create, activities.create, activities.update
- **Registrar ingresos y ajustes** · solo por la puerta general: finance.recordAdjustment
- **Cuentas, transferencias, devoluciones, correcciones, presupuestos, apartados y pagos** · solo por la puerta general: finance.accounts.update, finance.recordTransfer, finance.recordRefund, finance.correctTransaction, finance.budgets.create, finance.reserves.create, finance.reserves.release, finance.commitments.create, finance.commitments.settle
- **Guardar tickets y convertirlos en gasto** · solo por la puerta general: tickets.undoExpense, tickets.undo
- **Productos, despensa, compras y consumo** · solo por la puerta general: inventory.products.update, inventory.stock.adjust, inventory.purchases.create, inventory.purchases.receive, inventory.payments.record, inventory.payments.correct, inventory.consumption.correct
- **Empleos y registros antiguos por área** · solo por la puerta general: domains.records.toggle
- **Memoria, prioridades, preferencias y relaciones** · solo por la puerta general: memory.update, memory.correct, memory.relate, priorities.upsert, relations.create, sources.register, sources.attachEvidence, files.store
- **Crear, editar e importar bibliotecas** · solo por la puerta general: knowledge.libraries.disable, knowledge.libraries.enable, knowledge.documents.update, knowledge.catalog.discardExport, knowledge.import, knowledge.export
- **Carpeta, procesar, publicar y resolver dudas** · solo por la puerta general: bridge.export.v1, bridge.export
- **Aprendizaje de patrones y sugerencias** · solo por la puerta general: adaptation.interventions.evaluate, adaptation.identifyPatterns, adaptation.generateSuggestions, adaptation.respondSuggestion, adaptation.applySuggestion, adaptation.interventions.dismiss
- **Restaurar un respaldo** · solo por la puerta general: restore.authorize, restore.execute
- **Crear, borrar o subir respaldos** · solo por la puerta general: backup.archive.discard
- **Encender módulos y modo de uso real** · solo por la puerta general: modules.enable, modules.disable, system.config.update
- **Archivar o quitar (se puede recuperar)** · solo por la puerta general: habits.archive, activities.archive, memory.archive, memory.retire, relations.retire
- **Chat, voz, Ollama, propuestas y redacción** · solo por la puerta general: ai.providers.register, ai.conversations.create, ai.proposals.create, ai.proposals.validate, ai.proposals.authorize, ai.proposals.execute, copilot.proposals.create
