// v35 — Proyectos por etapas (C2). Una canción pasa por letra → borrador →
// producción → final; el avance se mide por etapas y una etapa atorada más de
// 14 días pide un bloque corto para destrabarla.

export const migrationV35ProjectStages = {
  version: 35,
  name: 'project_stages',
  description: 'personal_projects.stages_json, current_stage, stage_since',
  reversible: false,
  run(db) {
    const cols = new Set(db.prepare('PRAGMA table_info(personal_projects)').all().map((c) => c.name));
    if (!cols.has('stages_json')) db.exec("ALTER TABLE personal_projects ADD COLUMN stages_json TEXT NOT NULL DEFAULT '[]'");
    if (!cols.has('current_stage')) db.exec('ALTER TABLE personal_projects ADD COLUMN current_stage INTEGER CHECK(current_stage IS NULL OR current_stage >= 0)');
    if (!cols.has('stage_since')) db.exec('ALTER TABLE personal_projects ADD COLUMN stage_since TEXT');
  },
};
