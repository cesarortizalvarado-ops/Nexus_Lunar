---
id: guia.ganar_musculo
tipo: guia
version: 1
estado: borrador
explica:
  - perfil.ganar_musculo
  - tabla.proteina_g_por_kg
  - tabla.series_semanales_por_grupo
  - regla.doble_progresion
---

# Cómo se gana músculo (guía de ejemplo)

> Guía de ejemplo para mostrar el formato. Las cifras están **por verificar** y no son una recomendación personal.

## La idea en una frase

El músculo crece cuando recibe un **estímulo suficiente** (entrenamiento de fuerza cerca de tu límite), tiene **material para reconstruirse** (proteína y algo de energía extra) y tiene **tiempo para recuperarse** (descanso y sueño).

## Qué mide Nexus

Nexus no puede ver tus fibras musculares, así que mide lo que las hace crecer:

| Lo que importa | Cómo lo cuenta Nexus | Pieza |
|---|---|---|
| Estímulo | Series por grupo muscular a la semana. El músculo principal cuenta 1 y el complementario 0.5. | `tabla.series_semanales_por_grupo` |
| Esfuerzo | Terminar cada serie con 1 a 3 repeticiones en reserva | campo `reserva` de cada rutina |
| Progreso | Si completaste todas las repeticiones, sube el peso la siguiente vez | `regla.doble_progresion` |
| Material | Gramos de proteína por kg de peso, repartidos en 3 a 5 tomas | `tabla.proteina_g_por_kg` |
| Energía | Un pequeño superávit (+150 a +300 kcal al día) | `perfil.ganar_musculo` |
| Recuperación | 48 h antes de volver a entrenar el mismo grupo | límite `descanso_mismo_grupo` |

## Por qué los músculos complementarios cuentan

En un press de banca trabaja sobre todo el pecho, pero el tríceps y el hombro también ayudan. Por eso cada serie suma 0.5 a esos complementarios. Si la cuenta semanal de un complementario queda baja, Nexus puede proponer un ejercicio directo para él (por ejemplo, una extensión de tríceps).

## Cuándo pedir ayuda profesional

Si tienes dolor articular, una lesión previa o una condición médica, revisa el plan con un profesional antes de seguirlo.
