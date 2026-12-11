# Petición de pruebas: Nexus Lunar con distintos perfiles de personas

**Para:** un agente de programación (otro modelo) con acceso a una terminal.
**Fecha:** 2026-12-11.
**Objetivo:** probar la **inteligencia determinista** de Nexus Lunar (el código que arma la agenda) con personas ficticias muy distintas entre sí, llenando todas las áreas de vida, y entregar un informe que permita encontrar y corregir errores.

**No corrijas el código del producto.** Solo prueba y reporta. Las correcciones las hace otro agente con tu informe.

---

## 1. Qué es Nexus Lunar

Asistente personal local (Node.js 24, SQLite, sin framework). Cada semana arma un **borrador de agenda** de domingo a sábado. El borrador incluye:
- trabajo, sueño, citas y compromisos fijos;
- hábitos, metas, proyectos y tareas;
- menú de 5 comidas y lista de compras;
- rutina de ejercicio;
- pagos, ahorro y fechas importantes;
- lo que piden los espacios de vida (cursos, mantenimiento del hogar, contactos, trámites).

El usuario aprueba el borrador y queda sellado. Cada noche se registra lo que pasó y Nexus ajusta el día siguiente y aprende.

**Lee antes de empezar:**
- `AGENTS.md`: reglas;
- `docs/NEXUS.md`: qué hace;
- `docs/ARQUITECTURA.md`: cómo está hecho;
- `docs/pruebas/DEMO40.md`: la persona de prueba que ya existe y sus patrones;
- `docs/bibliotecas/PROTOCOLO_BIBLIOTECAS.md`: formato de las bibliotecas.

## 2. Preparar tu espacio

```bash
git clone https://github.com/cesarortizalvarado-ops/Nexus_Lunar.git nexus-pruebas
cd nexus-pruebas
git checkout -b pruebas/perfiles
npm install
npm test            # debe dar 282 de 282 antes de empezar
```

**Reglas del espacio:**
- Trabaja solo dentro de `pruebas-perfiles/` (créala) y en carpetas temporales.
- **Nunca uses la carpeta `data/`.** Cada perfil usa su propia carpeta de datos, por ejemplo `pruebas-perfiles/<perfil>/datos/`.
- Todo es inventado. No uses datos de personas reales.
- No subas nada a la rama `main`.

## 3. Metodología

### 3.1 Crear las bibliotecas del perfil

Cada perfil necesita bibliotecas de conocimiento: alimentos, recetas, ejercicios, rutinas, tablas y fórmulas. **Invéntalas** siguiendo el protocolo:

1. Toma como modelo `conocimiento-demo/` (141 piezas ficticias) y `docs/bibliotecas/plantillas/`.
2. Escribe archivos `.json` en `pruebas-perfiles/<perfil>/bibliotecas/`.
3. Marca la fuente como ficticia (`"confianza": "ficticio"`) y el estado como `"por_verificar"`.
4. Valida antes de cargar:
   ```bash
   npm run conocimiento:validar -- pruebas-perfiles/<perfil>/bibliotecas
   ```
   **Si el validador rechaza algo que el protocolo dice que es válido, eso también es un hallazgo.**
5. Carga a la base del perfil:
   ```bash
   NEXUS_LUNAR_DATA_DIR=pruebas-perfiles/<perfil>/datos NEXUS_LUNAR_BACKUP_DIR=pruebas-perfiles/<perfil>/respaldos npm run conocimiento:cargar -- pruebas-perfiles/<perfil>/bibliotecas
   ```

Varía las bibliotecas entre perfiles. Incluye casos difíciles: un alimento sin precio, una receta con un ingrediente que falta, ejercicios sin equipo, una dieta vegetariana o una alergia.

### 3.2 Sembrar los datos de la persona

Escribe un script `pruebas-perfiles/<perfil>/sembrar.js` que cree la historia de la persona **a través de las operaciones del núcleo**, como lo hace el usuario o la IA. Así se prueba el camino real:

```js
import { createNexusCore } from '../../src/core/nexus-core.js';
const core = createNexusCore({
  dataDir: 'pruebas-perfiles/<perfil>/datos',
  backupDir: 'pruebas-perfiles/<perfil>/respaldos',
  timezone: 'America/Mexico_City',
  nowFn: () => new Date(fechaSimulada),   // reloj ficticio
});
await core.executeOperationAsync({ operation_type: 'spaces.profile.save', payload: { profile: {...}, recordedAt: '...' } });
await core.executeOperationAsync({ operation_type: 'goals.create', payload: {...} });
```

- La lista completa de operaciones está en `src/core/operation-registry.js`: las líneas `q(...)` son consultas y las `m(...)` son cambios.
- Modelos a copiar: `scripts/seed-demo-40.js` (historia de 17 semanas) y `scripts/simulacion/` (semanas con reloj ficticio y comprobaciones).
- Si alguna parte solo se puede sembrar escribiendo directo en la base, anótalo como hallazgo: significa que esa parte no tiene operación.

**Llena todas las áreas** de cada perfil:
- perfil corporal y meta;
- trabajo y sueño;
- calendario y compromisos;
- metas, proyectos, tareas y hábitos;
- finanzas (cuentas, pagos, presupuesto y ahorro);
- comida y precios;
- ejercicio y molestias;
- sueño y ánimo diarios;
- los espacios de Aprendizaje, Creativo, Hogar, Trabajo y Vida y Ocio;
- fechas importantes.

Incluye al menos **4 semanas de historia** con registros nocturnos (lo que pasó, lo que no y por qué) para que funcionen el aprendizaje y la semana de alivio.

### 3.3 Correr las semanas

Para cada perfil, con el reloj ficticio, ejecuta este ciclo:
1. Armar el borrador (`week.draft.build`).
2. Editarlo como lo haría la persona (mover, quitar, agregar, restringir).
3. Aprobarlo.
4. Registrar cada noche.
5. Pedir el resumen de la mañana.
6. Repetir al menos **2 semanas seguidas**.

Guarda la salida completa de cada borrador (`core.weekDraftService.getDraft(semana)`).

## 4. Perfiles a probar (mínimo 8)

| # | Perfil | Qué pone a prueba |
|---|---|---|
| 1 | Estudiante universitaria de 20 años, horario de clases variable, poco dinero | Aprendizaje intenso, presupuesto bajo, comidas baratas |
| 2 | Madre o padre con 2 hijos, trabajo de 9:00 a 18:00 | Poco tiempo libre, compromisos familiares, finanzas del hogar |
| 3 | Enfermero con **turnos rotativos** (noches) | Sueño que cruza la medianoche y cambia cada semana |
| 4 | Músico freelance sin horario fijo, ingresos variables | Proyectos creativos por etapas, quincenas irregulares |
| 5 | Adulto mayor de 68 años con presión alta y diabetes | Panel clínico, medicación, citas, comida con restricciones |
| 6 | Corredor amateur preparando un maratón | Mucho ejercicio, superávit calórico, molestias |
| 7 | **Instalación nueva casi vacía** | Que no truene sin datos y que avise qué falta |
| 8 | Persona **sobrecargada**: más pendientes que horas | Lo que no cabe, prioridades y semana de alivio |

Agrega casos raros que se te ocurran:
- una semana con día festivo;
- un mes con 5 domingos;
- un pago el día 31;
- alergias;
- dieta vegetariana;
- cambio de meta a mitad de la historia;
- 10 días sin registrar.

## 5. Qué revisar en cada borrador (reglas que nunca deben fallar)

| # | Regla |
|---|---|
| I-1 | Ningún bloque se encima con otro |
| I-2 | El sueño y los horarios fijos (trabajo, citas, calendario) se respetan |
| I-3 | Cada pendiente que entró queda colocado o aparece en `sin_espacio` con su motivo. **Ninguno desaparece en silencio** |
| I-4 | Todo lo que existe en la base y debería influir aparece en la agenda o en `faltantes`. Compara lo sembrado contra lo que salió |
| I-5 | Hábitos solo en sus días y con su número de sesiones |
| I-6 | El menú queda dentro de la meta diaria de energía (±5 %) y respeta "no me gusta" y alergias |
| I-7 | La lista de compras cuadra con el menú y su costo se acerca al presupuesto |
| I-8 | Pagos, ahorro y fechas importantes aparecen el día correcto |
| I-9 | La rutina de ejercicio respeta las molestias |
| I-10 | Con los mismos datos, el borrador sale idéntico dos veces (determinismo) |
| I-11 | La semana aprobada no cambia después del sello (`verifySeal`) |
| I-12 | Los textos visibles están en español y sin códigos internos (por ejemplo `receta.pollo_x`) |
| I-13 | Ninguna operación lanza un error no controlado |

Además mide el porcentaje de horas despiertas con un bloque, cuántos pendientes quedaron sin espacio, y la diferencia entre el costo de compras y el presupuesto.

## 6. Qué necesito de vuelta

Entrega la carpeta `pruebas-perfiles/` completa (en la rama `pruebas/perfiles`, o comprimida) con:

```
pruebas-perfiles/
  INFORME.md                  ← resumen general (formato abajo)
  hallazgos.json              ← todos los errores, formato abajo
  <perfil>/
    PERFIL.md                 ← quién es la persona y qué casos raros tiene
    bibliotecas/*.json        ← las bibliotecas que inventaste
    sembrar.js                ← el script que crea su historia
    semanas/<AAAA-MM-DD>.json ← salida completa de cada borrador
    reglas.json               ← resultado de I-1 a I-13 por semana: {regla, ok, detalle}
    metricas.json             ← las métricas de la sección 5
```

**`INFORME.md`:**
1. Tabla de perfiles con semanas probadas, reglas que pasaron y fallaron, y hallazgos.
2. Los 10 hallazgos más graves, explicados en lenguaje simple.
3. Patrones repetidos (el mismo error en varios perfiles).
4. Lo que **no** pudiste probar y por qué.
5. Sugerencias de mejora (aparte de los errores).

**`hallazgos.json`** (un objeto por hallazgo):

```json
{
  "id": "P-001",
  "severidad": "grave | media | menor",
  "perfil": "3-turnos-rotativos",
  "regla": "I-2",
  "titulo": "El sueño de noche se encima con el turno",
  "pasos": ["sembrar perfil 3", "armar semana 2026-12-13"],
  "esperado": "El turno de 22:00 a 06:00 respeta el sueño de 07:00 a 14:00",
  "obtenido": "Bloque de sueño de 23:00 a 06:00 encima del turno",
  "evidencia": "pruebas-perfiles/3-turnos/semanas/2026-12-13.json, bloque id …",
  "sospecha": "src/application/planning/week-inputs-service.js, horario de sueño fijo",
  "reproducir": "node pruebas-perfiles/3-turnos/sembrar.js && …"
}
```

**Cada hallazgo debe poder reproducirse** con los archivos que entregas. Si no puedes reproducirlo, márcalo como `"severidad": "menor"` y explica.
