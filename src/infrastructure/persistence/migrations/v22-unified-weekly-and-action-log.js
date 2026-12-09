function toSundayIsoDate(dateStr) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(dateStr || '').trim());
  if (!m) return '2026-01-04';
  const y = Number(m[1]);
  const mon = Number(m[2]) - 1;
  const d = Number(m[3]);
  const dt = new Date(Date.UTC(y, mon, d));
  const dow = dt.getUTCDay(); // 0 = domingo
  dt.setUTCDate(dt.getUTCDate() - dow);
  return dt.toISOString().slice(0, 10);
}

function addDaysIso(dateStr, days) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(dateStr || '').trim());
  const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  dt.setUTCDate(dt.getUTCDate() + Number(days || 0));
  return dt.toISOString().slice(0, 10);
}

function decimalHourToIso(baseDateStr, hourDecimal) {
  const hNum = Number(hourDecimal);
  if (!Number.isFinite(hNum)) return `${baseDateStr}T00:00:00`;
  const totalMinutes = Math.round(hNum * 60);
  const extraDays = Math.floor(totalMinutes / 1440);
  const minsInDay = ((totalMinutes % 1440) + 1440) % 1440;
  const hh = String(Math.floor(minsInDay / 60)).padStart(2, '0');
  const mm = String(minsInDay % 60).padStart(2, '0');
  const targetDate = extraDays === 0 ? baseDateStr : addDaysIso(baseDateStr, extraDays);
  return `${targetDate}T${hh}:${mm}:00`;
}

function mapBaselineStatus(status) {
  const s = String(status || '').toLowerCase();
  if (s === 'approved_immutable' || s === 'approved') return 'APPROVED';
  if (s === 'closed') return 'CLOSED';
  return 'DRAFT';
}

export const migrationV22UnifiedWeeklyAndActionLog = {
  version: 22,
  name: 'unified_weekly_and_action_log',
  description: 'Tablas unificadas de 3 capas semanales (week_plans, week_items, day_adjustments, reality_entries, daily_checkins) y bitácora action_log',
  reversible: false,
  run(db) {
    db.exec(`
      CREATE TABLE IF NOT EXISTS week_plans (
        id TEXT PRIMARY KEY,
        week_start TEXT NOT NULL,
        timezone TEXT NOT NULL,
        status TEXT NOT NULL CHECK(status IN ('DRAFT','APPROVED','CLOSED')),
        current_version INTEGER NOT NULL DEFAULT 1,
        approved_version INTEGER,
        approved_at TEXT,
        sealed_hash TEXT,
        sealed_snapshot_json TEXT,
        load_factor REAL,
        load_reasons_json TEXT NOT NULL DEFAULT '[]',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        UNIQUE(week_start)
      );

      CREATE TABLE IF NOT EXISTS week_items (
        id TEXT PRIMARY KEY,
        week_plan_id TEXT NOT NULL REFERENCES week_plans(id) ON DELETE RESTRICT,
        version INTEGER NOT NULL,
        kind TEXT NOT NULL,
        title TEXT NOT NULL,
        starts_at TEXT NOT NULL,
        ends_at TEXT NOT NULL,
        priority_tier TEXT NOT NULL,
        flexibility TEXT NOT NULL,
        source_area TEXT,
        source_entity_type TEXT,
        source_entity_id TEXT,
        source_app TEXT NOT NULL DEFAULT 'nexus_lunar',
        details_json TEXT NOT NULL DEFAULT '{}',
        explanation TEXT NOT NULL DEFAULT ''
      );
      CREATE INDEX IF NOT EXISTS idx_week_items_plan_version ON week_items(week_plan_id, version);
      CREATE INDEX IF NOT EXISTS idx_week_items_start ON week_items(starts_at);

      CREATE TABLE IF NOT EXISTS day_adjustments (
        id TEXT PRIMARY KEY,
        week_plan_id TEXT NOT NULL REFERENCES week_plans(id),
        target_item_id TEXT REFERENCES week_items(id),
        change_type TEXT NOT NULL CHECK(change_type IN ('MOVE','REPLACE','SHORTEN','CANCEL','ADD')),
        new_values_json TEXT NOT NULL DEFAULT '{}',
        reason TEXT NOT NULL DEFAULT '',
        origin TEXT NOT NULL CHECK(origin IN ('USER_DIRECT','USER_REQUEST','INFERRED_LLM','INFERRED_RULE')),
        status TEXT NOT NULL DEFAULT 'PLANNED' CHECK(status IN ('PLANNED','CONFIRMED','DISCARDED')),
        action_log_id TEXT,
        created_at TEXT NOT NULL,
        resolved_at TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_day_adjustments_plan_status ON day_adjustments(week_plan_id, status);

      CREATE TABLE IF NOT EXISTS reality_entries (
        id TEXT PRIMARY KEY,
        week_plan_id TEXT REFERENCES week_plans(id),
        item_id TEXT REFERENCES week_items(id),
        occurred_on TEXT NOT NULL,
        status TEXT NOT NULL,
        actual_start TEXT,
        actual_minutes INTEGER,
        reason TEXT,
        notes TEXT,
        origin TEXT NOT NULL,
        recorded_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_reality_entries_date_plan ON reality_entries(occurred_on, week_plan_id);

      CREATE TABLE IF NOT EXISTS daily_checkins (
        date TEXT PRIMARY KEY,
        sleep_hours REAL,
        sleep_quality INTEGER CHECK(sleep_quality BETWEEN 1 AND 5),
        mood INTEGER,
        energy INTEGER,
        stress INTEGER,
        body_weight_kg REAL,
        pain_notes TEXT,
        night_summary TEXT,
        morning_brief_json TEXT,
        origin TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS action_log (
        id TEXT PRIMARY KEY,
        occurred_at TEXT NOT NULL,
        origin TEXT NOT NULL CHECK(origin IN ('USER_DIRECT','USER_REQUEST','INFERRED_LLM','INFERRED_RULE','ENGINE','SYSTEM')),
        inference_type TEXT,
        confidence REAL,
        operation_type TEXT NOT NULL,
        entity_type TEXT NOT NULL,
        entity_id TEXT,
        summary TEXT NOT NULL,
        audit_record_id TEXT,
        conversation_id TEXT,
        model TEXT,
        review_status TEXT NOT NULL DEFAULT 'UNREVIEWED' CHECK(review_status IN ('UNREVIEWED','KEPT','MODIFIED','UNDONE')),
        reviewed_at TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_action_log_origin_review ON action_log(origin, review_status, occurred_at);
    `);

    const existingTables = new Set(
      db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((r) => r.name)
    );

    const insertedItemIds = new Set();
    const weekStartByPlanId = new Map();

    // 1. Migrar specialized_weekly_baselines -> week_plans + week_items
    if (existingTables.has('specialized_weekly_baselines')) {
      const baselines = db.prepare('SELECT * FROM specialized_weekly_baselines').all();
      const insertPlan = db.prepare(`
        INSERT OR IGNORE INTO week_plans (
          id, week_start, timezone, status, current_version, approved_version,
          approved_at, sealed_hash, sealed_snapshot_json, load_factor, load_reasons_json,
          created_at, updated_at
        ) VALUES (?, ?, ?, ?, 1, ?, ?, ?, ?, NULL, '[]', ?, ?)
      `);
      const insertItem = db.prepare(`
        INSERT OR IGNORE INTO week_items (
          id, week_plan_id, version, kind, title, starts_at, ends_at,
          priority_tier, flexibility, source_area, source_entity_type, source_entity_id,
          source_app, details_json, explanation
        ) VALUES (?, ?, 1, ?, ?, ?, ?, ?, ?, NULL, 'specialized_baseline_block', ?, 'nexus_lunar', ?, '')
      `);

      for (const b of baselines) {
        const sunday = toSundayIsoDate(b.week_start_date);
        const mappedStatus = mapBaselineStatus(b.status);
        const nowIso = b.approved_at || new Date().toISOString();
        weekStartByPlanId.set(b.baseline_id, sunday);

        insertPlan.run(
          b.baseline_id,
          sunday,
          'America/Mexico_City',
          mappedStatus,
          mappedStatus === 'APPROVED' || mappedStatus === 'CLOSED' ? 1 : null,
          b.approved_at || null,
          b.integrity_hash || null,
          b.baseline_json || null,
          nowIso,
          nowIso
        );

        let parsed = null;
        try {
          parsed = JSON.parse(b.baseline_json || '{}');
        } catch {
          parsed = null;
        }
        const dailySchedules = parsed?.plan?.dailySchedules || [];
        let fallbackIdx = 0;
        for (const day of dailySchedules) {
          const dow = Number.isInteger(day?.dayOfWeek) ? day.dayOfWeek : 0;
          const dayDate = addDaysIso(sunday, dow);
          const blocks = Array.isArray(day?.blocks) ? day.blocks : [];
          for (const blk of blocks) {
            fallbackIdx += 1;
            const rawBlockId = String(blk?.id || `blk_${fallbackIdx}`);
            const itemId = `${b.baseline_id}::${rawBlockId}`;
            const startsAt = decimalHourToIso(dayDate, blk?.startHour ?? 0);
            const endsAt = decimalHourToIso(dayDate, blk?.endHour ?? (Number(blk?.startHour ?? 0) + 1));
            const isHard = Boolean(blk?.hard);
            insertItem.run(
              itemId,
              b.baseline_id,
              String(blk?.category || 'task'),
              String(blk?.title || 'Bloque'),
              startsAt,
              endsAt,
              isHard ? 'ESSENTIAL' : 'IMPORTANT',
              isHard ? 'FIXED' : 'FLEXIBLE',
              rawBlockId,
              JSON.stringify(blk || {})
            );
            insertedItemIds.add(itemId);
          }
        }
      }
    }

    // 2. Migrar specialized_baseline_executions -> reality_entries
    if (existingTables.has('specialized_baseline_executions')) {
      const execs = db.prepare('SELECT * FROM specialized_baseline_executions').all();
      const insertReality = db.prepare(`
        INSERT OR IGNORE INTO reality_entries (
          id, week_plan_id, item_id, occurred_on, status, actual_start,
          actual_minutes, reason, notes, origin, recorded_at
        ) VALUES (?, ?, ?, ?, ?, NULL, NULL, ?, ?, 'USER_DIRECT', ?)
      `);
      for (const ex of execs) {
        const candidateItemId = `${ex.baseline_id}::${ex.block_id}`;
        const itemId = insertedItemIds.has(candidateItemId) ? candidateItemId : null;
        const occurredOn = String(ex.recorded_at || '').slice(0, 10) || weekStartByPlanId.get(ex.baseline_id) || '2026-12-09';
        insertReality.run(
          `migrated_exec_${ex.seq}`,
          ex.baseline_id || null,
          itemId,
          occurredOn,
          String(ex.status || 'unconfirmed'),
          ex.reason || null,
          ex.notes || null,
          ex.recorded_at || new Date().toISOString()
        );
      }
    }

    // 3. Migrar mood_entries -> daily_checkins
    if (existingTables.has('mood_entries')) {
      const moods = db.prepare('SELECT * FROM mood_entries').all();
      const insertCheckin = db.prepare(`
        INSERT OR IGNORE INTO daily_checkins (
          date, sleep_hours, sleep_quality, mood, energy, stress,
          body_weight_kg, pain_notes, night_summary, morning_brief_json,
          origin, updated_at
        ) VALUES (?, NULL, NULL, ?, ?, ?, NULL, NULL, ?, NULL, 'USER_DIRECT', ?)
      `);
      for (const m of moods) {
        insertCheckin.run(
          m.entry_date,
          m.mood_score ?? null,
          m.energy_level ?? null,
          m.stress_level ?? null,
          m.notes || null,
          m.updated_at || m.created_at || new Date().toISOString()
        );
      }
    }

    // 4. Migrar memory_records (ai_agent_action) -> action_log
    if (existingTables.has('memory_records')) {
      const aiRows = db
        .prepare("SELECT * FROM memory_records WHERE json_extract(context_json, '$.origin') = 'ai_agent_action'")
        .all();
      const insertLog = db.prepare(`
        INSERT OR IGNORE INTO action_log (
          id, occurred_at, origin, inference_type, confidence,
          operation_type, entity_type, entity_id, summary,
          audit_record_id, conversation_id, model, review_status, reviewed_at
        ) VALUES (?, ?, 'USER_REQUEST', NULL, NULL, ?, ?, ?, ?, NULL, ?, ?, 'UNREVIEWED', NULL)
      `);
      for (const r of aiRows) {
        let ctx = {};
        try {
          ctx = JSON.parse(r.context_json || '{}');
        } catch {
          ctx = {};
        }
        insertLog.run(
          `migrated_mem_${r.id}`,
          r.created_at || new Date().toISOString(),
          String(ctx.toolName || ctx.operationType || 'ai.action'),
          String(ctx.entityType || 'memory'),
          ctx.entityId ? String(ctx.entityId) : String(r.id),
          String(r.title || r.content || 'Acción IA migrada'),
          ctx.conversationId ? String(ctx.conversationId) : null,
          ctx.model ? String(ctx.model) : null
        );
      }
    }
  },
};
