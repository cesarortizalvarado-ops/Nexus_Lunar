// Fase F (H-48): los espacios de vida generan pendientes para la agenda.
// Datos ficticios: Demo 40, semana del domingo 6 de diciembre de 2026.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createNexusCore } from '../../src/core/nexus-core.js';
import { seedDemo40Database } from '../../scripts/seed-demo-40.js';
import { spaceDemandsForWeek } from '../../src/domain/planning/space-demands.js';

const WEEK = '2026-12-06';

test('espacios — reglas puras: dedicación, mantenimiento, trámite, contacto y cita', () => {
  const items = [
    { id: 'c1', area: 'learning', kind: 'course', title: 'Inglés ficticio', status: 'active', priority: 2, attrs: { horasPorSemana: 3 } },
    { id: 'm1', area: 'home_logistics', kind: 'maintenance', title: 'Cambiar filtro', status: 'active', attrs: { cadaDias: 90, ultimaVez: '2026-09-01', minutosEstimados: 30 } },
    { id: 'm2', area: 'home_logistics', kind: 'maintenance', title: 'Limpiar boiler', status: 'active', attrs: { cadaDias: 180, ultimaVez: '2026-11-01' } },
    { id: 'o1', area: 'home_logistics', kind: 'obligation', title: 'Verificación del auto', status: 'active', due_date: '2026-12-28', attrs: {} },
    { id: 'p1', area: 'social', kind: 'person', title: 'Ana', status: 'active', attrs: { contactoCadaDias: 14, ultimoContacto: '2026-11-15' } },
    { id: 'd1', area: 'health_medical', kind: 'medical_appointment', title: 'Dentista', status: 'scheduled', is_sensitive: 1, due_date: '2026-12-09', attrs: { hora: '19:00', duracionMin: 45 } },
    { id: 'd2', area: 'social', kind: 'plan', title: 'Cena sin hora', status: 'confirmed', due_date: '2026-12-11', attrs: {} },
    { id: 'w1', area: 'career', kind: 'work_item', title: 'Entregable terminado', status: 'completed', due_date: '2026-12-08', attrs: {} },
    { id: 'n1', area: 'learning', kind: 'atomic_note', title: 'Nota', status: 'active', attrs: {} },
  ];
  const r = spaceDemandsForWeek({ items, weekStart: WEEK });
  const ids = r.demands.map((d) => d.source.entityId).sort();
  assert.deepEqual(ids, ['c1', 'm1', 'o1', 'p1']);
  assert.equal(r.demands.find((d) => d.source.entityId === 'c1').minutesPerWeek, 180);
  assert.match(r.demands.find((d) => d.source.entityId === 'm1').explanation, /ya está atrasado/);
  assert.match(r.demands.find((d) => d.source.entityId === 'o1').title, /Renovar/);
  assert.equal(r.anchors.length, 1);
  assert.equal(r.anchors[0].title, 'Cita médica', 'lo sensible no lleva el detalle en la agenda');
  assert.equal(r.anchors[0].endsAt, '2026-12-09T19:45:00');
  assert.ok(r.avisos.some((a) => /Cena sin hora/.test(a)), 'sin hora: aviso, no se inventa');
});

test('espacios — Demo 40: el borrador de la semana incluye lo que piden los espacios', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nl-espacios-'));
  try {
    seedDemo40Database({ dataDir: dir, backupDir: path.join(dir, 'b') });
    const core = createNexusCore({ dataDir: dir, backupDir: path.join(dir, 'b'), timezone: 'America/Mexico_City', nowFn: () => new Date('2026-12-05T22:00:00Z') });
    try {
      const s = core.structuredSpacesService;
      s.saveItem({ area: 'learning', kind: 'course', title: 'Curso de inglés ficticio', priority: 2, attrs: { horasPorSemana: 2 } });
      s.saveItem({ area: 'home_logistics', kind: 'maintenance', title: 'Cambiar filtro del agua (ficticio)', attrs: { cadaDias: 90, ultimaVez: '2026-09-01', minutosEstimados: 30 } });
      s.saveItem({ area: 'health_medical', kind: 'medical_appointment', title: 'Dentista ficticio', due_date: '2026-12-09', attrs: { hora: '19:00', duracionMin: 60 } });
      const r = await core.executeOperationAsync({ operation_type: 'week.draft.build', payload: { weekStart: WEEK }, source: { actor_type: 'USER' } });
      assert.equal(r.success, true, JSON.stringify(r.errors));
      const draft = core.weekDraftService.getDraft(WEEK);
      const all = draft.bloques;
      const titles = all.map((i) => i.title);
      const sinEspacio = (draft.sin_espacio ?? []).map((u) => u.title ?? u.titulo ?? JSON.stringify(u));
      const ingles = all.filter((i) => i.title === 'Curso de inglés ficticio');
      assert.ok(ingles.length >= 1, `el curso aparece; sin espacio: ${sinEspacio.join(' | ')}`);
      assert.ok(titles.includes('Cambiar filtro del agua (ficticio)'));
      const cita = all.find((i) => /Cita médica|Dentista/.test(i.title));
      assert.ok(cita, 'la cita queda en la agenda');
      assert.match(String(cita.starts_at), /2026-12-09T19:00/);
    } finally {
      core.shutdown();
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('bibliotecas — búsqueda con cita de biblioteca, versión y fuente (Demo 40)', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nl-busca-'));
  try {
    seedDemo40Database({ dataDir: dir, backupDir: path.join(dir, 'b') });
    const core = createNexusCore({ dataDir: dir, backupDir: path.join(dir, 'b') });
    try {
      const r = await core.executeOperationAsync({ operation_type: 'knowledge.library.search', payload: { q: 'sentadilla' }, source: { actor_type: 'AI' } });
      assert.equal(r.success, true, JSON.stringify(r.errors));
      const top = r.result.resultados[0];
      assert.match(top.nombre, /Sentadilla/i);
      assert.ok(top.fuentes.length >= 1, 'trae su fuente');
      assert.match(top.cita, /ficticio/i, 'la cita dice que la fuente es ficticia');
      assert.match(top.cita, /v\d+/);
      const acentos = core.knowledgeLibraryService.search({ q: 'SENTADÍLLA' });
      assert.equal(acentos.resultados[0].pieza, top.pieza, 'sin importar acentos ni mayúsculas');
      assert.equal(core.knowledgeLibraryService.search({ q: 'zzzxq' }).resultados.length, 0);
    } finally {
      core.shutdown();
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('espacios — usa los campos que ya guarda la pantalla y avisa si falta la última vez', () => {
  const r = spaceDemandsForWeek({ weekStart: WEEK, items: [
    { id: 'h1', area: 'home_logistics', kind: 'maintenance', title: 'Revisar extintor', status: 'active', attrs: { recurrence_months: 6 }, ultimo_evento: '2026-05-01' },
    { id: 'h2', area: 'home_logistics', kind: 'maintenance', title: 'Podar', status: 'active', attrs: { recurrence_months: 3 } },
    { id: 's1', area: 'social', kind: 'person', title: 'Luis', status: 'active', attrs: { contact_frequency_days: 7 }, ultimo_evento: '2026-11-20' },
  ] });
  assert.deepEqual(r.demands.map((d) => d.source.entityId).sort(), ['h1', 's1']);
  assert.ok(r.avisos.some((a) => /Podar/.test(a) && /última vez/.test(a)));
});
