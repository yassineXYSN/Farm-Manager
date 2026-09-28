import Database from 'better-sqlite3';

import type { Db, SqlValue } from '../db/types';

// better-sqlite3 rejects booleans; expo-sqlite stores them as 0/1.
const toBindable = (params: SqlValue[]) =>
  params.map((value) => (typeof value === 'boolean' ? Number(value) : value));

/**
 * SQLite database implementing `Db`: in memory for Jest tests, or a file (or
 * a file's bytes) for the scripts that check a copy of the phone's database
 * (scripts/device_check).
 */
export function createTestDb(chemin: string | Buffer = ':memory:', options?: Database.Options): Db & { close(): void } {
  const raw = new Database(chemin, options);

  return {
    async execAsync(sql) {
      raw.exec(sql);
    },
    async runAsync(sql, params) {
      const result = raw.prepare(sql).run(...toBindable(params));
      return { lastInsertRowId: Number(result.lastInsertRowid), changes: result.changes };
    },
    async getFirstAsync<T>(sql: string, params: SqlValue[]) {
      return (raw.prepare(sql).get(...toBindable(params)) as T | undefined) ?? null;
    },
    async getAllAsync<T>(sql: string, params: SqlValue[]) {
      return raw.prepare(sql).all(...toBindable(params)) as T[];
    },
    async withTransactionAsync(task) {
      raw.exec('BEGIN');
      try {
        await task();
        raw.exec('COMMIT');
      } catch (error) {
        raw.exec('ROLLBACK');
        throw error;
      }
    },
    close() {
      raw.close();
    },
  };
}
