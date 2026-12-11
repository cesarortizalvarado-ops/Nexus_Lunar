// v33 — Actividad del día importada de archivos (fase E): pasos y minutos de
// movimiento (Google Fit / Health Connect) y tiempo en la computadora
// (ActivityWatch). Un registro por día; cada fuente llena sus columnas.

export const migrationV33ActivityDaily = {
  version: 33,
  name: 'activity_daily',
  description: 'activity_daily: pasos, minutos activos y tiempo en computadora por día',
  reversible: false,
  sql: `
    CREATE TABLE IF NOT EXISTS activity_daily (
      date TEXT PRIMARY KEY,
      steps INTEGER CHECK(steps IS NULL OR steps >= 0),
      active_minutes INTEGER CHECK(active_minutes IS NULL OR active_minutes >= 0),
      distance_m INTEGER,
      kcal INTEGER,
      computer_minutes INTEGER CHECK(computer_minutes IS NULL OR computer_minutes >= 0),
      top_apps_json TEXT,
      sources_json TEXT NOT NULL DEFAULT '[]',
      updated_at TEXT NOT NULL
    );
  `,
};
