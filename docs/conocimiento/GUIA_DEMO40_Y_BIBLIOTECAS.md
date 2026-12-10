# Guía: importar Demo 40 y cargar las bibliotecas

**Fecha:** 10 de diciembre de 2026
**Para:** el dueño de Nexus y el equipo técnico
**Todo lo de esta entrega es ficticio.** La persona de prueba "Demo 40", sus datos y las bibliotecas son inventados. Sirven para probar que Nexus funciona con bibliotecas antes de armar las reales, no para planear la vida real.

---

## 1. Qué se entrega

Carpeta `entregas/2026-12-10_demo40/` (no se sube a Git; está en `.gitignore`):

| Archivo o carpeta | Qué es | Para qué sirve |
|---|---|---|
| `respaldo/bkp_2026-12-10T18-07-37-504Z_3d93f6c8.tar.gz` | Respaldo completo de Nexus con Demo 40 ya cargado (esquema v26, 188 KB) | Importarlo y restaurarlo: Nexus queda con toda la historia de Demo 40 **y las bibliotecas ya cargadas** |
| `respaldo/SHA256.txt` | Huella del archivo | Comprobar que el archivo no se dañó al copiarlo |
| `bibliotecas-ficticias/` y `.zip` | Las 7 bibliotecas ficticias en el formato que Nexus carga solo (140 piezas) | Cargarlas, modificarlas y volver a cargarlas para probar |
| `plantillas-bibliotecas-reales/` y `.zip` | Plantillas vacías y el protocolo de bibliotecas | Armar las bibliotecas reales con el mismo formato |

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

## 3. Importar el respaldo

> **Ojo:** restaurar **reemplaza todo** lo que hay en la carpeta de datos de esa instalación (`data/`). Antes de reemplazar, Nexus saca solo un respaldo de lo que había ("pre-restore"), así que se puede volver atrás.

### Opción A: desde la app y la terminal

1. Abre Nexus y entra a **Ajustes → Respaldos**.
2. En "Importar respaldo", elige el archivo `.tar.gz` y pulsa importar. Nexus lo revisa (SHA-256) y lo agrega a la lista de respaldos. **Esto todavía no cambia tus datos.**
3. Cierra Nexus.
4. En la terminal, dentro de la carpeta del proyecto, restaura el respaldo:
   ```bash
   npm run db:restore -- bkp_2026-12-10T18-07-37-504Z_3d93f6c8 --confirm-restore
   ```
5. Abre Nexus otra vez.

La app no tiene botón para restaurar: importar solo agrega el respaldo a la lista (hallazgo H-39). Por eso el paso 4 es por terminal.

### Opción B: solo por terminal

1. Cierra Nexus.
2. Copia el respaldo a la carpeta de respaldos. Este comando lo descomprime en `backups/` y no toca tus datos:
   ```bash
   tar -xzf entregas/2026-12-10_demo40/respaldo/bkp_2026-12-10T18-07-37-504Z_3d93f6c8.tar.gz -C backups/
   ```
3. Revisa que el respaldo esté sano:
   ```bash
   npm run db:verify -- bkp_2026-12-10T18-07-37-504Z_3d93f6c8
   ```
4. Restaura:
   ```bash
   npm run db:restore -- bkp_2026-12-10T18-07-37-504Z_3d93f6c8 --confirm-restore
   ```
5. Abre Nexus.

Las dos opciones se probaron en carpetas temporales. Después de restaurar quedaron las 140 piezas y los 119 días, y el borrador de la semana se armó con menú de 7 días.

### Opción C: en una instalación aparte (sin tocar `data/`)

Para probar sin reemplazar nada, se usa otra carpeta de datos y otro puerto:
```bash
NEXUS_LUNAR_DATA_DIR=data-demo40 NEXUS_LUNAR_BACKUP_DIR=backups-demo40 NEXUS_LUNAR_PORT=4399 npm start
```
Luego se abre `http://127.0.0.1:4399` y se siguen los pasos de la opción A o B, poniendo esas mismas variables antes de cada comando `npm run db:…`.

---

## 4. Las bibliotecas

### Formato que Nexus carga solo

Una **carpeta con archivos JSON**, uno por tema: `magnitudes`, `fuentes`, `nutricion`, `ejercicio`, `tablas`, `formulas` y `perfiles-meta`. Cada archivo trae una lista de piezas. Cada pieza tiene su `id`, su `tipo`, su `version` y su `fuente`. El formato completo está en `PROTOCOLO_BIBLIOTECAS.md`.

### ¿Manual o automático?

**Automático**, con dos comandos:
```bash
npm run conocimiento:validar -- entregas/2026-12-10_demo40/bibliotecas-ficticias
```
```bash
npm run conocimiento:cargar -- entregas/2026-12-10_demo40/bibliotecas-ficticias
```
- `validar` revisa todo sin cargar nada: unidades, fuentes, que cada receta use alimentos que existen, que las fórmulas den lo esperado, etc.
- `cargar` vuelve a validar y, **si hay un solo error, no carga nada**. Si todo está bien, carga todas las piezas de una vez.
- Al volver a cargar una carpeta modificada, Nexus crea una versión nueva de cada pieza que cambió, deja igual las que no cambiaron y retira las que ya no están. Así se puede corregir una biblioteca y recargarla las veces que haga falta.

**En la app todavía no hay dónde cargarlas.** La pantalla "Bibliotecas" existe, pero es para documentos en el formato anterior (recetas en texto, PDF, Excel), que el motor nuevo no usa (observación O-35).

**Con el respaldo de Demo 40 no hace falta cargarlas:** ya vienen dentro.

### ¿Cómo sabe Nexus que una biblioteca es ficticia?

Por su **fuente**. Cada pieza dice de dónde salieron sus cifras (`"fuente": "fuente.ficticio_demo"`), y esa fuente está marcada con `"confianza": "ficticio"` en `fuentes.json`. Una pieza es ficticia si su fuente lo es.

### ¿Por qué bloquea cargarlas?

`npm run conocimiento:cargar` se niega a cargar piezas ficticias si el destino es la carpeta `data/`. Se diseñó así en este trabajo para que nunca se planee la vida real con cifras inventadas.

Pero el bloqueo decide por **la carpeta**, no por si ya se usan datos reales. Hoy, mientras Nexus se sigue construyendo y `data/` solo tiene datos de prueba, el bloqueo estorba: no deja recargar en `data/` una biblioteca ficticia corregida (hallazgo H-38). Nexus ya tiene un "modo datos reales" que se activa a mano; el bloqueo debería depender de ese modo.

Mientras se corrige:
- se puede usar el respaldo, que ya trae las bibliotecas;
- o se puede cargar en una instalación aparte (opción C):
  ```bash
  NEXUS_LUNAR_DATA_DIR=data-demo40 npm run conocimiento:cargar -- entregas/2026-12-10_demo40/bibliotecas-ficticias
  ```

---

## 5. Terminar las pruebas: la purga

La purga total está en **Ajustes → Respaldos → "Vaciar Datos de Prueba"**. Es solo para el usuario: pide escribir `BORRAR TODO` y antes saca un respaldo que nunca se borra.

| La purga **sí borra** | La purga **no borra** |
|---|---|
| Perfil, semanas, bloques, lo que pasó, ajustes del día, registros diarios, ánimo, hábitos, metas, proyectos, tareas, finanzas, fechas, memoria, conversaciones con la IA, bitácora y papelera | Las **bibliotecas** (piezas nuevas y documentos viejos), los productos, la configuración de la IA y sus permisos, y los respaldos |

Las bibliotecas ficticias **se quedan después de purgar** (hallazgo H-37), y hoy no hay botón ni comando para quitarlas. La única forma es recargar la misma biblioteca, con el mismo nombre, sin esas piezas. Antes de cargar las bibliotecas reales hay que resolver esto, para que no se mezclen con las ficticias.

---

## 6. Armar las bibliotecas reales

1. Partir de las plantillas (`plantillas-bibliotecas-reales/`) y seguir `PROTOCOLO_BIBLIOTECAS.md`.
2. Usar **los mismos ids** que las ficticias (decisión E-3), así el código no cambia.
3. Poner fuentes reales, con `confianza` distinta de `ficticio`.
4. Validar con `npm run conocimiento:validar -- carpeta`, y cargar primero en una instalación aparte.
5. Cuando se active el modo datos reales: purgar, quitar las bibliotecas ficticias (H-37) y cargar las reales.

---

## 7. Pendientes para el equipo técnico

Detalle completo en `REPORTE_PROBLEMATICAS_2026-12-10.md`, sección 2.4c.

| Id | Problema | Propuesta |
|---|---|---|
| H-37 | La purga no borra las bibliotecas y no hay forma de quitarlas | Agregar a la purga la opción "también bibliotecas ficticias", y un comando o botón "retirar biblioteca" |
| H-38 | El bloqueo de bibliotecas ficticias decide por carpeta (`data/`), no por el modo datos reales | Bloquear solo cuando el modo datos reales esté activo |
| H-39 | La app importa un respaldo pero no lo restaura; restaurar solo se puede por terminal | Botón "Restaurar" en Ajustes → Respaldos, con confirmación escrita |
| O-35 | No hay pantalla para cargar las bibliotecas nuevas | Botón "Cargar biblioteca" (carpeta o .zip) que valide y muestre el reporte antes de cargar |
