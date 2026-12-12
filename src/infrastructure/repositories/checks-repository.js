// Checks propios y respuestas de cuestionarios (v41).

const check = (r) => (r ? { id: r.id, nombre: r.name, opciones: JSON.parse(r.options_json), activo: r.active === 1 } : null);
const answer = (r) => (r ? { id: r.id, cuestionario: r.instrument, fecha: r.date, respuestas: JSON.parse(r.answers_json), dificultad: r.difficulty, puntos: r.score } : null);

export function createChecksRepository(persistenceService) {
  const db = () => persistenceService.getDatabase();
  return {
    listChecks: (all = false) => db().prepare(`SELECT * FROM daily_checks ${all ? '' : 'WHERE active = 1 '}ORDER BY created_at, name`).all().map(check),
    findCheck: (id) => check(db().prepare('SELECT * FROM daily_checks WHERE id = ?').get(id)),
    saveCheck(c, now) {
      db().prepare(`
        INSERT INTO daily_checks (id, name, options_json, active, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET name = excluded.name, options_json = excluded.options_json, active = excluded.active, updated_at = excluded.updated_at
      `).run(c.id, c.nombre, JSON.stringify(c.opciones), c.activo ? 1 : 0, now, now);
    },
    findCheckAnswer: (checkId, date) => db().prepare('SELECT * FROM check_answers WHERE check_id = ? AND date = ?').get(checkId, date) ?? null,
    listCheckAnswers: (from, to) => db().prepare(`
      SELECT a.date AS fecha, c.id AS check_id, c.name AS nombre, a.value AS valor
      FROM check_answers a JOIN daily_checks c ON c.id = a.check_id
      WHERE a.date >= ? AND a.date <= ? ORDER BY a.date, c.created_at, c.name
    `).all(from, to),
    saveCheckAnswer(a) {
      db().prepare(`
        INSERT INTO check_answers (id, check_id, date, value, origin, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(check_id, date) DO UPDATE SET value = excluded.value, origin = excluded.origin, updated_at = excluded.updated_at
      `).run(a.id, a.check_id, a.date, a.value, a.origin, a.now, a.now);
    },
    findQuestionnaire: (instrument, date) => answer(db().prepare('SELECT * FROM questionnaire_answers WHERE instrument = ? AND date = ?').get(instrument, date)),
    lastQuestionnaire: (instrument, until) => answer(db().prepare('SELECT * FROM questionnaire_answers WHERE instrument = ? AND date <= ? ORDER BY date DESC LIMIT 1').get(instrument, until)),
    listQuestionnaires: (from, to) => db().prepare('SELECT * FROM questionnaire_answers WHERE date >= ? AND date <= ? ORDER BY date, instrument').all(from, to).map(answer),
    saveQuestionnaire(a) {
      db().prepare(`
        INSERT INTO questionnaire_answers (id, instrument, date, answers_json, difficulty, score, origin, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(instrument, date) DO UPDATE SET answers_json = excluded.answers_json, difficulty = excluded.difficulty, score = excluded.score, origin = excluded.origin, updated_at = excluded.updated_at
      `).run(a.id, a.instrument, a.date, JSON.stringify(a.respuestas), a.dificultad, a.puntos, a.origin, a.now, a.now);
    },
  };
}
