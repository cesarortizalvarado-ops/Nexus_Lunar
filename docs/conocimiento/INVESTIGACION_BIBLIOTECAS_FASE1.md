# Lista de investigación — bibliotecas de fase 1

**Fecha:** 9 de diciembre de 2026
**Para qué sirve:** dice **qué datos hay que investigar**, **qué preguntas responder** y **qué fuentes buscar** antes de llenar las primeras bibliotecas. Cada investigación debe terminar en el formato del [protocolo](PROTOCOLO_BIBLIOTECAS.md), para que el validador la acepte.

> Las fuentes que aparecen aquí son **candidatas**: nadie las ha consultado todavía para este proyecto. La investigación debe confirmar que existen, que siguen vigentes y qué dicen exactamente.

---

## 0. Reglas para toda investigación

1. **Dos fuentes o más.** Una cifra solo queda `verificado` si la respaldan al menos dos fuentes confiables distintas, cada una con fecha de consulta. Con una sola fuente queda `por_verificar`.
2. **Orden de confianza de las fuentes:**
   1. Norma oficial o guía de una institución de salud (OMS, Secretaría de Salud, NOM, IOM/NASEM, EFSA).
   2. Posturas de sociedades científicas (ACSM, ISSN, NSCA, AASM) y revisiones sistemáticas o metaanálisis.
   3. Bases de datos de composición de alimentos (SMAE, tablas del INCMNSZ, USDA FoodData Central).
   4. Estudios sueltos: solo como apoyo, nunca como única fuente.
   5. **No sirven:** blogs, influencers, sitios de suplementos, ni respuestas de IA sin cita.
3. **Si las fuentes no coinciden, se anota la discrepancia.** No se promedia en silencio: se registran los valores de cada fuente y se propone uno, explicando por qué.
4. **Siempre con contexto:** a quién aplica (edad, sexo, nivel de actividad), unidad exacta, país o región y año de la fuente.
5. **Preferencia por México** cuando exista una fuente mexicana confiable (alimentos, porciones, normas). Si no existe, se usa una internacional y se anota la región.
6. **Valores clínicos fuera de fase 1.** Glucosa, lípidos y presión no se investigan ahora; esperan la revisión de un profesional (decisión D-5).

---

## 1. Lo que NO se investiga: lo das tú

Estos son datos personales. No van en las bibliotecas: se guardan en tu espacio de datos personales.

| Dato | Para qué |
|---|---|
| Alimentos que te gustan, los que no y alergias | Filtrar el recetario genérico |
| Tus recetas habituales (ingredientes y gramos aproximados) | Ser la base del recetario semanal |
| Equipo que tienes (mancuernas, barra, banco, gimnasio) | Elegir ejercicios posibles |
| Lesiones o molestias | Excluir o adaptar ejercicios |
| Días y horarios en que puedes entrenar y cocinar | Colocar sesiones y cocina en la agenda |
| Precios reales de tus tickets | Reemplazar los precios de referencia |

**Las recetas no se investigan:** son tus gustos. Solo se investigan los **valores nutricionales de sus ingredientes**.

---

## 2. Orden recomendado

| Orden | Biblioteca | Por qué en este orden |
|---|---|---|
| 1 | Tablas de requerimientos (T) | Fijan las metas: sin ellas el motor no sabe cuánto pedir |
| 2 | Fórmulas (F) | Confirman los cálculos que ya están en el código |
| 3 | Alimentos (E) | Solo los que usan tus recetas: así no se investiga de más |
| 4 | Músculos y ejercicios (E) | Base de las rutinas |
| 5 | Perfiles de meta (R) | Se arman con las tablas ya verificadas |
| 6 | Guías (G) | Se escriben al final, con lo ya investigado |

---

## 3. Tablas de requerimientos (prioridad 1)

| Id de tabla | Qué investigar | Unidad | Preguntas clave | Fuentes candidatas |
|---|---|---|---|---|
| `tabla.proteina_g_por_kg` | Proteína diaria por objetivo (mantener sedentario, mantener activo, bajar grasa conservando músculo, ganar músculo) | g/kg/día | **I-01** ¿Qué rango aplica a cada objetivo? **I-02** ¿Cambia entre los 18 y los 64 años, o desde cierta edad (40, 50, 65)? **I-03** ¿Se calcula con el peso actual o con un peso ajustado si hay sobrepeso? | IOM/NASEM (DRI), postura de la ISSN sobre proteína y ejercicio, guías de la OMS, revisiones sistemáticas sobre proteína y masa muscular |
| `tabla.reparto_proteina_por_toma` *(nueva)* | Cuánta proteína por comida y cuántas tomas al día | g/kg por toma, número de tomas | **I-04** ¿Importa el reparto a lo largo del día o solo el total? **I-05** ¿Hay un mínimo útil por toma? | Postura de la ISSN, revisiones sobre la distribución de proteína |
| `tabla.fibra_por_energia` | Fibra diaria | g por 1,000 kcal, o g/día | **I-06** ¿Qué se usa: 14 g/1,000 kcal o un mínimo fijo al día (25 g, 30 g)? **I-07** ¿Cambia por sexo y edad? | IOM/NASEM (DRI), OMS, NOM-043-SSA2 (orientación alimentaria) |
| `tabla.agua_base` | Agua total diaria y el extra por ejercicio | ml/día o ml/kg | **I-08** ¿Qué método usar: ml/kg o ingesta adecuada por sexo? **I-09** ¿Cuánta del agua total viene de los alimentos? **I-10** ¿Cuánto extra por hora de ejercicio o por calor? | EFSA (valores de referencia de agua), IOM/NASEM, ACSM (reposición de líquidos) |
| `tabla.factor_vida_diaria` | Multiplicador de la vida diaria **sin ejercicio** | multiplicador | **I-11** ¿Qué valores corresponden a vida ligera, moderada y alta **excluyendo** el ejercicio planeado? Los factores clásicos (1.375, 1.55…) sí lo incluyen. | FAO/OMS/UNU (niveles de actividad física, PAL), IOM/NASEM (gasto energético) |
| `tabla.series_semanales_por_grupo` | Series efectivas por músculo a la semana | series/semana | **I-12** ¿Cuál es el mínimo y el máximo útil por nivel (principiante, intermedio)? **I-13** ¿Contar las series del músculo complementario como 0.5 tiene respaldo? | Postura del ACSM sobre entrenamiento de fuerza, metaanálisis de dosis-respuesta de volumen e hipertrofia, NSCA |
| `tabla.intensidad_por_objetivo` *(nueva)* | Repeticiones, repeticiones en reserva (RIR) y descanso entre series, por objetivo (fuerza, músculo, resistencia) | rep, RIR, segundos | **I-14** ¿Qué rango de repeticiones y qué cercanía al fallo producen estímulo para ganar músculo? **I-15** ¿Qué porcentaje del máximo (%1RM) corresponde a cada rango? | Postura del ACSM, NSCA, revisiones sobre carga e hipertrofia |
| `tabla.frecuencia_y_recuperacion` *(nueva)* | Sesiones por músculo a la semana y horas de descanso entre ellas | sesiones/semana, h | **I-16** ¿Cuántas veces por semana conviene entrenar cada músculo? **I-17** ¿Cuántas horas de descanso mínimo? | ACSM, metaanálisis sobre frecuencia de entrenamiento |
| `tabla.ritmo_cambio_peso` *(nueva)* | Pérdida o ganancia semanal razonable | % del peso por semana | **I-18** ¿Qué ritmo de pérdida conserva músculo? **I-19** ¿Qué ritmo de ganancia evita acumular grasa de más? | NIH/NIDDK, revisiones sobre déficit y conservación de masa magra |
| `tabla.balance_energia_por_objetivo` *(nueva)* | Déficit o superávit diario por objetivo | kcal/día o % del gasto | **I-20** ¿Conviene un valor fijo (−400 kcal) o un porcentaje del gasto? **I-21** ¿Qué superávit se recomienda para ganar músculo? | Revisiones sobre recomposición y ganancia muscular, ISSN |
| `tabla.piso_energia` *(nueva)* | Energía mínima diaria | kcal/día | **I-22** ¿Hay un piso aceptado (la TMB, un valor fijo por sexo)? ¿Quién lo recomienda? | NIH/NIDDK, guías clínicas de manejo de peso |

**Formato de salida:** cada tabla con `filas` (columnas de búsqueda, `min`, `max` o `valor`) y `fuentes` (lista de ids).

---

## 4. Fórmulas (prioridad 2)

| Id | Qué confirmar | Preguntas | Fuentes candidatas |
|---|---|---|---|
| `formula.tmb_mifflin_st_jeor_v1` | Coeficientes y margen de error | **I-23** ¿Sigue siendo la recomendada para adultos sin medición de grasa corporal? ¿Con qué margen de error? | Artículo original de Mifflin y St Jeor (1990), revisiones que comparan ecuaciones de gasto basal |
| `formula.kcal_sesion_met_v1` | Neto contra bruto | **I-24** ¿El Compendium recomienda restar 1 MET para el gasto neto? ¿Cómo corrige el peso y la edad? | Compendium of Physical Activities (edición vigente) |
| `formula.repeticion_maxima_estimada_v1` *(nueva)* | Estimar tu peso máximo a partir de tus series (Epley, Brzycki) | **I-25** ¿Qué fórmula es más precisa entre 3 y 12 repeticiones? ¿Cuál es su error? | Revisiones que comparan ecuaciones de 1RM, NSCA |
| `formula.tendencia_peso_v1` *(nueva)* | Promedio de 7 días del peso diario | **I-26** ¿Qué ventana suaviza mejor las variaciones de agua? | Literatura sobre monitoreo de peso |
| `formula.calibracion_gasto_v1` *(nueva)* | Corregir el gasto estimado con tu peso real | **I-27** ¿Cuántas kcal equivale 1 kg de cambio de peso, y cuántas semanas de datos hacen falta para corregir? | Modelos de balance energético (por ejemplo, NIH Body Weight Planner y sus artículos) |

**Sobre "cuánto peso para romper fibras":** no existe un peso universal. El peso correcto sale **de tus propios registros**:

- I-14 y I-15 dicen en qué rango de repeticiones y qué tan cerca del fallo trabajar;
- I-25 estima tu máximo a partir de lo que ya levantas;
- la regla de doble progresión sube la carga cuando cumples el rango.

---

## 5. Alimentos (prioridad 3)

**Cuántos:** solo los ingredientes de tus recetas. Calcula unos 30 a 40 para empezar.

| Campo | Unidad | Nota |
|---|---|---|
| `energia_kcal`, `proteina_g`, `carbohidratos_g`, `grasa_g`, `fibra_g` | por 100 g o 100 ml | Indicar si es **crudo o cocido** (cambia mucho en arroz, carne y frijol) |
| `gramos_por_pieza` | g | Huevo, tortilla, plátano, pan… |
| `factor_crudo_a_cocido` *(opcional)* | multiplicador | **I-28** Arroz, pasta, carnes y leguminosas: cuánto cambia el peso al cocinar |
| `dias_refrigerador` o `dias_alacena` | días | Para la cocina por lotes del domingo |
| `precio_referencia` | centavos de MXN por kg | Punto de partida; tus tickets lo reemplazan |

**Preguntas:**

- **I-29** ¿Los valores del SMAE y de las tablas mexicanas coinciden con los de USDA para el mismo alimento? Si no, ¿cuál usar para México?
- **I-30** ¿Qué fuente pública da precios de referencia en México y con qué frecuencia se actualiza?

**Fuentes candidatas:** SMAE (Sistema Mexicano de Alimentos Equivalentes), tablas de composición del INCMNSZ, USDA FoodData Central (tipos *Foundation* o *SR Legacy*), etiquetas NOM-051 para productos comerciales, y para precios PROFECO ("Quién es quién en los precios") y SNIIM.

**Criterio de verificado:** dos bases de datos de composición coinciden dentro de ±10 %, o la diferencia queda explicada (crudo contra cocido, variedad distinta).

---

## 6. Músculos y ejercicios (prioridad 4)

**Cuántos:** unos 11 grupos musculares y de 12 a 16 ejercicios:

- **6 patrones grandes:** sentadilla, bisagra de cadera, empuje horizontal, empuje vertical, jalón horizontal y jalón vertical;
- **complementarios:** bíceps, tríceps, deltoides lateral, pantorrillas, core y glúteo medio;
- **cardio base:** caminata y bicicleta.

| Campo | Qué investigar |
|---|---|
| `musculos_principales` / `musculos_complementarios` | **I-31** ¿Qué músculos trabaja de verdad cada ejercicio, según estudios de activación (EMG) o textos de anatomía? |
| `met` | Valor del Compendium para cada actividad y su intensidad |
| `equipo`, `nivel`, `mas_facil` / `mas_dificil` | Variantes para casa y para gimnasio |
| Técnica y errores comunes | Va en la **guía humana**, no en el JSON |
| Precauciones | **I-32** ¿Qué ejercicios conviene evitar o adaptar con molestias comunes (rodilla, espalda baja, hombro)? |

**Fuentes candidatas:** Compendium of Physical Activities, NSCA (*Essentials of Strength Training and Conditioning*), ACSM, textos de anatomía funcional y revisiones de activación muscular.

---

## 7. Perfiles de meta (prioridad 5)

No requieren investigación nueva: se arman con las respuestas de las secciones 3 y 4. Para cada perfil (bajar grasa conservando músculo, mantener, ganar músculo) hay que confirmar:

- **I-33** ¿Qué combinación de balance de energía, proteína, series y ritmo de cambio de peso respaldan juntas las fuentes para un adulto de 40 años?
- **I-34** ¿Qué señales indican que se debe consultar a un profesional antes de seguir el perfil?

---

## 8. Formato de prompt para investigación profunda

Copia este texto, cambia lo que está entre `[corchetes]` y úsalo en la herramienta de investigación.

```text
Investiga [TEMA, por ejemplo: proteína diaria recomendada para ganar músculo en adultos de 18 a 64 años].

Responde estas preguntas: [I-01, I-02, I-03 copiadas de la lista].

Reglas:
1. Usa solo fuentes confiables: instituciones de salud, normas oficiales, posturas de sociedades
   científicas, revisiones sistemáticas o metaanálisis, y bases de datos oficiales de alimentos.
   No uses blogs, sitios comerciales ni influencers.
2. Cada cifra debe estar respaldada por al menos 2 fuentes distintas. Si solo encuentras una, dilo.
3. Para cada fuente da: título, institución o autores, año, enlace, país o región, y a qué
   población aplica.
4. Si las fuentes no coinciden, muestra una tabla con el valor de cada fuente y explica
   las diferencias. Luego propone un valor y di por qué.
5. Da siempre la unidad exacta (g/kg/día, kcal/día, ml, series/semana...).
6. Prefiere fuentes mexicanas cuando existan.
7. No des recomendaciones médicas personales.

Entrega al final:
A) Un resumen en español simple (máximo 15 líneas).
B) Una tabla de discrepancias entre fuentes, si las hay.
C) Un bloque JSON con este formato:
{
  "fuentes": [
    { "id": "fuente.[nombre_corto]", "nombre": "...", "institucion": "...", "anio": 0,
      "enlace": "...", "region": "...", "confianza": "norma_oficial | consenso | estimacion",
      "fecha_consulta": "AAAA-MM-DD" }
  ],
  "tabla": {
    "id": "tabla.[nombre]", "tipo": "tabla", "version": 1, "estado": "por_verificar",
    "fuentes": ["fuente.a", "fuente.b"], "unidad_valor": "...", "busca_por": ["..."],
    "si_no_hay_fila": "sin_datos",
    "filas": [ { "...": "...", "min": 0, "max": 0 } ]
  }
}
```

Para **alimentos**, cambia el bloque C por una lista de piezas `alimento` como las de `plantillas/nutricion.ejemplo.json`.

---

## 9. Después de cada investigación

1. Guarda el JSON en tu carpeta de bibliotecas (por ejemplo, `conocimiento/tablas/proteina.json`). La primera vez, copia también `plantillas/magnitudes.json` a esa carpeta, porque el validador lo necesita para revisar las unidades.
2. Agrega las fuentes nuevas a tu archivo de fuentes.
3. Corre el validador:

   ```bash
   npm run conocimiento:validar -- conocimiento
   ```

4. Corrige los ❌. Cambia `estado` a `verificado` solo cuando haya dos fuentes con fecha de consulta: el validador lo revisa.
5. Anota en la guía humana lo que aprendiste y las discrepancias.

---

## 10. Resumen de preguntas

| Grupo | Preguntas |
|---|---|
| Proteína | I-01 a I-05 |
| Fibra y agua | I-06 a I-10 |
| Gasto de energía | I-11, I-20 a I-24, I-27 |
| Entrenamiento | I-12 a I-17, I-25, I-31, I-32 |
| Peso | I-18, I-19, I-26 |
| Alimentos | I-28 a I-30 |
| Perfiles | I-33, I-34 |
