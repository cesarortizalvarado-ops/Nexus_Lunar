# 02 — Funcionalidades y módulos

## 1. Organización funcional

Nexus Lunar se organiza en capacidades. Los módulos son límites funcionales y de experiencia; no implican automáticamente procesos, bases de datos o paquetes físicos separados.

La activación de módulos debe ser opcional cuando no sean necesarios para el núcleo.

## 2. Núcleo personal

### 2.1 Captura y registro
- Captura rápida de ideas, notas, compromisos, tareas y datos.
- Entrada en lenguaje natural como vía de interacción, sin exigir que sea la única.
- Confirmación clara cuando una entrada sea ambigua o pueda cambiar información importante.
- Procedencia y fecha de registro cuando corresponda.

### 2.2 Memoria personal
- Información personal estructurada y longitudinal.
- Preferencias declaradas, hechos, decisiones, objetivos, proyectos y relaciones.
- Vigencia temporal y posibilidad de corregir información.
- Recuperación contextual según tarea y permisos.
- Separación entre datos canónicos y resúmenes derivados.

### 2.3 Tareas y proyectos
- Creación, organización y seguimiento de tareas.
- Proyectos con objetivos, etapas, actividades, dependencias y resultados.
- Relación entre tareas, calendario, recursos y objetivos.
- Estados claros y registro de cambios relevantes.
- Vistas de trabajo y seguimiento.

### 2.4 Calendario y compromisos
- Eventos con fecha, hora, duración y restricciones.
- Distinguir compromisos externos de bloques de trabajo planificados.
- Detección de solapamientos y conflictos.
- Reprogramación trazable.

## 3. Planificación personal

- Planificación diaria y semanal.
- Propuestas de distribución de actividades.
- Restricciones duras y preferencias blandas.
- Preparación de compras, comidas, materiales y pendientes relacionados con la semana.
- Comparación entre plan original y ejecución real.
- Aprendizaje entre ciclos sin inventar causas.

La especificación del ciclo semanal está en `05_PLANIFICACION_Y_CICLO_SEMANAL.md`.

## 4. Dominios opcionales

Los siguientes dominios forman parte de la visión modular. No todos son necesarios para la primera versión.

### 4.1 Finanzas personales
- Ingresos, gastos, presupuestos y compromisos.
- Relación entre compras, pagos y proyectos.
- Consultas y resúmenes.
- No ejecutar pagos o transferencias sin autorización específica.

### 4.2 Compras, inventario y consumo
Conceptos previstos:
- Producto o artículo.
- Compra.
- Inventario.
- Consumo.
- Ciclo de reposición.

Permitir listas de compra, existencias, consumo estimado y necesidades de reposición. La fuente de datos y reglas de cada dominio deben permanecer claras.

### 4.3 Alimentación y nutrición
- Bibliotecas de alimentos, nutrientes y recetas.
- Planificación de comidas.
- Exclusión de alimentos no consumidos o no deseados.
- Relación con inventario, compras y presupuesto.
- Bibliotecas importables y actualizables.

### 4.4 Salud física, bienestar y hábitos
- Hábitos y rutinas configurables.
- Registro voluntario de actividad y seguimiento.
- Objetivos personales.
- No presentar orientación general como diagnóstico profesional.

### 4.5 Aprendizaje y conocimiento
- Objetivos de aprendizaje.
- Bibliotecas de conocimiento.
- Fuentes, afirmaciones y referencias.
- Seguimiento de progreso y materiales.

### 4.6 Proyectos creativos y monetización
- Seguimiento de proyectos como música, contenido, publicaciones y productos.
- Planificación de entregables.
- Integración de tareas de producción, publicación y revisión en la agenda personal.
- El sistema puede ayudar a organizar y analizar; no debe publicar o gastar dinero sin permiso.

## 5. Bibliotecas importables

Las bibliotecas deben poder incorporar contenido externo en formatos prácticos, inicialmente Markdown y hojas de cálculo cuando sea viable.

Una biblioteca debe conservar:
- nombre e identidad;
- versión o fecha de actualización;
- procedencia;
- estructura y esquema cuando exista;
- reglas de importación;
- posibilidad de validar antes de incorporar;
- separación entre contenido importado y datos personales.

## 6. Priorización funcional

### Núcleo inicial
1. Captura y consulta.
2. Tareas y proyectos.
3. Calendario.
4. Memoria estructurada básica.
5. Planificación semanal determinista.
6. Aprobación de agenda.
7. Registro de cambios y ejecución.
8. Persistencia local y recuperación.

### Expansión posterior
- Asistencia IA contextual.
- Optimización avanzada de agenda.
- Finanzas.
- Compras e inventario.
- Alimentación y bibliotecas.
- Hábitos y bienestar.
- Integraciones con aplicaciones independientes.
- Cliente Android.

La priorización puede cambiar por decisiones explícitas, pero no debe crecer el alcance de la primera versión sin una razón concreta.
