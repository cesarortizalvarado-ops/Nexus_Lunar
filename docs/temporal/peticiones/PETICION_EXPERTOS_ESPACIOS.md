# Petición de investigación: qué debe manejar cada espacio de vida de Nexus Lunar

**Para:** expertos externos (investigación profunda).
**Fecha:** 2026-12-11.
**Qué se pide:** investigar cada espacio de vida y proponer qué información, métricas, vistas, reglas y bibliotecas necesita para que el asistente organice esa área sin que el usuario tenga que investigar ni calcular nada.

---

## 1. Contexto en pocas líneas

Nexus Lunar es un asistente personal que corre en la computadora del usuario (Kubuntu), sin depender de Internet.

- **Cada semana arma un borrador de agenda** de domingo a sábado con todas las áreas de la vida. El usuario lo revisa conversando y lo aprueba; el plan aprobado queda sellado.
- **Cada mañana** entrega el plan del día; **cada noche** registra lo que realmente pasó y por qué.
- **La agenda la arma código con reglas (determinista), no la IA.** Con los mismos datos da siempre el mismo resultado. Por eso todo lo que propongan debe poder **medirse, contarse o calcularse**: minutos, kilos, pesos, porcentajes, fechas, frecuencias, rangos.
- **La IA (Gemini, Meta Muse u Ollama local)** conversa, captura información (fotos de tickets, notas, voz) y explica. La mayoría de los datos llegará por la IA, no por formularios.
- **Bibliotecas de conocimiento:** archivos con datos verificables y su fuente (alimentos con nutrientes y precio, ejercicios con músculos y MET, tablas de reglas, fórmulas con casos de prueba). El motor las usa para calcular; el usuario las lee como guía.
- **Ecosistema futuro:** apps propias (música, animación, movimiento 3D, una escuela con temarios de nivel universitario) que avisarán a Nexus el avance de cada proyecto por etapas.

## 2. Espacios actuales y lo que tienen hoy

| Espacio | Lo que maneja hoy |
|---|---|
| **Agenda semanal** | Borrador, revisión, sello, 3 capas (aprobado, del día, real), mes y quincena, horarios fijos, fechas importantes |
| **Metas y hábitos** | Metas, proyectos, tareas, hábitos con días; aprendizaje de horarios productivos |
| **Finanzas** | Cuentas, movimientos, presupuesto mensual, suscripciones y pagos fijos, ingresos esperados, bóveda de tickets, importar estado de cuenta (CSV) |
| **Salud física** | Perfil biométrico (peso, estatura, edad, sexo), panel clínico básico (glucosa, colesterol, triglicéridos, presión) con rangos fijos, citas médicas y medicación, ejercicios y rutinas, pasos importados |
| **Nutrición** | Alimentos, recetas, menú de 5 comidas, lista de compras con precios reales, registro de lo comido, "no me gusta" |
| **Salud mental** | Sueño, ánimo, estrés, energía, momentos de estrés |
| **Aprendizaje** | Cursos, unidades, recursos; horas por semana |
| **Creativo y contenido** | Ideas, obras o piezas con estado (producción, revisión, publicada) |
| **Hogar, vehículos y documentos** | Bienes, mantenimientos con frecuencia, pólizas, trámites con vencimiento |
| **Trabajo** | Entregables, oportunidades o clientes |
| **Vida, relaciones y ocio** | Personas con frecuencia de contacto, salidas, viajes, ocio |

## 3. Qué investigar en cada espacio

Para **cada** espacio de la tabla (y cualquier espacio que consideren que falta), respondan:

1. **Datos a registrar.** Qué información necesita el espacio, separada en:
   - **esencial** (sin ella el espacio no sirve);
   - **recomendada**;
   - **opcional o avanzada** (por ejemplo, la que requiere aparatos o exámenes).

   Para cada dato: nombre, unidad, frecuencia con que cambia y de dónde puede venir (el usuario por voz o foto, un archivo, un dispositivo, Internet).
2. **Métricas y avances.** Qué se debe mostrar para ver el progreso de un vistazo: indicadores, tendencias, metas contra realidad, gráficas recomendadas.
3. **Qué pone en la agenda.** Qué bloques de tiempo, recordatorios o acciones con fecha debe generar el espacio cada semana, y con qué reglas. Por ejemplo: "un curso de 6 h por semana se reparte en sesiones de 60 a 90 min" o "revisar las llantas cada 30 días".
4. **Reglas y condicionantes.** Límites y recomendaciones verificables, con su fuente. Por ejemplo: ritmo máximo recomendado para bajar de peso, rangos saludables, frecuencias mínimas, señales de alerta para recomendar un especialista.
5. **Fórmulas.** Cálculos que el motor debería hacer (IMC, requerimiento de proteína, plato del buen comer, interés compuesto, tiempo estimado para terminar un curso, entre otros), con:
   - la fórmula;
   - sus entradas y unidades;
   - la fuente;
   - al menos dos casos de prueba con el resultado esperado.
6. **Bibliotecas útiles.** Qué bibliotecas temáticas necesita el espacio (cada biblioteca pertenece a **un solo** espacio de vida): qué contendría cada pieza y de qué fuentes confiables se puede armar.
7. **Relaciones con otros espacios.** Qué información comparte. Por ejemplo, poco sueño baja la carga de ejercicio, o un gasto de comida alimenta el presupuesto.
8. **Errores comunes.** Qué suele salir mal en apps de este tipo y cómo evitarlo.
9. **Privacidad.** Qué datos del espacio son sensibles y nunca deberían salir de la computadora.

## 4. Además (transversal)

- **Preferencias personales:** niveles como favorita, neutral, mejor evitar, me desagrada mucho y nunca (alergia, intolerancia). ¿Qué niveles recomiendan? ¿Cómo debería usarlos el motor sin volverse rígido?
- **Planes de distinto alcance:** qué debe contener un plan **mensual**, uno **quincenal** (alrededor de los días de pago), uno **semanal** y uno **diario** para ser útil sin repetir información.
- **Lo real contra lo planeado:** qué preguntar cada noche para aprender de la diferencia sin que registrar sea pesado.
- **Seguimiento de proyectos por etapas:** etapas típicas de una canción, una animación, un personaje 3D, un curso o una carrera, y qué evidencia marca que una etapa terminó.

## 5. Formato de la respuesta

Por favor, entreguen **un documento por espacio** (o un documento con una sección por espacio), con esta estructura:

```
## <Nombre del espacio>
### 1. Datos (tabla: dato | unidad | esencial/recomendado/opcional | frecuencia | origen)
### 2. Métricas y vistas (lista; marcar las 3 más importantes)
### 3. Qué genera en la agenda (reglas con números)
### 4. Reglas y condicionantes (regla | valor | fuente con enlace y fecha)
### 5. Fórmulas (nombre | expresión | entradas con unidad | fuente | 2 casos de prueba)
### 6. Bibliotecas propuestas (nombre | qué contiene cada pieza | fuentes)
### 7. Relaciones con otros espacios
### 8. Errores comunes
### 9. Datos sensibles
### 10. Ideas extra (lo que no encaje arriba)
```

Al final, una **lista priorizada** de las 10 mejoras de mayor valor en todo Nexus.

**Reglas para la respuesta:**
- Las cifras deben traer una fuente con enlace y fecha. Si algo es opinión o práctica común sin fuente, márquenlo como tal.
- Prefieran fuentes oficiales o académicas (OMS, guías oficiales de salud y nutrición de México, instituciones financieras oficiales, universidades).
- No hace falta diseñar pantallas; basta con decir qué información se ve.
- Escriban en español.
