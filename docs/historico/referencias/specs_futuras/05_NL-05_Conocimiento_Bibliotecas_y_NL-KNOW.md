# NL-05 — Conocimiento, bibliotecas y NL-KNOW
**Versión 1.0**

## 1. Propósito
Gestionar conocimiento verificable y reutilizable que NL puede consultar localmente. NL-KNOW es un sistema de gestión e intercambio de conocimiento, no solamente una extensión de archivo.

## 2. Orígenes
- **Externo:** fuentes, manuales, publicaciones, datos o materiales incorporados por el usuario.
- **Personal:** preferencias, experiencia, decisiones, resultados y conocimiento declarado por el usuario.
- **Generado por NL:** síntesis, reglas o hipótesis producidas mediante análisis del sistema; no se consideran verdad validada por defecto.

## 3. Formas principales
- **Bibliotecas:** colecciones estructuradas de elementos consultables, por ejemplo alimentos, ejercicios, recetas, herramientas, materiales o procedimientos.
- **Documentos de conocimiento:** explicaciones, metodologías, criterios, guías, recomendaciones y procedimientos.
Ambas formas pueden relacionarse y complementarse.

## 4. Metadatos y trazabilidad
Conservar, cuando corresponda: título, tipo, origen, autor, fuente, licencia, versión, fecha de creación/actualización, alcance, condiciones, evidencia, limitaciones, afirmaciones, contradicciones, estado de verificación y relaciones.

## 5. Ciclo de conocimiento
Captura → extracción → clasificación → análisis → validación → publicación/activación → aplicación → revisión. Los resultados generados deben conservar la distinción entre evidencia, interpretación e hipótesis.

## 6. Importación y exportación
- Admitir formatos prácticos como Markdown, CSV, JSON y hojas de cálculo, con adaptadores según disponibilidad.
- Validar esquema, codificación, unidades, duplicados y referencias antes de incorporar.
- Previsualizar cambios y errores.
- No sobrescribir silenciosamente una biblioteca existente.
- Permitir exportar sin perder identificadores, procedencia y versiones cuando el formato lo soporte.

## 7. Activación contextual
Bibliotecas y documentos pueden activarse, desactivarse o seleccionarse por tarea. La activación no debe cargar todo el conocimiento en memoria de trabajo. El sistema debe recuperar solo lo relevante.

## 8. Ejemplos de separación
- Preferencias alimentarias y alimentos que el usuario consume pertenecen al conocimiento personal; las comidas realmente registradas pertenecen al historial.
- Una biblioteca de ejercicios describe ejercicios y propósitos; las sesiones realizadas pertenecen al historial de ejecución.
- Una receta es conocimiento/procedimiento; cocinarla en una fecha es un evento/ejecución.
- Una regla de cálculo puede ser conocimiento operativo versionado.

## 9. Calidad y contradicciones
- La integridad técnica del archivo no demuestra veracidad.
- Una fuente nueva que contradice conocimiento existente genera una revisión, no un reemplazo silencioso.
- Las conclusiones deben conservar fuente, fecha, alcance y limitaciones.
- El usuario puede aprobar, rechazar o dejar pendiente una actualización.

## 10. Criterios de aceptación
Importar una biblioteca, validar y mostrar diferencias, activarla para una consulta, recuperar elementos pertinentes, desactivarla y exportarla conservando trazabilidad básica.

## Autoridad documental
NL-MC-001 v1.1 gobierna el significado conceptual de las entidades, relaciones y principios transversales. Este documento gobierna los requisitos y comportamientos propios de su área. Si aparece una contradicción real entre ambos niveles, debe registrarse y resolverse mediante NL-12; no se debe elegir una interpretación silenciosamente.
