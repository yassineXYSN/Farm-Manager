import type { Db } from './types';

export interface RoundTripResult {
  id: number;
  createdAt: string;
  /** Rows written so far — grows across app restarts if the file persists. */
  totalPings: number;
  sqliteVersion: string;
}

/**
 * Phase 0 health check: create a table, insert a row, read it back.
 * Writes to the real database file on purpose, so `totalPings` proves the
 * data survives an app restart.
 */
export async function runSqliteRoundTrip(db: Db, now = new Date()): Promise<RoundTripResult> {
  await db.execAsync(
    `CREATE TABLE IF NOT EXISTS diagnostic_ping (
       id INTEGER PRIMARY KEY AUTOINCREMENT,
       created_at TEXT NOT NULL
     )`,
  );

  const { lastInsertRowId } = await db.runAsync(
    'INSERT INTO diagnostic_ping (created_at) VALUES (?)',
    [now.toISOString()],
  );

  const row = await db.getFirstAsync<{ id: number; created_at: string; total: number; version: string }>(
    `SELECT id, created_at,
            (SELECT COUNT(*) FROM diagnostic_ping) AS total,
            sqlite_version() AS version
       FROM diagnostic_ping
      WHERE id = ?`,
    [lastInsertRowId],
  );
  if (!row) {
    throw new Error(`diagnostic_ping row ${lastInsertRowId} not found after insert`);
  }

  return { id: row.id, createdAt: row.created_at, totalPings: row.total, sqliteVersion: row.version };
}

export interface DatabaseInfo {
  schemaVersion: number;
  nbRubriques: number;
}

/** Shows at a glance whether the migrations ran on this phone. */
export async function getDatabaseInfo(db: Db): Promise<DatabaseInfo> {
  const version = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version', []);
  const rubriques = await db.getFirstAsync<{ count: number }>('SELECT COUNT(*) AS count FROM rubriques', []);
  return { schemaVersion: version?.user_version ?? 0, nbRubriques: rubriques?.count ?? 0 };
}
