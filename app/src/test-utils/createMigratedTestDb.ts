import { initDatabase } from '../db/client';
import { createTestDb } from './createTestDb';

/** In-memory database with the full app schema and seed data, as on the phone. */
export async function createMigratedTestDb() {
  const db = createTestDb();
  await initDatabase(db);
  return db;
}

export type TestDb = Awaited<ReturnType<typeof createMigratedTestDb>>;
