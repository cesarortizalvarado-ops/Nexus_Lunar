// v41 — Cuestionarios de salud mental y checks propios (bloque D). Los
// cuestionarios son fijos (domain/personal/questionnaires.js); los checks y sus
// opciones los define el usuario.

export const migrationV41ChecksQuestionnaires = {
  version: 41,
  name: 'checks_questionnaires',
  description: 'daily_checks, check_answers y questionnaire_answers',
  reversible: false,
  run(db) {
    db.exec(`
      CREATE TABLE IF NOT EXISTS daily_checks (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        options_json TEXT NOT NULL,
        active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0, 1)),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS check_answers (
        id TEXT PRIMARY KEY,
        check_id TEXT NOT NULL REFERENCES daily_checks(id) ON DELETE RESTRICT,
        date TEXT NOT NULL,
        value TEXT NOT NULL,
        origin TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        UNIQUE(check_id, date)
      );
      CREATE TABLE IF NOT EXISTS questionnaire_answers (
        id TEXT PRIMARY KEY,
        instrument TEXT NOT NULL CHECK(instrument IN ('phq9', 'gad7', 'who5')),
        date TEXT NOT NULL,
        answers_json TEXT NOT NULL,
        difficulty INTEGER,
        score INTEGER NOT NULL,
        origin TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        UNIQUE(instrument, date)
      );
    `);
  },
};
