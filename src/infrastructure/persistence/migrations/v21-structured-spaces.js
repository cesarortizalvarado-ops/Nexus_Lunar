export const migrationV21StructuredSpaces = {
  version: 21,
  name: 'structured_spaces_polymorphic_core',
  description: 'Núcleo polimórfico ligero (space_items, space_events, space_entity_links) para los 5 espacios y salud preventiva',
  reversible: false,
  sql: `
    CREATE TABLE IF NOT EXISTS space_items (
      id TEXT PRIMARY KEY,
      area TEXT NOT NULL CHECK(area IN ('creative', 'career', 'learning', 'home_logistics', 'social', 'health_medical')),
      kind TEXT NOT NULL,
      title TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'active',
      priority INTEGER NOT NULL DEFAULT 3 CHECK(priority BETWEEN 1 AND 5),
      due_date TEXT,
      end_date TEXT,
      amount REAL,
      currency TEXT NOT NULL DEFAULT 'MXN',
      parent_id TEXT,
      attrs_json TEXT NOT NULL DEFAULT '{}',
      is_sensitive INTEGER NOT NULL DEFAULT 0 CHECK(is_sensitive IN (0, 1)),
      origin TEXT NOT NULL DEFAULT 'human',
      is_deleted INTEGER NOT NULL DEFAULT 0 CHECK(is_deleted IN (0, 1)),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_space_items_area_kind
      ON space_items(area, kind, is_deleted, status);

    CREATE INDEX IF NOT EXISTS idx_space_items_due
      ON space_items(due_date, area, is_deleted);

    CREATE TABLE IF NOT EXISTS space_events (
      id TEXT PRIMARY KEY,
      item_id TEXT NOT NULL REFERENCES space_items(id) ON DELETE CASCADE,
      area TEXT NOT NULL CHECK(area IN ('creative', 'career', 'learning', 'home_logistics', 'social', 'health_medical')),
      event_type TEXT NOT NULL CHECK(event_type IN ('session', 'service', 'contact', 'metric', 'payment', 'achievement')),
      event_date TEXT NOT NULL,
      value_num REAL,
      unit TEXT,
      duration_minutes INTEGER,
      notes TEXT NOT NULL DEFAULT '',
      attrs_json TEXT NOT NULL DEFAULT '{}',
      origin TEXT NOT NULL DEFAULT 'human',
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_space_events_item
      ON space_events(item_id, event_date);

    CREATE INDEX IF NOT EXISTS idx_space_events_area_date
      ON space_events(area, event_type, event_date);

    CREATE TABLE IF NOT EXISTS space_entity_links (
      id TEXT PRIMARY KEY,
      source_type TEXT NOT NULL,
      source_id TEXT NOT NULL,
      target_type TEXT NOT NULL,
      target_id TEXT NOT NULL,
      relation TEXT NOT NULL CHECK(relation IN ('finances', 'supports_goal', 'schedules', 'evidences', 'parent_project')),
      is_primary INTEGER NOT NULL DEFAULT 1 CHECK(is_primary IN (0, 1)),
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_space_links_source
      ON space_entity_links(source_type, source_id);

    CREATE INDEX IF NOT EXISTS idx_space_links_target
      ON space_entity_links(target_type, target_id);

    CREATE UNIQUE INDEX IF NOT EXISTS idx_space_links_primary
      ON space_entity_links(source_type, source_id, relation)
      WHERE is_primary = 1;

    CREATE INDEX IF NOT EXISTS idx_memory_records_origin
      ON memory_records(json_extract(context_json, '$.origin'));

    CREATE INDEX IF NOT EXISTS idx_memory_records_sha256
      ON memory_records(json_extract(context_json, '$.sha256'));
  `,
};
