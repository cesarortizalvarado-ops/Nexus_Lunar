# 06 — Inteligencia, IA y automatización

## 1. Principio general

La IA amplía la capacidad de comprensión, síntesis, recomendación y planificación. No es la autoridad de los datos ni reemplaza las reglas deterministas.

Nexus Lunar debe funcionar en sus capacidades esenciales sin modelos de IA.

## 2. Inteligencia Central (IC)

IC es un servicio independiente de inteligencia compartido entre Nexus Lunar y otros proyectos autorizados.

Responsabilidades previstas:
- administrar disponibilidad de modelos y agentes;
- gestionar sesiones y tareas de inferencia;
- coordinar carga y descarga de modelos;
- administrar colas y concurrencia;
- considerar disponibilidad de RAM, VRAM y CPU;
- proporcionar contexto acotado por tarea;
- informar estado, errores y resultados;
- permitir sustituir modelos y runtimes.

IC no debe:
- ser dueña de los datos personales canónicos;
- aprobar decisiones personales;
- escribir directamente en dominios de Nexus Lunar;
- mezclar indiscriminadamente contextos de proyectos;
- enviar datos a servicios remotos sin autorización.

## 3. Ciclo de vida de modelos

La intención actual es cargar modelos bajo demanda y liberar recursos cuando no haya tareas activas ni pendientes. Se ha considerado una descarga tras aproximadamente 60 segundos de inactividad, configurable.

Ese intervalo es un valor inicial propuesto, no una constante inmutable. Debe validarse con el runtime y las cargas reales.

Las operaciones deterministas no deben despertar un LLM innecesariamente. Guardar una tarea, consultar un evento o validar una fecha debe resolverse sin inferencia cuando sea posible.

## 4. Agentes

Los agentes pueden especializarse por tarea o proyecto, pero deben operar bajo límites explícitos:
- objetivo;
- contexto autorizado;
- herramientas permitidas;
- presupuesto de recursos;
- nivel de autonomía;
- formato de salida;
- condiciones de finalización;
- necesidad de confirmación.

La colaboración entre agentes no debe implicar que todos trabajen simultáneamente. La coordinación determina secuencia y paralelismo según dependencias, recursos y beneficio real.

## 5. Niveles de autonomía

Distinguir:
1. **Consultar:** recuperar o explicar información.
2. **Recomendar:** sugerir una acción.
3. **Preparar:** construir una propuesta lista para revisar.
4. **Ejecutar con autorización:** aplicar una decisión aprobada.
5. **Automatizar dentro de permisos:** ejecutar tareas rutinarias, reversibles y expresamente autorizadas.

Las acciones sensibles —por ejemplo, transferir dinero, pagar, publicar, borrar definitivamente o compartir datos— requieren autorización específica.

## 6. Validación de salidas

Toda salida de IA es no confiable hasta validarse.

La aplicación debe comprobar:
- estructura;
- referencias existentes;
- alcance autorizado;
- permisos;
- restricciones;
- consistencia temporal;
- invariantes de dominio.

Un modelo no puede otorgarse permisos ni convertir una propuesta en una decisión.

## 7. Coordinación y recursos

IC debe administrar cargas considerando el hardware disponible y la prioridad de las tareas. Debe evitar concurrencia que degrade el sistema o exceda la memoria disponible.

La estrategia concreta de cuantización, runtime, descarga, caché y concurrencia requiere investigación y pruebas en el hardware objetivo.

## 8. Proveedores

No se selecciona aquí un proveedor de IA remoto ni un modelo local definitivo. Se prioriza un puerto/adaptador que permita cambiar de modelo y mantener la degradación sin IA.

La política de salida de datos debe ser explícita, granular y desactivada por defecto para información personal sensible.
