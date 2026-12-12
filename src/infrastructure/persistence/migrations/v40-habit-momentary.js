// v40 — Hábitos de un momento (bloque D): tomar agua o una vitamina no ocupa
// hueco en la agenda; solo se marca en la noche. Los demás conservan su hueco.

export const migrationV40HabitMomentary = {
  version: 40,
  name: 'habit_momentary',
  description: 'nl_habits.momentary: hábitos de un momento, sin hueco en la agenda',
  reversible: false,
  run(db) {
    const cols = new Set(db.prepare('PRAGMA table_info(nl_habits)').all().map((c) => c.name));
    if (!cols.has('momentary')) db.exec('ALTER TABLE nl_habits ADD COLUMN momentary INTEGER NOT NULL DEFAULT 0 CHECK(momentary IN (0, 1))');
  },
};
