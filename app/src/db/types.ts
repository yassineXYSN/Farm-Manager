/**
 * The subset of expo-sqlite's `SQLiteDatabase` that repositories are allowed
 * to use. Repositories take a `Db` rather than importing expo-sqlite directly,
 * so the same code runs on the phone (expo-sqlite) and in Jest (better-sqlite3,
 * see `src/test-utils/createTestDb.ts`).
 */
export type SqlValue = string | number | boolean | null | Uint8Array;

export interface RunResult {
  lastInsertRowId: number;
  changes: number;
}

export interface Db {
  execAsync(sql: string): Promise<void>;
  runAsync(sql: string, params: SqlValue[]): Promise<RunResult>;
  getFirstAsync<T>(sql: string, params: SqlValue[]): Promise<T | null>;
  getAllAsync<T>(sql: string, params: SqlValue[]): Promise<T[]>;
  withTransactionAsync(task: () => Promise<void>): Promise<void>;
}
