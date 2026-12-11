# Bibliotecas ficticias — prueba de punta a punta

**Todo lo que hay en esta carpeta es inventado.** Sirve para probar que Nexus lee y usa las bibliotecas en el proceso completo (borrador semanal, plan del día, sesión nocturna y aprendizaje), no para planear de verdad.

- Persona de prueba, patrones y guion: [docs/pruebas/DEMO40.md](../docs/pruebas/DEMO40.md).
- Formato de cada pieza: [docs/bibliotecas/PROTOCOLO_BIBLIOTECAS.md](../docs/bibliotecas/PROTOCOLO_BIBLIOTECAS.md).
- Usa los **mismos ids** que tendrán las bibliotecas reales (decisión E-3), pero vive en otra carpeta: nunca se mezclan.

## Una biblioteca por área (R3)

Cada subcarpeta es una biblioteca con su área de vida. Se cargan **en este orden**, porque cada una nombra datos de las anteriores:

| Orden | Carpeta | Biblioteca (slug) | Área | Contenido |
|---|---|---|---|---|
| 1 | `general/` | `demo-general` | General | Fuente ficticia y diccionario de cantidades (`magnitudes.json`) |
| 2 | `salud-fisica/` | `demo-salud-fisica` | Salud física | 12 músculos, 19 ejercicios, 8 rutinas, 3 semanas de rutina, la regla de progresión, 5 tablas y 7 fórmulas de entrenamiento y gasto |
| 3 | `nutricion/` | `demo-nutricion` | Nutrición | 42 alimentos, 23 recetas, una semana tipo de 5 comidas, 3 perfiles de meta, 7 tablas y 3 fórmulas de nutrición |
| 4 | `agenda/` | `demo-agenda` | Agenda y planeación | 5 tablas de reglas: alivio, aprendizaje, noche, inferencias y armado |

`npm run seed:demo40` las carga así y les pone su área.

**Trampas a propósito** (para comprobar la regla "Sin datos"): el champiñón no tiene fibra, la proteína en polvo no tiene precio, y el día C de la semana tipo trae una receta que a la persona de prueba no le gusta.

Para revisarlas todas juntas:

```bash
npm run conocimiento:validar -- conocimiento-demo
```
