// B6 (2026-12-12): completa a la persona FICTICIA Demo 40 con datos para TODAS
// las pantallas: hábitos, rutinas, despensa con caducidad, ánimo, pagos únicos,
// presupuesto, calendario, contenido de bibliotecas, preferencias, proyectos
// por etapas con tareas dependientes, ocio protegido y elementos en cada
// espacio (Creativo, Trabajo, Aprendizaje, Hogar, Vida y ocio, Familia,
// Fiscal y Salud).
//
// Todo entra por la capa de operaciones (con bitácora), como si lo capturaras
// tú. Se SUMA a lo que ya hay y no repite: si ya se corrió, no hace nada.
//
//   npm run seed:completo -- --dir=RUTA        (carpeta de datos con Demo 40)
//   npm run seed:completo -- --dir=RUTA --nuevo  (primero crea Demo 40 ahí)
//
// Las fechas se calculan a partir de hoy, para que siempre haya cosas
// próximas que ver.

import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createNexusCore } from '../src/core/nexus-core.js';
import { seedDemo40Database } from './seed-demo-40.js';

const MARCA_HABITO = 'Tomar 2 L de agua';

function addDays(date, n) {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

// Bloque D: hábito de un momento, checks propios y una ronda de cuestionarios
// de hace 3 semanas (para que vuelvan a salir pendientes). No repite.
async function sembrarChecks(core, op) {
  const agua = core.habitService.listHabits({}).find((h) => h.name === MARCA_HABITO);
  if (agua && !agua.momentary) await op('habits.update', { id: agua.id, momentary: true });
  if (core.checksService.listChecks({ todos: true }).length) return;
  await op('checks.save', { nombre: '¿Saliste a tomar sol? (demo)', opciones: ['Sí', 'No', 'Poco'] });
  await op('checks.save', { nombre: '¿Cuánto rato de pantalla antes de dormir? (demo)', opciones: ['Nada', 'Menos de 30 min', 'Más de 30 min'] });
  const date = addDays(core.clock.todayDate(), -21);
  for (const [cuestionario, respuestas] of [['phq9', [1, 0, 1, 1, 0, 0, 0, 0, 0]], ['gad7', [1, 1, 0, 0, 0, 1, 0]], ['who5', [3, 3, 4, 2, 4]]]) {
    await op('questionnaires.answer', { date, cuestionario, respuestas });
  }
}

export async function sembrarDemoCompleto({ dataDir, nuevo = false, timezone = 'America/Mexico_City', nowFn = null, log = () => {} } = {}) {
  if (!dataDir) throw new Error('Falta la carpeta de datos (--dir=RUTA).');
  const backupDir = path.join(dataDir, 'backups-demo');
  if (nuevo) await seedDemo40Database({ dataDir, backupDir });
  if (!fs.existsSync(path.join(dataDir, 'db', 'nexus-lunar.sqlite'))) throw new Error(`No hay base de Nexus en ${dataDir}. Usa --nuevo para crear Demo 40 ahí.`);

  const core = createNexusCore({ dataDir, backupDir, timezone, ...(nowFn ? { nowFn } : {}) });
  const errores = [];
  const cuenta = {};
  const op = async (operation_type, payload) => {
    const r = await core.executeOperationAsync({ operation_type, payload, source: { actor_type: 'USER', source_id: 'USER_UI' } });
    if (!r.success) {
      errores.push(`${operation_type}: ${r.errors?.[0]?.description ?? 'error'}`);
      return null;
    }
    cuenta[operation_type] = (cuenta[operation_type] ?? 0) + 1;
    return r.result;
  };

  try {
    const habitos = core.habitService.listHabits({}) ?? [];
    const yaEsta = (Array.isArray(habitos) ? habitos : habitos.items ?? []).some((h) => h.name === MARCA_HABITO);
    if (yaEsta) {
      await sembrarChecks(core, op);
      const nuevos = Object.values(cuenta).reduce((a, b) => a + b, 0);
      return nuevos
        ? { omitido: false, cuenta, errores }
        : { omitido: true, motivo: 'Demo 40 ya tiene los datos completos (no se repite).', errores };
    }

    const hoy = core.clock.todayDate();
    const en = (n) => addDays(hoy, n);
    log(`Completando Demo 40 a partir de ${hoy}…`);

    // ── Perfil: ocio protegido (sábado en la tarde y domingo en la mañana) ──
    const fila = core.persistenceService.getDatabase().prepare("SELECT profile_json FROM specialized_spaces_profile WHERE id = 'default'").get();
    const perfil = fila?.profile_json ? JSON.parse(fila.profile_json) : null;
    if (perfil) {
      await op('spaces.profile.save', {
        profile: { ...perfil, protectedLeisure: [{ days: [6], start: '17:00', end: '20:00' }, { days: [0], start: '09:00', end: '11:00' }] },
      });
    }

    // ── Hábitos y rutinas ──
    for (const h of [
      { name: MARCA_HABITO, category: 'health', frequency: { type: 'DAILY' }, start_date: en(-30), description: 'Hábito ficticio de Demo 40' },
      { name: 'Leer 20 minutos', category: 'learning', frequency: { type: 'DAILY' }, start_date: en(-30) },
      { name: 'Meditar 10 minutos', category: 'mental', frequency: { type: 'DAILY' }, start_date: en(-14) },
      { name: 'Ordenar el escritorio', category: 'home', frequency: { type: 'WEEKLY', days_of_week: [5] }, start_date: en(-21) },
    ]) await op('habits.create', h);

    await op('routines.create', {
      name: 'Rutina de mañana', category: 'health', expected_duration_minutes: 25, frequency: { type: 'DAILY' }, preferred_time_window: { start: '06:00', end: '06:30' },
      steps: [{ name: 'Vaso de agua', estimated_duration_minutes: 2 }, { name: 'Estiramientos', estimated_duration_minutes: 10 }, { name: 'Revisar el plan del día', estimated_duration_minutes: 5 }],
    });
    await op('routines.create', {
      name: 'Cierre del día', category: 'mental', expected_duration_minutes: 15, frequency: { type: 'DAILY' }, preferred_time_window: { start: '22:00', end: '22:30' },
      steps: [{ name: 'Registrar lo que pasó', estimated_duration_minutes: 5 }, { name: 'Preparar ropa de mañana', estimated_duration_minutes: 5 }, { name: 'Apagar pantallas', estimated_duration_minutes: 1 }],
    });

    // ── Despensa con caducidad, enlazada a la biblioteca ──
    const despensa = [
      { name: 'Bistec de res (demo)', unit: 'kg', alimento: 'alimento.bistec_res_crudo', g: 1000, qty: 0.6, vence: en(2) },
      { name: 'Nopales (demo)', unit: 'kg', alimento: 'alimento.nopal', g: 1000, qty: 0.5, vence: en(3) },
      { name: 'Atún en agua (demo)', unit: 'pieza', alimento: 'alimento.atun_agua_lata', g: 140, qty: 4, vence: en(120) },
      { name: 'Camote (demo)', unit: 'kg', alimento: 'alimento.camote', g: 1000, qty: 1, vence: en(10) },
    ];
    for (const p of despensa) {
      const prod = await op('inventory.products.create', { name: p.name, unit: p.unit, category: 'alimentos', minimum_quantity: 0 });
      if (!prod) continue;
      await op('food.links.set', { food_id: p.alimento, product_id: prod.id, grams_per_unit: p.g });
      await op('inventory.stock.register', { product_id: prod.id, quantity: p.qty, unit: p.unit, expires_on: p.vence });
    }
    for (const p of [{ name: 'Papel de baño (demo)', unit: 'pieza', qty: 3, min: 4 }, { name: 'Detergente (demo)', unit: 'l', qty: 1.5, min: 1 }]) {
      const prod = await op('inventory.products.create', { name: p.name, unit: p.unit, category: 'hogar', minimum_quantity: p.min });
      if (prod) await op('inventory.stock.register', { product_id: prod.id, quantity: p.qty, unit: p.unit });
    }

    // ── Preferencias de la biblioteca (tu etiqueta manda) ──
    await op('preferences.set', { id: 'receta.atun_a_la_mexicana', nivel: 'favorita' });
    await op('preferences.set', { id: 'receta.pasta_carne_molida', nivel: 'evitar' });

    // ── Ánimo de las últimas 2 semanas ──
    for (let i = 14; i >= 1; i -= 1) {
      const mood = [3, 4, 4, 3, 2, 3, 4, 5, 4, 3, 3, 4, 4, 3][i - 1];
      await op('wellbeing.mood.record', { entry_date: en(-i), mood_score: mood, energy_level: Math.min(5, mood + 1), stress_level: 6 - mood, notes: 'Registro ficticio de Demo 40' });
    }

    // ── Finanzas: presupuesto y pagos únicos ──
    await op('finance.budgets.create', { name: 'Comida del mes (demo)', category: 'comida', amount: 4800, currency: 'MXN', period_start: `${hoy.slice(0, 7)}-01`, period_end: addDays(`${en(32).slice(0, 7)}-01`, -1) });
    await op('finance.budgets.create', { name: 'Transporte del mes (demo)', category: 'transporte', amount: 1200, currency: 'MXN', period_start: `${hoy.slice(0, 7)}-01`, period_end: addDays(`${en(32).slice(0, 7)}-01`, -1) });
    await op('finance.commitments.create', { description: 'Tenencia del auto (demo)', amount: 850, currency: 'MXN', due_date: en(9) });
    await op('finance.commitments.create', { description: 'Inscripción del curso de inglés (demo)', amount: 1500, currency: 'MXN', due_date: en(5) });

    // ── Calendario: citas próximas ──
    const evento = (title, date, start, end, description) => ({ title, description, start_at: `${date}T${start}:00-06:00`, end_at: `${date}T${end}:00-06:00`, status: 'CONFIRMED', timezone, event_type: 'APPOINTMENT' });
    await op('calendar.createEvent', evento('Dentista (demo)', en(3), '18:00', '19:00', 'Limpieza dental ficticia'));
    await op('calendar.createEvent', evento('Comida con Sofía (demo)', en(6), '14:00', '16:00', 'Cumpleaños de una amiga ficticia'));
    await op('calendar.createEvent', evento('Junta de condominio (demo)', en(10), '19:00', '20:30', 'Reunión ficticia'));

    // ── Proyecto por etapas con tareas que dependen una de otra ──
    const cancion = await op('projects.create', {
      name: 'Canción "Luna de enero" (demo)', description: 'Proyecto creativo ficticio', status: 'ACTIVE', hoursPerWeek: 3,
      stages: ['Letra', 'Borrador', 'Producción', 'Final'], current_stage: 1, start_date: en(-20), target_date: en(45),
    });
    if (cancion) {
      const t1 = await op('tasks.create', { project_id: cancion.id, title: 'Grabar voz guía', estimated_duration_minutes: 60, due_date: en(4) });
      const t2 = await op('tasks.create', { project_id: cancion.id, title: 'Arreglo de guitarra', estimated_duration_minutes: 90, due_date: en(8) });
      const t3 = await op('tasks.create', { project_id: cancion.id, title: 'Mezcla preliminar', estimated_duration_minutes: 120, due_date: en(14) });
      if (t1 && t2) await op('tasks.addDependency', { task_id: t2.id, depends_on_task_id: t1.id });
      if (t2 && t3) await op('tasks.addDependency', { task_id: t3.id, depends_on_task_id: t2.id });
    }
    const mudanza = await op('projects.create', { name: 'Ordenar el cuarto de estudio (demo)', status: 'ACTIVE', hoursPerWeek: 1, stages: ['Vaciar', 'Donar', 'Acomodar'], current_stage: 0 });
    if (mudanza) await op('tasks.create', { project_id: mudanza.id, title: 'Separar ropa para donar', estimated_duration_minutes: 45, due_date: en(6) });
    await op('tasks.create', { title: 'Renovar la licencia de manejo (demo)', estimated_duration_minutes: 60, due_date: en(12) });

    // ── Contenido de bibliotecas ("contenido para ti") ──
    const libs = core.persistenceService.getDatabase().prepare('SELECT id, name FROM knowledge_libraries ORDER BY name').all();
    const lib = libs[0]?.id ?? null;
    if (lib) {
      await op('knowledge.documents.create', { library_id: lib, title: 'Guía rápida: plato del bien comer (demo)', document_type: 'NOTE', content: 'Mitad verduras y frutas, un cuarto cereales integrales y un cuarto proteína. Texto ficticio de prueba.', source: 'Demo 40' });
      await op('knowledge.documents.create', { library_id: lib, title: 'Cómo calentar antes de correr (demo)', document_type: 'NOTE', content: 'Cinco minutos de trote suave, movilidad de cadera y tobillo, y dos aceleraciones cortas. Texto ficticio.', source: 'Demo 40' });
    }

    // ── Espacios de vida: al menos 2 cosas en cada uno ──
    const items = [
      { area: 'creative', kind: 'piece', title: 'Video corto "Atardecer en la azotea" (demo)', status: 'review', attrs: { hoursPerWeek: 1 } },
      { area: 'creative', kind: 'idea', title: 'Serie de fotos de mercados (demo)' },
      { area: 'career', kind: 'work_item', title: 'Informe trimestral (demo)', status: 'in_progress', due_date: en(7), attrs: { minutesPerWeek: 120 } },
      { area: 'career', kind: 'opportunity', title: 'Cliente: panadería La Espiga (demo)', status: 'proposal' },
      { area: 'learning', kind: 'course', title: 'Inglés B2 (demo)', status: 'active', attrs: { hoursPerWeek: 2 } },
      { area: 'learning', kind: 'resource', title: 'Libro "Hábitos atómicos" (demo)', status: 'active' },
      { area: 'home_logistics', kind: 'asset', title: 'Auto compacto 2019 (demo)', attrs: { km: 58000 } },
      { area: 'home_logistics', kind: 'obligation', title: 'Seguro del auto (demo)', due_date: en(40) },
      { area: 'home_logistics', kind: 'maintenance', title: 'Cambio de aceite (demo)', due_date: en(8), attrs: { recurrence_months: 6, last_service_date: en(-170), minutesPerWeek: 60 } },
      { area: 'home_logistics', kind: 'digital', title: 'Respaldo de fotos del teléfono (demo)', attrs: { recurrence_months: 1 } },
      { area: 'home_logistics', kind: 'mobility', title: 'Verificación vehicular (demo)', due_date: en(25) },
      { area: 'social', kind: 'person', title: 'Sofía, amiga de la universidad (demo)', attrs: { contact_every_days: 21, last_contact: en(-30) } },
      { area: 'social', kind: 'plan', title: 'Viaje a Oaxaca (demo)', status: 'planning', due_date: en(50) },
      { area: 'social', kind: 'leisure', title: 'Serie "Mar de fondo" (demo)', status: 'active' },
      { area: 'family_care', kind: 'pet', title: 'Luna, perrita (demo)' },
      { area: 'family_care', kind: 'care_task', title: 'Desparasitar a Luna (demo)', due_date: en(4), attrs: { recurrence_days: 90 } },
      { area: 'family_care', kind: 'appointment', title: 'Veterinario: vacuna anual (demo)', status: 'scheduled', due_date: en(11) },
      { area: 'family_care', kind: 'dependent', title: 'Mamá: medicamento de presión (demo)' },
      { area: 'fiscal', kind: 'tax_obligation', title: 'Declaración mensual de diciembre (demo)', status: 'pending', due_date: en(5) },
      { area: 'fiscal', kind: 'document', title: 'e.firma (demo)', due_date: en(200) },
      { area: 'fiscal', kind: 'deductible', title: 'Consulta dental deducible (demo)', attrs: { amount: 800 } },
      { area: 'health_medical', kind: 'medical_appointment', title: 'Chequeo general (demo)', status: 'scheduled', due_date: en(20) },
      { area: 'health_medical', kind: 'medication', title: 'Vitamina D (demo)', status: 'active' },
    ];
    const guardados = {};
    for (const it of items) {
      const r = await op('spacesV2.items.save', it);
      if (r?.id) guardados[it.title] = r.id;
    }
    // Sesiones y servicios recientes, para que los avances no salgan en cero
    const eventos = [
      ['Inglés B2 (demo)', 'session', [-6, -4, -2, -1], 45],
      ['Video corto "Atardecer en la azotea" (demo)', 'session', [-5, -2], 60],
      ['Informe trimestral (demo)', 'session', [-3, -1], 90],
      ['Libro "Hábitos atómicos" (demo)', 'session', [-6, -3], 20],
      ['Cambio de aceite (demo)', 'service', [-170], 40],
      ['Sofía, amiga de la universidad (demo)', 'contact', [-30], 15],
      ['Desparasitar a Luna (demo)', 'service', [-86], 10],
      ['Vitamina D (demo)', 'session', [-3, -2, -1], 1],
    ];
    for (const [titulo, tipo, dias, minutos] of eventos) {
      const id = guardados[titulo];
      if (!id) continue;
      for (const d of dias) await op('spacesV2.events.log', { item_id: id, event_type: tipo, event_date: en(d), duration_minutes: minutos, notes: 'Registro ficticio de Demo 40' });
    }
    if (guardados['Consulta dental deducible (demo)']) await op('spacesV2.events.log', { item_id: guardados['Consulta dental deducible (demo)'], event_type: 'payment', event_date: en(-15), value_num: 800, unit: 'MXN', notes: 'Pago ficticio' });

    await sembrarChecks(core, op);

    log(`Listo. ${Object.values(cuenta).reduce((a, b) => a + b, 0)} registros nuevos; ${errores.length} con error.`);
    return { omitido: false, cuenta, errores };
  } finally {
    core.shutdown();
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const dirArg = args.find((a) => a.startsWith('--dir='));
  const desconocidas = args.filter((a) => a !== '--nuevo' && !a.startsWith('--dir='));
  if (!dirArg || desconocidas.length || args.includes('--help')) {
    console.log('Uso: npm run seed:completo -- --dir=RUTA [--nuevo]\nCompleta a la persona ficticia Demo 40 con datos para todas las pantallas. --nuevo crea primero Demo 40 en esa carpeta.');
    process.exit(dirArg && !desconocidas.length ? 0 : 2);
  }
  const r = await sembrarDemoCompleto({ dataDir: path.resolve(dirArg.slice(6)), nuevo: args.includes('--nuevo'), log: (m) => console.log(m) });
  console.log(JSON.stringify(r, null, 2));
  process.exit(r.errores?.length ? 1 : 0);
}
