#!/usr/bin/env node
// Pasa las notas viejas de sueño, comidas y ánimo (de antes de H-47) al
// registro del día y a "lo que pasó", donde las lee la agenda.
//
//   npm run notas:migrar              → solo muestra qué haría (no cambia nada)
//   npm run notas:migrar -- --aplicar → lo hace
//
// Solo llena huecos: nunca reemplaza un dato que ya existe. Cada cambio queda
// en la bitácora (origen "sistema") y se puede deshacer. Antes de aplicarlo
// sobre tus datos reales, respalda desde Ajustes → Respaldos.

import { createNexusCore } from '../src/core/nexus-core.js';

const aplicar = process.argv.includes('--aplicar');
const core = createNexusCore({});
try {
  const plan = core.legacyNotesMigrationService.preview();
  console.log(`Datos: ${core.config?.dataDir ?? '(carpeta por defecto)'}`);
  console.log(`Registros del día por llenar: ${plan.checkins.length}`);
  for (const c of plan.checkins.slice(0, 20)) console.log(`  ${c.date}: ${Object.entries(c.fields).map(([k, v]) => `${k}=${v}`).join(', ')}`);
  console.log(`Comidas por pasar a "lo que pasó": ${plan.comidas.length}`);
  for (const m of plan.comidas.slice(0, 20)) console.log(`  ${m.date} ${m.momento}: ${m.titulo}${m.energia_kcal_estimada ? ` (${m.energia_kcal_estimada} kcal)` : ''}`);
  console.log(`Omitidos (ya había dato o ya se migró): ${plan.omitidos.length}`);
  if (!aplicar) {
    console.log('\nNo se cambió nada. Para aplicarlo: npm run notas:migrar -- --aplicar');
  } else {
    const r = core.legacyNotesMigrationService.apply();
    console.log(`\nListo: ${r.registros_del_dia} registro(s) del día y ${r.comidas} comida(s). Se pueden deshacer desde Ajustes → Permisos y Bitácora.`);
  }
} finally {
  core.shutdown();
}
