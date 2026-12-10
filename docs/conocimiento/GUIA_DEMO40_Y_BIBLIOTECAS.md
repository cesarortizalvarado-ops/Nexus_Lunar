# Guía: Demo 40, respaldos y bibliotecas

**Fecha:** 10 de diciembre de 2026 (actualizada con respaldos a archivo y bibliotecas `.nexuslib`)
**Para:** el dueño de Nexus y el equipo técnico
**Todo lo de esta entrega es ficticio.** La persona de prueba "Demo 40", sus datos y las bibliotecas son inventados. Sirven para probar Nexus y diseñar las bibliotecas reales, no para planear la vida real.

---

## 1. Qué se entrega

Carpeta `entregas/2026-12-10_demo40/` (no se sube a Git; está en `.gitignore`):

| Archivo o carpeta | Qué es | Para qué sirve |
|---|---|---|
| `respaldo/bkp_2026-12-10T19-25-30-900Z_d1021377.tar.gz` | Respaldo completo de Nexus con Demo 40 y su biblioteca ya cargados (esquema v27, 186 KB) | Restaurarlo desde **Ajustes → Respaldos → Restaurar desde archivo** |
| `respaldo/SHA256.txt` | Huellas del respaldo y de la biblioteca | Comprobar que los archivos no se dañaron al copiarlos |
| `bibliotecas-ficticias/conocimiento-demo.nexuslib` | La biblioteca ficticia completa en **un solo archivo** (140 datos) | Importarla en cualquier espacio con **📚 Bibliotecas → ⬆ Importar biblioteca** |
| `bibliotecas-ficticias/*.json` y `.zip` | La misma biblioteca en archivos sueltos | Leerla, copiarla y modificarla para armar otras; también se importa eligiendo los `.json` juntos |
| `plantillas-bibliotecas-reales/` y `.zip` | Plantillas vacías y el protocolo de bibliotecas | Armar las bibliotecas reales con el mismo formato |

Las dos cosas se probaron en una instalación vacía: el respaldo se verificó y restauró, y la biblioteca se importó sola, con su etiqueta "Ficticia".

---

## 2. Qué trae Demo 40

Persona ficticia de 40 años con 17 semanas de historia, del **9 de agosto al 5 de diciembre de 2026**. Su historia trae a propósito 14 patrones (P1 a P14) para comprobar que Nexus reacciona bien; están descritos en `PRUEBA_PUNTA_A_PUNTA.md` §3.

| Área | Qué trae |
|---|---|
| Perfil | Estatura, peso, sexo, edad, horario de trabajo, sueño, presupuesto semanal de comida, nivel de actividad y de entrenamiento, equipo, alergias, alimentos y recetas que no le gustan, historial de metas del cuerpo, pagos fijos (renta y servicios) y regla de ahorro |
| Registro diario | 119 días con sueño, ánimo, energía y molestias; 110 pesajes |
| Metas | "Bajar grasa conservando músculo" (lograda), "Ganar músculo" y "Fondo de ahorro CETES" (activas) |
| Proyectos y tareas | Proyecto "Canción Luna" con la tarea "Mezcla" (60 min planeados; en la realidad tarda 1.6 veces más) |
| Hábitos | Lectura diaria |
| Finanzas | 2 cuentas, 42 movimientos: comida, renta, servicios y ahorro |
| Fechas importantes | Cumpleaños de Sofía, el 12 de enero |
| Semanas | 17 semanas aprobadas y cerradas, con 827 bloques planeados |
| Lo que pasó | 828 registros: 688 cumplidos, 138 no cumplidos con motivo y 2 fuera de horario |
| Bitácora | 57 entradas, entre ellas 5 inferencias del asistente ("se pasó en la cena", P12) |
| Bibliotecas | 140 piezas: alimentos, recetas, ejercicios, rutinas, tablas de reglas, fórmulas y perfiles de meta |

**No trae** eventos de calendario ni compromisos con hora. Si se agregan, ahora el armado los respeta (H-35).

Al abrir Nexus después del 5 de diciembre, la semana del 6 al 12 todavía no tiene plan. Se arma con el botón "Armar borrador" en Agenda Semanal → Semana, o se espera al sábado a las 21:00, cuando Nexus arma solo el borrador de la semana siguiente.

---

## 3. Respaldos: tú decides dónde se guardan

Nexus **ya no guarda respaldos por su cuenta** ni en carpetas que no conoces (decisiones R-1 a R-6):

- **Respaldar ahora** (Ajustes → Respaldos, o el botón de respaldo arriba): Nexus arma un archivo `.tar.gz` y te abre "Guardar como". Lo guardas donde quieras: otro disco, tu Drive, una memoria USB. Nexus no se queda con copia.
- **Restaurar desde archivo** (Ajustes → Respaldos): eliges el `.tar.gz`, Nexus lo revisa y te pregunta **"¿Respaldar lo actual antes?"**. Si dices que sí, te abre "Guardar como"; si dices que no, sigue. Luego escribes `RESTAURAR` y la app se recarga con los datos del archivo.
- Lo mismo se pregunta antes de la **purga** y antes de **borrar una biblioteca**.
- La única copia temporal que queda es la de una actualización de la base que falle; si sale bien, se borra sola.
- Si tenías respaldos viejos dentro de Nexus, aparecen en "Respaldos antiguos dentro de Nexus" para que los guardes donde quieras o los borres.

### Restaurar Demo 40

> **Ojo:** restaurar **reemplaza todo** lo que hay en esa instalación. Para no tocar tu instalación, usa una aparte (ver abajo).

1. Abre Nexus y entra a **Ajustes → Respaldos**.
2. Pulsa **Elegir archivo y restaurar** y elige `bkp_2026-12-10T19-25-30-900Z_d1021377.tar.gz`.
3. Responde si quieres respaldar lo actual antes.
4. Escribe `RESTAURAR`. La app se recarga con Demo 40.

Por terminal es igual (sirve si la app no abre):
```bash
npm run db:restore -- entregas/2026-12-10_demo40/respaldo/bkp_2026-12-10T19-25-30-900Z_d1021377.tar.gz --confirm-restore
```

### Instalación aparte (sin tocar tus datos)

Usa otra carpeta de datos y otro puerto:
```bash
NEXUS_LUNAR_DATA_DIR=data-demo40 NEXUS_LUNAR_PORT=4399 npm start
```
Luego abre `http://127.0.0.1:4399` y restaura desde la app.

---

## 4. Las bibliotecas

### Dónde están

En cada espacio (Nutrición, Salud Física, Finanzas…) está la pestaña **📚 Bibliotecas**. Por dentro, Nexus guarda **un solo catálogo** y cada biblioteca dice en qué espacios se muestra. Una biblioteca de comida y ejercicio aparece en Nutrición y en Salud Física sin duplicarse.

Cada biblioteca tiene dos partes:
- **Datos para Nexus:** alimentos, recetas, ejercicios, rutinas, tablas y fórmulas, con sus unidades (kcal, gramos, pesos, minutos). El motor los usa para armar la semana.
- **Contenido para ti:** textos, listas, enlaces, imágenes, videos o archivos que explican o enseñan, por ejemplo el video de cómo hacer un ejercicio. Se pueden ligar a un dato.

### Qué puedes hacer en cada biblioteca

| Acción | Dónde | Qué pasa |
|---|---|---|
| **Crear biblioteca** | 📚 Bibliotecas → ＋ Crear biblioteca | Pones nombre y de dónde salen sus datos. Luego agregas datos con formularios (alimento, receta, ejercicio) y contenido para ti |
| **Importar** | ⬆ Importar biblioteca | Eliges un `.nexuslib`, o varios `.json` de la misma biblioteca. Nexus la revisa y te muestra su etiqueta antes de importar |
| **Exportar** | Abrir biblioteca → ⬇ Exportar | Te abre "Guardar como" con un archivo `.nexuslib` que incluye datos, contenido, imágenes y videos. Sirve como respaldo de esa biblioteca o para compartirla |
| **Borrar** | Abrir biblioteca → Borrar biblioteca | Pregunta si quieres respaldar antes y pide escribir su nombre. No deja borrar una biblioteca cuyos datos usa otra (por ejemplo, una receta tuya con un ingrediente de ella) y dice cuál |

Las reglas de qué puede tener una biblioteca se ven en la app, al final de cada biblioteca abierta: **"¿Qué puede tener una biblioteca? (reglas)"**.

También hay comandos de terminal:
```bash
npm run biblioteca -- lista
```
```bash
npm run biblioteca -- exportar conocimiento-demo /ruta/de/tu/carpeta
```
```bash
npm run biblioteca -- importar entregas/2026-12-10_demo40/bibliotecas-ficticias/conocimiento-demo.nexuslib
```

### Etiquetas: informan, nunca bloquean

Cada biblioteca muestra una etiqueta según lo que declaran sus datos:

| Etiqueta | Significa |
|---|---|
| **Ficticia** | Tiene datos inventados para probar |
| **Datos propios** | Son tuyos o de tu trabajo y no se pueden comprobar con fuentes públicas (nivel de confianza `propia`) |
| **En construcción** | Le faltan datos por verificar con dos fuentes |
| **Verificada** | Todos sus datos están verificados con al menos dos fuentes con fecha |

Al importar, Nexus avisa, por ejemplo: "Vas a importar una biblioteca **ficticia**". Tú decides si la usas. Nexus no puede comprobar que una fuente sea cierta, así que la etiqueta dice lo que el archivo declara.

### Lo que sí se rechaza

Un archivo dañado o con formato incompatible **no se carga, ni en parte**, y Nexus dice qué archivo o dato falla y por qué. Por ejemplo: un `.nexuslib` modificado a mano (su huella no coincide), archivos de más, una versión de formato más nueva, JSON roto, una receta con un alimento que no existe o una unidad que Nexus no conoce. Así nunca parece que una biblioteca funciona cuando no.

### El formato `.nexuslib`

Es un archivo comprimido con:
- `biblioteca.json`: la ficha (nombre, espacios, etiqueta, versión del formato y la huella SHA-256 de cada archivo);
- `datos/*.json`: los datos para Nexus, en el formato de `PROTOCOLO_BIBLIOTECAS.md`;
- `contenido/documentos.json`: el contenido para ti;
- `medios/`: imágenes, videos y archivos.

---

## 5. Terminar las pruebas: la purga

La purga total está en **Ajustes → Respaldos → "Vaciar Datos de Prueba"**. Es solo para el usuario: primero pregunta si quieres respaldar lo actual y dónde guardarlo, y luego pide escribir `BORRAR TODO`.

| La purga **sí borra** | La purga **no borra** |
|---|---|
| Perfil, semanas, bloques, lo que pasó, ajustes del día, registros diarios, ánimo, hábitos, metas, proyectos, tareas, finanzas, fechas, memoria, conversaciones con la IA, bitácora y papelera | Las **bibliotecas**, los productos y la configuración de la IA |

Las bibliotecas se borran aparte, una por una, con **Borrar biblioteca** (o `npm run biblioteca -- borrar <nombre> --confirmar <nombre>`). Si quieres conservar una, expórtala antes.

---

## 6. Armar las bibliotecas reales

1. Crea la biblioteca desde la app (＋ Crear biblioteca) o parte de las plantillas (`plantillas-bibliotecas-reales/`) y de `PROTOCOLO_BIBLIOTECAS.md`.
2. Puedes usar los datos de otra biblioteca: por ejemplo, una receta tuya con alimentos de una biblioteca importada.
3. Declara de dónde salen los datos. Si son tuyos o de tu trabajo y no se pueden comprobar, usa "Datos propios".
4. Prueba en una instalación aparte y exporta la biblioteca a `.nexuslib` para guardarla o compartirla.
5. Cuando vayas a usar tus datos reales: purga, borra las bibliotecas ficticias e importa las tuyas.

---

## 7. Pendientes para el equipo técnico

Detalle completo en `REPORTE_PROBLEMATICAS_2026-12-10.md`, secciones 2.4c y 2.4d. H-37, H-38 y H-39 quedaron resueltos.

| Id | Pendiente | Propuesta |
|---|---|---|
| O-40 | Los formularios de la app crean alimentos, recetas y ejercicios; rutinas, tablas y fórmulas solo se importan en archivo | Agregar sus formularios cuando se definan las bibliotecas reales |
| O-41 | Editar un dato desde la app todavía no existe: se quita y se vuelve a crear | Formulario de edición que cree una versión nueva del dato |
| O-42 | Reemplazar una biblioteca al importarla no revisa si otra usaba un dato que la versión nueva ya no trae | Aplicar la misma revisión que al borrar |
