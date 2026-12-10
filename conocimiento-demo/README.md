# Bibliotecas ficticias — prueba de punta a punta

**Todo lo que hay en esta carpeta es inventado.** Sirve para probar que Nexus lee y usa las bibliotecas en el proceso completo (borrador semanal, plan del día, sesión nocturna y aprendizaje), no para planear de verdad.

- Persona de prueba, patrones y guion: [docs/conocimiento/PRUEBA_PUNTA_A_PUNTA.md](../docs/conocimiento/PRUEBA_PUNTA_A_PUNTA.md).
- Formato de cada pieza: [docs/conocimiento/PROTOCOLO_BIBLIOTECAS.md](../docs/conocimiento/PROTOCOLO_BIBLIOTECAS.md).
- Usa los **mismos ids** que tendrán las bibliotecas reales (decisión E-3), pero vive en otra carpeta: nunca se mezclan.

| Archivo | Contenido |
|---|---|
| `magnitudes.json` | Diccionario de cantidades (copia del de las plantillas) |
| `fuentes.json` | Solo la fuente ficticia |
| `nutricion.json` | 42 alimentos, 23 recetas y una semana tipo de 5 comidas |
| `ejercicio.json` | 12 músculos, 19 ejercicios, 7 rutinas, 3 semanas de rutina y la regla de progresión |
| `tablas.json` | 12 tablas de requerimientos |
| `formulas.json` | Las 10 fórmulas del registro, con casos de prueba de la persona ficticia |
| `perfiles-meta.json` | Bajar grasa conservando músculo, mantener y ganar músculo |

**Trampas a propósito** (para comprobar la regla "Sin datos"): el champiñón no tiene fibra, la proteína en polvo no tiene precio, y el día C de la semana tipo trae una receta que a la persona de prueba no le gusta.

Para revisarla:

```bash
npm run conocimiento:validar -- conocimiento-demo
```
