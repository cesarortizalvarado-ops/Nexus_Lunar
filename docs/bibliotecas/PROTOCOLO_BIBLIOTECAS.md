# Protocolo de bibliotecas de conocimiento externo — Nexus Lunar

**Versión:** 0.1 (borrador para revisión)
**Fecha:** 9 de diciembre de 2026
**Estado:** documentación. **Nada de esto está implementado en código todavía.**
**Plantillas de ejemplo:** [`plantillas/`](plantillas/) — todas con datos **ficticios**.

Este documento define **cómo se escribe** el conocimiento externo (alimentos, recetas, ejercicios, tablas, fórmulas y metas) para que la inteligencia determinista pueda **sumarlo, restarlo, conectarlo y compararlo** sin que nadie invente cifras.

Une lo mejor de las cuatro propuestas externas (German, Gepeto, Claudio y Juan) y agrega lo que les faltaba: un **diccionario cerrado de cantidades** y la regla **aporta / consume**.

---

## 1. Qué problema resuelve

Nexus conoce **tus números** (peso, edad, horario, dinero), pero no sabe **cómo funciona el mundo**: cuántas kcal tiene un huevo, cuánto gasta una sesión de pesas, cuánta proteína pide una meta de músculo.

Tener esa información no basta. Si cada biblioteca la escribe a su manera, el código no puede juntarla. El protocolo hace que **todas hablen el mismo idioma**, para que el motor pueda:

| Operación | Ejemplo |
|---|---|
| **Sumar** | desayuno + comida + cena = kcal del día |
| **Restar** | lo que comes − lo que gastas = déficit o superávit |
| **Comparar** | proteína del día contra la que pide tu meta |
| **Conectar** | una receta cuesta pesos (Finanzas), lleva minutos (Agenda) y aporta proteína (Metas) |

---

## 2. La idea central: cantidades que se aportan y se consumen

> **Cada pieza declara qué cantidades APORTA y cuáles CONSUME, usando solo cantidades del diccionario y siempre en su unidad única.**
> El motor no necesita saber qué es una receta o una sentadilla: solo suma y resta cantidades por día y por semana, y compara el resultado con lo que pide la meta.

Así, las conexiones entre áreas no se programan una por una. Aparecen solas cuando dos piezas usan la misma cantidad:

```
Receta "pollo con arroz"  ──aporta──▶ energía, proteína, fibra
                          ──consume─▶ dinero, tiempo
Sesión de pesas           ──consume─▶ energía, tiempo
                          ──aporta──▶ series de estímulo por músculo
Tu cuerpo (gasto base)    ──consume─▶ energía
Perfil de meta            ──pide────▶ balance de energía, proteína mínima, series por músculo
```

### 2.1 Diccionario de cantidades (cerrado)

Archivo: [`plantillas/magnitudes.json`](plantillas/magnitudes.json). **Ninguna pieza puede usar una cantidad o unidad fuera de esta lista.** Si hace falta una nueva, se agrega aquí primero.

| Id | Unidad única | Cómo se agrega | Ejemplo de quién aporta / consume |
|---|---|---|---|
| `energia_kcal` | kcal | suma | aporta: comida · consume: cuerpo, ejercicio |
| `proteina_g` | g | suma | aporta: comida |
| `carbohidratos_g` | g | suma | aporta: comida |
| `grasa_g` | g | suma | aporta: comida |
| `fibra_g` | g | suma | aporta: comida |
| `agua_ml` | ml | suma | aporta: bebidas · consume: cuerpo, ejercicio |
| `dinero_centavos` | centavos de MXN | suma | consume: recetas, gimnasio, pagos |
| `tiempo_min` | minutos | suma | consume: cocina, ejercicio, trabajo |
| `series_efectivas` | series, **por grupo muscular** | suma | aporta: ejercicio |
| `fatiga_1a5` | escala 1–5 | máximo del día | consume: ejercicio, trabajo |

Reglas de unidades:

- El dinero se guarda en **centavos enteros** para no perder decimales al sumar (`$45.50` → `4550`).
- Los alimentos se describen **por 100 g o por 100 ml**. Si se compra por pieza, se agrega `gramos_por_pieza`.
- Las conversiones (pieza → gramos, crudo → cocido) son piezas aparte, no cálculos escondidos.

---

## 3. Los seis tipos de pieza

| Código | Tipo | Qué es | Ejemplo | Cómo lo usa el motor |
|---|---|---|---|---|
| **E** | Pieza | Un elemento del mundo con sus datos fijos | huevo, sentadilla, cuádriceps | Lo busca y lo filtra |
| **C** | Composición | Algo hecho de otras piezas, con cantidades | receta, rutina, semana tipo | **Calcula** sus totales sumando sus partes |
| **T** | Tabla | Valores por grupo de personas | proteína por kg según edad y objetivo | Busca la fila que te corresponde |
| **F** | Fórmula | Un cálculo con entradas, salida y casos de prueba | gasto basal, kcal de una sesión | Lo ejecuta con tus datos |
| **R** | Perfil de meta | Lo que pide una meta y sus límites | bajar grasa conservando músculo | Fija los objetivos y revisa los límites |
| **G** | Guía | Explicación en lenguaje humano | "Cómo se gana músculo" | No calcula: la lees tú y la usa la IA para explicar |

Equivalencias con las propuestas externas: E y C = "bibliotecas de referencia y de composiciones" (Gepeto) y "entidades" (German). T, F y P = tipos de Claudio. R = "reglas por meta" (German) + "plantillas por tipo de meta" (Claudio). G = "documentación" (Gepeto).

---

## 4. El sobre común (campos que lleva toda pieza)

```json
{
  "id": "alimento.huevo_entero",
  "tipo": "alimento",
  "nombre": "Huevo entero",
  "version": 1,
  "estado": "por_verificar",
  "fuente": "fuente.usda_fdc",
  "confianza": "consenso",
  "region": "MX",
  "guia": null,
  "notas": "Valores aproximados de ejemplo; falta cotejar con la fuente."
}
```

| Campo | Para qué | Valores |
|---|---|---|
| `id` | Nombre único, con prefijo del tipo | `alimento.*`, `receta.*`, `ejercicio.*`, `musculo.*`, `tabla.*`, `formula.*`, `perfil.*`, `semana.*`, `rutina.*`, `fuente.*` |
| `version` | Cambiar una cifra sin romper planes pasados | entero que sube con cada cambio |
| `estado` | Qué tan confiable es | `borrador`, `por_verificar`, `verificado`, `historico`, `descartado` |
| `fuente` o `fuentes` | De dónde sale el dato | id de una ficha en [`fuentes.ejemplo.json`](plantillas/fuentes.ejemplo.json), o una lista de ids cuando varias fuentes respaldan la misma cifra |
| `confianza` | Qué tipo de respaldo tiene | `norma_oficial`, `consenso`, `estimacion`, `ficticio` |
| `region` | Evitar aplicar valores de otro país | `MX`, `global`… |
| `guia` | Liga a la explicación humana | ruta a un `.md` o `null` |

**Una cifra, un lugar.** La fuente se escribe una sola vez en `fuentes.ejemplo.json` y las piezas solo la nombran.

**Regla de verificación.** Una pieza solo puede marcarse `verificado` si la respaldan **al menos dos fuentes confiables distintas** (ninguna fuente con `confianza: "ficticio"` cuenta), y cada una tiene `fecha_consulta`. Los datos reales se crearán con investigación profunda y revisión de fuentes; esta regla hace que el validador lo exija.

```json
{ "id": "alimento.huevo_entero", "estado": "verificado", "fuentes": ["fuente.usda_fdc", "fuente.smae"] }
```

---

## 5. Reglas de oro

1. **Unidades del diccionario o nada.** Una pieza con unidad desconocida no se carga.
2. **Las composiciones nunca escriben totales.** Una receta lista ingredientes y gramos; sus kcal, proteína y costo **se calculan**. Si alguien escribe a mano "620 kcal", el validador lo rechaza (evita el error del ejemplo de Juan).
3. **Las fórmulas viven una sola vez, en código.** La biblioteca solo nombra la fórmula (`formula.tmb_mifflin_st_jeor_v1`); no guarda el cálculo como texto ni se evalúa texto (sin `eval`).
4. **Toda fórmula trae casos de prueba.** Se convierten en pruebas automáticas: si alguien cambia el código y el resultado cambia, la prueba falla.
5. **Sin dato, "Sin datos".** Si falta tu peso o una fila de la tabla, el motor lo dice. No usa promedios a escondidas.
6. **No contar dos veces.** El factor de vida diaria cubre solo la vida cotidiana y el trabajo; el ejercicio se suma aparte, sesión por sesión, y **en neto** (MET − 1), porque el gasto en reposo de esos minutos ya está en la TMB (decisión D-1).
7. **Lo tuyo no se mezcla con lo universal.** Tus gustos, tu despensa, el precio real de tu ticket y tus registros son datos internos que **apuntan** a piezas externas, nunca las editan (sección 9).
8. **"Por verificar" se usa, pero se nota.** Una pieza sin verificar sí alimenta el plan, y el resultado lo indica ("cálculo con 2 valores por verificar") (decisión D-4). Excepción: los rangos clínicos (glucosa, lípidos, presión) no alimentan el plan hasta que los revise un profesional (decisión D-5).
9. **La IA no escribe bibliotecas.** Las consulta y las explica. Las piezas las editas tú (o tu equipo), y cada cambio sube la versión.

---

## 6. Cómo se escribe cada tipo

Los ejemplos completos están en [`plantillas/`](plantillas/). Aquí va lo esencial de cada uno.

### 6.1 Alimento (E)

```json
{
  "id": "alimento.pechuga_pollo_cruda",
  "tipo": "alimento",
  "por": "100_g",
  "aporta": { "energia_kcal": 120, "proteina_g": 22.5, "carbohidratos_g": 0, "grasa_g": 2.6, "fibra_g": 0 },
  "precio_referencia": { "dinero_centavos_por_kg": 13000, "fuente": "fuente.ficticio_demo" },
  "gramos_por_pieza": null,
  "dias_refrigerador": 2,
  "etiquetas": ["proteina_animal"]
}
```

### 6.2 Receta (C)

No lleva kcal ni costo escritos: los calcula el motor.

```json
{
  "id": "receta.pollo_arroz_brocoli",
  "tipo": "receta",
  "momento": ["comida"],
  "porciones": 1,
  "porcion_escalable": { "min": 0.75, "max": 1.5 },
  "ingredientes": [
    { "alimento": "alimento.pechuga_pollo_cruda", "g": 150 },
    { "alimento": "alimento.arroz_blanco_crudo", "g": 60 },
    { "alimento": "alimento.brocoli_crudo", "g": 150 },
    { "alimento": "alimento.aceite_oliva", "g": 5 }
  ],
  "consume": { "tiempo_min": { "activo": 20, "pasivo": 15 } },
  "dias_refrigerador": 3,
  "apta_preparar_domingo": true
}
```

Resultado calculado (valores de ejemplo): **491 kcal · 41.9 g proteína · 57.3 g carbohidratos · 9.9 g grasa · 4.5 g fibra · $28.22**.

### 6.3 Ejercicio (E) y músculo (E)

```json
{
  "id": "ejercicio.sentadilla_goblet",
  "tipo": "ejercicio",
  "patron": "sentadilla",
  "musculos_principales": ["musculo.cuadriceps", "musculo.gluteos"],
  "musculos_complementarios": ["musculo.aductores", "musculo.core"],
  "equipo": ["mancuerna"],
  "nivel": "principiante",
  "met": { "valor": 5.0, "fuente": "fuente.compendium_actividades" },
  "zonas_carga": { "rodilla": "alta", "espalda_baja": "baja" },
  "se_mide_en": ["repeticiones", "kg"],
  "mas_facil": "ejercicio.sentadilla_peso_corporal",
  "mas_dificil": "ejercicio.sentadilla_bulgara"
}
```

**Zonas de carga:** dicen qué parte del cuerpo carga el ejercicio y cuánto (`baja`, `media` o `alta`). Zonas permitidas: rodilla, cadera, espalda_baja, hombro, codo, muneca y tobillo. Si hay dolor en una zona, el motor excluye los ejercicios con carga media o alta en ella.

**Regla de conteo del estímulo:** cada serie cuenta **1** para cada músculo principal y **0.5** para cada complementario. Así los músculos complementarios que mencionas quedan medidos sin tener que programarlos aparte.

### 6.4 Rutina (C)

```json
{
  "id": "rutina.cuerpo_completo_a",
  "tipo": "rutina",
  "bloques": [
    { "ejercicio": "ejercicio.sentadilla_goblet", "series": 3, "repeticiones": "8-12", "reserva": "1-3", "descanso_s": 90 }
  ],
  "consume": { "tiempo_min": 50, "fatiga_1a5": 3 },
  "regla_progresion": "regla.doble_progresion"
}
```

El gasto en kcal de la sesión **no se escribe**: lo calcula `formula.kcal_sesion_met_v1` con tu peso y los minutos.

### 6.5 Tabla (T)

```json
{
  "id": "tabla.proteina_g_por_kg",
  "tipo": "tabla",
  "unidad_valor": "g_por_kg_dia",
  "busca_por": ["edad_anios", "objetivo"],
  "filas": [
    { "edad_min": 18, "edad_max": 64, "objetivo": "ganar_musculo", "min": 1.6, "max": 2.2 }
  ],
  "si_no_hay_fila": "sin_datos"
}
```

Cada fila debe traer las columnas de `busca_por` (la edad se busca con `edad_min` y `edad_max`). Dos filas que aplican a la misma persona son un error, porque el motor no sabría cuál usar.

### 6.6 Fórmula (F)

```json
{
  "id": "formula.tmb_mifflin_st_jeor_v1",
  "tipo": "formula",
  "implementacion": "domain/knowledge/formulas.js#tmbMifflinStJeor",
  "expresion_legible": "10 × peso_kg + 6.25 × estatura_cm − 5 × edad_anios + (5 si hombre, −161 si mujer)",
  "entradas": {
    "peso_kg": { "unidad": "kg", "rango_valido": [30, 250] },
    "estatura_cm": { "unidad": "cm", "rango_valido": [120, 230] },
    "edad_anios": { "unidad": "anios", "rango_valido": [18, 100] },
    "sexo": { "valores": ["hombre", "mujer"] }
  },
  "salida": { "nombre": "tmb_kcal", "magnitud": "energia_kcal", "periodo": "dia" },
  "casos_prueba": [
    { "entradas": { "peso_kg": 80, "estatura_cm": 175, "edad_anios": 40, "sexo": "hombre" }, "esperado": 1698.75 }
  ],
  "limitaciones": "Estimación poblacional, no medición. Puede errar ±10 % en una persona."
}
```

### 6.7 Perfil de meta (R) — la pieza que lo une todo

Declara: qué datos tuyos necesita, qué calcula, qué pide por cantidad y qué límites no se cruzan.

```json
{
  "id": "perfil.bajar_grasa_conservando_musculo",
  "tipo": "perfil_meta",
  "datos_requeridos": ["peso_kg", "estatura_cm", "edad_anios", "sexo", "nivel_vida_diaria"],
  "calcula": [
    { "formula": "formula.tmb_mifflin_st_jeor_v1", "guarda_en": "tmb_kcal" },
    { "formula": "formula.gasto_base_diario_v1", "guarda_en": "gasto_base_kcal" }
  ],
  "objetivos": [
    { "magnitud": "energia_kcal", "periodo": "dia", "tipo": "balance", "desde": -500, "hasta": -300, "ideal": -400 },
    { "magnitud": "proteina_g", "periodo": "dia", "tipo": "minimo", "tabla": "tabla.proteina_g_por_kg", "usa": "min", "multiplica_por": "peso_kg" },
    { "magnitud": "series_efectivas", "periodo": "semana", "tipo": "rango_por_grupo", "tabla": "tabla.series_semanales_por_grupo" }
  ],
  "limites": [
    { "id": "piso_tmb", "magnitud": "energia_kcal", "periodo": "dia", "minimo_desde": "tmb_kcal", "si_falla": "subir_al_piso" },
    { "id": "ritmo_maximo", "magnitud": "peso_kg", "periodo": "semana", "cambio_maximo_pct": 1.0, "si_falla": "reducir_deficit" }
  ],
  "plantillas": { "comida": "semana.dia_tipo_5_comidas", "ejercicio": "rutina.semana_cuerpo_completo_aba" },
  "guia": "guias/bajar-grasa.md"
}
```

### 6.8 Guía (G)

Un archivo Markdown normal, escrito para ti. Arriba lleva las piezas que explica (`explica: [perfil.ganar_musculo, tabla.proteina_g_por_kg]`). Ejemplo: [`guias/ganar-musculo.ejemplo.md`](guias/ganar-musculo.ejemplo.md).

---

## 7. Cómo trabaja el motor con estas piezas

```
1. Cargar     piezas + validar (unidades, referencias, casos de prueba)
2. Leer       tus datos internos y tu perfil de meta activo
3. Calcular   fórmulas del perfil (TMB, gasto base, sesiones)
4. Elegir     recetas por momento del día (respetando tus gustos) y rutina
5. Sumar      el libro de cantidades del día y de la semana
6. Comparar   cada cantidad contra el objetivo del perfil  → ok / falta / sobra / sin_datos
              energía: ±5 % por día y revisión del total de la semana (D-3)
7. Ajustar    (a) si falta proteína: cambiar la receta de un momento por otra
                  con más proteína por kcal (D-2)
              (b) si la energía sale de tolerancia: escalar porciones dentro de su rango
              (c) si faltan o sobran series: agregar o quitar series
              (empates se deciden por id, para que el resultado sea siempre el mismo)
8. Entregar   - minutos de cocina y de ejercicio como demandas para el armado de la semana
              - lista de compras (gramos × precio) para Finanzas
              - libro de cantidades con su explicación para la IA
```

**Conexión con el código actual:** el paso 8 produce demandas con el contrato que ya existe en `src/domain/planning/demand-contract.js` (`minutesPerWeek`, `session`, `energy`). Por ejemplo, la cocina por lotes del domingo y las 3 sesiones de pesas llegan al armado de la semana (`week-builder.js`) como cualquier otra demanda.

---

## 8. Ejemplo resuelto (persona ficticia)

**Datos internos de la persona demo:** hombre, 40 años, 80 kg, 175 cm, vida diaria sedentaria, meta activa: `perfil.bajar_grasa_conservando_musculo`.

> Todas las cifras de este ejemplo son **de ejemplo y por verificar**. Sirven para mostrar el mecanismo, no como recomendación.

### 8.1 Gasto

| Paso | Cálculo | Resultado |
|---|---|---|
| TMB | 10 × 80 + 6.25 × 175 − 5 × 40 + 5 | **1,698.75 kcal/día** |
| Gasto base | 1,698.75 × 1.2 | **2,038.5 kcal/día** |
| Sesión de pesas (neto) | ((5.0 − 1) MET × 3.5 × 80 / 200) × 50 min | **280 kcal** |
| Semana | 2,038.5 × 7 + 3 × 280 | **15,109.5 kcal** |
| Meta de energía | (15,109.5 − 7 × 400) / 7 | **≈ 1,759 kcal/día** |
| Piso | 1,759 ≥ TMB 1,699 | ✅ pasa |
| Proteína mínima | 1.6 g/kg × 80 kg | **128 g/día** |
| Fibra mínima | 14 g × 1.759 | **≈ 25 g/día** |

(En bruto la sesión daría 350 kcal y la meta 1,789 kcal/día: esa diferencia de 30 kcal diarias es el gasto en reposo que se contaría dos veces.)

### 8.2 Un día tipo con 5 comidas

| Momento | Receta | kcal | Proteína | Fibra | Costo |
|---|---|---|---|---|---|
| Desayuno | Huevo con frijoles y tortilla | 476 | 26.7 g | 14.2 g | $11.84 |
| Colación | Avena con plátano | 241 | 6.4 g | 6.6 g | $4.60 |
| Comida | Pollo con arroz y brócoli | 491 | 41.9 g | 4.5 g | $28.22 |
| Colación | Yogur con avena | 198 | 9.6 g | 2.0 g | $10.00 |
| Cena | Tacos de pollo | 360 | 27.6 g | 5.7 g | $15.96 |
| **Total** | | **1,766** | **112.3 g** | **33.1 g** | **$70.62** |

### 8.3 Libro de cantidades del día

| Cantidad | Objetivo | Aportado | Diferencia | Estado |
|---|---|---|---|---|
| Energía | 1,759 kcal (±5 %) | 1,766 kcal | +7 kcal (+0.4 %) | ✅ ok |
| Proteína | ≥ 128 g | 112.3 g | **−15.7 g** | ⚠️ falta |
| Fibra | ≥ 25 g | 33.1 g | +8.1 g | ✅ ok |
| Dinero | presupuesto de comida | $70.62/día ≈ $494/semana | — | lo compara Finanzas |

El motor ve que falta proteína. Según D-2, primero cambia una receta (paso 7a): sustituye la colación de la tarde por otra del mismo momento con más proteína por kcal. No escala porciones, porque eso también subiría la energía, que ya está en su meta. Si ninguna opción del recetario alcanza, lo reporta como "falta proteína: el recetario no tiene opciones suficientes" en lugar de inventar.

### 8.4 Estímulo muscular de la semana

Rutina A–B–A (lunes, miércoles y viernes). A = sentadilla, press de banca, remo, peso muerto rumano y plancha. B cambia el press de banca por press militar.

| Grupo | Series contadas | Tabla (ejemplo) | Estado |
|---|---|---|---|
| Cuádriceps | 9 | 10–20 | ⚠️ falta 1 |
| Glúteos | 18 | 10–20 | ✅ |
| Dorsal | 9 | 10–20 | ⚠️ falta 1 |
| Pecho | 6 | 10–20 | ⚠️ faltan 4 |
| Isquiotibiales | 9 | 10–20 | ⚠️ falta 1 |
| Tríceps (solo complementario) | 4.5 | 6–12 | ⚠️ |

Esto muestra cómo los **músculos complementarios** entran solos a la cuenta (0.5 por serie) y cómo el motor detecta qué falta. Por ejemplo, propone agregar una serie de press o un ejercicio complementario.

---

## 9. Tus datos personales (capa interna)

Tus gustos y tus registros **no van en las bibliotecas**. Viven en la base de datos de Nexus y apuntan a las piezas externas:

```json
{
  "gustos": {
    "no_me_gusta": ["alimento.brocoli_crudo"],
    "favoritos": ["receta.tacos_pollo"],
    "evitar_por_salud": []
  },
  "precio_real": { "alimento": "alimento.pechuga_pollo_cruda", "dinero_centavos_por_kg": 12500, "fecha": "2026-12-05", "origen": "ticket" }
}
```

(Ejemplo ficticio.) El motor usa el precio real cuando existe y el de referencia cuando no. Tus gustos filtran el recetario genérico **antes** de elegir. Así, el mismo recetario sirve de punto de partida adaptable.

---

## 10. Cómo vas a llenar las bibliotecas

1. Copias una plantilla de [`plantillas/`](plantillas/) (por ejemplo `nutricion.ejemplo.json`).
2. Escribes tus alimentos y recetas siguiendo el mismo formato. Puedes dictárselos a la IA en una sesión de trabajo y ella los pasa al formato.
3. Marcas el `estado`: `borrador` mientras escribes y `por_verificar` cuando esté completo. Pasa a `verificado` cuando al menos dos fuentes confiables respalden el valor.
4. El validador revisa todo y te dice qué está mal en lenguaje simple:

   ```bash
   npm run conocimiento:validar -- ruta/de/tu/carpeta
   ```

   Sin ruta, revisa las plantillas de ejemplo. Los errores (❌) hay que corregirlos; los avisos (⚠️) solo informan.
5. Cuando pase sin errores, se carga a la base de Nexus:

   ```bash
   npm run conocimiento:cargar -- ruta/de/tu/carpeta
   ```

   Si una pieza cambia, sube su `version`: la anterior se conserva porque un plan ya aprobado puede estar usándola. Cambiar el contenido sin subir la versión es un error.
5. Escribes la guía humana de cada tema en `guias/`.

### 10.1 Una biblioteca, un área de vida (R3, 11 de diciembre de 2026)

- Toda biblioteca pertenece a **una sola área de vida**, elegida de una lista cerrada (no se escribe a mano): General, Agenda y planeación, Metas y hábitos, Finanzas, Salud física, Nutrición, Salud mental, Aprendizaje, Creativo, Hogar/vehículos/documentos, Trabajo, Vida y relaciones.
- En la ficha del archivo `.nexuslib` va como `"area": "nutrition"` (el código de la lista). Las fichas viejas con `espacios: [...]` se siguen aceptando: con un solo espacio se usa ese; con varios, Nexus elige por el contenido y avisa.
- **General** es para lo que usan varias áreas (fuentes y diccionario de cantidades). Se importa **primero**, porque las demás la nombran.
- Las bibliotecas se administran en el menú **📚 Bibliotecas** (importar, crear, exportar, borrar, cambiar el área). Cada espacio muestra **solo** las de su área, para consultar.
- Un mismo dato (`id`) vive en una sola biblioteca. Si dos áreas lo necesitan, va en la del área dueña o en General.
- **Preferencia por pieza (R4):** favorita, neutral, mejor evitar o nunca. Es **tuya, no de la biblioteca**: se guarda en tu perfil (`piecePreferences`) y no viaja al exportar. Se marca con el selector junto a cada alimento, receta, ejercicio y rutina.

**Qué investigar y cómo:** la [lista de investigación de fase 1](INVESTIGACION_BIBLIOTECAS_FASE1.md) trae las preguntas (I-01 a I-34), las fuentes candidatas y un formato de prompt para investigación profunda.

**Para empezar, basta con:** ~30 alimentos, 10–15 recetas que cubran los 5 momentos del día, ~12 ejercicios (6 grandes y 6 complementarios), las tablas de proteína, agua, fibra y series, y 3 perfiles (bajar grasa, mantener, ganar músculo).

---

## 11. Decisiones tomadas (9 de diciembre de 2026)

| Id | Pregunta | Decisión |
|---|---|---|
| **D-1** | ¿Las kcal de ejercicio se cuentan en bruto o en neto? | **Neto (MET − 1).** El bruto incluye el gasto en reposo de esos minutos, que ya está en la TMB. El código actual usa bruto y habrá que cambiarlo al implementar el registro de fórmulas. |
| **D-2** | Cuando falta proteína, ¿qué intenta primero el motor? | **Cambiar la receta** por otra del mismo momento con más proteína por kcal. Escalar porciones queda para ajustar la energía. |
| **D-3** | Tolerancia de energía | **±5 % por día**, y además se revisa el total de la semana (útil cuando un día se sale, por ejemplo un festejo). |
| **D-4** | ¿Las piezas "por verificar" alimentan el plan? | **Sí, con marca visible** en el resultado (regla 8). |
| **D-5** | ¿Quién verifica las cifras de salud? | **Tú** verificas alimentos y ejercicios contra su fuente. Los **rangos clínicos** (glucosa, lípidos, presión) esperan la revisión de un profesional antes de alimentar el plan. |

---

## 12. Qué se tomó de cada propuesta externa

| De quién | Qué se tomó |
|---|---|
| **German** | Los "enchufes" numéricos compartidos (base del diccionario de cantidades), reglas con justificación y escenarios resueltos. |
| **Gepeto** | Estados de calidad (verificado, provisional, histórico, descartado), campos obligatorios de una fórmula (entradas, unidades, límites, casos de prueba) y la separación entre recomendación y fórmula. |
| **Claudio** | Tipos de pieza, ficha de origen, la regla de "Sin datos", "una cifra, una pieza", plantillas por tipo de meta que declaran sus datos requeridos, y precio de referencia contra precio real. |
| **Juan** | Formato JSON concreto, el programa de entrenamiento como composición y el flujo completo con proyección. Se corrigieron dos cosas: las kcal escritas a mano y la fórmula copiada dentro de cada ejercicio. |

**Lo que este protocolo agrega:** el diccionario cerrado de cantidades, la regla aporta/consume, el conteo de músculos complementarios (0.5), el libro de cantidades con estados (ok, falta, sobra, sin datos), la regla de no contar dos veces y el orden fijo de ajustes del motor.

**Lo que no se adopta:** bloquear compras, transferir dinero sin que lo pidas, filtros clínicos automáticos sin revisión profesional, y frecuencias genéricas de contacto social.

---

## 13. Estado

| Elemento | Estado |
|---|---|
| Este protocolo y las plantillas de ejemplo | **Implementado** (documentación) |
| Registro de fórmulas `src/domain/knowledge/formulas.js` con casos de prueba | **Implementado**: 10 fórmulas (se sumaron peso máximo estimado, tendencia de peso, MET de la sesión y calibración del gasto); sus casos corren como pruebas |
| Bibliotecas ficticias para la prueba de punta a punta (`conocimiento-demo/`) | **Implementado**: 42 alimentos, 23 recetas, 12 músculos, 19 ejercicios, 10 rutinas, 12 tablas, 9 fórmulas y 3 perfiles; pasan el validador. Ver [PRUEBA_PUNTA_A_PUNTA.md](PRUEBA_PUNTA_A_PUNTA.md) |
| `calculateBmr` y `calculateCaloriesBurned` | **Parcial**: ya usan el registro, pero `calculateCaloriesBurned` sigue en bruto hasta conectar el motor nuevo (D-1 pide neto) |
| Recetas e ingredientes en el código | **Parcial**: 27 productos y 15 recetas en `starter-catalog-data.js`, con macros escritas a mano |
| Validador de bibliotecas (`npm run conocimiento:validar`) | **Implementado**: ids, tipos, referencias, cantidades, totales escritos a mano, sobre, regla de dos fuentes, columnas y choques en tablas, zonas de carga y casos de prueba de fórmulas |
| Cargador de piezas a SQLite (`npm run conocimiento:cargar -- carpeta`) | **Implementado**: tabla única `knowledge_pieces` (migración v23) en lugar de las tablas separadas de AUDITORIAFINAL02 §6. Valida antes de cargar, todo o nada, versiones anteriores conservadas, piezas retiradas en vez de borradas, y no carga fuentes ficticias en `data/` |
| Libro de cantidades y ajuste del motor | **Implementado (funciones puras)**: nutrición implementada en `src/domain/knowledge/nutrition-plan.js` (`planNutritionWeek`): metas con origen rastreable, menú desde la semana tipo sin lo que no te gusta ni más de 3 repeticiones, ajustes en orden fijo (porciones → proteína D-2 → presupuesto), ±5 % por día y total semanal (D-3), calibración del gasto y lista de compras. Entrenamiento en `src/domain/knowledge/training-plan.js` (`planTrainingWeek`) y adaptador de demandas en `src/application/planning/demand-sources/knowledge-plans.js`: sesiones con etiqueta por músculo (48 h), una por día, en el día sugerido y en la parte del día donde sí cumples; cocina del domingo solo con lo que aguanta en el refrigerador. Falta conectarlo a los datos reales de la base |
| Adaptador que convierte comida y ejercicio en demandas para `week-builder.js` | **Pendiente** |
