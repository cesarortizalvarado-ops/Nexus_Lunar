import fs from 'node:fs';
import path from 'node:path';

export function createEmptySpacesState() {
  return {
    schemaVersion: 1,
    updatedAt: null,
    profile: null,
    biometricsUpdatedAt: null,
    commitmentPayments: [],
  };
}

function createSqliteSpacesRepository(persistenceService) {
  // O-28: las tablas del motor anterior (specialized_weekly_baselines, specialized_baseline_executions
  // y specialized_baseline_revisions) se conservan intactas, pero ya no se leen ni se escriben aquí.
  function loadState() {
    const db = persistenceService.getReadDatabase();
    const state = createEmptySpacesState();

    const profileRow = db
      .prepare("SELECT profile_json, biometrics_updated_at, updated_at FROM specialized_spaces_profile WHERE id = 'default'")
      .get();

    if (profileRow) {
      state.profile = JSON.parse(profileRow.profile_json);
      state.biometricsUpdatedAt = profileRow.biometrics_updated_at ?? null;
      state.updatedAt = profileRow.updated_at ?? null;
    }

    const paymentRows = db
      .prepare('SELECT id, commitment_name, amount, period_key, paid_at, notes FROM specialized_commitment_payments ORDER BY rowid ASC')
      .all();
    state.commitmentPayments = paymentRows.map((r) => ({
      id: r.id,
      commitmentName: r.commitment_name,
      amount: r.amount,
      periodKey: r.period_key,
      paidAt: r.paid_at,
      notes: r.notes ?? null,
    }));

    return state;
  }

  function saveState(nextState) {
    const db = persistenceService.getDatabase();
    const resolvedUpdatedAt = nextState.updatedAt || new Date().toISOString();

    if (nextState.profile) {
      db.prepare(`
        INSERT OR REPLACE INTO specialized_spaces_profile (id, profile_json, biometrics_updated_at, updated_at)
        VALUES ('default', ?, ?, ?)
      `).run(
        JSON.stringify(nextState.profile),
        nextState.biometricsUpdatedAt ?? null,
        resolvedUpdatedAt
      );
    }

    const insertPaymentStmt = db.prepare(`
      INSERT OR IGNORE INTO specialized_commitment_payments (id, commitment_name, amount, period_key, paid_at, notes)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    // Un pago quitado (deshacer) también se quita de la tabla
    if (Array.isArray(nextState.commitmentPayments)) {
      const quedan = new Set(nextState.commitmentPayments.map((p) => p.id));
      const borrar = db.prepare('DELETE FROM specialized_commitment_payments WHERE id = ?');
      for (const r of db.prepare('SELECT id FROM specialized_commitment_payments').all()) {
        if (!quedan.has(r.id)) borrar.run(r.id);
      }
    }
    for (const p of nextState.commitmentPayments || []) {
      insertPaymentStmt.run(
        p.id,
        p.commitmentName,
        p.amount,
        p.periodKey,
        p.paidAt,
        p.notes ?? null
      );
    }

    return loadState();
  }

  return {
    persistenceService,
    loadState,
    saveState,
  };
}

export function createSpecializedSpacesRepository({ persistenceService = null, filePath = null } = {}) {
  if (persistenceService) {
    return createSqliteSpacesRepository(persistenceService);
  }

  let memoryState = createEmptySpacesState();

  function loadState() {
    if (!filePath) {
      return structuredClone(memoryState);
    }
    if (!fs.existsSync(filePath)) {
      return createEmptySpacesState();
    }
    const raw = fs.readFileSync(filePath, 'utf8');
    const parsed = JSON.parse(raw);
    return {
      ...createEmptySpacesState(),
      ...parsed,
    };
  }

  function saveState(nextState) {
    const snapshot = structuredClone({
      ...createEmptySpacesState(),
      ...nextState,
      updatedAt: nextState.updatedAt || new Date().toISOString(),
    });

    if (!filePath) {
      memoryState = snapshot;
      return structuredClone(memoryState);
    }

    const dir = path.dirname(filePath);
    fs.mkdirSync(dir, { recursive: true });
    const tempPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tempPath, JSON.stringify(snapshot, null, 2), 'utf8');
    fs.renameSync(tempPath, filePath);
    return snapshot;
  }

  return {
    filePath,
    loadState,
    saveState,
  };
}
