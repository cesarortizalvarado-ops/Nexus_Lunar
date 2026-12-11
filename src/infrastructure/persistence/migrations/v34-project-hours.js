// v34 — Horas por semana de un proyecto (auditoría de perfiles P-013).
// El armado de la semana ya pedía este dato, pero la tabla no tenía dónde
// guardarlo: los proyectos con horas nunca llegaban a la agenda.

export const migrationV34ProjectHours = {
  version: 34,
  name: 'project_hours_per_week',
  description: 'personal_projects.hours_per_week',
  reversible: false,
  run(db) {
    const cols = new Set(db.prepare('PRAGMA table_info(personal_projects)').all().map((c) => c.name));
    if (!cols.has('hours_per_week')) {
      db.exec('ALTER TABLE personal_projects ADD COLUMN hours_per_week REAL CHECK(hours_per_week IS NULL OR (hours_per_week >= 0 AND hours_per_week <= 80))');
    }
  },
};
